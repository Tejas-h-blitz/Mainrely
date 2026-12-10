import { describe, expect, it } from "vitest";
import { detectComponents } from "../src/modules/components/detectComponents.js";

describe("detectComponents", () => {
  it("groups ordinary directories and descends one level into known containers", () => {
    expect(
      detectComponents([
        "services/api/src/server.ts",
        "services/worker/index.ts",
        "src/auth/login.ts",
        "src/auth/session.ts",
        "src/index.ts",
        "packages/web/app.ts",
      ]),
    ).toEqual([
      { name: "packages/web", paths: ["packages/web/"] },
      { name: "services/api", paths: ["services/api/"] },
      { name: "services/worker", paths: ["services/worker/"] },
      { name: "src", paths: ["src/"] },
      { name: "src/auth", paths: ["src/auth/"] },
    ]);
  });

  it("ignores excluded directories and lockfiles, removes duplicates, and groups root files", () => {
    expect(
      detectComponents([
        "package.json",
        "README.md",
        "src/main.ts",
        "src/main.ts",
        "docs/guide.md",
        ".github/workflows/ci.yml",
        "packages/ui/node_modules/react/index.js",
        "frontend/dist/app.js",
        "backend/vendor/library.go",
        "pnpm-lock.yaml",
        "services/api/go.sum",
        "src/auth/package-lock.json",
      ]),
    ).toEqual([
      { name: "root", paths: ["package.json", "README.md"] },
      { name: "src", paths: ["src/"] },
    ]);
  });

  it("ignores invalid repository-relative paths", () => {
    expect(
      detectComponents([
        "",
        "/absolute/file.ts",
        "../outside/file.ts",
        "src/../outside.ts",
      ]),
    ).toEqual([]);
  });
});
