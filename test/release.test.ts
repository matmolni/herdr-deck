import { mkdirSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, test } from "vitest";

import {
	findPluginFolder,
	manifestVersion,
	notesFor,
	packageFileName,
	withManifestVersion,
} from "../scripts/release/lib";

const CHANGELOG = `# Changelog

Intro text.

## 0.2.0

- New: a thing people asked for.

## 0.1.0

The first release.
`;

describe("notesFor", () => {
	test("returns the version's section without its heading", () => {
		expect(notesFor(CHANGELOG, "0.2.0")).toBe("- New: a thing people asked for.");
		expect(notesFor(CHANGELOG, "0.1.0")).toBe("The first release.");
	});

	test("refuses a missing or empty section, so no release goes out without notes", () => {
		expect(notesFor(CHANGELOG, "0.3.0")).toBeNull();
		expect(notesFor("## 0.3.0\n\n## 0.2.0\n- x", "0.3.0")).toBeNull();
	});

	test("does not take 0.1.0 for 0.1.01 or the like", () => {
		expect(notesFor("## 0.1.01\n- x", "0.1.0")).toBeNull();
	});
});

describe("withManifestVersion", () => {
	const manifest = '{\n\t"Name": "X",\n\t"Version": "0.1.0.0",\n\t"Nodejs": {\n\t\t"Version": "24"\n\t}\n}';

	test("sets the plugin Version as four numbers and leaves the Node version alone", () => {
		const next = withManifestVersion(manifest, "1.4.2");
		expect(next).toContain('"Version": "1.4.2.0"');
		expect(next).toContain('"Version": "24"');
		expect(next.endsWith("}\n")).toBe(true);
	});

	test("rejects a version npm would not write", () => {
		expect(() => manifestVersion("1.4")).toThrow();
	});
});

test("the download is named after the plugin, the same for every version", () => {
	expect(packageFileName("Coffee Timer")).toBe("CoffeeTimer.streamDeckPlugin");
	expect(packageFileName("CalendarDeck")).toBe("CalendarDeck.streamDeckPlugin");
});

test("the pipeline finds the one plugin folder, and refuses when it is ambiguous", () => {
	const root = mkdtempSync(join(tmpdir(), "release-"));
	mkdirSync(join(root, "com.example.one.sdPlugin"));
	expect(findPluginFolder(root)).toBe("com.example.one.sdPlugin");
	mkdirSync(join(root, "com.example.two.sdPlugin"));
	expect(() => findPluginFolder(root)).toThrow();
});
