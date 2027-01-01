CREATE TABLE "app_error_reports" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "app_error_id" TEXT NOT NULL,
    "created_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "app_error_reports_app_error_id_fkey" FOREIGN KEY ("app_error_id") REFERENCES "app_errors" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE INDEX "app_error_reports_app_error_id_idx" ON "app_error_reports"("app_error_id");
CREATE INDEX "app_error_reports_created_at_idx" ON "app_error_reports"("created_at");
