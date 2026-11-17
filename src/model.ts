/**
 * The deck's view of a Herdr session, built from three sources:
 *
 * - herdr-core's terminals: status, turn, title, folder and labels. The app
 *   labels every terminal it shows with `herdr.space`, `herdr.tab`,
 *   `where` ("Space / Tab") and `herdr.seen` (the last turn the person
 *   looked at).
 * - the app's layout document (`herdr-app` in the core's doc store): space
 *   and tab names and their order.
 * - the app window's status: which space, tab and terminal are focused
 *   (absent while the window is closed).
 */
import type { AppStatus } from "./app";
import type { HcTerminal } from "./hc";

/** A terminal the app shows in a pane: an agent, or a plain shell. */
export type Term = {
	address: string;
	spaceId: string;
	spaceName: string;
	tabId: string;
	tabName: string;
	/** Name shown on keys: the tab name, numbered when a tab holds several agents. */
	name: string;
	/** "Space / Tab", as Herdr labels the terminal. */
	where: string;
	/** Its window title, e.g. the agent's session name. */
	title: string;
	/** Where it works now: the foreground program's folder. */
	cwd: string;
	/** The status word, or null for a plain shell (or an agent that exited). */
	status: string | null;
	app: string;
	/** permission, question or auth when a blocked agent said which. */
	kind: string;
	msg: string;
	progress: number | null;
	turn: number;
	seen: number;
	/** The space's colour in Herdr, when known. */
	spaceColor?: string;
	/** Live sub-agents (child terminals without a pane of their own) still working. */
	subagents: number;
	/** Position in Herdr's own order: spaces, then tabs, then panes. */
	order: number;
};

/** A space and the colour Herdr marks it with (absent when none is known). */
export type Space = { id: string; name: string; color?: string };

/**
 * Herdr's space colour names, resolved the way its own space list does
 * (mods/spaces): a picked colour is stored as #rrggbb, the rest by name.
 */
const SPACE_MARKS: Record<string, string> = {
	ansi1: "#d9649a",
	ansi2: "#3fae6a",
	ansi3: "#e3814f",
	ansi4: "#5b8def",
	ansi5: "#8b7cf6",
	ansi6: "#22a99a",
};

export function spaceColor(value: string | undefined): string | undefined {
	if (!value) {
		return undefined;
	}
	return /^#[0-9a-f]{6}$/i.test(value) ? value.toLowerCase() : SPACE_MARKS[value];
}

/** What the window shows, and whether Herdr is the app in front (true when unknown). */
export type Focus = { space: string | null; tab: string | null; terminal: string | null; front: boolean };

export type Snapshot = {
	/** Terminals that report an agent status, in Herdr's order. */
	agents: Term[];
	/** Every terminal shown in a pane, agents and shells alike. */
	terms: Term[];
	spaces: Space[];
	/** null while the app window is closed. */
	focus: Focus | null;
};

/** The parts of the app's layout document the deck reads. */
export type LayoutDoc = {
	spaces?: {
		id: string;
		name?: string;
		tabs?: { id: string; name?: string; root?: LayoutNode }[];
	}[];
};

type LayoutNode = { content?: { terminal?: string }; children?: LayoutNode[] };

function paneTerminals(node: LayoutNode | undefined, out: string[] = []): string[] {
	if (!node) {
		return out;
	}
	if (node.content?.terminal) {
		out.push(node.content.terminal);
	}
	for (const child of node.children ?? []) {
		paneTerminals(child, out);
	}
	return out;
}

/** Claude Code and friends prefix their titles with a spinner or status glyph. */
export function cleanTitle(title: string): string {
	return title.replace(/^[^\p{L}\p{N}]+/u, "").trim();
}

type TabInfo = { spaceId: string; spaceName: string; tabName: string; order: number; panes: string[] };

