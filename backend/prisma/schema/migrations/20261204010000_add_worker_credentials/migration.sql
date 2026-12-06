CREATE TABLE "WorkerCredential" (
    "workerId" TEXT NOT NULL PRIMARY KEY,
    "secretHash" TEXT,
    "previousHash" TEXT,
    "previousExpiresAt" DATETIME,
    "confirmedAt" DATETIME,
    "revokedAt" DATETIME,
    "imported" BOOLEAN NOT NULL DEFAULT false,
    "revision" INTEGER NOT NULL DEFAULT 1,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL
);

CREATE TABLE "WorkerCredentialEvent" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "workerId" TEXT NOT NULL,
    "action" TEXT NOT NULL,
    "actor" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "WorkerCredentialEvent_workerId_fkey" FOREIGN KEY ("workerId") REFERENCES "WorkerCredential" ("workerId") ON DELETE RESTRICT ON UPDATE CASCADE
);

CREATE INDEX "WorkerCredentialEvent_createdAt_idx" ON "WorkerCredentialEvent"("createdAt");
