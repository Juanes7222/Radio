import { readFileSync } from "node:fs";
import { join } from "node:path";
import { runInNewContext } from "node:vm";
import { describe, expect, it, vi } from "vitest";

const scripts = join(__dirname, "../../../scripts");
const rule = readFileSync(join(scripts, "radio-backup.rules"), "utf8");

describe("backup service permissions", () => {
  it("only grants the backend account permission to start the backup service", () => {
    const addRule = vi.fn();
    const yes = Symbol("authorized");
    runInNewContext(rule, { polkit: { addRule, Result: { YES: yes } } });
    const authorize = addRule.mock.calls[0]?.[0];
    const action = (unit: string, verb: string, id = "org.freedesktop.systemd1.manage-units") => ({
      id,
      lookup: (name: string) => ({ unit, verb })[name as "unit" | "verb"],
    });
    const startBackup = action("radio-backup.service", "start");

    expect(authorize(startBackup, { user: "radio" })).toBe(yes);
    expect(authorize(startBackup, { user: "radio-deploy" })).toBeUndefined();
    expect(authorize(action("radio-backup.service", "restart"), { user: "radio" })).toBeUndefined();
    expect(authorize(action("radio-backend.service", "start"), { user: "radio" })).toBeUndefined();
    expect(authorize(action("radio-backup.service", "start", "org.freedesktop.systemd1.manage-unit-files"), { user: "radio" })).toBeUndefined();
  });

  it("keeps the API and backup process under different unprivileged identities", () => {
    const backend = readFileSync(join(scripts, "radio-backend.service"), "utf8");
    const backup = readFileSync(join(scripts, "radio-backup.service"), "utf8");

    expect(backend).toMatch(/^User=radio$/m);
    expect(backup).toMatch(/^User=radio-backup$/m);
    expect(backend).toMatch(/^NoNewPrivileges=true$/m);
    expect(backup).toMatch(/^NoNewPrivileges=true$/m);
  });
});
