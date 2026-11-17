/**
 * Whether the Herdr app is the one in front. The selected agent is only
 * highlighted while it is: once you work in another app, every key shows
 * just its status. Two short `lsappinfo` calls, about 10 ms a second.
 */
import { execFile } from "node:child_process";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);

const LSAPPINFO = "/usr/bin/lsappinfo";
const TIMEOUT_MS = 1000;

/** Herdr.app's bundle identifier; HERDR_APP_BUNDLE_ID overrides it. */
export function herdrBundleId(env: NodeJS.ProcessEnv = process.env): string {
	return env.HERDR_APP_BUNDLE_ID || "dev.herdr.app";
}

/**
 * true or false when it can tell, null when it cannot (not macOS, the check
 * turned off with HERDR_DECK_NO_FRONT=1, or lsappinfo failing). Callers treat
 * null as "in front", so a failed check never hides the selection.
 */
export async function herdrInFront(env: NodeJS.ProcessEnv = process.env): Promise<boolean | null> {
	if (process.platform !== "darwin" || env.HERDR_DECK_NO_FRONT === "1") {
		return null;
	}
	try {
		const { stdout: asn } = await execFileAsync(LSAPPINFO, ["front"], { timeout: TIMEOUT_MS });
		const { stdout } = await execFileAsync(LSAPPINFO, ["info", "-only", "bundleid", asn.trim()], { timeout: TIMEOUT_MS });
		const bundle = /bundleID="([^"]*)"/i.exec(stdout)?.[1];
		return bundle === undefined ? null : bundle === herdrBundleId(env);
	} catch {
		return null;
	}
}
