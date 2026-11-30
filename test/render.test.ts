import { describe, expect, test } from "vitest";

import { agentTile, controlTile, fitName, inkOn, openTile, pagerTile, scopeOptionTile, summaryTile } from "../src/render";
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
		expect(image).toContain('fill="#ff0033"');
	});

	test("falls back to the repository when there is no title, and skips it when it repeats the name", () => {
		const rss = agent(session(), "t5");
		expect(svg(agentTile(rss, "idle", info))).toContain(">cms-repo<");
		expect(svg(agentTile(rss, "idle", { repo: "rss", branch: "" }))).not.toContain(">rss</text><text x=\"72\" y=\"82\"");
	});

	test("focus paints light grey over any state; working shows progress when reported", () => {
		const cms = agent(session(), "t1");
		expect(svg(agentTile(cms, "working", info, { focused: true }))).toContain('<rect width="144" height="144" fill="#d4d6dc"/>');
		expect(svg(agentTile({ ...cms, progress: 40 }, "working", info))).toContain("WORKING 40%");
	});

	test("busy shows the sub-agent count as a pictogram row", () => {
		const cart = { ...agent(session(), "t3"), subagents: 2 };
		const image = svg(agentTile(cart, agentState(cart), info));
		expect(image).toContain('fill="#0080ff"');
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
	expect(svg(controlTile({ caption: "scope", value: "ALL", footer: "4 AGENTS", tone: "mauve" }))).toContain("#b030ff");
});

test("long agent names shrink, then wrap at a dash, before they are cut", () => {
	expect(fitName("cms")).toEqual({ lines: ["cms"], size: 34 });
	expect(fitName("mobile-app")).toEqual({ lines: ["mobile-app"], size: 23 });
	expect(fitName("user-management")).toEqual({ lines: ["user-", "management"], size: 24 });
	expect(fitName("auth-providers")).toEqual({ lines: ["auth-", "providers"], size: 24 });
	expect(fitName("notification")).toEqual({ lines: ["notification"], size: 21 });
	expect(fitName("supercalifragilistic")).toEqual({ lines: ["supercalifr…"], size: 21 });
});

describe("space colours", () => {
	test("the dot follows the label, which never moves", () => {
		const rss = agent(session(), "t5");
		const marked = svg(agentTile(rss, "idle", info, { mark: "#22a99a" }));
		const plain = svg(agentTile(rss, "idle", info));
		const labelOf = (image: string) => /<text x="(\d+)" y="22"[^>]*>BLOG</.exec(image)?.[1];
		expect(labelOf(marked)).toBe("8");
		expect(labelOf(plain)).toBe("8");
		const cx = Number(/<circle cx="([\d.]+)" cy="16" r="6" fill="#22a99a"\/>/.exec(marked)?.[1]);
		expect(cx).toBeGreaterThan(60);
		expect(cx).toBeLessThan(80);
	});

	test("on coloured keys the dot is outlined; long labels are cut to leave it room", () => {
		const ios = { ...agent(session(), "t2"), spaceName: "Extraordinary" };
		const image = svg(agentTile(ios, "blocked", info, { mark: "#3fae6a" }));
		expect(image).toMatch(/<circle[^>]*fill="#3fae6a" stroke="#1e1e2e"/);
		expect(image).toContain("…</text>");
	});

	test("text on a colour is black or white, whichever reads better", () => {
		expect(inkOn("#22a99a")).toBe("#1e1e2e");
		expect(inkOn("#ffffff")).toBe("#1e1e2e");
		expect(inkOn("#1a237e")).toBe("#ffffff");
	});

	test("a colourless choice stays dark with white text", () => {
		const image = svg(scopeOptionTile("Misc", undefined, countStates(session().agents), false));
		expect(image).not.toContain('<rect width="144"');
		expect(image).toContain('fill="#ffffff"');
	});
});

describe("the selected agent", () => {
	test("turns light grey and keeps its status colour as a bar behind the bottom word", () => {
		const ios = agent(session(), "t2");
		const image = svg(agentTile(ios, "blocked", info, { focused: true }));
		expect(image).toContain('<rect width="144" height="144" fill="#d4d6dc"/>');
		expect(image).toContain('<rect x="0" y="116" width="144" height="28" fill="#ff0033"/>');
		expect(image).toMatch(/fill="#1e1e2e"[^>]*>PERMISSION</);
	});

	test("an idle or done one is plain light grey, with no bar", () => {
		const rss = agent(session(), "t5");
		const image = svg(agentTile(rss, "idle", info, { focused: true }));
		expect(image).toContain('<rect width="144" height="144" fill="#d4d6dc"/>');
		expect(image).not.toContain('y="116"');
		expect(image).toMatch(/fill="#1e1e2e"[^>]*>IDLE</);
	});

	test("keys that are not selected have no bar", () => {
		const ios = agent(session(), "t2");
		expect(svg(agentTile(ios, "blocked", info))).not.toContain('y="116"');
	});
});

describe("pagers", () => {
	const arrow = (image: string) => svg(image).match(/<text [^>]*fill="([^"]+)"[^>]*>[←→]</)?.[1];

	test("an arrow is white when there is a page that way and grey at either end", () => {
		expect(arrow(pagerTile(true, 1, 3, false))).toBe(arrow(pagerTile(false, 3, 3, false)));
		expect(arrow(pagerTile(true, 2, 3, false))).toBe(arrow(pagerTile(false, 2, 3, false)));
		expect(arrow(pagerTile(true, 1, 3, false))).not.toBe(arrow(pagerTile(false, 1, 3, false)));
		expect(arrow(pagerTile(false, 1, 3, false))).toBe("#cdd6f4");
		expect(arrow(pagerTile(true, 1, 3, false))).toBe("#6c7086");
	});
});
