import { describe, expect, test } from "vitest";

import { buildSnapshot, cleanTitle, spaceColor } from "../src/model";
import { layout, session, terminal, terminals } from "./fixtures";

describe("buildSnapshot", () => {
	test("lists agents in Herdr's order and leaves plain shells out", () => {
		const snap = session();
		expect(snap.agents.map((a) => a.address)).toEqual(["t1", "t2", "t3", "t5"]);
		expect(snap.terms.map((t) => t.address)).toEqual(["t1", "t2", "t3", "t4", "t5"]);
		expect(snap.spaces.map((space) => space.name)).toEqual(["Shop", "Blog"]);
	});

	test("names agents after their tab and keeps space, status and seen turn", () => {
		const ios = session().agents[1];
		expect(ios).toMatchObject({
			name: "ios",
			spaceName: "Shop",
			where: "Shop / ios",
			status: "blocked",
			kind: "permission",
			turn: 1,
			seen: 1,
		});
	});

	test("orders by the layout, not by address", () => {
		const doc = layout();
		doc.spaces!.reverse();
		const snap = buildSnapshot(terminals(), doc, null);
		expect(snap.agents.map((a) => a.address)).toEqual(["t5", "t1", "t2", "t3"]);
		expect(snap.focus).toBeNull();
	});

	test("numbers several agents sharing one tab", () => {
		const doc = layout();
		doc.spaces![0].tabs![0].root = { children: [{ content: { terminal: "t1" } }, { content: { terminal: "t9" } }] } as never;
		const extra = terminal("t9", "shop", "cms");
		const snap = buildSnapshot([...terminals(), extra], doc, null);
		expect(snap.agents.slice(0, 2).map((a) => a.name)).toEqual(["cms 1", "cms 2"]);
	});

	test("counts working sub-agents under their parent, and only those", () => {
		const kids = [
			{ ...terminal("t20", "shop", "x", { status: { state: "working" }, parent: "t3" }), labels: {} },
			{ ...terminal("t21", "shop", "x", { status: { state: "idle" }, parent: "t3" }), labels: {} },
			{ ...terminal("t22", "shop", "x", { status: { state: "working" }, parent: "t3", state: "finished" }), labels: {} },
		];
		const snap = buildSnapshot([...terminals(), ...kids], layout(), null);
		expect(snap.agents.find((a) => a.address === "t3")?.subagents).toBe(1);
		expect(snap.terms.map((t) => t.address)).not.toContain("t20");
	});

	test("falls back to the where label for a tab the layout does not know yet", () => {
		const fresh = terminal("t30", "new", "late", { labels: { "herdr.space": "new", "herdr.tab": "late", where: "Fresh / late" } });
		const snap = buildSnapshot([fresh], layout(), null);
		expect(snap.agents[0]).toMatchObject({ spaceName: "Fresh", tabName: "late", spaceId: "new" });
		expect(snap.spaces.at(-1)).toMatchObject({ id: "new", name: "Fresh" });
	});

	test("prefers the foreground program's folder", () => {
		const moved = terminal("t1", "shop", "cms", { cwd: "/start", foreground: { cwd: "/now/here", name: "claude" } });
		expect(buildSnapshot([moved], layout(), null).agents[0].cwd).toBe("/now/here");
	});
});

test("cleanTitle drops the spinner or glyph agents put in front", () => {
	expect(cleanTitle("✳ Fix the login bug")).toBe("Fix the login bug");
	expect(cleanTitle("⠂ BCB-5375 task")).toBe("BCB-5375 task");
	expect(cleanTitle("plain")).toBe("plain");
});

describe("space colours", () => {
	test("resolve Herdr's colour names and picked colours", () => {
		expect(spaceColor("ansi6")).toBe("#22a99a");
		expect(spaceColor("#AA5500")).toBe("#aa5500");
		expect(spaceColor("ansi12")).toBeUndefined();
		expect(spaceColor(undefined)).toBeUndefined();
	});

	test("reach spaces and their agents", () => {
		const snap = session();
		expect(snap.spaces).toEqual([
			{ id: "shop", name: "Shop", color: "#22a99a" },
			{ id: "blog", name: "Blog", color: "#aa5500" },
		]);
		expect(snap.agents.find((a) => a.address === "t5")?.spaceColor).toBe("#aa5500");
		expect(buildSnapshot(terminals(), layout(), null).agents[0].spaceColor).toBeUndefined();
	});
});
