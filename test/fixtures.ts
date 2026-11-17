import type { HcTerminal } from "../src/hc";
import type { LayoutDoc, Snapshot, Term } from "../src/model";
import { buildSnapshot } from "../src/model";

/** A terminal the way herdr-core reports one the app shows in a pane. */
export function terminal(address: string, space: string, tab: string, overrides: Partial<HcTerminal> = {}): HcTerminal {
	return {
		address,
		state: "live",
		cwd: `/nonexistent/${tab}`,
		status: { state: "idle", app: "claude-code" },
		turn: 0,
		title: "",
		name: null,
		parent: null,
		labels: { "herdr.space": space, "herdr.tab": tab, "herdr.seen": "0", where: `${space.toUpperCase()} / ${tab}` },
		foreground: { cwd: `/nonexistent/${tab}`, name: "claude" },
		...overrides,
	};
}

/** Two spaces: shop (cms, ios, cart) and blog (rss); one tab per terminal. */
export function layout(): LayoutDoc {
	const tab = (id: string, ...terminals: string[]) => ({
		id,
		name: id,
		root: { children: terminals.map((t) => ({ content: { terminal: t } })) },
	});
	return {
		spaces: [
			{ id: "shop", name: "Shop", tabs: [tab("cms", "t1"), tab("ios", "t2"), tab("cart", "t3"), tab("shell", "t4")] },
			{ id: "blog", name: "Blog", tabs: [tab("rss", "t5")] },
		],
	};
}

/**
 * cms working and focused, ios blocked, cart finished unseen, a plain
 * shell, rss idle and seen.
 */
export function terminals(): HcTerminal[] {
	return [
		terminal("t1", "shop", "cms", { status: { state: "working", app: "claude-code" }, turn: 3, labels: seen("shop", "cms", 3) }),
		terminal("t2", "shop", "ios", { status: { state: "blocked", app: "claude-code", kind: "permission" }, turn: 1, labels: seen("shop", "ios", 1) }),
		terminal("t3", "shop", "cart", { status: { state: "done", app: "claude-code" }, turn: 2, labels: seen("shop", "cart", 1) }),
		terminal("t4", "shop", "shell", { status: null }),
		terminal("t5", "blog", "rss", { turn: 4, labels: seen("blog", "rss", 4) }),
	];
}

function seen(space: string, tab: string, turn: number): Record<string, string> {
	return { "herdr.space": space, "herdr.tab": tab, "herdr.seen": String(turn), where: `${space === "shop" ? "Shop" : "Blog"} / ${tab}` };
}

export function session(focus: string | null = "t1"): Snapshot {
	return buildSnapshot(
		terminals(),
		layout(),
		focus === null ? null : { space: "shop", tab: focus === "t5" ? "rss" : "cms", terminal: focus },
		{ shop: "ansi6", blog: "#AA5500" },
	);
}

export function agent(snapshot: Snapshot, address: string): Term {
	const found = snapshot.terms.find((term) => term.address === address);
	if (!found) {
		throw new Error(`no ${address}`);
	}
	return found;
}
