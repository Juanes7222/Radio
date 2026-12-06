import type { Server } from "node:http";
import type { AddressInfo } from "node:net";
import fs from "node:fs";
import express, { type RequestHandler } from "express";
import jwt from "jsonwebtoken";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const fixtures = vi.hoisted(() => ({
  jwtSecret: "test-only-session-key",
  workerSecret: "test-only-worker-key",
  nodeSecret: "test-only-node-key-0123456789-abcdef",
  getAdminUserById: vi.fn(),
  getLogsTail: vi.fn(),
  findPrayer: vi.fn(),
  updatePrayer: vi.fn(),
  upsertDevice: vi.fn(),
  updateDevice: vi.fn(),
  findDevice: vi.fn(),
  sendRecovery: vi.fn(),
  findWorkerCredential: vi.fn(),
  listWorkerCredentials: vi.fn(),
  listWorkerCredentialEvents: vi.fn(),
  findJob: vi.fn(),
  updateJob: vi.fn(),
  updateVideo: vi.fn(),
  transaction: vi.fn(),
  receiveFile: vi.fn<RequestHandler>(),
}));

vi.mock("../../src/config", () => ({
  config: {
    jwt: { secret: fixtures.jwtSecret },
    worker: { authSecret: fixtures.workerSecret },
    processing: { jobDeadlineHours: 1 },
  },
}));
vi.mock("../../src/infrastructure/database/prisma", () => ({
  prisma: {
    prayerRequest: { findFirst: fixtures.findPrayer, update: fixtures.updatePrayer },
    processingJob: { findFirst: fixtures.findJob },
    workerCredential: { findUnique: fixtures.findWorkerCredential, findMany: fixtures.listWorkerCredentials },
    workerCredentialEvent: { findMany: fixtures.listWorkerCredentialEvents },
    device: { upsert: fixtures.upsertDevice, update: fixtures.updateDevice, findUnique: fixtures.findDevice },
    $transaction: fixtures.transaction,
  },
}));
vi.mock("../../src/modules/auth/adminUsers.service", () => ({
  getAdminUserById: fixtures.getAdminUserById,
}));
vi.mock("../../src/modules/systemLogs/logs.service", () => ({
  getLogSources: vi.fn(),
  getLogs: vi.fn(),
  getLogsTail: fixtures.getLogsTail,
}));
vi.mock("../../src/infrastructure/email/email.service", () => ({ sendEmail: vi.fn() }));
vi.mock("../../src/modules/prayer/notification.service", () => ({ sendPrayerResponseNotification: vi.fn() }));
vi.mock("../../src/infrastructure/firebase/firebase-admin", () => ({
  getFirebaseAdmin: () => ({ messaging: () => ({ send: fixtures.sendRecovery }) }),
}));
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
import { broadcastPrayerCreated } from "../../src/modules/prayer/prayer-stream.service";
import logsRouter from "../../src/modules/systemLogs/logs.routes";
import devicesRouter from "../../src/modules/devices/devices.routes";
import workerRouter from "../../src/modules/workers/workerAdmin.routes";
import youtubeRouter from "../../src/modules/youtube/youtube.routes";
import { issueInstallation } from "../../src/modules/devices/installationAuth";
import { handleJobDone, handleJobStatus } from "../../src/modules/workers/jobDispatcher";
import { hashWorkerSecret } from "../../src/modules/workers/workerAuthorization";
import { workerCredentialsRouter } from "../../src/modules/workers/workerCredentials.routes";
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
  app.use("/logs", logsRouter);
  app.use("/devices", devicesRouter);
  app.use("/workers", workerRouter);
  app.use("/worker-credentials", workerCredentialsRouter);
  app.use("/youtube", youtubeRouter);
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
  fixtures.findWorkerCredential.mockResolvedValue({
    secretHash: hashWorkerSecret(fixtures.nodeSecret), previousHash: null, previousExpiresAt: null, revokedAt: null,
  });
  fixtures.transaction.mockImplementation((run) => run({
    processingJob: { updateMany: fixtures.updateJob },
    youTubeVideo: { updateMany: fixtures.updateVideo },
    workerCredential: { findUnique: fixtures.findWorkerCredential },
  }));
});

afterEach(() => vi.restoreAllMocks());
afterAll(async () => new Promise<void>((resolve, reject) => {
  server.close((error) => error ? reject(error) : resolve());
}));

