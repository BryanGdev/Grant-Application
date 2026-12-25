import { describe, expect, it } from "vitest";
import { dbAuthMode, isRetryableDbError } from "./db";

describe("dbAuthMode", () => {
  it("uses IAM when DB_HOST is set and no password is set", () => {
    expect(dbAuthMode({ DB_HOST: "writer.example" })).toBe("iam");
  });

  it("uses password auth when DB_PASSWORD is set", () => {
    expect(dbAuthMode({ DB_HOST: "writer.example", DB_PASSWORD: "secret" })).toBe("password");
  });

  it("uses the connection string when only DATABASE_URL is set", () => {
    expect(dbAuthMode({ DATABASE_URL: "postgresql://user:pass@host/db" })).toBe("connection-string");
  });

  it("reports unconfigured when no database settings exist", () => {
    expect(dbAuthMode({})).toBe("unconfigured");
  });
});

describe("isRetryableDbError", () => {
  it("retries dropped Aurora connections", () => {
    expect(isRetryableDbError({ code: "57P01", message: "terminating connection due to administrator command" })).toBe(true);
    expect(isRetryableDbError({ code: "ECONNRESET" })).toBe(true);
    expect(isRetryableDbError(new Error("Connection terminated unexpectedly"))).toBe(true);
    expect(isRetryableDbError(new Error("timeout exceeded when trying to connect"))).toBe(true);
  });

  it("does not retry SQL errors", () => {
    expect(isRetryableDbError({ code: "42P01", message: 'relation "acct_users" does not exist' })).toBe(false);
    expect(isRetryableDbError({ code: "28P01", message: "password authentication failed" })).toBe(false);
    expect(isRetryableDbError(null)).toBe(false);
  });
});
