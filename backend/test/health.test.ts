import request from "supertest";
import { describe, expect, it } from "vitest";
import { createApp } from "../src/app.js";
import { loadEnv } from "../src/env.js";

const app = createApp(
  loadEnv({
    DATABASE_URL: "postgresql://localhost/mainrely",
    BETTER_AUTH_SECRET: "development-only-change-this-secret-now",
  }),
);

describe("GET /api/health", () => {
  it("returns an application health response", async () => {
    const response = await request(app).get("/api/health");

    expect(response.status).toBe(200);
    expect(response.body).toEqual({ status: "ok" });
  });
});