describe("administrative event streams", () => {
  async function createPrayerTicket(): Promise<string> {
    const response = await fetch(baseUrl + "/prayer/events/ticket", {
      method: "POST",
      headers: adminHeaders(),
    });
    expect(response.status).toBe(200);
    const { ticket } = await response.json() as { ticket: string };
    return ticket;
  }

  it("requires current authorization when redeeming a prayer ticket", async () => {
    const ticket = await createPrayerTicket();
    fixtures.getAdminUserById.mockResolvedValue({ ...operator, tokenVersion: operator.tokenVersion + 1 });

    const response = await fetch(baseUrl + "/prayer/stream?ticket=" + ticket);
    expect(response.status).toBe(401);
  });

  it("delivers prayer events while authorized and closes the stream when the permission is removed", async () => {
    const ticket = await createPrayerTicket();
    const abort = new AbortController();
    try {
      const response = await fetch(baseUrl + "/prayer/stream?ticket=" + ticket, { signal: abort.signal });
      expect(response.status).toBe(200);
      const reader = response.body!.getReader();
      const decoder = new TextDecoder();
      expect(decoder.decode((await reader.read()).value)).toContain("retry:");

      await broadcastPrayerCreated({ id: "fixture-1", name: "Fixture" });
      expect(decoder.decode((await reader.read()).value)).toContain("event: prayer_created");

      fixtures.getAdminUserById.mockResolvedValue({ ...operator, permissions: [] });
      await broadcastPrayerCreated({ id: "fixture-2", name: "Fixture" });
      expect(await reader.read()).toEqual({ done: true, value: undefined });
    } finally {
      abort.abort();
    }
  });

  it("closes a log stream before polling again once the session is revoked", async () => {
    fixtures.getAdminUserById.mockResolvedValue({ ...operator, permissions: ["logs"] });
    fixtures.getLogsTail.mockResolvedValue({
      rows: [{ ts: "2026-02-01T00:00:00.000Z", level: "info", source: "server", msg: "Fixture log" }],
    });
    const abort = new AbortController();
    try {
      const response = await fetch(baseUrl + "/logs/stream?source=server&since=2026-01-01", {
        headers: adminHeaders(),
        signal: abort.signal,
      });
      expect(response.status).toBe(200);
      const reader = response.body!.getReader();
      expect(new TextDecoder().decode((await reader.read()).value)).toContain("Fixture log");

      fixtures.getAdminUserById.mockResolvedValue({ ...operator, tokenVersion: operator.tokenVersion + 1 });
      while (!(await reader.read()).done) {
        // Drain the connection comment sent during startup.
      }
      expect(fixtures.getLogsTail).toHaveBeenCalledTimes(1);
    } finally {
      abort.abort();
    }
  });
});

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
    const response = await fetch(`${baseUrl}/prayer/prayer-1`, {
      headers: { "x-device-id": "device-1", "x-installation-token": issueInstallation("device-1").token },
    });
    expect(response.status).toBe(200);
    expect(fixtures.findPrayer).toHaveBeenCalledWith({ where: { id: "prayer-1", deviceId: "device-1" } });
  });

  it("requires the credential for the claimed installation before reading its history", async () => {
    const response = await fetch(`${baseUrl}/prayer/my/device-2`, {
      headers: { "x-installation-token": issueInstallation("device-1").token },
    });
    expect(response.status).toBe(403);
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
      headers: { "content-type": "application/json", "x-installation-token": issueInstallation(device.deviceId).token },
      body: JSON.stringify(device),
    });
    expect(response.status).toBe(method === "POST" ? 201 : 200);
    expect(await response.json()).not.toHaveProperty("fcmToken");
  });

  it("delivers legacy recovery only through the registered push destination", async () => {
    fixtures.findDevice.mockResolvedValue({ fcmToken: "stored-destination" });
    const response = await fetch(`${baseUrl}/devices/installation/recover`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ deviceId: "legacy-installation" }),
    });
    expect(response.status).toBe(202);
    expect(await response.text()).toBe("Accepted");
    const [message] = fixtures.sendRecovery.mock.calls[0];
    expect(message.token).toBe("stored-destination");

    const confirm = () => fetch(`${baseUrl}/devices/installation/confirm`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ challenge: message.data.challenge }),
    });
    const confirmation = await confirm();
    expect(confirmation.status).toBe(200);
    expect(await confirmation.json()).toMatchObject({ deviceId: "legacy-installation", token: expect.any(String) });

    fixtures.findDevice.mockResolvedValue({ fcmToken: "rotated-destination" });
    expect((await confirm()).status).toBe(403);
  });
});

