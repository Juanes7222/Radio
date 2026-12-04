PRAGMA secure_delete = ON;

UPDATE "devices"
SET "last_ip" = NULL, "last_ip_at" = NULL
WHERE "last_ip" IS NOT NULL OR "last_ip_at" IS NOT NULL;
