import { EventEmitter } from "node:events";
import { Writable } from "node:stream";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const fixtures = vi.hoisted(() => ({ spawn: vi.fn(), getAdminUserById: vi.fn() }));

vi.mock("child_process", () => ({ spawn: fixtures.spawn }));
vi.mock("../../src/config", () => ({
  config: {
    live: {
      ffmpegPath: "ffmpeg", icecastHost: "station.invalid", icecastPort: 8005,
      reconnectGraceSeconds: 10, maxSessionMinutes: 60, streamerPasswords: new Map([["dj", "fixture-credential"]]),
    },
    azuracast: { stationId: "station" },
  },
}));
vi.mock("../../src/modules/auth/adminUsers.service", () => ({ getAdminUserById: fixtures.getAdminUserById }));
vi.mock("../../src/modules/djs/dj.service", () => ({
  getMyAssignments: async () => ({ rows: [{ streamerUsername: "dj", isActive: true, inSlot: true }] }),
  findStreamer: async () => ({ username: "dj", isActive: true, password: "" }),
}));
vi.mock("../../src/shared/logger/logger", () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() },
}));

import {
  detachRelay,
  getRelayStatus,
  pushAudio,
  startRelay,
  stopRelay,
  stopRelayFromConnection,
  type RelayConnection,
} from "../../src/modules/liveRelay/relay.service";

const user = { id: "operator", email: "operator@example.invalid", isActive: true, role: "USER", permissions: ["live"], tokenVersion: 1 };
const recordAudio = vi.fn<(chunk: Buffer) => void>();
const kill = vi.fn();

function connection(): RelayConnection {
  return { session: { sub: user.id, tv: user.tokenVersion }, signal: new AbortController().signal, onRevoked: vi.fn() };
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.clearAllMocks();
  fixtures.getAdminUserById.mockResolvedValue(user);
  fixtures.spawn.mockImplementation((_filename, args: string[]) => {
    if (args[0] === "-version") {
      const probe = new EventEmitter();
      queueMicrotask(() => probe.emit("exit", 0));
      return probe;
    }
    return Object.assign(new EventEmitter(), {
      kill,
      stdin: new Writable({ write: (chunk: Buffer, _encoding, done) => { recordAudio(chunk); done(); } }),
    });
  });
});

afterEach(() => {
  stopRelay();
  vi.clearAllTimers();
  vi.useRealTimers();
});

describe("live relay connection ownership", () => {
  it("keeps audio and control with the owner and transfers ownership after reconnection", async () => {
    const owner = connection();
    const reconnecting = connection();
    const audio = Buffer.from("fixture");
    await startRelay(owner, { streamerUsername: "dj" });
    expect(fixtures.spawn).toHaveBeenLastCalledWith(
      "ffmpeg", expect.arrayContaining(["icecast://dj:fixture-credential@station.invalid:8005/station"]), expect.any(Object),
    );

    pushAudio(owner, audio);
    expect(recordAudio).toHaveBeenCalledTimes(1);
    expect(() => stopRelayFromConnection(reconnecting)).toThrow();
    pushAudio(reconnecting, audio);
    expect(recordAudio).toHaveBeenCalledTimes(1);

    detachRelay(owner);
    await startRelay(reconnecting, { streamerUsername: "dj" });
    detachRelay(owner);
    pushAudio(owner, audio);
    pushAudio(reconnecting, audio);
    expect(recordAudio).toHaveBeenCalledTimes(2);
    expect(stopRelayFromConnection(reconnecting).active).toBe(false);
  });

  it("stops and invalidates an active override relay when its administrator session is revoked", async () => {
    const owner = connection();
    fixtures.getAdminUserById.mockResolvedValue({ ...user, role: "ADMIN" });
    await startRelay(owner, { streamerUsername: "dj", override: true });

    fixtures.getAdminUserById.mockResolvedValue({ ...user, role: "ADMIN", tokenVersion: 2 });
    await vi.advanceTimersByTimeAsync(2500);

    expect(getRelayStatus().active).toBe(false);
    expect(kill).toHaveBeenCalledWith("SIGTERM");
    expect(owner.onRevoked).toHaveBeenCalledOnce();
  });
});
