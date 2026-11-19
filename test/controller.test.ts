import type { JsonObject } from "@elgato/utils";
import { describe, expect, test, vi } from "vitest";

import { type BridgeLike, DECK_PROFILE, DeckController, type KeyHandle, type KeyKind, LONG_PRESS_MS, PICKER_TIMEOUT_MS } from "../src/controller";
import { HcError } from "../src/hc";
import { buildSnapshot, type Snapshot } from "../src/model";
import { layout, session, terminal, terminals } from "./fixtures";

type Call = [string, ...unknown[]];

function fakeBridge(initial: Snapshot) {
	const calls: Call[] = [];
	const state = { snapshot: initial as Error | Snapshot };
	const record =
		(method: string) =>
			async (...args: unknown[]) => {
				calls.push([method, ...args]);
			};
	const bridge: BridgeLike = {
		createSpace: record("createSpace"),
		createTab: record("createTab"),
		focusAgent: record("focusAgent"),
		focus: async () => (state.snapshot instanceof Error ? null : state.snapshot.focus),
		send: record("send"),
		sendKeys: record("sendKeys"),
		snapshot: async () => {
			if (state.snapshot instanceof Error) {
				throw state.snapshot;
			}
			return state.snapshot;
		},
		subscribeChanges: async () => {},
	};
	return { bridge, calls, state };
}

function svg(image: string | undefined): string {
	return Buffer.from((image ?? "").replace("data:image/svg+xml;base64,", ""), "base64").toString("utf8");
}

class FakeKey implements KeyHandle {
	public alerts = 0;
	public readonly deviceId = "dev1";
	public images: string[] = [];
	public saved: JsonObject[] = [];

	constructor(public readonly coordinates: { column: number; row: number }) {}

	public get image(): string {
		return svg(this.images.at(-1));
	}

	public async setImage(image?: string): Promise<void> {
		this.images.push(image ?? "");
	}

	public async setSettings(settings: JsonObject): Promise<void> {
		this.saved.push(settings);
	}

	public async showAlert(): Promise<void> {
		this.alerts++;
	}
}

async function settle(): Promise<void> {
	for (let i = 0; i < 5; i++) {
		await new Promise((resolve) => setTimeout(resolve, 0));
	}
}

async function deck(snapshot = session()) {
	const fake = fakeBridge(snapshot);
	const switches: [string, string | undefined][] = [];
	const scopes: string[] = [];
	const controller = new DeckController({
		bridge: fake.bridge,
		log: { error: () => {}, info: () => {} },
		switchProfile: async (device, profile) => void switches.push([device, profile]),
		saveScope: (scope) => void scopes.push(scope),
		tick: false,
	});
	const keys = new Map<string, FakeKey>();
	const place = (id: string, kind: KeyKind, column: number, row: number, settings: JsonObject = {}) => {
		const key = new FakeKey({ column, row });
		keys.set(id, key);
		controller.add(id, key, kind, settings);
		return key;
	};
	const press = (id: string) => {
		controller.keyDown(id);
		controller.keyUp(id);
	};
	/** Holds the key past LONG_PRESS_MS, then lets go. */
	const hold = (id: string) => {
		const fake = vi.isFakeTimers();
		if (!fake) {
			vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
		}
		try {
			controller.keyDown(id);
			vi.advanceTimersByTime(LONG_PRESS_MS + 10);
			controller.keyUp(id);
		} finally {
			if (!fake) {
				vi.useRealTimers();
			}
		}
	};
	await controller.refresh();
	return { ...fake, controller, keys, place, press, hold, switches, scopes };
}

function grid(d: Awaited<ReturnType<typeof deck>>, count: number) {
	return Array.from({ length: count }, (_, i) => d.place(`a${i}`, "agent", i % 5, Math.floor(i / 5)));
}

