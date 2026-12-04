import { createHash, createHmac } from "node:crypto";
import type { Request, Response } from "express";
import jwt from "jsonwebtoken";
import { config } from "../../config";

const DEVICE_ID = /^[A-Za-z0-9._:-]{6,128}$/;
const INSTALLATION_AUDIENCE = "radio:installation";
const RECOVERY_AUDIENCE = "radio:installation:recovery";

function signingKey(): Buffer {
  return createHmac("sha256", config.jwt.secret).update(INSTALLATION_AUDIENCE).digest();
}

function pushFingerprint(pushToken: string): string {
  return createHash("sha256").update(pushToken).digest("hex");
}

export function isValidDeviceId(value: unknown): value is string {
  return typeof value === "string" && DEVICE_ID.test(value);
}

export function issueInstallation(deviceId: string): { deviceId: string; token: string } {
  const token = jwt.sign({}, signingKey(), {
    algorithm: "HS256", audience: INSTALLATION_AUDIENCE, subject: deviceId,
  });
  return { deviceId, token };
}

export function requireInstallation(req: Request, res: Response, deviceId: unknown): deviceId is string {
  const token = req.headers["x-installation-token"];
  if (typeof token === "string" && token.length <= 512 && isValidDeviceId(deviceId)) {
    try {
      jwt.verify(token, signingKey(), {
        algorithms: ["HS256"], audience: INSTALLATION_AUDIENCE, subject: deviceId,
      });
      return true;
    } catch {
      // A legacy identifier alone is insufficient to authenticate an installation.
    }
  }
  res.status(403).json({ error: "Instalación no autorizada" });
  return false;
}

export function issueInstallationRecovery(deviceId: string, pushToken: string): string {
  return jwt.sign({ push: pushFingerprint(pushToken) }, signingKey(), {
    algorithm: "HS256", audience: RECOVERY_AUDIENCE, subject: deviceId, expiresIn: "2m",
  });
}

export function readInstallationRecovery(challenge: unknown): { deviceId: string; matchesPush: (token: string) => boolean } | null {
  if (typeof challenge !== "string" || challenge.length > 512) return null;
  try {
    const payload = jwt.verify(challenge, signingKey(), { algorithms: ["HS256"], audience: RECOVERY_AUDIENCE });
    if (typeof payload === "string" || !isValidDeviceId(payload.sub) || typeof payload.push !== "string") return null;
    return { deviceId: payload.sub, matchesPush: (token) => pushFingerprint(token) === payload.push };
  } catch {
    return null;
  }
}
