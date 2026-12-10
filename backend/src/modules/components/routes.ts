import { Prisma } from "@prisma/client";
import type { Express, Request, Response } from "express";
import type { PrismaClient } from "@prisma/client";
import { z } from "zod";
import type { createAuth } from "../auth/auth.js";
import { getRequestSession } from "../auth/auth.js";
import { ApiError } from "../../http/errors.js";
import { requireOwnedRepository } from "../repos/ownership.js";
import { detectComponents } from "./detectComponents.js";

type ComponentRoutesOptions = {
  app: Express;
  auth: ReturnType<typeof createAuth>;
  database: PrismaClient;
};

const pathPrefixSchema = z
  .string()
  .trim()
  .min(1)
  .max(500)
  .refine((path) => {
    const segments = path.replace(/\/$/, "").split("/");
    return (
      !path.startsWith("/") &&
      !path.includes("\\") &&
      segments.every(
        (segment) => segment.length > 0 && segment !== "." && segment !== "..",
      )
    );
  }, "Path prefixes must be repository-relative paths");

const createComponentSchema = z.object({
  name: z.string().trim().min(1).max(100),
  paths: z.array(pathPrefixSchema).min(1).max(100),
});

const updateComponentSchema = z
  .object({
    name: z.string().trim().min(1).max(100).optional(),
    paths: z.array(pathPrefixSchema).min(1).max(100).optional(),
    excluded: z.boolean().optional(),
  })
  .refine(
    (value) =>
      value.name !== undefined ||
      value.paths !== undefined ||
      value.excluded !== undefined,
    "At least one component field must be provided",
  );

async function requireUserId(
  auth: ComponentRoutesOptions["auth"],
  request: Request,
) {
  const session = await getRequestSession(auth, request);
  if (!session?.user) {
    throw new ApiError(401, "UNAUTHENTICATED", "Authentication required");
  }
  return session.user.id;
}

function requireRepositoryId(request: Request) {
  const repositoryId = request.params.id;
  if (typeof repositoryId !== "string" || repositoryId.length === 0) {
    throw new ApiError(400, "INVALID_REPOSITORY_ID", "Invalid repository id");
  }
  return repositoryId;
}

function requireComponentId(request: Request) {
  const componentId = request.params.componentId;
  if (typeof componentId !== "string" || componentId.length === 0) {
    throw new ApiError(400, "INVALID_COMPONENT_ID", "Invalid component id");
  }
  return componentId;
}

function parseBody<T>(schema: z.ZodType<T>, request: Request): T {
  const parsed = schema.safeParse(request.body);
  if (!parsed.success) {
    throw new ApiError(
      400,
      "INVALID_COMPONENT",
      parsed.error.issues[0]?.message ?? "Invalid component data",
    );
  }
  return parsed.data;
}

async function synchronizeAutoComponents(
  database: PrismaClient,
  repositoryId: string,
) {
  const [filePaths, existing] = await Promise.all([
    database.commitFile.findMany({
      where: { commit: { repositoryId } },
      select: { path: true },
      distinct: ["path"],
    }),
    database.component.findMany({
      where: { repositoryId },
      select: { name: true, source: true, deletedAt: true },
    }),
  ]);
  const manualNames = new Set(
    existing
      .filter(
        (component) =>
          component.source === "manual" && component.deletedAt === null,
      )
      .map((component) => component.name),
  );
  const deletedNames = new Set(
    existing
      .filter((component) => component.deletedAt !== null)
      .map((component) => component.name),
  );
  const detected = detectComponents(filePaths.map((file) => file.path)).filter(
    (component) =>
      !manualNames.has(component.name) && !deletedNames.has(component.name),
  );
  const detectedNames = detected.map((component) => component.name);

  await database.$transaction(async (transaction) => {
    for (const component of detected) {
      await transaction.component.createMany({
        data: [
          {
            repositoryId,
            name: component.name,
            paths: component.paths,
            source: "auto",
          },
        ],
        skipDuplicates: true,
      });
      await transaction.component.updateMany({
        where: {
          repositoryId,
          name: component.name,
          source: "auto",
          deletedAt: null,
        },
        data: { paths: component.paths },
      });
    }

    await transaction.component.deleteMany({
      where: {
        repositoryId,
        source: "auto",
        deletedAt: null,
        ...(detectedNames.length > 0 ? { name: { notIn: detectedNames } } : {}),
      },
    });
  });
}

