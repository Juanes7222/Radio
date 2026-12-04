import { Router } from "express";
import { randomUUID } from "node:crypto";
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
      select: { zoneId: true },
    });
    if (!device || device.zoneId) return;

    // Trusted proxy header has priority over IP lookup (only when
    // GEOIP_TRUST_PROXY_HEADERS=true, otherwise proxyCity is null).
    if (proxyCity) {
      await prisma.device.update({
        where: { deviceId },
        data: {
          zoneId: proxyCity,
          zoneSource: "CF",
          zoneAssignedAt: new Date(),
          zoneRegion: null,
          zoneCountry: null,
        },
      });
      logger.info("Devices", "Zone auto-assigned via trusted proxy", { deviceId, zone: proxyCity, source: "CF" });
      return;
    }

    if (!ip) return;
    const result = await resolveZoneDetails(ip);
    if (!result) return;

    await prisma.device.update({
      where: { deviceId },
      data: {
        zoneId: result.city,
        zoneSource: result.source,
        zoneAssignedAt: new Date(),
        zoneRegion: result.region,
        zoneCountry: result.country,
      },
    });
    logger.info("Devices", "Zone auto-assigned", { deviceId, zone: result.city, source: result.source });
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
  const { deviceId, fcmToken, platform, appVersion } = req.body;

  if (!requireInstallation(req, res, deviceId)) return;

  const trimmedDeviceId = deviceId.trim();
  const clientIp = getClientIp(req);
  const proxyCity = getTrustedProxyCity(req);

  try {
    const device = await prisma.device.upsert({
      where: { deviceId: trimmedDeviceId },
      create: {
        deviceId: trimmedDeviceId,
        fcmToken: typeof fcmToken === "string" ? fcmToken : null,
        platform: typeof platform === "string" ? platform : null,
        appVersion: typeof appVersion === "string" ? appVersion : null,
      },
      update: {
        fcmToken: typeof fcmToken === "string" ? fcmToken : undefined,
        platform: typeof platform === "string" ? platform : undefined,
        appVersion: typeof appVersion === "string" ? appVersion : undefined,
        lastSeen: new Date(),
      },
    });

    logger.info("Devices", "Registered device", { deviceId: trimmedDeviceId });
    void assignZoneIfMissing(trimmedDeviceId, clientIp, proxyCity);
    res.status(201).json({
      id: device.id,
      deviceId: device.deviceId,
      platform: device.platform,
      appVersion: device.appVersion,
      lastSeen: device.lastSeen,
    });
  } catch (err) {
    logger.error("Devices", "Error registering device", {
      error: err instanceof Error ? err.message : String(err),
    });
    res.status(500).json({ error: "Error al registrar el dispositivo" });
  }
});

router.put("/:deviceId/token", async (req, res) => {
  const { deviceId } = req.params;
  const { fcmToken } = req.body;

  if (!fcmToken || typeof fcmToken !== "string" || fcmToken.trim().length === 0) {
    res.status(400).json({ error: "fcmToken es obligatorio" });
    return;
  }

  if (!requireInstallation(req, res, deviceId)) return;

  const clientIp = getClientIp(req);
  try {
    const device = await prisma.device.update({
      where: { deviceId },
      data: {
        fcmToken: fcmToken.trim(),
        lastSeen: new Date(),
      },
    });

    logger.info("Devices", "Token updated", { deviceId });
    void assignZoneIfMissing(deviceId, clientIp, getTrustedProxyCity(req));
    res.json({
      deviceId: device.deviceId,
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

  const trimmedDeviceId = deviceId.trim();
  const clientIp = getClientIp(req);

  try {
    const device = await prisma.device.upsert({
      where: { deviceId: trimmedDeviceId },
      create: {
        deviceId: trimmedDeviceId,
        subscriptions: JSON.stringify(subscriptions),
        ...localReminders,
      },
      update: {
        subscriptions: JSON.stringify(subscriptions),
        lastSeen: new Date(),
        ...localReminders,
      },
    });

    logger.info("Devices", "Subscriptions updated", {
      deviceId: trimmedDeviceId,
      count: subscriptions.length,
      ...localReminders,
    });
    void assignZoneIfMissing(trimmedDeviceId, clientIp, getTrustedProxyCity(req));
    res.json({
      deviceId: device.deviceId,
      subscriptions,
      localRemindersEnabled: device.localRemindersEnabled,
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    const stack = err instanceof Error ? err.stack : undefined;
    logger.error("Devices", "Error updating subscriptions", { error: msg, stack, deviceId: trimmedDeviceId });

    if (msg.includes("no such column") || msg.includes("Unknown arg") || msg.includes("subscriptions")) {
      logger.error("Devices", "Possible Migrations pending", { error: msg });
    }
    res.status(500).json({ error: "Error updating subscriptions", details: msg });
  }
});

export default router;
