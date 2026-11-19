/**
 * End-to-end run of the built plugin bundle against a fake Stream Deck
 * host. No device, no Elgato app, no human.
 *
 *   npm run build && npm run e2e
 *
 * Sandbox mode (default): an isolated herdr-core (its own HC_SESSION and
 * state folder, never your real one) running small stand-in agents that
 * report OSC 7501 status, the app's labels and layout document written the
 * way the Herdr app writes them, and a stand-in window socket that records
 * the commands the deck sends. Keys are placed in the bundled profile's
 * layout, pressed the way a person would, and checked.
 *
 * Live mode (E2E_LIVE=1): read-only. The plugin talks to your real core
 * and window; keys are placed and rendered, never pressed.
 *
 * Env:
 *   HC_BIN      hc binary (default: ~/.local/bin/hc, else hc on PATH)
 *   E2E_NODE    node binary for the plugin (default: the Elgato app's Node 24, else this node)
 *   E2E_OUT     artifact directory (default: e2e-out/)
 *   E2E_ROOT    scratch folder; keep it short, socket paths are capped near 104 bytes (default: .e2e/)
 *
 * Artifacts: board PNGs per phase, messages.jsonl, summary.json. Exit code 1 on any failure.
 */
import { execFileSync } from "node:child_process";
import { chmodSync, cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import net from "node:net";
import { homedir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import { FakeStreamDeck, sleep, STREAM_DECK_15 } from "./fake-streamdeck.mjs";
import { renderBoard } from "./render-board.mjs";

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = join(HERE, "..", "..");
const PLUGIN_SRC = join(REPO, "plugin");
const MANIFEST = JSON.parse(readFileSync(join(PLUGIN_SRC, "manifest.json"), "utf8"));
const UUID = (name) => `${MANIFEST.UUID}.${name}`;
const LIVE = process.env.E2E_LIVE === "1";
const HC_BIN = process.env.HC_BIN ?? (existsSync(join(homedir(), ".local/bin/hc")) ? join(homedir(), ".local/bin/hc") : "hc");

const COLORS = { focused: '<rect width="144" height="144" fill="#d4d6dc"/>', working: "#ffd000", blocked: "#ff0033", unseen: "#00e5c8", busy: "#0080ff" };

const out = resolve(process.env.E2E_OUT ?? join(REPO, LIVE ? "e2e-out-live" : "e2e-out"));
rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });
const scratch = resolve(process.env.E2E_ROOT ?? join(REPO, ".e2e"));
mkdirSync(scratch, { recursive: true });
const root = mkdtempSync(join(scratch, "r"));

const results = [];
function check(name, ok, detail = "") {
	results.push({ name, ok: Boolean(ok), detail });
	console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? `  — ${detail}` : ""}`);
}
async function phase(name, fn) {
	console.log(`----  ${name}`);
	try {
		await fn();
	} catch (err) {
		check(`phase ${name} completed`, false, String(err?.message ?? err));
	}
}

function elgatoNode() {
	const base = join(homedir(), "Library", "Application Support", "com.elgato.StreamDeck", "NodeJS");
	try {
		const major = `${MANIFEST.Nodejs?.Version ?? "24"}.`;
		const latest = readdirSync(base)
			.filter((v) => v.startsWith(major))
			.sort((a, b) => a.localeCompare(b, undefined, { numeric: true }))
			.at(-1);
		const bin = latest && join(base, latest, "node");
		return bin && existsSync(bin) ? bin : undefined;
	} catch {
		return undefined;
	}
}

// ---- a sandbox herdr-core --------------------------------------------------
const SESSION = "hde";
const coreEnv = {
	...process.env,
	HC_SESSION: SESSION,
	XDG_STATE_HOME: join(root, "s"),
	XDG_CONFIG_HOME: join(root, "c"),
	XDG_DATA_HOME: join(root, "d"),
};
for (const key of ["HC_TERMINAL_ID", "HC_TERMINAL_SOCKET", "HC_SCOPE", "HC_SOCKET"]) {
	delete coreEnv[key];
}
const coreSocket = join(root, "s", "herdr-core", SESSION, `${SESSION}.sock`);

function hc(...args) {
	return execFileSync(HC_BIN, args, { env: coreEnv, encoding: "utf8" });
}

/** One JSON-RPC call to the sandbox core. */
function rpc(method, params) {
	return new Promise((resolvePromise, reject) => {
		const socket = net.connect(coreSocket);
		let buf = "";
		socket.on("error", reject);
		socket.on("data", (chunk) => {
			buf += chunk;
			const cut = buf.indexOf("\n");
			if (cut >= 0) {
				const reply = JSON.parse(buf.slice(0, cut));
				socket.destroy();
				reply.error ? reject(new Error(`${method}: ${reply.error.message}`)) : resolvePromise(reply.result);
			}
		});
		socket.write(JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }) + "\n");
	});
}

/**
 * A stand-in agent: reports `start` as its status, then for each line it
 * is sent prints "got: <line>", works for a second and reports done.
 */
const agentScript = join(root, "agent.sh");
writeFileSync(
	agentScript,
	`#!/bin/sh
