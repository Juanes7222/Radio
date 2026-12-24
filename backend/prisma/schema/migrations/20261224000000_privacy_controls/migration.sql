ALTER TABLE "prayer_requests" ADD COLUMN "consent_version" TEXT;
ALTER TABLE "prayer_requests" ADD COLUMN "consent_at" DATETIME;
ALTER TABLE "prayer_requests" ADD COLUMN "sensitive_consent" BOOLEAN;
ALTER TABLE "prayer_requests" ADD COLUMN "deletion_code_hash" TEXT;
CREATE UNIQUE INDEX "prayer_requests_deletion_code_hash_key" ON "prayer_requests"("deletion_code_hash");

ALTER TABLE "feedback_messages" ADD COLUMN "consent_version" TEXT;
ALTER TABLE "feedback_messages" ADD COLUMN "consent_at" DATETIME;
ALTER TABLE "feedback_messages" ADD COLUMN "deletion_code_hash" TEXT;
CREATE UNIQUE INDEX "feedback_messages_deletion_code_hash_key" ON "feedback_messages"("deletion_code_hash");

ALTER TABLE "devices" ADD COLUMN "push_consent_at" DATETIME;
ALTER TABLE "devices" ADD COLUMN "push_consent_version" TEXT;
ALTER TABLE "devices" ADD COLUMN "diagnostics_consent_at" DATETIME;
ALTER TABLE "devices" ADD COLUMN "diagnostics_consent_version" TEXT;

UPDATE "push_notification_logs"
SET "filters" = json_remove("filters", '$.deviceIds')
WHERE json_valid("filters");