describe("worker upload intake", () => {
  const workerHeaders = { "x-worker-id": "worker-1", "x-worker-secret": fixtures.nodeSecret, "x-job-id": "job-1" };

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
    fixtures.findJob.mockResolvedValueOnce({ status: "UPLOADING" })
      .mockRejectedValue(new Error("Fixture database is unavailable"));

    const response = await fetch(`${baseUrl}/workers/upload`, {
      method: "POST",
      headers: workerHeaders,
    });

    expect(response.status).toBe(500);
    expect(unlink).toHaveBeenCalledWith(filePath);
  });

  it("checks the persisted assignment before processing the file", async () => {
    fixtures.findJob.mockResolvedValue(null);
    const response = await fetch(`${baseUrl}/workers/upload`, { method: "POST", headers: workerHeaders });
    expect(response.status).toBe(404);
    expect(fixtures.findJob).toHaveBeenCalledWith({
      where: { id: "job-1", workerId: "worker-1" }, select: { id: true, status: true },
    });
    expect(fixtures.receiveFile).not.toHaveBeenCalled();
  });
});

describe("worker credential management", () => {
  it("requires superadmin access even for an authenticated operator", async () => {
    const response = await fetch(`${baseUrl}/worker-credentials`, { headers: adminHeaders() });
    expect(response.status).toBe(403);
  });

  it("returns uncached credential metadata without exposing the hash", async () => {
    fixtures.getAdminUserById.mockResolvedValue({ ...operator, role: "SUPERADMIN" });
    const updatedAt = new Date();
    fixtures.listWorkerCredentials.mockResolvedValue([{
      workerId: "worker-1", revision: 2, secretHash: hashWorkerSecret(fixtures.nodeSecret),
      confirmedAt: updatedAt, revokedAt: null, previousHash: null, previousExpiresAt: null, updatedAt,
    }]);
    fixtures.listWorkerCredentialEvents.mockResolvedValue([]);

    const response = await fetch(`${baseUrl}/worker-credentials`, { headers: adminHeaders() });

    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(await response.json()).toEqual({
      credentials: [{ workerId: "worker-1", revision: 2, state: "active", previousExpiresAt: null, updatedAt: updatedAt.toISOString() }],
      events: [],
    });
  });
});

describe("worker progress transitions", () => {
  const authorization = { workerId: "worker-1", secretHash: hashWorkerSecret(fixtures.nodeSecret) };

  it("changes progress only for the assigned worker and from an earlier stage", async () => {
    fixtures.updateJob.mockResolvedValue({ count: 0 });
    await handleJobStatus(authorization, "job-1", "DOWNLOADING");
    expect(fixtures.updateJob).toHaveBeenCalledWith({
      where: { id: "job-1", workerId: "worker-1", status: { in: ["ASSIGNED", "ACKED", "CHECKING_METADATA"] } },
      data: { status: "DOWNLOADING" },
    });
    expect(fixtures.updateVideo).not.toHaveBeenCalled();
  });

  it("requires a reserved upload before accepting a completion", async () => {
    fixtures.updateJob.mockResolvedValue({ count: 0 });
    expect(await handleJobDone(authorization, "job-1", 60, false)).toBe(false);
    expect(fixtures.updateJob).toHaveBeenCalledWith(expect.objectContaining({
      where: { id: "job-1", workerId: "worker-1", status: { in: ["UPLOAD_PENDING"] } },
    }));
    expect(fixtures.updateVideo).not.toHaveBeenCalled();
  });

  it("checks that the credential is still valid inside the job update", async () => {
    fixtures.findWorkerCredential.mockResolvedValue({ revokedAt: new Date() });

    await handleJobStatus(authorization, "job-1", "DOWNLOADING");

    expect(fixtures.updateJob).not.toHaveBeenCalled();
  });
});

describe("YouTube webhook compatibility", () => {
  it("only acknowledges notifications; the router can run without an ingestion service", async () => {
    const response = await fetch(`${baseUrl}/youtube/webhook`, { method: "POST" });
    expect(response.status).toBe(200);
    expect(await response.text()).toBe("OK");
  });
});
