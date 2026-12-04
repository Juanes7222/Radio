import type { Server } from "node:http";
import type { AddressInfo } from "node:net";
import fs from "node:fs";
import express, { type RequestHandler } from "express";
import jwt from "jsonwebtoken";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const fixtures = vi.hoisted(() => ({
  jwtSecret: "test-only-session-key",
  workerSecret: "test-only-worker-key",
  getAdminUserById: vi.fn(),
  findPrayer: vi.fn(),
  updatePrayer: vi.fn(),
  upsertDevice: vi.fn(),
  updateDevice: vi.fn(),
  findJob: vi.fn(),
  receiveFile: vi.fn<RequestHandler>(),
}));

vi.mock("../../src/config", () => ({
  config: {
    jwt: { secret: fixtures.jwtSecret },
    worker: { authSecret: fixtures.workerSecret },
  },
}));
vi.mock("../../src/infrastructure/database/prisma", () => ({
  prisma: {
    prayerRequest: { findFirst: fixtures.findPrayer, update: fixtures.updatePrayer },
    processingJob: { findUnique: fixtures.findJob },
    device: { upsert: fixtures.upsertDevice, update: fixtures.updateDevice },
  },
}));
vi.mock("../../src/modules/auth/adminUsers.service", () => ({
  getAdminUserById: fixtures.getAdminUserById,
}));
vi.mock("../../src/infrastructure/email/email.service", () => ({ sendEmail: vi.fn() }));
vi.mock("../../src/modules/prayer/notification.service", () => ({ sendPrayerResponseNotification: vi.fn() }));
vi.mock("../../src/modules/azuracast/upload-mp3.service", () => ({ uploadMp3ToAzuracast: vi.fn() }));
vi.mock("../../src/modules/youtube/channel.service", () => ({ channelCategoryOf: vi.fn() }));
vi.mock("../../src/modules/devices/geoip.service", () => ({
  getClientIp: () => null,
  getTrustedProxyCity: () => null,
  resolveZoneDetails: vi.fn(),
}));
vi.mock("../../src/shared/logger/logger", () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() },
}));
vi.mock("multer", () => ({ default: () => ({ single: () => fixtures.receiveFile }) }));

import prayerRouter from "../../src/modules/prayer/prayer.routes";
import devicesRouter from "../../src/modules/devices/devices.routes";
import workerRouter from "../../src/modules/workers/workerAdmin.routes";
import { errorHandler } from "../../src/shared/errors/error-handler";

const operator = { id: "operator-1", role: "USER", permissions: ["prayer"], isActive: true, tokenVersion: 2 };
const filePath = "fictitious-worker-audio";
let server: Server;
let baseUrl: string;

function adminHeaders(version = operator.tokenVersion): HeadersInit {
  const token = jwt.sign({ sub: operator.id, tv: version, permissions: ["prayer"] }, fixtures.jwtSecret);
  return { authorization: `Bearer ${token}` };
}

beforeAll(async () => {
  const app = express();
  app.use(express.json());
  app.use("/prayer", prayerRouter);
  app.use("/devices", devicesRouter);
  app.use("/workers", workerRouter);
  app.use(errorHandler);
  await new Promise<void>((resolve) => {
    server = app.listen(0, "127.0.0.1", resolve);
  });
  baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});

beforeEach(() => {
  vi.resetAllMocks();
  fixtures.getAdminUserById.mockResolvedValue(operator);
  fixtures.findPrayer.mockResolvedValue({ id: "prayer-1" });
});

afterEach(() => vi.restoreAllMocks());
afterAll(async () => new Promise<void>((resolve, reject) => {
  server.close((error) => error ? reject(error) : resolve());
}));

describe("prayer authorization", () => {
  it("uses the current session and permission for an administrative read", async () => {
    const response = await fetch(`${baseUrl}/prayer/prayer-1`, { headers: adminHeaders() });
    expect(response.status).toBe(200);
    expect(fixtures.findPrayer).toHaveBeenCalledWith({ where: { id: "prayer-1" } });
  });

  it("rejects a revoked session before consulting the prayer", async () => {
    const response = await fetch(`${baseUrl}/prayer/prayer-1`, { headers: adminHeaders(1) });
    expect(response.status).toBe(401);
    expect(fixtures.findPrayer).not.toHaveBeenCalled();
  });

  it("uses the database permissions instead of the ones in the token", async () => {
    fixtures.getAdminUserById.mockResolvedValue({ ...operator, permissions: [] });
    const response = await fetch(`${baseUrl}/prayer/prayer-1`, { headers: adminHeaders() });
    expect(response.status).toBe(403);
    expect(fixtures.findPrayer).not.toHaveBeenCalled();
  });

  it("preserves the listener detail flow scoped to its installation", async () => {
    const response = await fetch(`${baseUrl}/prayer/prayer-1`, { headers: { "x-device-id": "device-1" } });
    expect(response.status).toBe(200);
    expect(fixtures.findPrayer).toHaveBeenCalledWith({ where: { id: "prayer-1", deviceId: "device-1" } });
  });

  it("reserves the inbox marker for an authorized operator", async () => {
    const url = `${baseUrl}/prayer/prayer-1/read`;
    const response = await fetch(url, { method: "POST" });
    expect(response.status).toBe(401);
    expect(fixtures.updatePrayer).not.toHaveBeenCalled();

    const adminResponse = await fetch(url, { method: "POST", headers: adminHeaders() });
    expect(adminResponse.status).toBe(200);
    expect(fixtures.updatePrayer).toHaveBeenCalledWith({
      where: { id: "prayer-1" },
      data: { readAt: expect.any(Date) },
    });
  });
});

describe("device registration responses", () => {
  it.each(["POST", "PUT"] as const)("omits the stored push token from %s responses", async (method) => {
    const device = { id: "row-1", deviceId: "device-1", fcmToken: "private-fixture-token" };
    fixtures.upsertDevice.mockResolvedValue(device);
    fixtures.updateDevice.mockResolvedValue(device);
    const url = method === "POST" ? "/devices" : "/devices/device-1/token";

    const response = await fetch(`${baseUrl}${url}`, {
      method,
      headers: { "content-type": "application/json" },
      body: JSON.stringify(device),
    });
    expect(response.status).toBe(method === "POST" ? 201 : 200);
    expect(await response.json()).not.toHaveProperty("fcmToken");
  });
});

describe("worker upload intake", () => {
  it("authenticates before calling multipart storage", async () => {
    const response = await fetch(`${baseUrl}/workers/upload`, { method: "POST" });
    expect(response.status).toBe(403);
    expect(fixtures.receiveFile).not.toHaveBeenCalled();
  });

  it("releases temporary storage if the job lookup fails", async () => {
    const unlink = vi.spyOn(fs.promises, "unlink").mockResolvedValue(undefined);
    fixtures.receiveFile.mockImplementation((req, _res, next) => {
      req.file = { path: filePath } as Express.Multer.File;
      req.body = { jobId: "job-1" };
      next();
    });
    fixtures.findJob.mockRejectedValue(new Error("Fixture database is unavailable"));

    const response = await fetch(`${baseUrl}/workers/upload`, {
      method: "POST",
      headers: { "x-worker-secret": fixtures.workerSecret },
    });

    expect(response.status).toBe(500);
    expect(unlink).toHaveBeenCalledWith(filePath);
  });
});
