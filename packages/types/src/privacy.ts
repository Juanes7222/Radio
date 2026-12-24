export const DATA_POLICY_VERSION = '2026-12-24';
export const DATA_POLICY_UPDATED_AT = '24 de diciembre de 2026';

export const PRIVACY_RETENTION = {
  submissionsDays: 180,
  diagnosticsDays: 30,
  inactiveInstallationDays: 180,
  legacyIpDays: 30,
} as const;

export interface SubmissionConsent {
  consent: true;
  policyVersion: typeof DATA_POLICY_VERSION;
  adult: true;
}

export interface SubmissionReceipt {
  deletionCode: string;
}

export const SUBMISSION_CONSENT: SubmissionConsent = {
  consent: true,
  policyVersion: DATA_POLICY_VERSION,
  adult: true,
};

export const DIAGNOSTIC_ERRORS = ['TypeError', 'RangeError', 'ReferenceError', 'SyntaxError', 'Error'] as const;
export type DiagnosticError = (typeof DIAGNOSTIC_ERRORS)[number];

export function isDiagnosticError(value: unknown): value is DiagnosticError {
  return DIAGNOSTIC_ERRORS.some((category) => category === value);
}
