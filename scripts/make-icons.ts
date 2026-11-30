/**
 * Renders the default key images in <uuid>.sdPlugin/icons/ from the plugin's own
 * renderer, so the action list shows keys exactly as they look live.
 * Run: npm run icons
 */
import { readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

import type { Term } from "../src/model";
import { agentTile, controlTile, summaryTile } from "../src/render";

const PLUGIN = readdirSync(process.cwd()).find((name) => name.endsWith(".sdPlugin"))!;
const OUT = join(process.cwd(), PLUGIN, "icons");

function svgOf(dataUrl: string): string {
	return Buffer.from(dataUrl.split(",")[1], "base64").toString("utf8");
}

/** A key image on a rounded dark plate, as the Stream Deck app shows keys. */
function keyImage(dataUrl: string): string {
	const inner = svgOf(dataUrl)
		.replace(/^<svg[^>]*>/, "")
		.replace(/<\/svg>$/, "");
	return (
		`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 144 144">` +
		`<defs><clipPath id="k"><rect width="144" height="144" rx="20"/></clipPath></defs>` +
		`<g clip-path="url(#k)"><rect width="144" height="144" fill="#1e1e2e"/>${inner}</g></svg>\n`
	);
}

const agent: Term = {
	address: "t1",
	spaceId: "s",
	spaceName: "Shop",
	tabId: "t",
	tabName: "cms",
	name: "cms",
	where: "Shop / cms",
	title: "Fix login",
	cwd: "",
	status: "working",
	app: "claude-code",
	kind: "",
	msg: "",
	progress: null,
	turn: 0,
	seen: 0,
	subagents: 0,
	order: 0,
	spaceColor: "#22a99a",
};

const counts = { blocked: 1, error: 0, working: 2, busy: 1, unseen: 1, idle: 2, total: 7 };

writeFileSync(join(OUT, "agent.svg"), keyImage(agentTile(agent, "working", { repo: "", branch: "" }, { mark: "#22a99a" })));
writeFileSync(join(OUT, "summary.svg"), keyImage(summaryTile(counts, "ring")));
writeFileSync(join(OUT, "scope.svg"), keyImage(controlTile({ caption: "scope", value: "ALL", footer: "7 AGENTS", tone: "mauve", color: "#ffffff" })));
console.log("wrote agent.svg, summary.svg, scope.svg");
