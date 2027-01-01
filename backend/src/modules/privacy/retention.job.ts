import cron from "node-cron";
import { DIAGNOSTIC_ERRORS, PRIVACY_RETENTION } from "@radio/types";
import { prisma } from "../../infrastructure/database/prisma";
import { logger } from "../../shared/logger/logger";

const DAY_MS = 86_400_000;

export async function purgeExpiredPersonalData(now = new Date()): Promise<void> {
  const before = (days: number) => new Date(now.getTime() - days * DAY_MS);
  const submissions = before(PRIVACY_RETENTION.submissionsDays);
  const diagnostics = before(PRIVACY_RETENTION.diagnosticsDays);
  const lastIp = before(PRIVACY_RETENTION.legacyIpDays);

  await prisma.$transaction([
    prisma.prayerRequest.deleteMany({ where: { createdAt: { lt: submissions } } }),
    prisma.feedbackMessage.deleteMany({ where: { createdAt: { lt: submissions } } }),
    prisma.deviceActivity.deleteMany({ where: { createdAt: { lt: diagnostics } } }),
    prisma.appError.deleteMany({
      where: { OR: [
        { lastSeenAt: { lt: diagnostics } },
        { stack: { not: null }, reports: { none: {} } },
        { message: { notIn: [...DIAGNOSTIC_ERRORS] } },
      ] },
    }),
    prisma.appErrorReport.deleteMany({ where: { createdAt: { lt: diagnostics } } }),
    prisma.device.updateMany({
      where: { lastIp: { not: null }, OR: [{ lastIpAt: null }, { lastIpAt: { lt: lastIp } }] },
      data: { lastIp: null, lastIpAt: null },
    }),
    prisma.device.deleteMany({
      where: {
        lastSeen: { lt: before(PRIVACY_RETENTION.inactiveInstallationDays) },
        prayerRequests: { none: {} },
      },
    }),
  ]);
}

export function registerPrivacyRetentionJob(): void {
  const run = () => purgeExpiredPersonalData().catch(() => {
    logger.error("PrivacyRetention", "Could not purge expired data");
  });
  cron.schedule("15 4 * * *", run, { noOverlap: true });
}
