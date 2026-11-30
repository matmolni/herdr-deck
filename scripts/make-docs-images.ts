/**
 * Renders the README pictures in docs/images/ from the plugin's own
 * renderer, so they show keys exactly as the plugin draws them. The agents
 * and spaces are made up. Needs rsvg-convert. Run: npm run docs:images
 */
import { mkdirSync } from "node:fs";
import { join } from "node:path";

import type { Term } from "../src/model";
import { agentTile, backTile, controlTile, emptyTile, newSpaceTile, scopeOptionTile, summaryTile } from "../src/render";
import type { AgentState, Counts } from "../src/state";
// @ts-expect-error -- plain JavaScript module shared with the e2e harness
import { renderBoard } from "./e2e/render-board.mjs";

const ROOT = process.cwd();
const OUT = join(ROOT, "docs", "images");
const WORK = join(ROOT, ".e2e", "docs-images");
mkdirSync(OUT, { recursive: true });
mkdirSync(WORK, { recursive: true });

const SHOP = "#22a99a";
const BLOG = "#e8833a";

function svgOf(dataUrl: string): string {
	return Buffer.from(dataUrl.split(",")[1], "base64").toString("utf8");
}

function agent(space: string, name: string, title: string, extra: Partial<Term> = {}): Term {
	return {
		address: `${space}/${name}`,
		spaceId: space,
		spaceName: space,
		tabId: name,
		tabName: name,
		name,
		where: `${space} / ${name}`,
		title,
		cwd: "",
		status: "idle",
		app: "claude-code",
		kind: "",
		msg: "",
		progress: null,
		turn: 0,
		seen: 0,
		subagents: 0,
		order: 0,
		...extra,
	};
}

const NO_GIT = { repo: "", branch: "" };
const tile = (term: Term, state: AgentState, opts: { focused?: boolean; mark?: string } = {}): string =>
	svgOf(agentTile(term, state, NO_GIT, opts));

const blocked = tile(agent("Shop", "checkout", "Payments", { status: "blocked", kind: "permission" }), "blocked", { mark: SHOP });
const error = tile(agent("Shop", "ios", "Release build", { status: "error" }), "error", { mark: SHOP });
const working = tile(agent("Blog", "drafts", "Outline post", { status: "working" }), "working", { mark: BLOG });
const busy = tile(agent("Shop", "api", "Refactor auth", { subagents: 3 }), "busy", { mark: SHOP });
const unseen = tile(agent("Blog", "rss", "Feed parser", { status: "done", turn: 2, seen: 1 }), "unseen", { mark: BLOG });
const idle = tile(agent("Shop", "cms", "Content model"), "idle", { mark: SHOP });

const counts: Counts = { blocked: 1, error: 1, working: 2, busy: 1, unseen: 1, idle: 2, total: 8 };

let n = 0;
function board(name: string, columns: number, rows: number, svgs: string[]): void {
	const cells = svgs.map((svg, i) => ({ column: i % columns, row: Math.floor(i / columns), svg }));
	renderBoard({ columns, rows, cells, svgFile: join(WORK, `${name}.svg`), pngFile: join(OUT, `${name}.png`) });
	n++;
}

// The bundled Herdr Deck profile, with a working agent shown in Herdr.
board("deck", 5, 3, [
	svgOf(backTile()),
	svgOf(summaryTile(counts, "ring")),
	svgOf(controlTile({ caption: "scope", value: "ALL", footer: "8 AGENTS", tone: "mauve", color: "#ffffff" })),
	svgOf(controlTile({ caption: "keys", value: "esc", footer: "> web", tone: "blue" })),
	svgOf(controlTile({ caption: "new tab", value: "+", footer: "shop", tone: "green" })),
	blocked,
	error,
	tile(agent("Shop", "web", "Cart page", { status: "working" }), "working", { focused: true, mark: SHOP }),
	busy,
	unseen,
	working,
	idle,
	tile(agent("Blog", "theme", "Dark mode"), "idle", { mark: BLOG }),
	svgOf(emptyTile()),
	svgOf(emptyTile()),
]);

board("agent-states", 6, 1, [blocked, error, working, busy, unseen, idle]);

board("agent-selected", 3, 1, [
	tile(agent("Shop", "web", "Cart page", { status: "working" }), "working", { focused: true, mark: SHOP }),
	tile(agent("Shop", "checkout", "Payments", { status: "blocked", kind: "question" }), "blocked", { focused: true, mark: SHOP }),
	tile(agent("Shop", "cms", "Content model"), "idle", { focused: true, mark: SHOP }),
]);

board("summary", 2, 1, [svgOf(summaryTile(counts, "ring")), svgOf(summaryTile(counts, "list"))]);

board("scope-picker", 4, 1, [
	svgOf(controlTile({ caption: "scope", value: "Shop", footer: "5 AGENTS", tone: "mauve", fill: SHOP })),
	svgOf(scopeOptionTile("Shop", SHOP, { blocked: 1, error: 1, working: 1, busy: 1, unseen: 0, idle: 1, total: 5 }, true)),
	svgOf(scopeOptionTile("Blog", BLOG, { blocked: 0, error: 0, working: 1, busy: 0, unseen: 1, idle: 1, total: 3 }, false)),
	svgOf(scopeOptionTile("infra", undefined, { blocked: 0, error: 0, working: 0, busy: 0, unseen: 0, idle: 1, total: 1 }, false)),
]);

board("controls", 6, 1, [
	svgOf(controlTile({ caption: "command", value: "/review", footer: "> web", tone: "blue" })),
	svgOf(controlTile({ caption: "text", value: "continue", footer: "# api", tone: "blue" })),
	svgOf(controlTile({ caption: "keys", value: "esc", footer: "> web", tone: "blue" })),
	svgOf(controlTile({ caption: "/model", value: "sonnet", footer: "> web", tone: "blue" })),
	svgOf(controlTile({ caption: "new tab", value: "+", footer: "shop", tone: "green" })),
	svgOf(newSpaceTile(false)),
]);

console.log(`wrote ${n} images to docs/images/`);