describe("agent tiles", () => {
	test("fill in Herdr's order with state colours and words", async () => {
		const d = await deck();
		const [cms, ios, cart, rss, empty] = grid(d, 5);
		expect(cms.image).toContain(">cms<");
		expect(cms.image).toContain('fill="#d4d6dc"/>'); // focused
		expect(ios.image).toContain("#ff0033");
		expect(ios.image).toContain("PERMISSION");
		expect(cart.image).toContain("#00e5c8");
		expect(cart.image).toContain("DONE · NEW");
		expect(rss.image).toContain(">BLOG<");
		expect(rss.image).toContain("IDLE");
		expect(empty.image).toContain("<circle");
	});

	test("a press shows the agent and says FOCUSING… until Herdr confirms", async () => {
		const d = await deck();
		const tiles = grid(d, 4);
		d.press("a2");
		await settle();
		expect(d.calls).toEqual([["focusAgent", "t3"]]);
		expect(tiles[2].image).toContain("FOCUSING…");
		d.state.snapshot = session("t3");
		await d.controller.refresh();
		expect(tiles[2].image).not.toContain("FOCUSING…");
		expect(tiles[2].image).toContain('<rect width="144" height="144" fill="#d4d6dc"/>');
	});

	test("a failed focus flashes FAILED", async () => {
		const d = await deck();
		d.bridge.focusAgent = async () => {
			throw new Error("window gone");
		};
		const tiles = grid(d, 2);
		d.press("a1");
		await settle();
		expect(tiles[1].image).toContain("FAILED");
	});

	test("with more agents than keys the last two become pagers", async () => {
		const d = await deck();
		const tiles = grid(d, 3);
		expect(tiles[0].image).toContain(">cms<");
		expect(tiles[1].image).toContain("←");
		expect(tiles[2].image).toContain("→");
		expect(tiles[2].image).toContain("1/4");
		d.press("a2");
		expect(tiles[0].image).toContain(">ios<");
	});

	test("says NO AGENTS when the scope is empty", async () => {
		const d = await deck(buildSnapshot([terminal("t4", "shop", "shell", { status: null })], layout(), null));
		const [first] = grid(d, 2);
		expect(first.image).toContain("NO AGENTS");
	});

	test("other keys among agent keys never take a slot", async () => {
		const d = await deck();
		const first = d.place("a", "agent", 0, 0);
		d.place("c", "command", 1, 0, { command: "/review" });
		const second = d.place("b", "agent", 2, 0);
		d.place("s", "summary", 3, 0);
		expect(first.image).toContain(">cms<");
		expect(second.image).toContain(">ios<");
	});
});

describe("Agent Summary", () => {
	test("counts agents and jumps to the blocked one first", async () => {
		const d = await deck();
		const summary = d.place("s", "summary", 0, 0);
		expect(summary.image).toContain(">4</text>");
		expect(summary.image).toContain("#ff0033");
		d.press("s");
		await settle();
		expect(d.calls).toEqual([["focusAgent", "t2"]]);
		expect(summary.image).toContain("FOCUSING…");
	});

	test("says ALL CLEAR when nothing needs attention", async () => {
		const only = [terminal("t1", "shop", "cms", { status: { state: "working" } })];
		const d = await deck(buildSnapshot(only, layout(), { space: "shop", tab: "cms", terminal: "t1" }));
		const summary = d.place("s", "summary", 0, 0, { look: "list" });
		d.press("s");
		expect(d.calls).toEqual([]);
		expect(summary.image).toContain("ALL CLEAR");
	});

	test("holding it opens the Herdr Deck profile instead", async () => {
		const d = await deck();
		d.place("s", "summary", 0, 0);
		d.hold("s");
		await settle();
		expect(d.switches).toEqual([["dev1", DECK_PROFILE]]);
		expect(d.calls).toEqual([]);
	});
});

