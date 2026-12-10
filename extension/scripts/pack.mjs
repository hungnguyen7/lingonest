// Builds dist/lingonest-extension-<version>.zip (and lingonest-extension.zip) from the
// tracked files of extension/, plus dist/firefox/ (the same files with the Firefox manifest,
// signed into an .xpi by the release workflow) and dist/updates.json.
// Usage: npm run pack [-- --tag v1.2.3]
import { execFileSync } from "node:child_process";
import { copyFileSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { checkTag, firefoxManifest, releaseFiles, updatesJson, zipNames } from "./pack-lib.mjs";

const extDir = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const distDir = resolve(extDir, "..", "dist");
const manifest = JSON.parse(readFileSync(join(extDir, "manifest.json"), "utf8"));
const { version } = manifest;

const tagArg = process.argv.indexOf("--tag");
if (tagArg > 0) {
  const problem = checkTag(process.argv[tagArg + 1], version);
  if (problem) { console.error(problem); process.exit(1); }
}

const tracked = execFileSync("git", ["ls-files"], { cwd: extDir, encoding: "utf8" }).split("\n").filter(Boolean);
const files = releaseFiles(tracked);
const [versioned, latest] = zipNames(version);
mkdirSync(distDir, { recursive: true });
rmSync(join(distDir, versioned), { force: true });
// -X: no extra file attributes, so the zip only depends on the file contents and names.
execFileSync("zip", ["-q", "-X", join(distDir, versioned), ...files], { cwd: extDir, stdio: "inherit" });
copyFileSync(join(distDir, versioned), join(distDir, latest));
console.log(`${files.length} files → dist/${versioned} (and dist/${latest})`);

const ffDir = join(distDir, "firefox");
rmSync(ffDir, { recursive: true, force: true });
for (const f of files) {
  mkdirSync(dirname(join(ffDir, f)), { recursive: true });
  copyFileSync(join(extDir, f), join(ffDir, f));
}
writeFileSync(join(ffDir, "manifest.json"), JSON.stringify(firefoxManifest(manifest), null, 2) + "\n");
writeFileSync(join(distDir, "updates.json"), updatesJson(version));
console.log(`Firefox package → dist/firefox/ (and dist/updates.json)`);
