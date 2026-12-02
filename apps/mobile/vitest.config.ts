import { defineConfig } from "vitest/config";

// Date fixtures are anchored to the station day, so the test process keeps
// that zone; the device-zone behaviour has its own test with a deliberate TZ change.
process.env.TZ = "America/Bogota";

// Node environment: the suite covers workspace logic that has no React Native
// runtime, such as the now-playing SSE polyfill, which is plain JavaScript
// driving XMLHttpRequest.
export default defineConfig({
  test: {
    environment: "node",
    include: ["tests/**/*.test.ts"],
  },
});