import fs from "node:fs";
import path from "node:path";
import ffmpeg from "fluent-ffmpeg";

export class VideoConversionError extends Error {}

function run(command: ffmpeg.FfmpegCommand): Promise<void> {
  return new Promise((resolve, reject) => {
    command.on("end", () => resolve()).on("error", reject).run();
  });
}

function probeVideo(filename: string): Promise<ffmpeg.FfprobeData> {
  return new Promise((resolve, reject) => {
    ffmpeg.ffprobe(filename, (error: unknown, metadata) => {
      if (error) reject(error);
      else resolve(metadata);
    });
  });
}

interface OptimizedVideo {
  size: number;
  width: number;
  height: number;
  durationMs: number | null;
  hasPoster: boolean;
}

export async function optimizeVideo(
  inputBuffer: Buffer,
  publicDir: string,
  baseName: string,
): Promise<OptimizedVideo> {
  const scratch = fs.mkdtempSync(path.join(path.dirname(publicDir), ".notice-video-"));
  const input = path.join(scratch, "input");
  const output = path.join(scratch, "video.mp4");
  const poster = path.join(scratch, "poster.webp");

  try {
    fs.writeFileSync(input, inputBuffer);
    await run(ffmpeg(input, { timeout: 180 })
      .inputOptions(["-protocol_whitelist file", "-format_whitelist mov,matroska,webm,ogg,avi"])
      .outputOptions([
        "-map 0:V:0",
        "-map 0:a:0?",
        "-map_metadata -1",
        "-map_chapters -1",
        "-c:v libx264",
        "-crf 28",
        "-preset fast",
        "-vf scale=1280:720:force_original_aspect_ratio=decrease:force_divisible_by=2",
        "-c:a aac",
        "-movflags +faststart",
        "-maxrate 1500k",
        "-bufsize 3000k",
        "-pix_fmt yuv420p",
      ])
      .format("mp4")
      .output(output))
      .catch(() => { throw new VideoConversionError("No se pudo convertir el archivo a un video MP4 válido"); });

    const metadata = await probeVideo(output)
      .catch(() => { throw new VideoConversionError("No se pudo verificar el video convertido"); });
    const video = metadata.streams.find((stream) => stream.codec_type === "video" && stream.codec_name === "h264");
    if (!video?.width || !video.height) throw new VideoConversionError("El archivo no contiene un video válido");

    const size = fs.statSync(output).size;
    const seconds = metadata.format.duration;
    const durationMs = typeof seconds === "number" && Number.isFinite(seconds) ? Math.round(seconds * 1000) : null;

    const hasPoster = await run(ffmpeg(output, { timeout: 15 })
      .outputOptions(["-frames:v 1", "-vf scale=640:-2"])
      .output(poster))
      .then(() => true, () => false);

    fs.renameSync(output, path.join(publicDir, baseName + ".mp4"));
    if (hasPoster) fs.renameSync(poster, path.join(publicDir, baseName + "_poster.webp"));
    return { size, width: video.width, height: video.height, durationMs, hasPoster };
  } finally {
    for (const filename of [input, output, poster]) fs.rmSync(filename, { force: true });
    fs.rmdirSync(scratch);
  }
}
