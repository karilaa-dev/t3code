import * as NodeChildProcess from "node:child_process";
import * as NodeFS from "node:fs";
import * as NodeFSP from "node:fs/promises";
import * as NodePath from "node:path";
import * as NodeURL from "node:url";
import packageJson from "./package.json" with { type: "json" };

const directory = NodePath.dirname(NodeURL.fileURLToPath(import.meta.url));
const outputDirectory = NodePath.join(directory, "dist");
const artifactDirectory = NodePath.join(directory, "artifacts");
const artifactPath = NodePath.join(
  artifactDirectory,
  `t3-code-codex-micro-${packageJson.version}.zip`,
);

const build = NodeChildProcess.spawnSync(process.execPath, ["build.ts"], {
  cwd: directory,
  stdio: "inherit",
});
if (build.status !== 0) process.exit(build.status ?? 1);

await NodeFSP.mkdir(artifactDirectory, { recursive: true });
await NodeFSP.rm(artifactPath, { force: true });
const zip = NodeChildProcess.spawnSync("zip", ["-q", "-r", artifactPath, "."], {
  cwd: outputDirectory,
  stdio: "inherit",
});
if (zip.error || zip.status !== 0 || !NodeFS.existsSync(artifactPath)) {
  throw zip.error ?? new Error(`zip exited with ${String(zip.status)}`);
}
process.stdout.write(`Packed Chrome Web Store artifact at ${artifactPath}\n`);
