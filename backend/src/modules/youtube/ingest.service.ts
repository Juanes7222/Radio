import { config } from "../../config";
import { prisma } from "../../infrastructure/database/prisma";
import { logger } from "../../shared/logger/logger";

export interface IngestVideoInput {
  videoId: string;
  channelId: string;
  title: string;
  publishedAt: Date | null;
}

function isDuplicate(err: unknown): boolean {
  return (
    typeof err === "object" &&
    err !== null &&
    "code" in err &&
    (err as { code?: unknown }).code === "P2002"
  );
}

/**
 * Enqueues a verified upload only while its channel remains registered.
 */
export async function ingestVideo(input: IngestVideoInput): Promise<boolean> {
  try {
    const created = await prisma.$transaction(async (tx) => {
      const channel = await tx.youTubeChannel.updateMany({
        where: { channelId: input.channelId },
        data: { lastNotifiedAt: new Date() },
      });
      if (!channel.count) return false;

      await tx.youTubeVideo.create({ data: {
        ...input,
        status: "RECEIVED",
        attempts: 0,
      } });
      await tx.processingJob.create({ data: {
        videoId: input.videoId,
        status: "PENDING",
        deadlineAt: new Date(Date.now() + config.processing.jobDeadlineHours * 60 * 60 * 1000),
      } });
      return true;
    });
    if (created) logger.info("YoutubeIngest", "Job created", { videoId: input.videoId, channelId: input.channelId });
    return created;
  } catch (err) {
    if (isDuplicate(err)) return false;
    throw err;
  }
}
