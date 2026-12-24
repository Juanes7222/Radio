import { Router } from "express";
import { DATA_POLICY_VERSION } from "@radio/types";
import { prisma } from "../../infrastructure/database/prisma";
import { asyncHandler } from "../../shared/errors/async-handler";
import { requireInstallation } from "../devices/installationAuth";
import { hashDeletionCode } from "./submission-consent";

export const privacyRouter = Router();

privacyRouter.use((_req, res, next) => {
  res.setHeader("Cache-Control", "no-store");
  next();
});

privacyRouter.post("/delete-submission", asyncHandler(async (req, res) => {
  const { deletionCode } = (req.body ?? {}) as Record<string, unknown>;
  if (typeof deletionCode !== "string" || !/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(deletionCode)) {
    res.status(400).json({ error: "Revisa el código de eliminación." });
    return;
  }

  const deletionCodeHash = hashDeletionCode(deletionCode.toLowerCase());
  await prisma.$transaction([
    prisma.prayerRequest.deleteMany({ where: { deletionCodeHash } }),
    prisma.feedbackMessage.deleteMany({ where: { deletionCodeHash } }),
  ]);
  res.sendStatus(204);
}));

privacyRouter.put("/diagnostics", asyncHandler(async (req, res) => {
  const { deviceId, enabled, policyVersion, adult } = (req.body ?? {}) as Record<string, unknown>;
  if (!requireInstallation(req, res, deviceId)) return;
  if (typeof enabled !== "boolean" || (enabled && (adult !== true || policyVersion !== DATA_POLICY_VERSION))) {
    res.status(400).json({ error: "Selecciona una preferencia válida con el aviso vigente." });
    return;
  }

  const updated = await prisma.$transaction(async (tx) => {
    const result = await tx.device.updateMany({
      where: { deviceId },
      data: {
        diagnosticsConsentAt: enabled ? new Date() : null,
        diagnosticsConsentVersion: enabled ? DATA_POLICY_VERSION : null,
      },
    });
    if (!enabled) {
      await tx.deviceActivity.deleteMany({ where: { deviceId } });
      await tx.appError.updateMany({ where: { deviceId }, data: { deviceId: null } });
    }
    return result.count > 0;
  });
  res.sendStatus(!updated && enabled ? 404 : 204);
}));

privacyRouter.delete("/installation", asyncHandler(async (req, res) => {
  const { deviceId } = (req.body ?? {}) as Record<string, unknown>;
  if (!requireInstallation(req, res, deviceId)) return;

  await prisma.$transaction([
    prisma.prayerRequest.deleteMany({ where: { deviceId } }),
    prisma.deviceActivity.deleteMany({ where: { deviceId } }),
    prisma.appError.updateMany({ where: { deviceId }, data: { deviceId: null } }),
    prisma.$executeRaw`
      UPDATE app_notices AS notice
      SET audience_device_ids = (
        SELECT json_group_array(value)
        FROM json_each(notice.audience_device_ids)
        WHERE value <> ${deviceId}
      )
      WHERE notice.audience = 'devices' AND CASE
        WHEN json_valid(notice.audience_device_ids) THEN EXISTS (
          SELECT 1 FROM json_each(notice.audience_device_ids) WHERE value = ${deviceId}
        )
        ELSE 0 END
    `,
    prisma.device.deleteMany({ where: { deviceId } }),
  ]);
  res.sendStatus(204);
}));
