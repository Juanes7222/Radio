import { Router } from "express";
import { randomUUID } from "node:crypto";
import { DATA_POLICY_VERSION } from "@radio/types";
import { prisma } from "../../infrastructure/database/prisma";
import { getFirebaseAdmin } from "../../infrastructure/firebase/firebase-admin";
import { logger } from "../../shared/logger/logger";
import { asyncHandler } from "../../shared/errors/async-handler";
import { getClientIp, getTrustedProxyCity, resolveZoneDetails } from "./geoip.service";
import { isValidDeviceId, issueInstallation, issueInstallationRecovery, readInstallationRecovery, requireInstallation } from "./installationAuth";

const router = Router();

const MAX_SUBSCRIPTIONS = 100;
const MAX_SUBSCRIPTION_LENGTH = 200;
const recovering = new Set<string>();
let recoveryWindowEnds = 0;

router.get("/installation", asyncHandler(async (req, res) => {
  const deviceId = req.headers["x-device-id"];
  if (!requireInstallation(req, res, deviceId)) return;
  const device = await prisma.device.findUnique({ where: { deviceId }, select: { id: true } });
  res.setHeader("Cache-Control", "no-store");
  res.sendStatus(device ? 204 : 404);
}));

/**
 * Best-effort zone auto-detection for devices that do not have a zone yet.
 * - Never overwrites an existing zoneId (MANUAL or previous AUTO).
 * - Distinguishes source so the admin can audit how the zone was assigned.
 * - Runs in background so request latency or a geolocation failure never
 *   affects registration.
 */
async function assignZoneIfMissing(deviceId: string, ip: string | null, proxyCity: string | null): Promise<void> {
  // Allow proxy city even when IP is missing, otherwise require a public IP.
  if (!ip && !proxyCity) return;
  try {
    const device = await prisma.device.findUnique({
      where: { deviceId },
      select: { zoneId: true, pushConsentVersion: true },
    });
    if (device?.pushConsentVersion !== DATA_POLICY_VERSION || device.zoneId) return;

    // Trusted proxy header has priority over IP lookup (only when
    // GEOIP_TRUST_PROXY_HEADERS=true, otherwise proxyCity is null).
    if (proxyCity) {
      await prisma.device.updateMany({
        where: { deviceId, zoneId: null, pushConsentVersion: DATA_POLICY_VERSION },
        data: {
          zoneId: proxyCity,
          zoneSource: "CF",
          zoneAssignedAt: new Date(),
          zoneRegion: null,
          zoneCountry: null,
        },
      });
      return;
    }

    if (!ip) return;
    const result = await resolveZoneDetails(ip);
    if (!result) return;

    await prisma.device.updateMany({
      where: { deviceId, zoneId: null, pushConsentVersion: DATA_POLICY_VERSION },
      data: {
        zoneId: result.city,
        zoneSource: result.source,
        zoneAssignedAt: new Date(),
        zoneRegion: result.region,
        zoneCountry: result.country,
      },
    });
  } catch (err) {
    logger.warn("Devices", "Zone auto-assign failed", {
      error: err instanceof Error ? err.message : String(err),
    });
  }
}

function validateSubscriptions(raw: unknown): string[] | null {
  if (!Array.isArray(raw)) return null;

  const seen = new Set<string>();
  const subscriptions: string[] = [];

  for (const item of raw) {
    if (typeof item !== "string") return null;
    const trimmed = item.trim();
    if (trimmed.length === 0 || trimmed.length > MAX_SUBSCRIPTION_LENGTH) return null;
    const key = trimmed.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    subscriptions.push(trimmed);
  }

  if (subscriptions.length > MAX_SUBSCRIPTIONS) return null;
  return subscriptions;
}

router.post("/installation", asyncHandler(async (_req, res) => {
  const deviceId = randomUUID();
  await prisma.device.create({ data: { deviceId } });
  res.setHeader("Cache-Control", "no-store");
  res.status(201).json(issueInstallation(deviceId));
}));

router.post("/installation/recover", asyncHandler(async (req, res) => {
  const deviceId: unknown = req.body?.deviceId;
  if (!isValidDeviceId(deviceId)) {
    res.sendStatus(400);
    return;
  }
  const device = await prisma.device.findUnique({ where: { deviceId }, select: { fcmToken: true } });
  if (!device?.fcmToken) {
    res.sendStatus(device ? 409 : 404);
    return;
  }

  if (Date.now() >= recoveryWindowEnds) {
    recoveryWindowEnds = Date.now() + 60_000;
    recovering.clear();
  }
  if (recovering.has(deviceId) || recovering.size >= 120) {
    res.sendStatus(429);
    return;
  }
  const firebase = getFirebaseAdmin();
  if (!firebase) {
    res.sendStatus(503);
    return;
  }
  recovering.add(deviceId);
  try {
    await firebase.messaging().send({
      token: device.fcmToken,
      data: { type: "installation_recovery", deviceId, challenge: issueInstallationRecovery(deviceId, device.fcmToken) },
      android: { priority: "high", ttl: 120_000 },
    });
    res.sendStatus(202);
  } catch (err) {
    const code = (err as { code?: string }).code;
    logger.warn("Devices", "Installation recovery notification could not be delivered");
    res.sendStatus(code === "messaging/registration-token-not-registered" ? 409 : 503);
  }
}));

