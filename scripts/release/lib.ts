/**
 * The pure parts of the release pipeline, kept apart from scripts/release/cli.ts
 * so they can be unit tested. Nothing here is specific to one plugin.
 */
import { readdirSync } from "node:fs";

/** The one `*.sdPlugin` folder in the repo; the rest of the pipeline derives everything from it. */
export function findPluginFolder(root: string): string {
	const folders = readdirSync(root).filter((name) => name.endsWith(".sdPlugin"));
	if (folders.length !== 1) {
		throw new Error(`expected one *.sdPlugin folder in ${root}, found ${folders.length}`);
	}
	return folders[0]!;
}

/** Stream Deck wants four numbers; package.json has three: 0.2.0 → 0.2.0.0. */
export function manifestVersion(packageVersion: string): string {
	if (!/^\d+\.\d+\.\d+$/.test(packageVersion)) {
		throw new Error(`package.json version ${packageVersion} is not x.y.z`);
	}
	return `${packageVersion}.0`;
}

/**
 * The manifest text with its plugin Version set, everything else (formatting,
 * the Nodejs block's own "Version") untouched, and a final newline.
 */
export function withManifestVersion(text: string, packageVersion: string): string {
	const pattern = /("Version":\s*")\d+(?:\.\d+){2,3}(")/;
	if (!pattern.test(text)) {
		throw new Error("manifest has no plugin Version");
	}
	const next = text.replace(pattern, `$1${manifestVersion(packageVersion)}$2`);
	return next.endsWith("\n") ? next : `${next}\n`;
}

/**
 * The release notes for a version: its `## x.y.z` section of CHANGELOG.md,
 * without the heading. Null when the section is missing or empty.
 */
export function notesFor(changelog: string, version: string): string | null {
	const lines = changelog.split("\n");
	const heading = new RegExp(`^## v?${version.replaceAll(".", "\\.")}(\\s|$)`);
	const start = lines.findIndex((line) => heading.test(line));
	if (start < 0) {
		return null;
	}
	const end = lines.findIndex((line, i) => i > start && line.startsWith("## "));
	const body = lines
		.slice(start + 1, end < 0 ? undefined : end)
		.join("\n")
		.trim();
	return body || null;
}

/**
 * The file name users download: the plugin's display name, letters and digits
 * only ("Coffee Timer" → CoffeeTimer.streamDeckPlugin). Stable across
 * versions, so a README can link releases/latest/download/<name>.
 */
export function packageFileName(pluginName: string): string {
	const base = pluginName.replace(/[^A-Za-z0-9]+/g, "");
	if (!base) {
		throw new Error(`plugin name "${pluginName}" has no letters or digits`);
	}
	return `${base}.streamDeckPlugin`;
}
