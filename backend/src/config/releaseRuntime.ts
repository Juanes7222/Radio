import { existsSync } from "node:fs";
import path from "node:path";
import { config } from "dotenv";

const releaseEnvironment = path.resolve(__dirname, "../../.radio-release.env");

if (existsSync(releaseEnvironment)) {
  const result = config({ path: releaseEnvironment, override: true });
  if (result.error) throw result.error;
}