export function registerComponentRoutes(options: ComponentRoutesOptions) {
  const { app, auth, database } = options;

  app.get(
    "/api/repos/:id/components",
    async (request: Request, response: Response) => {
      const ownerId = await requireUserId(auth, request);
      const repositoryId = requireRepositoryId(request);
      const repository = await requireOwnedRepository(
        database,
        ownerId,
        repositoryId,
      );

      await synchronizeAutoComponents(database, repository.id);
      const components = await database.component.findMany({
        where: { repositoryId: repository.id, deletedAt: null },
        orderBy: [{ name: "asc" }, { createdAt: "asc" }],
      });
      response.json({ data: components });
    },
  );

  app.post(
    "/api/repos/:id/components",
    async (request: Request, response: Response) => {
      const ownerId = await requireUserId(auth, request);
      const repository = await requireOwnedRepository(
        database,
        ownerId,
        requireRepositoryId(request),
      );
      const body = parseBody(createComponentSchema, request);
      const paths = [...new Set(body.paths)];

      try {
        const sameName = await database.component.findFirst({
          where: { repositoryId: repository.id, name: body.name },
        });
        if (sameName?.deletedAt) {
          const restored = await database.component.update({
            where: { id: sameName.id },
            data: {
              name: body.name,
              paths,
              source: "manual",
              excluded: false,
              deletedAt: null,
            },
          });
          response.status(201).json({ data: restored });
          return;
        }
        if (sameName) {
          throw new ApiError(
            409,
            "COMPONENT_NAME_EXISTS",
            "A component with this name already exists",
          );
        }

        const component = await database.component.create({
          data: {
            repositoryId: repository.id,
            name: body.name,
            paths,
            source: "manual",
          },
        });
        response.status(201).json({ data: component });
      } catch (error) {
        if (
          error instanceof Prisma.PrismaClientKnownRequestError &&
          error.code === "P2002"
        ) {
          throw new ApiError(
            409,
            "COMPONENT_NAME_EXISTS",
            "A component with this name already exists",
          );
        }
        throw error;
      }
    },
  );

  app.patch(
    "/api/repos/:id/components/:componentId",
    async (request: Request, response: Response) => {
      const ownerId = await requireUserId(auth, request);
      const repository = await requireOwnedRepository(
        database,
        ownerId,
        requireRepositoryId(request),
      );
      const componentId = requireComponentId(request);
      const existing = await database.component.findFirst({
        where: { id: componentId, repositoryId: repository.id },
      });
      if (!existing) {
        throw new ApiError(404, "COMPONENT_NOT_FOUND", "Component not found");
      }
      const body = parseBody(updateComponentSchema, request);
      const update = {
        ...(body.name !== undefined ? { name: body.name } : {}),
        ...(body.paths !== undefined
          ? { paths: [...new Set(body.paths)] }
          : {}),
        ...(body.excluded !== undefined ? { excluded: body.excluded } : {}),
        source: "manual" as const,
        deletedAt: null,
      };

      try {
        const component = await database.component.update({
          where: { id: existing.id },
          data: update,
        });
        response.json({ data: component });
      } catch (error) {
        if (
          error instanceof Prisma.PrismaClientKnownRequestError &&
          error.code === "P2002"
        ) {
          throw new ApiError(
            409,
            "COMPONENT_NAME_EXISTS",
            "A component with this name already exists",
          );
        }
        throw error;
      }
    },
  );

  app.delete(
    "/api/repos/:id/components/:componentId",
    async (request: Request, response: Response) => {
      const ownerId = await requireUserId(auth, request);
      const repository = await requireOwnedRepository(
        database,
        ownerId,
        requireRepositoryId(request),
      );
      const componentId = requireComponentId(request);
      const component = await database.component.findFirst({
        where: { id: componentId, repositoryId: repository.id },
      });
      if (!component) {
        throw new ApiError(404, "COMPONENT_NOT_FOUND", "Component not found");
      }
      await database.component.update({
        where: { id: component.id },
        data: { deletedAt: new Date() },
      });
      response.status(204).end();
    },
  );
}
