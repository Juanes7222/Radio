import { describe, expect, it } from "vitest";
import { DATA_POLICY_VERSION, SUBMISSION_CONSENT } from "@radio/types";
import { validateFeedbackSubmission } from "../../src/modules/feedback/feedback.validation";
import { hashDeletionCode, issueSubmissionReceipt } from "../../src/modules/privacy/submission-consent";

describe("public submission consent", () => {
  const feedback = { categoria: "CONSULTA", mensaje: "Este mensaje es de prueba." };

  it.each([
    { ...SUBMISSION_CONSENT, adult: false },
    { ...SUBMISSION_CONSENT, consent: false },
    { ...SUBMISSION_CONSENT, policyVersion: "older" },
    { consent: true },
  ])("requires the current notice and a declaration of adulthood: %j", (consent) => {
    expect(validateFeedbackSubmission({ ...feedback, ...consent }).ok).toBe(false);
  });

  it("accepts a submission with the current notice and leaves contact details optional", () => {
    expect(validateFeedbackSubmission({ ...feedback, ...SUBMISSION_CONSENT })).toEqual({
      ok: true,
      data: { ...feedback, nombre: null, contacto: null },
    });
  });

  it("issues a separate deletion code and stores only its hash with the evidence", () => {
    const first = issueSubmissionReceipt();
    const second = issueSubmissionReceipt();
    expect(first.deletionCode).not.toBe(second.deletionCode);
    expect(first.evidence).toEqual({
      consentAt: expect.any(Date),
      consentVersion: DATA_POLICY_VERSION,
      deletionCodeHash: hashDeletionCode(first.deletionCode),
    });
    expect(first.evidence.deletionCodeHash).not.toBe(first.deletionCode);
  });
});