function tabIndex(doc: LayoutDoc | null): { tabs: Map<string, TabInfo>; spaces: Space[] } {
	const tabs = new Map<string, TabInfo>();
	const spaces: Space[] = [];
	let order = 0;
	for (const space of doc?.spaces ?? []) {
		const spaceName = space.name || "Space";
		spaces.push({ id: space.id, name: spaceName });
		for (const tab of space.tabs ?? []) {
			tabs.set(tab.id, {
				spaceId: space.id,
				spaceName,
				tabName: tab.name || "Tab",
				order: order++,
				panes: paneTerminals(tab.root),
			});
		}
	}
	return { tabs, spaces };
}

/** Falls back to the `where` label when the layout doc does not know a tab yet. */
function fromWhere(where: string): { spaceName: string; tabName: string } {
	const cut = where.indexOf(" / ");
	return cut >= 0 ? { spaceName: where.slice(0, cut), tabName: where.slice(cut + 3) } : { spaceName: where, tabName: where };
}

/** colors: the app's `space.colors` map, space id to colour name or #rrggbb. */
export function buildSnapshot(
	terminals: HcTerminal[],
	doc: LayoutDoc | null,
	status: (AppStatus & { front?: boolean | null }) | null,
	colors: Record<string, string> = {},
): Snapshot {
	const { tabs, spaces } = tabIndex(doc);
	const live = terminals.filter((term) => term.state === "live");

	const working = new Map<string, number>();
	for (const term of live) {
		if (term.parent && !term.labels?.["herdr.tab"] && term.status?.state === "working") {
			working.set(term.parent, (working.get(term.parent) ?? 0) + 1);
		}
	}

	const terms: Term[] = [];
	const knownSpaces = new Set(spaces.map((space) => space.id));
	for (const term of live) {
		const labels = term.labels ?? {};
		const tabId = labels["herdr.tab"];
		if (!tabId) {
			continue;
		}
		const where = labels.where ?? "";
		const tab = tabs.get(tabId);
		const named = tab ?? { ...fromWhere(where), spaceId: labels["herdr.space"] ?? "", order: Number.MAX_SAFE_INTEGER, panes: [] };
		if (!tab && named.spaceId && !knownSpaces.has(named.spaceId)) {
			knownSpaces.add(named.spaceId);
			spaces.push({ id: named.spaceId, name: named.spaceName });
		}
		const pane = named.panes.indexOf(term.address);
		terms.push({
			address: term.address,
			spaceId: named.spaceId,
			spaceName: named.spaceName,
			spaceColor: spaceColor(colors[named.spaceId]),
			tabId,
			tabName: named.tabName,
			name: named.tabName,
			where: where || `${named.spaceName} / ${named.tabName}`,
			title: cleanTitle(term.title ?? ""),
			cwd: term.foreground?.cwd || term.cwd,
			status: term.status?.state ?? null,
			app: term.status?.app ?? "",
			kind: term.status?.kind ?? "",
			msg: term.status?.msg ?? "",
			progress: term.status?.progress ?? null,
			turn: term.turn ?? 0,
			seen: Number(labels["herdr.seen"]) || 0,
			subagents: working.get(term.address) ?? 0,
			order: named.order * 1000 + (pane >= 0 ? pane : 999),
		});
	}
	terms.sort((a, b) => a.order - b.order || a.address.localeCompare(b.address, undefined, { numeric: true }));

	const agents = terms.filter((term) => term.status !== null);
	// A tab with several agents numbers them so their keys tell apart.
	const perTab = new Map<string, Term[]>();
	for (const agent of agents) {
		perTab.set(agent.tabId, [...(perTab.get(agent.tabId) ?? []), agent]);
	}
	for (const group of perTab.values()) {
		if (group.length > 1) {
			group.forEach((agent, i) => (agent.name = `${agent.tabName} ${i + 1}`));
		}
	}

	for (const space of spaces) {
		space.color = spaceColor(colors[space.id]);
	}
	return {
		agents,
		terms,
		spaces,
		focus: status ? { space: status.space, tab: status.tab, terminal: status.terminal, front: status.front ?? true } : null,
	};
}
