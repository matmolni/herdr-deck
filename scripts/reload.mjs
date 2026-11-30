/**
 * Reloads the running plugin so Stream Deck loads the new bundle, and
 * checks that it did.
 *
 * `streamdeck restart <uuid>` prints "✔ Restarted" but does nothing on Stream
 * Deck 8 (seen with 8.0.0.24357 on macOS): the old Node process keeps running.
 * Stopping the process works: Stream Deck logs "Process stopped (crashed)"
 * and starts it again within about 2 s. Success is a new process ID, not
 * anything a CLI prints.
 *
 *   npm run restart    (npm run reload builds first; npm run watch runs this on every rebuild)
 */
import { execFileSync } from "node:child_process";
import { readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const REPO = join(dirname(fileURLToPath(import.meta.url)), "..");
const folder = readdirSync(REPO).find((name) => name.endsWith(".sdPlugin"));
const { CodePath } = JSON.parse(readFileSync(join(REPO, folder, "manifest.json"), "utf8"));
const PATTERN = `${folder}/${CodePath}`;
const TIMEOUT_MS = 10_000;

/** Process IDs whose command line runs this plugin's bundle. */
function pids() {
	try {
		return execFileSync("pgrep", ["-f", PATTERN], { encoding: "utf8" }).split("\n").filter(Boolean);
	} catch {
		return []; // pgrep exits 1 when nothing matches
	}
}

const before = pids();
if (before.length === 0) {
	console.error(
		`reload: ${folder} is not running. Link it once (npm run link), then quit and reopen the Stream Deck app: ` +
			"a newly linked plugin only appears after the app restarts.",
	);
	process.exit(1);
}

for (const pid of before) {
	try {
		process.kill(Number(pid));
	} catch {
		// already gone
	}
}

const deadline = Date.now() + TIMEOUT_MS;
while (Date.now() < deadline) {
	const fresh = pids().filter((pid) => !before.includes(pid));
	if (fresh.length > 0) {
		console.log(`reload: ${folder} restarted (pid ${before.join(", ")} → ${fresh.join(", ")})`);
		process.exit(0);
	}
	await new Promise((resolve) => setTimeout(resolve, 250));
}
console.error(`reload: stopped pid ${before.join(", ")}, but Stream Deck did not start ${folder} again within 10 s`);
process.exit(1);
