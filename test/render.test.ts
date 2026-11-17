import { describe, expect, test } from "vitest";

import { agentTile, controlTile, fitName, openTile, summaryTile } from "../src/render";
import { agentState, countStates } from "../src/state";
import { agent, session } from "./fixtures";

function svg(image: string): string {
	return Buffer.from(image.replace("data:image/svg+xml;base64,", ""), "base64").toString("utf8");
}

const info = { repo: "cms-repo", branch: "main" };

describe("agentTile", () => {
	test("shows space, name, title or repository and the state word, but no branch", () => {
		const snap = session();
		const ios = agent(snap, "t2");
		const image = svg(agentTile({ ...ios, title: "Fix login" }, agentState(ios), info));
		expect(image).toContain(">SHOP<");
		expect(image).toContain(">ios<");
		expect(image).toContain(">Fix login<");
		expect(image).not.toContain("⎇");
		expect(image).toContain("PERMISSION");
		expect(image).toContain('fill="#f38ba8"');
	});

	test("falls back to the repository when there is no title, and skips it when it repeats the name", () => {
		const rss = agent(session(), "t5");
		expect(svg(agentTile(rss, "idle", info))).toContain(">cms-repo<");
		expect(svg(agentTile(rss, "idle", { repo: "rss", branch: "" }))).not.toContain(">rss</text><text x=\"72\" y=\"82\"");
	});

	test("focus paints green over any state; working shows progress when reported", () => {
		const cms = agent(session(), "t1");
		expect(svg(agentTile(cms, "working", info, { focused: true }))).toContain('fill="#a6e3a1"');
		expect(svg(agentTile({ ...cms, progress: 40 }, "working", info))).toContain("WORKING 40%");
	});

	test("busy shows the sub-agent count as a pictogram row", () => {
		const cart = { ...agent(session(), "t3"), subagents: 2 };
		const image = svg(agentTile(cart, agentState(cart), info));
		expect(image).toContain('fill="#89b4fa"');
		expect(image).toMatch(/font-weight="700">2<\/text>/);
	});

	test("dimmed tiles are plain and carry no state word", () => {
		const ios = agent(session(), "t2");
		const image = svg(agentTile(ios, "blocked", info, { dim: true }));
		expect(image).toContain('opacity="0.45"');
		expect(image).not.toContain("PERMISSION");
	});
});

describe("summary", () => {
	test("the ring has no footer; the total sits in its hole", () => {
		const image = svg(summaryTile(countStates(session().agents), "ring"));
		expect(image).toContain(">4</text>");
		expect(image).not.toContain("BLOCKED");
	});

	test("a flash replaces the total in the centre", () => {
		const image = svg(summaryTile(countStates(session().agents), "ring", { footer: "FOCUSING…" }));
		expect(image).toContain("FOCUSING…");
		expect(image).not.toContain(">4</text>");
	});

	test("list shows only states present, in priority order", () => {
		const image = svg(summaryTile(countStates(session().agents), "list"));
		const order = ["BLOCKED", "WORKING", "NEW", "IDLE"].map((word) => image.indexOf(word));
		expect(order.every((at, i) => at > 0 && (i === 0 || at > order[i - 1]))).toBe(true);
		expect(image).not.toContain("ERROR");
	});

	test("without counts there are no numbers, only the footer", () => {
		const image = svg(summaryTile(null, "ring", { footer: "CONNECTING" }));
		expect(image).toContain("CONNECTING");
		expect(image).not.toMatch(/>\d+<\/text>/);
	});
});

test("the open key is the Herdr Deck ram, with no status text", () => {
	const image = svg(openTile());
	expect(image).toContain('fill="#cdd6f4"');
	expect(image).not.toContain("<text");
});

test("control tiles take the mauve tone for scope", () => {
	expect(svg(controlTile({ caption: "scope", value: "ALL", footer: "4 AGENTS", tone: "mauve" }))).toContain("#cba6f7");
});

test("long agent names shrink, then wrap at a dash, before they are cut", () => {
	expect(fitName("cms")).toEqual({ lines: ["cms"], size: 34 });
	expect(fitName("mobile-app")).toEqual({ lines: ["mobile-app"], size: 23 });
	expect(fitName("user-management")).toEqual({ lines: ["user-", "management"], size: 24 });
	expect(fitName("auth-providers")).toEqual({ lines: ["auth-", "providers"], size: 24 });
	expect(fitName("notification")).toEqual({ lines: ["notification"], size: 21 });
	expect(fitName("supercalifragilistic")).toEqual({ lines: ["supercalifr…"], size: 21 });
});