router.post("/installation/confirm", asyncHandler(async (req, res) => {
  const recovery = readInstallationRecovery(req.body?.challenge);
  if (!recovery) {
    res.sendStatus(403);
    return;
  }
  const device = await prisma.device.findUnique({ where: { deviceId: recovery.deviceId }, select: { fcmToken: true } });
  if (!device?.fcmToken || !recovery.matchesPush(device.fcmToken)) {
    res.sendStatus(403);
    return;
  }
  res.setHeader("Cache-Control", "no-store");
  res.json(issueInstallation(recovery.deviceId));
}));

router.post("/", async (req, res) => {
  const { deviceId, fcmToken, platform, appVersion, pushEnabled, policyVersion, adult } =
    (req.body ?? {}) as Record<string, unknown>;

  if (!requireInstallation(req, res, deviceId)) return;

  const pushToken = typeof fcmToken === "string" && fcmToken.trim().length <= 4096 ? fcmToken.trim() : "";
  if (pushEnabled === true && (!pushToken || adult !== true || policyVersion !== DATA_POLICY_VERSION)) {
    res.status(400).json({ error: "Se requiere una autorización vigente para los avisos remotos." });
    return;
  }

  const push = pushEnabled === true
    ? { fcmToken: pushToken, pushConsentAt: new Date(), pushConsentVersion: DATA_POLICY_VERSION }
    : pushEnabled === false
      ? { fcmToken: null, pushConsentAt: null, pushConsentVersion: null, subscriptions: null, localRemindersEnabled: null,
          zoneId: null, zoneSource: null, zoneAssignedAt: null, zoneRegion: null, zoneCountry: null,
          lastIp: null, lastIpAt: null }
      : {};

  try {
    const device = await prisma.device.update({
      where: { deviceId },
      data: {
        ...push,
        platform: platform === "ANDROID" || platform === "IOS" ? platform : undefined,
        appVersion: typeof appVersion === "string" && /^[\d.]{1,32}$/.test(appVersion) ? appVersion : undefined,
        lastSeen: new Date(),
      },
    });

    if (pushEnabled === true) void assignZoneIfMissing(deviceId, getClientIp(req), getTrustedProxyCity(req));
    res.status(201).json({
      id: device.id,
      deviceId: device.deviceId,
      platform: device.platform,
      appVersion: device.appVersion,
      lastSeen: device.lastSeen,
    });
  } catch (err) {
    if ((err as { code?: string }).code === "P2025") {
      res.sendStatus(404);
      return;
    }
    logger.error("Devices", "Error registering device", {
      error: err instanceof Error ? err.message : String(err),
    });
    res.status(500).json({ error: "Error al registrar el dispositivo" });
  }
});

router.put("/:deviceId/token", async (req, res) => {
  const { deviceId } = req.params;
  const { fcmToken } = req.body ?? {};

  if (typeof fcmToken !== "string" || fcmToken.trim().length === 0 || fcmToken.trim().length > 4096) {
    res.status(400).json({ error: "fcmToken es obligatorio" });
    return;
  }

  if (!requireInstallation(req, res, deviceId)) return;

  try {
    const device = await prisma.device.update({
      where: { deviceId, pushConsentVersion: DATA_POLICY_VERSION },
      data: {
        fcmToken: fcmToken.trim(),
        lastSeen: new Date(),
      },
    });

    res.json({
      deviceId,
      lastSeen: device.lastSeen,
    });
  } catch (err) {
    const error = err as { code?: string };
    if (error.code === "P2025") {
      res.status(404).json({ error: "Dispositivo no encontrado" });
      return;
    }
    logger.error("Devices", "Error updating token", {
      error: err instanceof Error ? err.message : String(err),
    });
    res.status(500).json({ error: "Error al actualizar el token" });
  }
});

router.put("/:deviceId/subscriptions", async (req, res) => {
  const { deviceId } = req.params;

  if (!requireInstallation(req, res, deviceId)) return;

  const subscriptions = validateSubscriptions(req.body?.subscriptions);
  if (subscriptions === null) {
    res.status(400).json({ error: "subscriptions debe ser un arreglo de títulos válido" });
    return;
  }

  // Optional: the app reports whether it schedules program reminders locally.
  // Absent means "leave it as it is", so older builds keep the previous value.
  const rawLocalReminders: unknown = req.body?.localRemindersEnabled;
  if (rawLocalReminders !== undefined && typeof rawLocalReminders !== "boolean") {
    res.status(400).json({ error: "localRemindersEnabled debe ser booleano" });
    return;
  }
  const localReminders =
    typeof rawLocalReminders === "boolean" ? { localRemindersEnabled: rawLocalReminders } : {};

  try {
    const device = await prisma.device.update({
      where: { deviceId, pushConsentVersion: DATA_POLICY_VERSION },
      data: {
        subscriptions: JSON.stringify(subscriptions),
        lastSeen: new Date(),
        ...localReminders,
      },
    });

    res.json({
      deviceId,
      subscriptions,
      localRemindersEnabled: device.localRemindersEnabled,
    });
  } catch (err) {
    if ((err as { code?: string }).code === "P2025") {
      res.sendStatus(404);
      return;
    }
    logger.error("Devices", "Error updating subscriptions");
    res.status(500).json({ error: "Error al actualizar las suscripciones" });
  }
});

export default router;
