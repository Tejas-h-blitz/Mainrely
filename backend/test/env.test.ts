import { describe, expect, it } from "vitest";
import { loadEnv } from "../src/env.js";

describe("loadEnv", () => {
  it("uses defaults and validates the database URL", () => {
    expect(
      loadEnv({
        DATABASE_URL: "postgresql://localhost/mainrely",
        BETTER_AUTH_SECRET: "development-only-change-this-secret-now",
      }),
    ).toEqual({
      NODE_ENV: "development",
      PORT: 3000,
      DATABASE_URL: "postgresql://localhost/mainrely",
      BETTER_AUTH_SECRET: "development-only-change-this-secret-now",
      BETTER_AUTH_URL: "http://localhost:3000",
    });
  });

  it("fails with a clear message when required configuration is invalid", () => {
    expect(() => loadEnv({ DATABASE_URL: "not-a-url", PORT: "0" })).toThrow(
      /Invalid environment configuration/,
    );
    expect(() =>
      loadEnv({ DATABASE_URL: "https://localhost/mainrely" }),
    ).toThrow(/PostgreSQL connection URL/);
  });
});