describe("navigation", () => {
	test("Back returns to the previous profile; Open goes to the deck", async () => {
		const d = await deck();
		const back = d.place("b", "back", 0, 0);
		const open = d.place("o", "open", 1, 0);
		expect(back.image).toContain("BACK");
		expect(open.image).toContain('fill="#cdd6f4"');
		d.press("b");
		d.press("o");
		await settle();
		expect(d.switches).toEqual([
			["dev1", undefined],
			["dev1", DECK_PROFILE],
		]);
	});

	test("Scope cycles spaces, filters tiles and summary, and is saved", async () => {
		const d = await deck();
		const scope = d.place("sc", "scope", 0, 0);
		const summary = d.place("s", "summary", 1, 0);
		const tile = d.place("a", "agent", 2, 0);
		expect(scope.image).toContain(">ALL<");
		expect(scope.image).toContain("4 AGENTS");
		d.press("sc");
		expect(scope.image).toContain(">Shop<");
		expect(summary.image).toContain(">3</text>");
		d.press("sc");
		expect(scope.image).toContain(">Blog<");
		expect(scope.image).toContain("1 AGENT<");
		expect(tile.image).toContain(">rss<");
		expect(d.scopes).toEqual(["shop", "blog"]);
	});

	test("a restored scope applies before the first press", async () => {
		const d = await deck();
		d.controller.setScope("blog");
		const tile = d.place("a", "agent", 0, 0);
		expect(tile.image).toContain(">rss<");
	});
});

describe("control keys", () => {
	test("Slash Command sends to the focused agent and flashes SENT", async () => {
		const d = await deck();
		const key = d.place("c", "command", 0, 0, { command: "/review" });
		expect(key.image).toContain("&gt; cms");
		d.press("c");
		expect(key.image).toContain("SENDING…");
		await settle();
		expect(d.calls).toEqual([["send", "t1", "/review"]]);
		expect(key.image).toContain("SENT");
	});

	test("a key-up without its key-down does nothing", async () => {
		const d = await deck();
		d.place("c", "command", 0, 0, { command: "/review" });
		d.controller.keyUp("c");
		await settle();
		expect(d.calls).toEqual([]);
	});

	test("nothing is typed into a blocked agent, but Send Keys still reaches it", async () => {
		const d = await deck();
		const text = d.place("t", "text", 0, 0, { text: "go ahead", target: "t2", targetLabel: "Shop / ios" });
		d.place("k", "keys", 1, 0, { target: "t2", targetLabel: "Shop / ios" });
		d.press("t");
		d.press("k");
		await settle();
		expect(d.calls).toEqual([["sendKeys", "t2", ["esc"]]]);
		expect(text.image).toContain("BLOCKED");
	});

	test("the core's refusal shows on the key", async () => {
		const d = await deck();
		d.bridge.send = async () => {
			throw new HcError("finished", "t1 has finished");
		};
		const key = d.place("c", "command", 0, 0, { command: "/review" });
		d.press("c");
		await settle();
		expect(key.image).toContain("GONE");
	});

	test("Cycle sends consecutive values on a fast double press and saves the index", async () => {
		const d = await deck();
		const key = d.place("y", "cycle", 0, 0, { command: "/model", values: "opus, sonnet, haiku" });
		expect(key.image).toContain(">opus<");
		d.press("y");
		d.press("y");
		await settle();
		expect(d.calls).toEqual([
			["send", "t1", "/model opus"],
			["send", "t1", "/model sonnet"],
		]);
		expect(key.saved.map((s) => s.index)).toEqual([1, 2]);
		expect(key.image).toContain(">haiku<");
	});

	test("presses send one at a time, so pastes never interleave", async () => {
		const d = await deck();
		const events: string[] = [];
		d.bridge.send = async (_address: string, text: string) => {
			events.push(`start ${text}`);
			await new Promise((resolve) => setTimeout(resolve, 20));
			events.push(`end ${text}`);
		};
		d.place("y", "cycle", 0, 0, { command: "/model", values: "opus, sonnet" });
		d.press("y");
		d.press("y");
		await new Promise((resolve) => setTimeout(resolve, 80));
		expect(events).toEqual(["start /model opus", "end /model opus", "start /model sonnet", "end /model sonnet"]);
	});

	test("New Tab opens in the target agent's space and folder", async () => {
		const d = await deck();
		d.place("n", "newtab", 0, 0);
		d.press("n");
		await settle();
		expect(d.calls).toEqual([["createTab", "shop", "/nonexistent/cms"]]);
	});

	test("a pin whose agent is gone re-pins to the agent now at its place", async () => {
		const d = await deck();
		const key = d.place("c", "command", 0, 0, { command: "/review", target: "t77", targetLabel: "Shop / cart" });
		expect(key.saved.at(-1)).toMatchObject({ target: "t3", targetLabel: "Shop / cart" });
		d.press("c");
		await settle();
		expect(d.calls).toEqual([["send", "t3", "/review"]]);
	});

	test("a pin keeps up with its agent's renamed tab", async () => {
		const d = await deck();
		const key = d.place("c", "command", 0, 0, { command: "/review", target: "t3", targetLabel: "Shop / cart" });
		const doc = layout();
		doc.spaces![0].tabs![2].name = "handbook";
		const list = terminals();
		list[2].labels = { ...list[2].labels, where: "Shop / handbook" };
		d.state.snapshot = buildSnapshot(list, doc, { space: "shop", tab: "cms", terminal: "t1" });
		await d.controller.refresh();
		expect(key.image).toContain("# handbook");
		expect(key.saved.at(-1)).toMatchObject({ target: "t3", targetLabel: "Shop / handbook" });
	});

	test("with the window closed, focused-agent keys say so and stay inert", async () => {
		const d = await deck(session(null));
		const key = d.place("c", "command", 0, 0, { command: "/review" });
		expect(key.image).toContain("HERDR CLOSED");
		d.press("c");
		await settle();
		expect(d.calls).toEqual([]);
	});
});

