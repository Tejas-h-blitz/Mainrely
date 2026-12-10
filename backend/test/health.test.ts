import request from "supertest";
import { describe, expect, it } from "vitest";
import { createApp } from "../src/app.js";
import { loadEnv } from "../src/env.js";

const app = createApp(
  loadEnv({
    DATABASE_URL: "postgresql://localhost/mainrely",
    BETTER_AUTH_SECRET: "development-only-change-this-secret-now",
    FRONTEND_URL: "http://localhost:5173",
    GITHUB_APP_ID: "12345",
    GITHUB_APP_SLUG: "mainrely",
    GITHUB_APP_PRIVATE_KEY: "-----BEGIN RSA PRIVATE KEY----- test key",
    GITHUB_APP_WEBHOOK_SECRET: "development-webhook-secret-at-least-32",
  }),
);

describe("GET /api/health", () => {
  it("returns an application health response", async () => {
    const response = await request(app).get("/api/health");

    expect(response.status).toBe(200);
    expect(response.body).toEqual({ status: "ok" });
  });

  it("allows credentialed requests only from the configured frontend", async () => {
    const allowed = await request(app)
      .get("/api/health")
      .set("Origin", "http://localhost:5173");
    const disallowed = await request(app)
      .get("/api/health")
      .set("Origin", "https://untrusted.example");

    expect(allowed.headers["access-control-allow-origin"]).toBe(
      "http://localhost:5173",
    );
    expect(allowed.headers["access-control-allow-credentials"]).toBe("true");
    expect(disallowed.headers["access-control-allow-origin"]).toBeUndefined();
  });
});
