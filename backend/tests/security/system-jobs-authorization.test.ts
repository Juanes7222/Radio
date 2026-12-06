import type { Server } from "node:http";
import type { AddressInfo } from "node:net";
import type { AdminRole } from "@radio/types";
import express from "express";
import jwt from "jsonwebtoken";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const fixtures = vi.hoisted(() => ({
  jwtSecret: "test-only-session-key",
  getAdminUserById: vi.fn(),
  runBackup: vi.fn(),
  runWatchdog: vi.fn(),
}));

vi.mock("../../src/config", () => ({ config: { jwt: { secret: fixtures.jwtSecret } } }));
vi.mock("../../src/modules/auth/adminUsers.service", () => ({
  getAdminUserById: fixtures.getAdminUserById,
}));
vi.mock("../../src/modules/systemJobs/systemJobs.registry", () => ({
  SYSTEM_JOB_CATALOG: [{ key: "backup" }, { key: "health-watchdog" }],
  SYSTEM_JOB_RUNNERS: { backup: fixtures.runBackup, "health-watchdog": fixtures.runWatchdog },
  isSystemJobKey: (key: string) => key === "backup" || key === "health-watchdog",
}));
vi.mock("../../src/shared/logger/logger", () => ({
  logger: { info: vi.fn(), error: vi.fn() },
}));

import systemJobsRouter from "../../src/modules/systemJobs/systemJobs.routes";
import { errorHandler } from "../../src/shared/errors/error-handler";

let server: Server;
let baseUrl: string;

function authenticateAs(role: AdminRole): HeadersInit {
  const user = {
    id: "operator",
    email: "operator@example.invalid",
    role,
    permissions: ["jobs"],
    isActive: true,
    tokenVersion: 1,
  };
  fixtures.getAdminUserById.mockResolvedValue(user);
  const token = jwt.sign({ sub: user.id, tv: user.tokenVersion }, fixtures.jwtSecret);
  return { authorization: `Bearer ${token}` };
}

beforeAll(async () => {
  const app = express();
  app.use("/jobs", systemJobsRouter);
  app.use(errorHandler);
  await new Promise<void>((resolve) => {
    server = app.listen(0, "127.0.0.1", resolve);
  });
  baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});

beforeEach(() => {
  fixtures.runBackup.mockReset().mockResolvedValue(undefined);
  fixtures.runWatchdog.mockReset().mockResolvedValue(undefined);
});

afterAll(async () => {
  await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
});

describe("manual system job authorization", () => {
  it.each(["ADMIN", "USER"] as const)("keeps the backup out of the %s catalog and denies its run", async (role) => {
    const headers = authenticateAs(role);
    const catalog = await fetch(baseUrl + "/jobs", { headers });
    expect(catalog.status).toBe(200);
    expect(await catalog.json()).toEqual({ jobs: [expect.objectContaining({ key: "health-watchdog" })] });

    const response = await fetch(baseUrl + "/jobs/backup/run", { method: "POST", headers });
    expect(response.status).toBe(403);
    expect(fixtures.runBackup).not.toHaveBeenCalled();
  });

  it("lists the backup for a superadmin and lets them run it", async () => {
    const headers = authenticateAs("SUPERADMIN");
    const catalog = await fetch(baseUrl + "/jobs", { headers });
    expect(catalog.status).toBe(200);
    expect(await catalog.json()).toEqual({
      jobs: [expect.objectContaining({ key: "backup" }), expect.objectContaining({ key: "health-watchdog" })],
    });

    const response = await fetch(baseUrl + "/jobs/backup/run", { method: "POST", headers });
    expect(response.status).toBe(202);
    expect(fixtures.runBackup).toHaveBeenCalledOnce();
  });

  it("allows delegated operators to run other jobs", async () => {
    const headers = authenticateAs("USER");
    const response = await fetch(baseUrl + "/jobs/health-watchdog/run", { method: "POST", headers });
    expect(response.status).toBe(202);
    expect(fixtures.runWatchdog).toHaveBeenCalledOnce();
  });
});