describe("offline", () => {
	test("keys dim, ignore presses and recover", async () => {
		const d = await deck();
		const summary = d.place("s", "summary", 0, 0);
		const command = d.place("c", "command", 1, 0, { command: "/review" });
		const tile = d.place("a", "agent", 2, 0);
		d.state.snapshot = new Error("herdr-core closed the connection");
		for (let i = 0; i < 3; i++) {
			await d.controller.refresh();
		}
		expect(summary.image).toContain("OFFLINE");
		expect(summary.image).not.toMatch(/>\d+<\/text>/);
		expect(command.image).toContain("OFFLINE");
		expect(tile.image).toContain("OFFLINE");
		d.press("s");
		d.press("c");
		d.press("a");
		await settle();
		expect(d.calls).toEqual([]);

		d.state.snapshot = session();
		await d.controller.refresh();
		expect(summary.image).toContain(">4</text>");
		expect(command.image).toContain("&gt; cms");
	});
});

describe("scope colours and picker", () => {
	test("with every space shown, agent keys mark their space's colour; one space, no mark", async () => {
		const d = await deck();
		const [cms] = grid(d, 4);
		expect(cms.image).toContain('fill="#22a99a"');
		d.controller.setScope("shop");
		expect(cms.image).not.toContain("#22a99a");
	});

	test("the Scope key fills with the chosen space's colour; ALL stays dark with white text", async () => {
		const d = await deck();
		const scope = d.place("sc", "scope", 0, 0);
		expect(scope.image).not.toContain('<rect width="144" height="144"');
		expect(scope.image).toContain('fill="#ffffff" font-family="sans-serif" font-size="40" font-weight="700" text-anchor="middle">ALL<');
		d.controller.setScope("blog");
		expect(scope.image).toContain('<rect width="144" height="144" fill="#aa5500"/>');
	});

	test("holding Scope turns agent keys into spaces; pressing one applies it", async () => {
		const d = await deck();
		const scope = d.place("sc", "scope", 0, 0);
		const tiles = grid(d, 4);
		d.hold("sc");
		expect(scope.image).toContain("TAP FOR ALL");
		expect(tiles[0].image).toContain(">Shop<");
		expect(tiles[0].image).toContain("3 AGENTS");
		expect(tiles[0].image).toContain("1 NEEDS YOU");
		expect(tiles[1].image).toContain(">Blog<");
		expect(tiles[2].image).toContain("<circle");
		d.press("a1");
		expect(d.scopes).toEqual(["blog"]);
		expect(tiles[0].image).toContain(">rss<");
		expect(scope.image).toContain(">Blog<");
		await settle();
		expect(d.calls).toEqual([]);
	});

	test("every choice fills with its colour; the scope in force gets an inset ring", async () => {
		const d = await deck();
		d.controller.setScope("shop");
		d.place("sc", "scope", 0, 0);
		const [shop, blog] = grid(d, 2);
		d.hold("sc");
		expect(shop.image).toContain('<rect width="144" height="144" fill="#22a99a"/>');
		expect(blog.image).toContain('<rect width="144" height="144" fill="#aa5500"/>');
		expect(shop.image).toContain('stroke-width="6"');
		expect(blog.image).not.toContain('stroke-width="6"');
	});

	test("pressing Scope while picking goes back to all", async () => {
		const d = await deck();
		d.controller.setScope("blog");
		const scope = d.place("sc", "scope", 0, 0);
		const tiles = grid(d, 4);
		d.hold("sc");
		d.press("sc");
		expect(d.scopes).toEqual([""]);
		expect(scope.image).toContain(">ALL<");
		expect(tiles[0].image).toContain(">cms<");
	});

	test("the picker closes by itself, leaving the filter alone", async () => {
		vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
		try {
			const d = await deck();
			d.place("sc", "scope", 0, 0);
			const tiles = grid(d, 4);
			d.hold("sc");
			expect(tiles[0].image).toContain(">Shop<");
			vi.advanceTimersByTime(PICKER_TIMEOUT_MS + 10);
			expect(tiles[0].image).toContain(">cms<");
			expect(d.scopes).toEqual([]);
		} finally {
			vi.useRealTimers();
		}
	});

	test("without agent keys, holding Scope just cycles", async () => {
		const d = await deck();
		const scope = d.place("sc", "scope", 0, 0);
		d.hold("sc");
		expect(scope.image).toContain(">Shop<");
		expect(d.scopes).toEqual(["shop"]);
	});
});