st() { printf '\\033]7501;app=fake:%s\\007' "$1"; }
case "$1" in
  done) st state=working; sleep 0.3; st state=done ;;
  *) st "$1" ;;
esac
while IFS= read -r line; do
  echo "got: $line"
  st state=working; sleep 1; st state=done
done
`,
);
chmodSync(agentScript, 0o755);

// ---- a stand-in Herdr window ----------------------------------------------
const appHome = join(root, "a");
mkdirSync(appHome, { recursive: true });
// Space colours the way the Herdr app keeps them for its mods.
writeFileSync(join(appHome, "shared.json"), JSON.stringify({ "space.colors": { shop: "ansi6", blog: "ansi3" } }));
const windowState = { focus: { space: "shop", tab: "cms", agent: null }, commands: [] };
let windowServer;
function startWindow(byAddress) {
	windowServer = net.createServer((socket) => {
		let buf = "";
		socket.on("error", () => {});
		socket.on("data", (chunk) => {
			buf += chunk;
			const cut = buf.indexOf("\n");
			if (cut < 0) {
				return;
			}
			const request = JSON.parse(buf.slice(0, cut));
			let reply = { ok: true };
			if ("status" in request) {
				reply = { zoom: 1, ...windowState.focus };
			} else if ("do" in request) {
				windowState.commands.push(request);
				if (request.do === "agent.focus") {
					const where = byAddress.get(request.args.terminal);
					if (!where) {
						reply = { error: `agent.focus: no terminal ${request.args.terminal}` };
					} else {
						windowState.focus = { space: where.space, tab: where.tab, agent: request.args.terminal };
					}
				}
			} else {
				reply = { error: "expected { do }, { ls }, { commands } or { status }" };
			}
			socket.end(JSON.stringify(reply) + "\n");
		});
	});
	return new Promise((r) => windowServer.listen(join(appHome, "herdr-app.sock"), r));
}

// ---- stage the bundle like an installed plugin -----------------------------
const pluginDir = join(root, `${MANIFEST.UUID}.sdPlugin`);
cpSync(PLUGIN_SRC, pluginDir, { recursive: true, filter: (src) => !/\/logs(\/|$)/.test(src.slice(PLUGIN_SRC.length)) });
if (!existsSync(join(pluginDir, MANIFEST.CodePath))) {
	throw new Error(`no ${MANIFEST.CodePath} in ${PLUGIN_SRC}; run npm run build first`);
}

/** The plugin gets a launchd-like minimal environment, not the caller's. */
const pluginEnv = {
	HOME: homedir(),
	USER: process.env.USER ?? "",
	TMPDIR: process.env.TMPDIR ?? "/tmp",
	PATH: "/usr/bin:/bin:/usr/sbin:/sbin",
	HERDR_DECK_NO_RAISE: "1",
	// The sandbox's stand-in window is not a real app that can be in front.
	...(LIVE ? {} : { HERDR_DECK_NO_FRONT: "1" }),
	...(LIVE ? {} : { HC_SESSION: SESSION, XDG_STATE_HOME: coreEnv.XDG_STATE_HOME, HERDR_APP_HOME: appHome }),
};

// The bundled profile's layout: a utility row, then ten agent tiles.
const LAYOUT = {
	"0,0": ["back"],
	"1,0": ["summary"],
	"2,0": ["scope"],
	"3,0": ["keys", { keys: "esc" }],
	"4,0": ["newtab"],
};
const keys = [];
for (let row = 0; row < 3; row++) {
	for (let column = 0; column < 5; column++) {
		const [kind, settings = {}] = LAYOUT[`${column},${row}`] ?? ["agent"];
		keys.push({ context: `k${column}${row}`, kind, column, row, settings });
	}
}
const tile = (column, row) => `k${column}${row}`;

let host;
function board(name, title) {
	const cells = keys.map((key) => ({ column: key.column, row: key.row, svg: host.image(key.context)?.text }));
	const png = renderBoard({
		columns: 5,
		rows: 3,
		cells,
		title,
		svgFile: join(out, `${name}.svg`),
		pngFile: join(out, `${name}.png`),
	});
	console.log(`      board: ${png}`);
}
const text = (context) => host.image(context)?.text ?? "";

let coreStarted = false;
try {
	if (!LIVE) {
		await phase("sandbox core", async () => {
			hc("server", "start");
			coreStarted = true;
			const run = async (name, space, tab, where, start, extra = {}) => {
				const term = await rpc("terminal.run", {
					argv: start === null ? ["sh"] : [agentScript, start],
					name,
					cwd: REPO,
					no_parent: true,
					labels: { "herdr.space": space, "herdr.tab": tab, "herdr.seen": "0", where, ...extra },
				});
				return term.address;
			};
			const cms = await run("cms", "shop", "tb-cms", "Shop / cms", "state=idle");
			const ios = await run("ios", "shop", "tb-ios", "Shop / ios", "state=blocked:kind=permission");
			const cart = await run("cart", "shop", "tb-cart", "Shop / cart", "done");
			const shell = await run("shell", "shop", "tb-shell", "Shop / shell", null);
			const rss = await run("rss", "blog", "tb-rss", "Blog / rss", "state=idle");
			const tab = (id, name, terminal) => ({ id, name, root: { type: "row", children: [{ type: "block", content: { terminal } }] } });
			await rpc("doc.set", {
				name: "herdr-app",
				version: 0,
				value: {
					spaces: [
						{ id: "shop", name: "Shop", tabs: [tab("tb-cms", "cms", cms), tab("tb-ios", "ios", ios), tab("tb-cart", "cart", cart), tab("tb-shell", "shell", shell)] },
						{ id: "blog", name: "Blog", tabs: [tab("tb-rss", "rss", rss)] },
					],
				},
			});
			await sleep(800);
			const listed = await rpc("terminal.list", {});
			const byName = Object.fromEntries(listed.terminals.map((t) => [t.name, t]));
			check("stand-in agents report status", byName.ios?.status?.state === "blocked" && byName.cart?.status?.state === "done", JSON.stringify(Object.fromEntries(Object.entries(byName).map(([n, t]) => [n, t.status?.state ?? null]))));
			check("a blocked agent's kind reaches the core", byName.ios?.status?.kind === "permission", String(byName.ios?.status?.kind));
			check("cart finished a turn nobody has seen", (byName.cart?.turn ?? 0) > 0, `turn ${byName.cart?.turn}`);
			windowState.focus = { space: "shop", tab: "tb-cms", agent: cms };
			globalThis.addr = { cms, ios, cart, shell, rss };
			await startWindow(
				new Map([
					[cms, { space: "shop", tab: "tb-cms" }],
					[ios, { space: "shop", tab: "tb-ios" }],
					[cart, { space: "shop", tab: "tb-cart" }],
					[rss, { space: "blog", tab: "tb-rss" }],
				]),
			);
		});
	}

	host = new FakeStreamDeck({
		pluginDir,
		nodeBin: process.env.E2E_NODE ?? elgatoNode() ?? process.execPath,
		nodeArgs: ["--no-global-search-paths", "--enable-source-maps"],
		env: pluginEnv,
		devices: [STREAM_DECK_15],
	});
	await host.start();

	await phase("place the bundled profile", async () => {
		for (const key of keys) {
			host.willAppear({ context: key.context, action: UUID(key.kind), coordinates: { column: key.column, row: key.row }, settings: key.settings });
		}
		await host.waitFor(() => !text(tile(0, 1)).includes("CONNECTING") && text(tile(0, 1)), 8000, "first agent tile");
		await sleep(LIVE ? 2500 : 1500);
		await host.waitForQuiet(800, 8000);
		board("01-placed", LIVE ? "live: your Herdr" : "sandbox: placed");
		if (LIVE) {
			await host.press(tile(2, 0), 700);
			await host.waitFor(() => text(tile(2, 0)).includes("TAP FOR ALL"), 3000, "picker open");
			await host.waitForQuiet(500, 5000);
			board("02-picker", "live: scope picker");
			await host.press(tile(0, 1));
			await host.waitFor(() => !text(tile(2, 0)).includes("TAP FOR ALL"), 3000, "picker closed");
			await host.waitForQuiet(500, 5000);
			board("03-first-space", "live: first space picked");
			await host.press(tile(2, 0), 700);
			await host.waitFor(() => text(tile(2, 0)).includes("TAP FOR ALL"), 3000, "picker open again");
			await host.press(tile(2, 0));
			await host.waitFor(() => !text(tile(2, 0)).includes("TAP FOR ALL"), 3000, "back to all");
			await host.waitForQuiet(500, 5000);
			const tiles = keys.filter((k) => k.kind === "agent").map((k) => text(k.context));
			const agentTiles = tiles.filter((t) => /y="22" fill="[^"]+" font-family="sans-serif" font-size="18"/.test(t));
			check("live agents render", agentTiles.length > 0, `${agentTiles.length} agent tiles`);
			return;
		}
		check("agents fill in Herdr's order", text(tile(0, 1)).includes(">cms<") && text(tile(1, 1)).includes(">ios<") && text(tile(2, 1)).includes(">cart<") && text(tile(3, 1)).includes(">rss<"));
		check("the plain shell gets no tile", !keys.some((k) => text(k.context).includes(">shell<")));
		check("focused agent is green", text(tile(0, 1)).includes(COLORS.focused));
		check("blocked agent is red and says why", text(tile(1, 1)).includes(COLORS.blocked) && text(tile(1, 1)).includes("PERMISSION"));
		check("unseen finished turn is teal", text(tile(2, 1)).includes(COLORS.unseen) && text(tile(2, 1)).includes("· NEW"));
		check("summary counts in a ring with a blocked segment", text(tile(1, 0)).includes(">4</text>") && text(tile(1, 0)).includes(COLORS.blocked));
		check("scope starts at ALL", text(tile(2, 0)).includes(">ALL<"));
		check("back key drawn", text(tile(0, 0)).includes("BACK"));
		check("utility row: interrupt and new tab target the focused agent", text(tile(3, 0)).includes(">esc<") && text(tile(4, 0)).includes(">+<") && text(tile(3, 0)).includes("&gt; cms"));
		check("agents start on the second row", !text(tile(3, 0)).includes(">cms<") && text(tile(0, 1)).includes(">cms<"));
		check("agent keys mark their space's colour under ALL", text(tile(0, 1)).includes("#22a99a") && text(tile(3, 1)).includes("#e3814f"));
	});

	if (!LIVE) {
		const { ios, cart, cms } = globalThis.addr;

		await phase("summary jumps to the blocked agent", async () => {
			await host.press(tile(1, 0));
			await host.waitFor(() => windowState.commands.some((c) => c.do === "agent.focus" && c.args.terminal === ios), 3000, "agent.focus ios");
			await host.waitFor(() => text(tile(1, 1)).includes(COLORS.focused), 4000, "ios turns green");
			check("summary press focused the blocked agent", true);
		});

		await phase("a tile press shows its agent", async () => {
			await host.press(tile(2, 1));
			await host.waitFor(() => windowState.focus.agent === cart, 3000, "focus cart");
			await host.waitFor(() => text(tile(2, 1)).includes(COLORS.focused), 4000, "cart turns green");
			check("tile press focused cart", true);
		});

		await phase("control keys send through the core", async () => {
			host.willAppear({ context: "cmd", action: UUID("command"), coordinates: { column: 9, row: 9 }, settings: { command: "/hello" } });
			host.willAppear({ context: "pin", action: UUID("text"), coordinates: { column: 8, row: 9 }, settings: { text: "yes", target: ios, targetLabel: "Shop / ios" } });
			await host.waitFor(() => text("cmd").includes("&gt; cart"), 3000, "command targets focused cart");
			await host.press("cmd");
			await host.waitFor(() => text("cmd").includes("SENT"), 20000, "SENT");
			const screen = hc("read", "--lines", "20", cart);
			check("the focused agent received the command", screen.includes("got: /hello"), screen.trim().split("\n").slice(-2).join(" | "));
			await host.press("pin");
			await host.waitFor(() => text("pin").includes("BLOCKED"), 5000, "BLOCKED");
			const webScreen = hc("read", "--lines", "20", ios);
			check("nothing was typed into the blocked agent", !webScreen.includes("got: yes"));
			await host.waitFor(() => text(tile(2, 1)).includes(COLORS.focused) && text(tile(2, 1)).includes("DONE"), 8000, "cart back to done");
			board("02-after-send", "sandbox: after sending /hello to cart");
		});

		await phase("scope narrows the deck", async () => {
			await host.press(tile(2, 0));
			await host.waitFor(() => text(tile(2, 0)).includes(">Shop<"), 3000, "scope Shop");
			check("Shop scope counts three agents", text(tile(1, 0)).includes(">3</text>"));
			await host.press(tile(2, 0));
			await host.waitFor(() => text(tile(2, 0)).includes(">Blog<"), 3000, "scope Blog");
			check("Blog scope shows only rss", text(tile(0, 1)).includes(">rss<") && !keys.some((k) => text(k.context).includes(">cms<")));
			check("scope is saved plugin-wide", host.globalSettings?.scope === "blog", JSON.stringify(host.globalSettings));
			board("03-scope-blog", "sandbox: scope Blog");
			await host.press(tile(2, 0));
			await host.waitFor(() => text(tile(2, 0)).includes(">ALL<"), 3000, "scope ALL");
		});

		await phase("scope picker", async () => {
			await host.press(tile(2, 0), 700);
			await host.waitFor(() => text(tile(2, 0)).includes("TAP FOR ALL"), 3000, "picker open");
			check("holding Scope lists the spaces on the agent keys", text(tile(0, 1)).includes(">Shop<") && text(tile(1, 1)).includes(">Blog<"));
			check("each space key carries its colour and agent count", text(tile(0, 1)).includes("#22a99a") && text(tile(0, 1)).includes("3 AGENTS"));
			board("06-picker", "sandbox: scope picker");
			await host.press(tile(1, 1));
			await host.waitFor(() => text(tile(2, 0)).includes(">Blog<"), 3000, "scope Blog");
			check("pressing a space applies it", text(tile(0, 1)).includes(">rss<") && host.globalSettings?.scope === "blog");
			check("the Scope key takes the space's colour", text(tile(2, 0)).includes("#e3814f"));
			check("one space shown: no colour mark on agent keys", !text(tile(0, 1)).includes("#e3814f"));
			await host.press(tile(2, 0), 700);
			await host.waitFor(() => text(tile(2, 0)).includes("TAP FOR ALL"), 3000, "picker open again");
			await host.press(tile(2, 0));
			await host.waitFor(() => text(tile(2, 0)).includes(">ALL<") && !text(tile(2, 0)).includes("TAP FOR ALL"), 3000, "scope ALL");
			await host.waitFor(() => host.globalSettings?.scope === "", 3000, "scope saved");
			check("pressing Scope in the picker goes back to all", text(tile(0, 1)).includes(">cms<"));
		});

		await phase("profile navigation", async () => {
			host.willAppear({ context: "open", action: UUID("open"), coordinates: { column: 7, row: 9 } });
			await host.press(tile(0, 0));
			await host.press("open");
			await sleep(300);
			const switches = host.messagesFromPlugin("switchToProfile").map((m) => m.msg.payload ?? {});
			check("Back asks for the previous profile", switches[0] && switches[0].profile === undefined, JSON.stringify(switches));
			check("Open asks for the bundled profile", switches[1]?.profile === "profiles/Herdr Deck", JSON.stringify(switches[1]));
			// Hold well past the threshold: the switch must arrive while the key is still down.
			await host.press(tile(1, 0), 1500);
			await sleep(300);
			const held = host.messagesFromPlugin("switchToProfile");
			check("holding the summary opens the bundled profile", held[2]?.msg.payload?.profile === "profiles/Herdr Deck", JSON.stringify(held[2]?.msg.payload));
			const released = host.log.filter((e) => e.dir === "out" && e.msg.event === "keyUp" && e.msg.context === tile(1, 0)).at(-1);
			check("the hold fires before the key is let go", held[2] && released && held[2].t < released.t, `switch at ${held[2]?.t} ms, key-up at ${released?.t} ms`);
		});

		await phase("live status reaches the keys", async () => {
			await rpc("terminal.send", { terminal: cms, text: "work please" });
			await host.waitFor(() => text(tile(0, 1)).includes(COLORS.working), 8000, "cms turns yellow");
			check("a working agent turns yellow", true);
		});

		await phase("offline", async () => {
			hc("server", "stop");
			coreStarted = false;
			await host.waitFor(() => text(tile(0, 1)).includes("OFFLINE"), 12000, "HERDR OFFLINE");
			check("losing the core shows HERDR OFFLINE", true);
			board("04-offline", "sandbox: core stopped");
		});
	}

	const pings = [];
	for (let i = 0; i < 3; i++) {
		pings.push(await host.ping());
	}
	check("plugin stays responsive", Math.max(...pings) < 200, `${pings.map((p) => p.toFixed(1)).join(", ")} ms`);
} finally {
	if (host) {
		writeFileSync(join(out, "messages.jsonl"), host.log.map((entry) => JSON.stringify(entry)).join("\n"));
		if (host.stderr.trim()) {
			writeFileSync(join(out, "plugin-stderr.txt"), host.stderr);
		}
		await host.stop();
	}
	windowServer?.close();
	if (coreStarted) {
		try {
			hc("server", "stop");
		} catch {
			// already gone
		}
	}
	rmSync(root, { recursive: true, force: true });
	writeFileSync(join(out, "summary.json"), JSON.stringify(results, null, 2));
	const failed = results.filter((r) => !r.ok);
	console.log(`\n${results.length - failed.length}/${results.length} checks passed; artifacts in ${out}`);
	process.exitCode = failed.length ? 1 : 0;
}
