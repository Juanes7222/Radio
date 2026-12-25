import { createServer, type Server } from "node:http";
import express from "express";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { logAdminActivity } from "../../src/modules/auth/activity.middleware";
import { logger } from "../../src/shared/logger/logger";

vi.mock("../../src/shared/logger/logger", () => ({ logger: { info: vi.fn() } }));

let server: Server;
let origin: string;

beforeAll(async () => {
  const app = express();
  app.use(express.json());
  app.use(["/admin-api", "/api/prayer"], logAdminActivity);
  app.use((req, _res, next) => {
    if (req.headers.authorization) {
      req.session = {
        sub: "operator", email: "private@example.test", name: "", picture: "",
        stationName: "", tv: 1, role: "USER", permissions: [],
      };
    }
    next();
  });
  const station = express.Router();
  station.all("/station/*", (_req, res) => res.sendStatus(204));
  app.use("/admin-api", station);
  const prayer = express.Router();
  prayer.patch("/:id", (_req, res) => res.sendStatus(403));
  app.use("/api/prayer", prayer);
  server = createServer(app);
  await new Promise<void>(resolve => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("Missing test port");
  origin = `http://127.0.0.1:${address.port}`;
});

afterAll(async () => {
  await new Promise<void>((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
});

beforeEach(() => { vi.clearAllMocks(); });

describe("administrative activity", () => {
  it("keeps resource identifiers, contacts, queries and message bodies out of the log", async () => {
    await fetch(origin + "/api/prayer/private-id?contact=private", {
      method: "PATCH",
      headers: { authorization: "demo", "content-type": "application/json" },
      body: JSON.stringify({ reply: "private" }),
    });
    expect(vi.mocked(logger.info).mock.calls).toEqual([
      ["AdminActivity", "PATCH prayer/:id · HTTP 403", { operatorId: "operator", status: 403 }],
    ]);
  });

  it("records the station operation without its playlist identifier", async () => {
    await fetch(origin + "/admin-api/station/playlist/123/order", {
      method: "PUT", headers: { authorization: "demo" },
    });
    expect(logger.info).toHaveBeenCalledWith(
      "AdminActivity", "PUT station/playlist/order · HTTP 204", { operatorId: "operator", status: 204 },
    );
  });

  it("ignores reads and requests without an authenticated operator", async () => {
    await fetch(origin + "/admin-api/station/requests", { headers: { authorization: "demo" } });
    await fetch(origin + "/api/prayer/public", { method: "PATCH" });
    expect(logger.info).not.toHaveBeenCalled();
  });
});