describe("selection and the app in front", () => {
	test("the selected agent is highlighted only while Herdr is in front", async () => {
		const d = await deck();
		const [cms] = grid(d, 1);
		expect(cms.image).toContain('fill="#d4d6dc"/>');
		const away = session();
		away.focus = { ...away.focus!, front: false };
		d.state.snapshot = away;
		await d.controller.refresh();
		expect(cms.image).not.toContain("#d4d6dc");
		expect(cms.image).toContain('fill="#ffd000"/>');
	});
});

describe("press timing", () => {
	test("keys without a hold act on key-down, before the key is let go", async () => {
		const d = await deck();
		grid(d, 4);
		d.place("b", "back", 0, 1);
		d.controller.keyDown("a2");
		d.controller.keyDown("b");
		await settle();
		expect(d.calls).toEqual([["focusAgent", "t3"]]);
		expect(d.switches).toEqual([["dev1", undefined]]);
		d.controller.keyUp("a2");
		d.controller.keyUp("b");
		await settle();
		expect(d.calls).toHaveLength(1);
		expect(d.switches).toHaveLength(1);
	});

	test("a hold fires while the key is still down; letting go afterwards does nothing more", async () => {
		vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
		try {
			const d = await deck();
			d.place("s", "summary", 0, 0);
			d.controller.keyDown("s");
			vi.advanceTimersByTime(LONG_PRESS_MS - 50);
			expect(d.switches).toEqual([]);
			vi.advanceTimersByTime(60);
			expect(d.switches).toEqual([["dev1", DECK_PROFILE]]);
			d.controller.keyUp("s");
			expect(d.calls).toEqual([]);
			expect(d.switches).toHaveLength(1);
		} finally {
			vi.useRealTimers();
		}
	});

	test("letting go before the hold time is a tap", async () => {
		vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
		try {
			const d = await deck();
			const scope = d.place("sc", "scope", 0, 0);
			d.controller.keyDown("sc");
			vi.advanceTimersByTime(LONG_PRESS_MS - 100);
			d.controller.keyUp("sc");
			expect(scope.image).toContain(">Shop<");
			vi.advanceTimersByTime(1000);
			expect(scope.image).not.toContain("TAP FOR ALL");
		} finally {
			vi.useRealTimers();
		}
	});

	test("a key removed mid-hold never fires", async () => {
		vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
		try {
			const d = await deck();
			d.place("s", "summary", 0, 0);
			d.controller.keyDown("s");
			d.controller.remove("s");
			vi.advanceTimersByTime(LONG_PRESS_MS + 10);
			expect(d.switches).toEqual([]);
		} finally {
			vi.useRealTimers();
		}
	});
});
