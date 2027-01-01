import { readFileSync } from "node:fs";
import { join } from "node:path";
import Database from "better-sqlite3";
import { describe, expect, it } from "vitest";

const MIGRATION = join(
  process.cwd(),
  "prisma",
  "schema",
  "migrations",
  "20261119000000_add_app_telemetry",
  "migration.sql"
);

const RESOLUTION_MIGRATION = join(
  process.cwd(),
  "prisma",
  "schema",
  "migrations",
  "20261126230000_add_app_error_resolution",
  "migration.sql"
);

const REPORTS_MIGRATION = join(
  process.cwd(), "prisma", "schema", "migrations", "20270101000000_add_app_error_reports", "migration.sql"
);

/**
 * Applies the real migration to an in-memory database. The suite never opens
 * the development database, so it can prove the SQL and its constraints
 * without touching local data.
 */
function migratedDatabase(): Database.Database {
  const db = new Database(":memory:");
  db.exec(readFileSync(MIGRATION, "utf8"));
  return db;
}

function migratedDatabaseWithResolution(): Database.Database {
  const db = migratedDatabase();
  db.exec(readFileSync(RESOLUTION_MIGRATION, "utf8"));
  return db;
}

describe("telemetry migration", () => {
  it("creates the two tables", () => {
    const db = migratedDatabase();
    const tables = db
      .prepare("SELECT name FROM sqlite_master WHERE type = 'table' ORDER BY name")
      .all() as Array<{ name: string }>;

    expect(tables.map((table) => table.name)).toEqual(["app_errors", "device_activity"]);
    db.close();
  });

  it("stores one row per device and day", () => {
    const db = migratedDatabase();
    const insert = db.prepare(
      'INSERT INTO "device_activity" ("id", "device_id", "day") VALUES (?, ?, ?)'
    );

    insert.run("one", "device-a", "2026-11-19");

    expect(() => insert.run("two", "device-a", "2026-11-19")).toThrow(/UNIQUE/);
    expect(() => insert.run("three", "device-a", "2026-11-20")).not.toThrow();
    db.close();
  });

  it("groups an error by fingerprint", () => {
    const db = migratedDatabase();
    const insert = db.prepare(
      'INSERT INTO "app_errors" ("id", "fingerprint", "message") VALUES (?, ?, ?)'
    );

    insert.run("one", "abc", "boom");

    expect(() => insert.run("two", "abc", "boom")).toThrow(/UNIQUE/);
    db.close();
  });

  it("starts failures open and stores when they are resolved", () => {
    const db = migratedDatabaseWithResolution();
    db.prepare('INSERT INTO "app_errors" ("id", "fingerprint", "message") VALUES (?, ?, ?)').run(
      "one",
      "abc",
      "boom"
    );

    const open = db
      .prepare('SELECT "resolved_at" FROM "app_errors" WHERE "id" = ?')
      .get("one") as { resolved_at: string | null };
    expect(open.resolved_at).toBeNull();

    db.prepare('UPDATE "app_errors" SET "resolved_at" = ? WHERE "id" = ?').run(
      "2026-11-26 10:00:00",
      "one"
    );
    const resolved = db
      .prepare('SELECT "resolved_at" FROM "app_errors" WHERE "id" = ?')
      .get("one") as { resolved_at: string | null };
    expect(resolved.resolved_at).toBe("2026-11-26 10:00:00");
    db.close();
  });

  it("defaults the counters the service relies on", () => {
    const db = migratedDatabase();
    db.prepare('INSERT INTO "app_errors" ("id", "fingerprint", "message") VALUES (?, ?, ?)').run(
      "one",
      "abc",
      "boom"
    );

    const row = db
      .prepare('SELECT "occurrences", "first_seen_at", "last_seen_at" FROM "app_errors"')
      .get() as { occurrences: number; first_seen_at: string; last_seen_at: string };

    expect(row.occurrences).toBe(1);
    expect(row.first_seen_at).toBeTruthy();
    expect(row.last_seen_at).toBeTruthy();
    db.close();
  });

  it("adds unique receipts to existing failure groups and removes them with the group", () => {
    const db = migratedDatabaseWithResolution();
    db.prepare('INSERT INTO "app_errors" ("id", "fingerprint", "message") VALUES (?, ?, ?)').run("group", "key", "Error");
    db.exec(readFileSync(REPORTS_MIGRATION, "utf8"));
    const insert = db.prepare('INSERT INTO "app_error_reports" ("id", "app_error_id") VALUES (?, ?)');

    insert.run("report", "group");
    expect(() => insert.run("report", "group")).toThrow(/UNIQUE/);
    expect(() => insert.run("other", "missing")).toThrow(/FOREIGN KEY/);
    db.prepare('DELETE FROM "app_errors" WHERE "id" = ?').run("group");
    expect(db.prepare('SELECT "id" FROM "app_error_reports"').all()).toEqual([]);
    db.close();
  });
});
