import { describe, expect, it } from "vitest";
import type { DiagnosticReport } from "@radio/types";
import { describeErrorReport, parseConsentedErrorReport } from "../../src/modules/telemetry/telemetry.utils";

const report: DiagnosticReport = {
  id: "a1b2c3d4e5f6a7b8c9d0e1f2",
  category: "TypeError",
  platform: "android",
  appVersion: "1.0.0",
  buildVersion: "42",
  updateId: null,
  frames: [{ line: 1, column: 123 }],
};

describe("voluntary app failure reports", () => {
  it("requires consent and confirmation of age for each report", () => {
    expect(parseConsentedErrorReport({ report, consent: true })).toBeNull();
    expect(parseConsentedErrorReport({ report, consent: false, adult: true })).toBeNull();
    expect(parseConsentedErrorReport({ report, consent: true, adult: true })).toEqual(report);
  });

  it("discards extra request fields and rejects text in technical positions", () => {
    const submitted = { ...report, message: "private", frames: [{ ...report.frames[0], path: "/private" }] };
    expect(parseConsentedErrorReport({ report: submitted, consent: true, adult: true })).toEqual(report);
    expect(parseConsentedErrorReport({
      report: { ...report, frames: [{ line: 1, column: "private" }] }, consent: true, adult: true,
    })).toBeNull();
    expect(parseConsentedErrorReport({
      report: { ...report, frames: Array(6).fill({ line: 1, column: 2 }) }, consent: true, adult: true,
    })).toBeNull();
  });

  it("groups the same failure across receipts and separates positions or builds", () => {
    const original = describeErrorReport(report);
    expect(describeErrorReport({ ...report, id: "other" })).toEqual(original);
    expect(describeErrorReport({ ...report, buildVersion: "43" }).fingerprint).not.toBe(original.fingerprint);
    expect(describeErrorReport({ ...report, frames: [{ line: 1, column: 124 }] }).fingerprint).not.toBe(original.fingerprint);
    expect(original.stack).toContain("línea 1, columna 123");
  });
});
