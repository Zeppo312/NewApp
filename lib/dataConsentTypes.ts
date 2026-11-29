export type DataConsentScope = "health" | "ai";
export type DataConsentDecision = "granted" | "declined" | "revoked";
export const DATA_CONSENT_VERSION = "2026-10-01.1";
export type DataConsentRecord = {
  decision: DataConsentDecision;
  documentVersion: string;
  decidedAt: string;
};
export type DataConsentSnapshot = {
  enabled: boolean;
  userId: string;
  revision: number;
  documentVersion: string;
  health: DataConsentRecord | null;
  ai: DataConsentRecord | null;
  healthAllowed: boolean;
  aiAllowed: boolean;
};
/** The account's own decision, independent of permission to use shared data. */
export function hasPersonalDataConsent(snapshot: DataConsentSnapshot | null, scope: DataConsentScope): boolean {
  if (!snapshot || snapshot.documentVersion !== DATA_CONSENT_VERSION) return false;
  return snapshot[scope]?.decision === "granted" && snapshot[scope]?.documentVersion === DATA_CONSENT_VERSION;
}
/** Personal consent exists, but the server still denies shared processing. */
export function isDataConsentBlockedByFamily(snapshot: DataConsentSnapshot | null, scope: DataConsentScope): boolean {
  return !!snapshot?.enabled && hasPersonalDataConsent(snapshot, 'health') && hasPersonalDataConsent(snapshot, scope)
    && (snapshot.healthAllowed === false || (scope === 'ai' && snapshot.aiAllowed === false));
}
export function hasDataConsent(snapshot: DataConsentSnapshot | null, scope: DataConsentScope): boolean {
  return !!snapshot && hasPersonalDataConsent(snapshot, 'health') && snapshot.healthAllowed
    && (scope === 'health' || (hasPersonalDataConsent(snapshot, 'ai') && snapshot.aiAllowed));
}
