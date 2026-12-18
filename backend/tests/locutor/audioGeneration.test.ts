import { beforeEach, describe, expect, it, vi } from "vitest";
import { timePhraseSentence } from "../../src/modules/locutor/timePhrase.service";

const mocks = vi.hoisted(() => ({
  find: vi.fn(), create: vi.fn(), synthesize: vi.fn(), upload: vi.fn(),
  preferred: vi.fn(), settings: vi.fn(), stat: vi.fn(),
}));

vi.mock("fs/promises", () => ({ stat: mocks.stat }));
vi.mock("../../src/config", () => ({ config: { locutor: { bridgeDir: "/bridge", mediaDir: "/media" } } }));
vi.mock("../../src/infrastructure/database/prisma", () => ({
  prisma: { generatedAudio: { findFirst: mocks.find, create: mocks.create } },
}));
vi.mock("../../src/modules/settings/settings.cache", () => ({
  getTextSetting: mocks.settings, getNumberSetting: () => 0.5,
}));
vi.mock("../../src/modules/locutor/template.service", () => ({
  getTemplateForHour: () => ({ id: "clock", voice: "ef_dora", speed: 1 }),
}));
vi.mock("../../src/modules/locutor/tts.service", () => ({
  preferredProviderId: mocks.preferred, synthesize: mocks.synthesize,
}));
vi.mock("../../src/modules/azuracast/playback.service", () => ({ uploadAudioToAzuraCast: mocks.upload }));

import { generateOrReuseAudio } from "../../src/modules/locutor/audioGeneration.service";

describe("automatic clock audio bank", () => {
  const request = {
    hour: 15, minutes: 2, group: "afternoon", localOnly: true, text: timePhraseSentence(15, 2),
  } as const;

  beforeEach(() => {
    vi.resetAllMocks();
    mocks.settings.mockReturnValue("auto");
    mocks.preferred.mockReturnValue("elevenlabs");
    mocks.synthesize.mockResolvedValue({
      provider: "elevenlabs", voice: "elevenlabs:sarah", durationMs: 3400, fileSizeBytes: 7000,
    });
    mocks.create.mockResolvedValue({ id: "audio" });
  });

  it("separates minutes and voice settings and keeps automatic files outside the AutoDJ library", async () => {
    await generateOrReuseAudio(request);
    await generateOrReuseAudio({ ...request, minutes: 3, text: timePhraseSentence(15, 3) });
    mocks.settings.mockImplementation((key: string) => key === "voice.defaultVoiceId" ? "changed" : "auto");
    await generateOrReuseAudio(request);
    const keys = mocks.find.mock.calls.map(([query]) => query.where.filename.startsWith);
    expect(new Set(keys).size).toBe(3);
    expect(mocks.upload).not.toHaveBeenCalled();
    expect(mocks.synthesize).toHaveBeenCalledWith(expect.objectContaining({
      outputPath: expect.stringMatching(/bridge[\\/]cache[\\/]hora_/),
    }));
  });

  it("rejects a stale phrase before searching the bank or spending credits", async () => {
    await expect(generateOrReuseAudio({ ...request, minutes: 3 })).rejects.toThrow(/minutos/);
    expect(mocks.find).not.toHaveBeenCalled();
    expect(mocks.synthesize).not.toHaveBeenCalled();
  });

  it("reuses a verified ElevenLabs file while its keys are resting in automatic mode", async () => {
    mocks.preferred.mockReturnValue("kokoro");
    mocks.stat.mockResolvedValue({ size: 7000 });
    mocks.find.mockResolvedValue({
      id: "cached", filepath: "/bridge/cache/test.mp3", textRendered: request.text,
      fileSizeBytes: 7000, durationMs: 3400, provider: "elevenlabs",
    });
    expect(await generateOrReuseAudio(request)).toMatchObject({ wasReused: true, provider: "elevenlabs" });
    expect(mocks.find).toHaveBeenCalledWith(expect.objectContaining({
      where: expect.objectContaining({ provider: "elevenlabs", textRendered: request.text }),
    }));
    expect(mocks.synthesize).not.toHaveBeenCalled();
  });
});
