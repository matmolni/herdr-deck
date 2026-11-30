/**
 * Generates the profile bundled with the plugin,
 * <uuid>.sdPlugin/profiles/Herdr Deck.streamDeckProfile, for the 15-key Stream Deck:
 *
 *   Back     Summary  Scope    Esc      New Tab     <- utility row
 *   Agent    Agent    Agent    Agent    Agent
 *   Agent    Agent    Agent    Agent    Agent
 *
 * The file is a zip of one `<uuid>.sdProfile` folder in the layout Stream
 * Deck 7+ writes (manifest Version 3.0, one folder per page named by its
 * uppercase id). UUIDs are derived from fixed names, so rebuilding gives a
 * byte-identical layout. Run: node scripts/make-profile.mjs
 */
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const REPO = join(dirname(fileURLToPath(import.meta.url)), "..");
const PLUGIN = join(REPO, readdirSync(REPO).find((name) => name.endsWith(".sdPlugin")));
const MANIFEST = JSON.parse(readFileSync(join(PLUGIN, "manifest.json"), "utf8"));
const PROFILE = MANIFEST.Profiles[0].Name;

/** A stable v4-shaped UUID from a name. */
function uuid(name) {
	const h = createHash("sha256").update(`herdr-deck/${name}`).digest("hex");
	return `${h.slice(0, 8)}-${h.slice(8, 12)}-4${h.slice(13, 16)}-a${h.slice(17, 20)}-${h.slice(20, 32)}`;
}

function action(key, coordinate, settings = {}) {
	const meta = MANIFEST.Actions.find((a) => a.UUID === `${MANIFEST.UUID}.${key}`);
	if (!meta) {
		throw new Error(`no action ${key} in the manifest`);
	}
	return {
		ActionID: uuid(`action/${coordinate}`),
		LinkedTitle: true,
		Name: meta.Name,
		Plugin: { Name: MANIFEST.Name, UUID: MANIFEST.UUID, Version: MANIFEST.Version },
		Resources: null,
		Settings: settings,
		State: 0,
		States: [{}],
		UUID: meta.UUID,
	};
}

/** The top row is utilities; the agents get the two rows below, ten keys. */
const layout = {
	"0,0": ["back"],
	"1,0": ["summary"],
	"2,0": ["scope"],
	"3,0": ["keys", { keys: "esc" }],
	"4,0": ["newtab"],
};
const actions = {};
for (let row = 0; row < 3; row++) {
	for (let col = 0; col < 5; col++) {
		const at = `${col},${row}`;
		const [key, settings] = layout[at] ?? ["agent"];
		actions[at] = action(key, at, settings);
	}
}

const profileId = uuid("profile").toUpperCase();
const pageId = uuid("page/1");
const pinnedId = uuid("page/pinned");
const page = (acts) => ({ Controllers: [{ Actions: acts, Type: "Keypad" }], Icon: "", Name: "" });

const work = mkdtempSync(join(tmpdir(), "herdr-deck-profile-"));
const root = join(work, `${profileId}.sdProfile`);
for (const [id, content] of [
	[pageId, page(actions)],
	[pinnedId, page({})],
]) {
	const dir = join(root, "Profiles", id.toUpperCase());
	mkdirSync(join(dir, "Images"), { recursive: true });
	writeFileSync(join(dir, "manifest.json"), JSON.stringify(content));
}
writeFileSync(
	join(root, "manifest.json"),
	JSON.stringify({
		Device: { Model: "20GBA9901", UUID: "" },
		Name: "Herdr Deck",
		Pages: { Current: pageId, Default: pinnedId, Pages: [pageId] },
		Version: "3.0",
	}),
);

const out = join(PLUGIN, `${PROFILE}.streamDeckProfile`);
mkdirSync(dirname(out), { recursive: true });
rmSync(out, { force: true });
execFileSync("zip", ["-q", "-r", "-X", out, `${profileId}.sdProfile`], { cwd: work });
rmSync(work, { recursive: true, force: true });
console.log(`wrote ${out}`);
