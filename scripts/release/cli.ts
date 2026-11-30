/**
 * The release pipeline's commands; see README.md, "Releasing".
 *
 *   vite-node scripts/release/cli.ts pack            (npm run pack)
 *   vite-node scripts/release/cli.ts notes [x.y.z]   (preversion, and the release workflow)
 *   vite-node scripts/release/cli.ts sync-version    (npm version's "version" script)
 *
 * package.json's version is the one source of truth. `npm version x.y.z`
 * refuses without release notes, copies the version into the manifest,
 * commits and tags vx.y.z; pushing the tag makes .github/workflows/release.yml
 * build the package and publish it with those notes.
 */
import { execFileSync } from "node:child_process";
import { mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { findPluginFolder, manifestVersion, notesFor, packageFileName, withManifestVersion } from "./lib";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const PLUGIN = findPluginFolder(ROOT);
const MANIFEST = join(ROOT, PLUGIN, "manifest.json");
const OUT = join(ROOT, "dist");

function fail(message: string): never {
	console.error(`release: ${message}`);
	process.exit(1);
}

const packageVersion = (): string =>
	(JSON.parse(readFileSync(join(ROOT, "package.json"), "utf8")) as { version: string }).version;

const run = (cmd: string, args: string[]): void => {
	execFileSync(cmd, args, { cwd: ROOT, stdio: "inherit" });
};

/** Prints the version's notes, or fails: no release goes out without them. */
function notes(version = packageVersion()): void {
	const text = notesFor(readFileSync(join(ROOT, "CHANGELOG.md"), "utf8"), version);
	if (!text) {
		fail(`CHANGELOG.md has no "## ${version}" section with text; write the release notes first`);
	}
	console.log(text);
}

/** Run by `npm version` after it bumps package.json, so the release commit carries both. */
function syncVersion(): void {
	writeFileSync(MANIFEST, withManifestVersion(readFileSync(MANIFEST, "utf8"), packageVersion()));
	run("git", ["add", MANIFEST]);
}

/**
 * Builds, validates and packs dist/<Name>.streamDeckPlugin. `streamdeck pack`
 * leaves out logs/ and drops Nodejs.Debug, but rewrites the source manifest,
 * which is put back afterwards.
 */
function pack(): void {
	const version = packageVersion();
	const manifestText = readFileSync(MANIFEST, "utf8");
	const manifest = JSON.parse(manifestText) as { Name: string; UUID: string; Version: string };
	if (manifest.Version !== manifestVersion(version)) {
		fail(`manifest Version ${manifest.Version} does not match package.json ${version}; release with npm version`);
	}
	const tag = process.env.GITHUB_REF_TYPE === "tag" ? process.env.GITHUB_REF_NAME : undefined;
	if (tag && tag !== `v${version}`) {
		fail(`tag ${tag} does not match package.json version ${version}`);
	}

	run("npm", ["run", "build"]);
	run("npm", ["run", "profile"]);
	rmSync(OUT, { recursive: true, force: true });
	mkdirSync(OUT);
	try {
		run("npx", ["streamdeck", "pack", PLUGIN, "--output", OUT, "--no-update-check"]);
	} finally {
		writeFileSync(MANIFEST, manifestText);
	}
	const file = packageFileName(manifest.Name);
	renameSync(join(OUT, `${manifest.UUID}.streamDeckPlugin`), join(OUT, file));
	console.log(`release: dist/${file} (v${version})`);
}

const [command, arg] = process.argv.slice(2);
switch (command) {
	case "pack":
		pack();
		break;
	case "notes":
		notes(arg);
		break;
	case "sync-version":
		syncVersion();
		break;
	default:
		fail("usage: cli.ts pack | notes [x.y.z] | sync-version");
}
