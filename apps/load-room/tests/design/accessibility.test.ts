import { readFileSync } from "node:fs";
import { expect, it } from "vitest";

const read = (path: string) => readFileSync(new URL(`../../${path}`, import.meta.url), "utf8");

it("supports browser zoom, keyboard focus, and 44px minimum controls", () => {
  const html = read("index.html");
  const css = read("src/index.css");
  expect(html).toContain('lang="es-CO"');
  expect(html).not.toMatch(/user-scalable=no|maximum-scale/);
  expect(css).toMatch(/:focus-visible[^}]*outline-offset-2/);
  expect(css).toMatch(/input, select[^}]*min-h-11/);
  expect(css).toMatch(/\.action-primary, \.action-secondary[^}]*min-h-11/);
});

it("provides an alternative to hovering charts and leaves chart updates static", () => {
  const monitor = read("src/Monitor.tsx");
  expect(monitor).toContain("Datos por intervalo");
  expect(monitor).toContain("<caption");
  expect(monitor.match(/isAnimationActive=\{false\}/g)).toHaveLength(2);
  expect(read("src/App.tsx")).toContain("Pausar vista");
});

it("labels progress by completed instances and announces execution status", () => {
  const progress = read("src/RunProgress.tsx");
  expect(progress).toContain('htmlFor="run-instances-progress"');
  expect(progress).toContain('<progress id="run-instances-progress"');
  expect(progress).toContain('role="status"');
});
