import { createServer, type Server } from "node:http";
import { Readable } from "node:stream";
import type { AdminPermission } from "@radio/types";
import express, { type RequestHandler } from "express";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const fixtures = vi.hoisted(() => ({
  request: vi.fn(),
  upload: vi.fn(),
  permissions: [] as AdminPermission[],
}));

vi.mock("axios", () => ({ default: Object.assign(fixtures.request, { isAxiosError: () => false }) }));
vi.mock("../../src/config", () => ({
  config: { azuracast: { url: "https://station.example.invalid", stationId: "radio", apiKey: "fixture-key" } },
}));
vi.mock("../../src/modules/auth/auth.middleware", () => ({
  requireAuth: ((req, _res, next) => {
    req.session = {
      sub: "operator", email: "", name: "", picture: "", stationName: "", tv: 1, role: "USER", permissions: fixtures.permissions,
    };
    next();
  }) satisfies RequestHandler,
  requirePermission: () => ((_req, _res, next) => next()) satisfies RequestHandler,
}));
vi.mock("../../src/modules/schedule/categorizer.service", () => ({
  categorizeSchedule: vi.fn(), categoryToSummary: vi.fn(), filterVisibleSchedule: vi.fn(), getVisibleCategories: vi.fn(),
}));
vi.mock("../../src/modules/azuracast/upload.service", () => ({
  uploadFileToStation: fixtures.upload,
  getRecentFiles: vi.fn(),
  triggerMediaRescan: vi.fn(),
  deleteStationFile: vi.fn(),
}));
vi.mock("../../src/shared/logger/logger", () => ({ logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() } }));

import proxyRouter from "../../src/modules/azuracast/proxy.routes";
import publicRouter from "../../src/modules/azuracast/public.routes";
import uploadRouter from "../../src/modules/azuracast/upload.routes";

let server: Server;
let baseUrl: string;

beforeAll(async () => {
  const app = express();
  app.use(express.json());
  app.use("/admin", proxyRouter);
  app.use("/admin/upload", uploadRouter);
  app.use("/public", publicRouter);
  server = createServer(app);
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("Missing fixture server address");
  baseUrl = "http://127.0.0.1:" + address.port;
});

beforeEach(() => {
  fixtures.permissions = ["playlists"];
  fixtures.request.mockReset().mockResolvedValue({ status: 200, data: { ok: true } });
  fixtures.upload.mockReset();
});

afterAll(async () => {
  await new Promise<void>((resolve, reject) => server.close((err) => err ? reject(err) : resolve()));
});

describe("AzuraCast proxy policy", () => {
  it("forwards the same permitted method and route to the configured station", async () => {
    const response = await fetch(baseUrl + "/admin/station/playlist/12/order", { method: "PUT" });
    expect(response.status).toBe(200);
    expect(fixtures.request).toHaveBeenCalledWith(expect.objectContaining({
      method: "PUT",
      url: "https://station.example.invalid/api/station/radio/playlist/12/order",
      maxRedirects: 0,
    }));
  });

  it.each(["GET", "HEAD"])("permits %s of the playlist list for uploads", async (method) => {
    fixtures.permissions = ["upload"];
    const response = await fetch(baseUrl + "/admin/station/playlists", { method });
    expect(response.status).toBe(200);
    expect(fixtures.request).toHaveBeenCalledWith(expect.objectContaining({
      method,
      url: "https://station.example.invalid/api/station/radio/playlists",
    }));
  });

  it.each([
    ["POST", "playlists"],
    ["PUT", "playlist/12"],
    ["DELETE", "playlist/12"],
    ["PUT", "playlist/12/order"],
    ["PUT", "playlist/12/toggle"],
    ["POST", "playlist/12/clone"],
    ["GET", "files"],
    ["PUT", "file/track-id"],
  ])("denies %s %s to upload-only operators", async (method, operation) => {
    fixtures.permissions = ["upload"];
    const response = await fetch(baseUrl + "/admin/station/" + operation, { method });
    expect(response.status).toBe(403);
    expect(fixtures.request).not.toHaveBeenCalled();
  });

  it("passes a valid multipart audio upload and its fields to the station service", async () => {
    fixtures.permissions = ["upload"];
    const file = { id: 12, unique_id: "track-12", path: "shows/clip.mp3" };
    fixtures.upload.mockResolvedValue(file);
    const form = new FormData();
    const bytes = "fixture audio";
    form.set("file", new Blob([bytes], { type: "audio/mpeg" }), "clip.mp3");
    form.set("path", file.path);
    form.set("playlist", "7");

    const response = await fetch(baseUrl + "/admin/upload", { method: "POST", body: form });
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ ok: true, file });
    expect(fixtures.upload).toHaveBeenCalledWith(file.path, Buffer.from(bytes).toString("base64"), "7");
  });

  it.each([
    ["/admin/station/playlist/12/order", "DELETE", 403],
    ["/admin/station/streamers", "GET", 403],
    ["/public/requests/song.invalid", "POST", 400],
  ])("rejects operations outside the policy at %s", async (route, method, status) => {
    expect((await fetch(baseUrl + route, { method })).status).toBe(status);
    expect(fixtures.request).not.toHaveBeenCalled();
  });

  it("binds public art to the configured station and only serves image types", async () => {
    fixtures.request.mockResolvedValueOnce({ status: 200, data: Readable.from("fixture"), headers: { "content-type": "image/png" } });
    const image = await fetch(baseUrl + "/public/station/1/art/cover.jpg");
    expect(image.status).toBe(200);
    expect(image.headers.get("content-type")).toBe("image/png");
    expect(await image.text()).toBe("fixture");
    expect(fixtures.request).toHaveBeenCalledWith(expect.objectContaining({
      url: "https://station.example.invalid/api/station/radio/art/cover.jpg",
      maxRedirects: 0,
    }));
    expect(fixtures.request.mock.calls[0][0]).not.toHaveProperty("headers.Authorization");

    fixtures.request.mockResolvedValueOnce({ status: 200, data: Readable.from("fixture"), headers: { "content-type": "text/plain" } });
    expect((await fetch(baseUrl + "/public/station/1/art/cover.jpg")).status).toBe(502);
  });

  it("submits only the song identifier in public requests", async () => {
    const response = await fetch(baseUrl + "/public/requests/song-1?fixture=unused", {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ fixture: "unused" }),
    });
    expect(response.status).toBe(200);
    expect(fixtures.request).toHaveBeenCalledWith(expect.objectContaining({
      url: "https://station.example.invalid/api/station/radio/request/song-1",
      params: {},
    }));
    expect(fixtures.request.mock.calls[0][0]).not.toHaveProperty("data");
    expect(fixtures.request.mock.calls[0][0]).not.toHaveProperty("headers.Authorization");
  });
});
