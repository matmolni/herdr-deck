import { describe, expect, test } from "vitest";

import { buildSnapshot } from "../src/model";
import { agentState, attentionQueue, countStates, nextScope, resolveTarget, scopeName, scoped } from "../src/state";
import { agent, layout, session, terminal, terminals } from "./fixtures";

describe("agentState", () => {
	test("follows the status word first, then sub-agents, then the seen turn", () => {
		const snap = session();
		expect(agentState(agent(snap, "t1"))).toBe("working");
		expect(agentState(agent(snap, "t2"))).toBe("blocked");
		expect(agentState(agent(snap, "t3"))).toBe("unseen");
		expect(agentState(agent(snap, "t5"))).toBe("idle");
		expect(agentState({ ...agent(snap, "t5"), status: "error" })).toBe("error");
		expect(agentState({ ...agent(snap, "t5"), subagents: 2 })).toBe("busy");
		expect(agentState({ ...agent(snap, "t2"), subagents: 2 })).toBe("blocked");
	});
});

test("countStates counts each agent once", () => {
	expect(countStates(session().agents)).toEqual({ blocked: 1, error: 0, working: 1, busy: 0, unseen: 1, idle: 1, total: 4 });
});

describe("attentionQueue", () => {
	test("blocked, then error, then unseen; never the focused agent", () => {
		const list = terminals();
		list[4] = terminal("t5", "blog", "rss", { status: { state: "error" } });
		const snap = buildSnapshot(list, layout(), null);
		expect(attentionQueue(snap.agents, "")).toEqual(["t2", "t5", "t3"]);
		expect(attentionQueue(snap.agents, "t2")).toEqual(["t5", "t3"]);
	});

	test("is empty when nothing needs the person", () => {
		const snap = session();
		expect(attentionQueue(scoped(snap, "blog"), "")).toEqual([]);
	});
});

describe("scope", () => {
	test("cycles all, then each space with agents, then all", () => {
		const snap = session();
		expect(nextScope(snap, "")).toBe("shop");
		expect(nextScope(snap, "shop")).toBe("blog");
		expect(nextScope(snap, "blog")).toBe("");
		expect(nextScope(snap, "vanished")).toBe("");
	});

	test("filters agents and names itself", () => {
		const snap = session();
		expect(scoped(snap, "blog").map((a) => a.address)).toEqual(["t5"]);
		expect(scoped(snap, "").length).toBe(4);
		expect(scopeName(snap, "")).toBe("ALL");
		expect(scopeName(snap, "shop")).toBe("Shop");
		expect(scopeName(snap, "vanished")).toBe("GONE");
	});
});

describe("resolveTarget", () => {
	test("targets the focused agent", () => {
		const target = resolveTarget(session("t2"), {});
		expect(target).toMatchObject({ ok: true, pinned: false, footer: "> ios" });
	});

	test("a focused plain shell gives way to the one agent in its tab", () => {
		const list = terminals();
		list.push(terminal("t6", "shop", "cms", { status: null }));
		const snap = buildSnapshot(list, layout(), { space: "shop", tab: "cms", terminal: "t6" });
		expect(resolveTarget(snap, {})).toMatchObject({ ok: true, footer: "> cms" });
	});

	test("says why there is nothing to target", () => {
		expect(resolveTarget(session(null), {})).toMatchObject({ ok: false, footer: "HERDR CLOSED" });
		const snap = buildSnapshot(terminals(), layout(), { space: "shop", tab: "x", terminal: "t99" });
		expect(resolveTarget(snap, {})).toMatchObject({ ok: false, footer: "NO AGENT" });
	});

	test("a pin holds by address and follows its agent wherever it is focused", () => {
		const target = resolveTarget(session("t5"), { target: "t3", targetLabel: "Shop / cart" });
		expect(target).toMatchObject({ ok: true, pinned: true, footer: "# cart" });
		expect(target.ok && target.repin).toBeUndefined();
	});

	test("re-pins to the one agent at the pinned place once the address is gone", () => {
		const target = resolveTarget(session(), { target: "t77", targetLabel: "Shop / cart" });
		expect(target).toMatchObject({ ok: true, repin: { target: "t3", targetLabel: "Shop / cart" } });
	});

	test("shows GONE when neither address nor place match", () => {
		expect(resolveTarget(session(), { target: "t77", targetLabel: "Shop / nowhere" })).toMatchObject({ ok: false, footer: "GONE" });
		expect(resolveTarget(session(), { target: "t77" })).toMatchObject({ ok: false, reason: "gone" });
	});
});
