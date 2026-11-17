import { chmodSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";

import { afterEach, describe, expect, test } from "vitest";

import { AppError, AppOffline, HerdrApp } from "../src/app";
import { FakeWindow, tempSocket } from "./sockets";

const cleanups: (() => Promise<void> | void)[] = [];
afterEach(async () => {
	delete process.env.HERDR_APP_PATH;
	for (const fn of cleanups.splice(0).reverse()) {
		await fn();
	}
});

async function windowWith(handle: (request: Record<string, unknown>) => unknown) {
	const sock = tempSocket("herdr-app.sock");
	const fake = await new FakeWindow(sock.path, handle).start();
	cleanups.push(sock.cleanup, () => fake.stop());
	const opened: string[] = [];
	const app = new HerdrApp({ home: dirname(sock.path), timeoutMs: 500, open: async (bundle) => void opened.push(bundle) });
	return { fake, app, opened, home: dirname(sock.path) };
}

describe("status", () => {
	test("reads the focused space, tab and terminal", async () => {
		const { app, fake } = await windowWith(() => ({ space: "sp1", tab: "tb1", focused_pane: "p1", agent: "t7", zoom: 1 }));
		await expect(app.status()).resolves.toEqual({ space: "sp1", tab: "tb1", terminal: "t7" });
		expect(fake.requests).toEqual([{ status: {} }]);
	});

	test("no window is AppOffline", async () => {
		const sock = tempSocket("herdr-app.sock");
		cleanups.push(sock.cleanup);
		const app = new HerdrApp({ home: dirname(sock.path), timeoutMs: 300 });
		await expect(app.status()).rejects.toBeInstanceOf(AppOffline);
	});
});

describe("run", () => {
	test("sends { do, args } and resolves on ok", async () => {
		const { app, fake } = await windowWith(() => ({ ok: true }));
		await expect(app.run("agent.focus", { terminal: "t7" })).resolves.toEqual({ ok: true });
		expect(fake.requests).toEqual([{ do: "agent.focus", args: { terminal: "t7" } }]);
	});

	test("a refusal is an AppError", async () => {
		const { app } = await windowWith(() => ({ error: "agent.focus: no terminal t9" }));
		await expect(app.run("agent.focus", { terminal: "t9" })).rejects.toBeInstanceOf(AppError);
	});

	test("falls back to the CLI when the socket no longer understands the request", async () => {
		const { app, home } = await windowWith(() => ({ error: "expected { do }, { ls }, { commands } or { status }" }));
		const cli = join(home, "herdr-app-cli");
		writeFileSync(cli, `#!/bin/sh\necho "$@" > "${home}/cli-args"\necho '{"ok":true,"via":"cli"}'\n`);
		chmodSync(cli, 0o755);
		process.env.HERDR_APP_PATH = cli;
		await expect(app.run("tab.new", { space: "sp1" })).resolves.toEqual({ ok: true, via: "cli" });
	});
});

describe("ensureOpen", () => {
	test("does nothing while the window answers", async () => {
		const { app, opened } = await windowWith(() => ({ agent: "t1" }));
		await app.ensureOpen();
		expect(opened).toEqual([]);
	});

	test("opens the app and waits for its socket", async () => {
		const sock = tempSocket("herdr-app.sock");
		cleanups.push(sock.cleanup);
		let fake: FakeWindow | undefined;
		const app = new HerdrApp({
			home: dirname(sock.path),
			timeoutMs: 300,
			open: async () => {
				setTimeout(async () => {
					fake = await new FakeWindow(sock.path, () => ({ agent: null })).start();
				}, 100);
			},
		});
		await app.ensureOpen();
		expect(fake).toBeDefined();
		await fake!.stop();
	});
});

describe("spaceColors", () => {
	test("reads the app's space.colors from shared.json", async () => {
		const { app, home } = await windowWith(() => ({}));
		writeFileSync(join(home, "shared.json"), JSON.stringify({ layout: "x", "space.colors": { sp1: "ansi6", sp2: 7 } }));
		await expect(app.spaceColors()).resolves.toEqual({ sp1: "ansi6" });
	});

	test("anything unreadable is no colours", async () => {
		const { app, home } = await windowWith(() => ({}));
		await expect(app.spaceColors()).resolves.toEqual({});
		writeFileSync(join(home, "shared.json"), "{not json");
		await expect(app.spaceColors()).resolves.toEqual({});
	});
});
