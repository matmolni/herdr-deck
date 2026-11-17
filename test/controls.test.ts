import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { afterAll, describe, expect, test } from "vitest";

import { AppOffline } from "../src/app";
import { type ControlBridge, controlFace, failure, newTabDir, pressControl } from "../src/controls";
import { HcError } from "../src/hc";
import { resolveTarget, type Target } from "../src/state";
import { session } from "./fixtures";

const dir = mkdtempSync(join(tmpdir(), "hd-controls-"));
afterAll(() => rmSync(dir, { recursive: true, force: true }));

type Call = [string, ...unknown[]];

function fakeBridge(fail?: unknown): { bridge: ControlBridge; calls: Call[] } {
	const calls: Call[] = [];
	const record =
		(method: string) =>
			async (...args: unknown[]) => {
				calls.push([method, ...args]);
				if (fail) {
					throw fail;
				}
			};
	return { bridge: { createTab: record("createTab"), send: record("send"), sendKeys: record("sendKeys") }, calls };
}

function target(address = ""): Extract<Target, { ok: true }> {
	const resolved = resolveTarget(session(), address ? { target: address } : {});
	if (!resolved.ok) {
		throw new Error("no target");
	}
	return resolved;
}

describe("pressControl", () => {
	test("Slash Command sends the command to the target", async () => {
		const { bridge, calls } = fakeBridge();
		expect(await pressControl("command", { command: " /review " }, target(), bridge)).toEqual({ text: "SENT", ok: true });
		expect(calls).toEqual([["send", "t1", "/review"]]);
	});

	test("nothing is typed into a blocked agent", async () => {
		const { bridge, calls } = fakeBridge();
		expect(await pressControl("text", { text: "yes" }, target("t2"), bridge)).toEqual({ text: "BLOCKED", ok: false });
		expect(calls).toEqual([]);
	});

	test("Send Keys reaches a blocked agent, esc by default", async () => {
		const { bridge, calls } = fakeBridge();
		await pressControl("keys", {}, target("t2"), bridge);
		expect(calls).toEqual([["sendKeys", "t2", ["esc"]]]);
	});

	test("a bad key name sends nothing", async () => {
		const { bridge, calls } = fakeBridge();
		expect(await pressControl("keys", { keys: "hyper+x" }, target(), bridge)).toEqual({ text: "BAD KEY", ok: false });
		expect(calls).toEqual([]);
	});

	test("Cycle sends the command with the value it was given", async () => {
		const { bridge, calls } = fakeBridge();
		await pressControl("cycle", { command: "/model", values: "opus" }, target(), bridge, "opus");
		expect(calls).toEqual([["send", "t1", "/model opus"]]);
	});

	test("an unset key sends nothing", async () => {
		const { bridge, calls } = fakeBridge();
		expect(await pressControl("command", {}, target(), bridge)).toEqual({ text: "NOT SET", ok: false });
		expect(calls).toEqual([]);
	});

	test("New Tab checks a chosen folder exists, else opens in the target's folder", async () => {
		const { bridge, calls } = fakeBridge();
		expect(await pressControl("newtab", { cwd: join(dir, "missing") }, target(), bridge)).toEqual({ text: "NO SUCH DIR", ok: false });
		expect(await pressControl("newtab", { cwd: dir }, target(), bridge)).toEqual({ text: "OPENED", ok: true });
		expect(await pressControl("newtab", {}, target(), bridge)).toEqual({ text: "OPENED", ok: true });
		expect(calls).toEqual([
			["createTab", "shop", dir],
			["createTab", "shop", "/nonexistent/cms"],
		]);
	});

	test("refusals map to words the key can show", async () => {
		for (const [err, word] of [
			[new HcError("blocked", ""), "BLOCKED"],
			[new HcError("finished", ""), "GONE"],
			[new HcError("not_found", ""), "GONE"],
			[new HcError("unavailable", ""), "NOT READY"],
			[new HcError("invalid_params", ""), "BAD KEY"],
			[new AppOffline(""), "HERDR CLOSED"],
			[new Error("socket"), "FAILED"],
		] as const) {
			const { bridge } = fakeBridge(err);
			expect(await pressControl("command", { command: "/x" }, target(), bridge)).toEqual({ text: word, ok: false });
			expect(failure(err).text).toBe(word);
		}
	});
});

describe("controlFace", () => {
	test("shows where a press goes", () => {
		expect(controlFace("command", { command: "/review" }, target(), 0)).toMatchObject({ value: "/review", footer: "> cms", dim: false });
		expect(controlFace("command", { command: "/review" }, target("t3"), 0)).toMatchObject({ footer: "# cart" });
	});

	test("unset, bad and unready keys say so", () => {
		expect(controlFace("text", {}, target(), 0)).toMatchObject({ footer: "NOT SET", dim: true });
		expect(controlFace("keys", { keys: "hyper+x" }, target(), 0)).toMatchObject({ flash: { text: "BAD KEY" } });
		expect(controlFace("command", { command: "/x" }, undefined, 0, "OFFLINE")).toMatchObject({ footer: "OFFLINE", dim: true });
	});

	test("Cycle shows the value the next press sends", () => {
		expect(controlFace("cycle", { command: "/model", values: "opus, sonnet" }, target(), 3)).toMatchObject({ caption: "/model", value: "sonnet" });
	});

	test("New Tab shows the folder it opens in", () => {
		expect(controlFace("newtab", {}, target(), 0)).toMatchObject({ footer: "cms" });
		expect(newTabDir({ cwd: "~/x" }, undefined)).toMatch(/\/x$/);
	});
});
