import { afterEach, describe, expect, it } from "vitest";
import { readMobileUpdatePolicy } from "../../src/modules/maintenance/maintenance.service";
import { hydrateFromRows, resetCache } from "../../src/modules/settings/settings.cache";
import { parseSettingInput } from "../../src/modules/settings/settings.validation";

afterEach(() => resetCache());

describe("mobile update settings", () => {
  it("requires no updates by default and applies changes without a restart", () => {
    const defaults = {
      androidReleased: 0, androidPrayer: 0, androidFeedback: 0, iosPrayer: "", iosFeedback: "",
    };
    expect(readMobileUpdatePolicy()).toEqual(defaults);
    hydrateFromRows([
      { key: "mobile.androidPrayer", value: "7", updatedAt: new Date(), updatedBy: null },
      { key: "mobile.iosFeedback", value: "1.2.0", updatedAt: new Date(), updatedBy: null },
    ]);
    expect(readMobileUpdatePolicy()).toEqual({ ...defaults, androidPrayer: 7, iosFeedback: "1.2.0" });
    hydrateFromRows([]);
    expect(readMobileUpdatePolicy()).toEqual(defaults);
  });

  it("rejects malformed releases and accepts the off values", () => {
    for (const code of [-1, 1.2, "1.2.3", "a", 2100000001, true]) {
      expect(parseSettingInput("mobile.androidPrayer", code).ok).toBe(false);
    }
    expect(parseSettingInput("mobile.androidReleased", 0).ok).toBe(true);
    expect(parseSettingInput("mobile.androidFeedback", 21).ok).toBe(true);
    expect(parseSettingInput("mobile.iosPrayer", "").ok).toBe(true);
    expect(parseSettingInput("mobile.iosFeedback", "1.2.0").ok).toBe(true);
    expect(parseSettingInput("mobile.iosFeedback", "1.2-beta").ok).toBe(false);
  });
});
