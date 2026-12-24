import { createHash, randomUUID } from "node:crypto";
import { DATA_POLICY_VERSION } from "@radio/types";

export function hasSubmissionConsent(body: Record<string, unknown>): boolean {
  return body.consent === true && body.adult === true && body.policyVersion === DATA_POLICY_VERSION;
}

export function hashDeletionCode(code: string): string {
  return createHash("sha256").update(code).digest("hex");
}

export function issueSubmissionReceipt() {
  const deletionCode = randomUUID();
  return {
    deletionCode,
    evidence: {
      consentVersion: DATA_POLICY_VERSION,
      consentAt: new Date(),
      deletionCodeHash: hashDeletionCode(deletionCode),
    },
  };
}
