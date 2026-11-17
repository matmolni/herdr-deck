/**
 * SVG key images. Palette is Catppuccin Mocha, matching Herdr's default
 * theme family.
 */
import type { GitInfo } from "./bridge";
import { type FooterItem, footerRow } from "./glyphs";
import type { Term } from "./model";
import { RAM_SVG } from "./ram";
import type { AgentState, Counts } from "./state";

const COL_BG = "#1e1e2e";
const COL_SURFACE = "#313244";
const COL_TEXT = "#cdd6f4";
const COL_SUBTEXT = "#a6adc8";
const COL_RED = "#f38ba8";
const COL_PEACH = "#fab387";
const COL_YELLOW = "#f9e2af";
const COL_GREEN = "#a6e3a1";
const COL_BLUE = "#89b4fa";
const COL_MAUVE = "#cba6f7";
const COL_OVERLAY = "#6c7086";
const COL_TEAL = "#94e2d5";

export type TileOpts = {
	dim?: boolean;
	focused?: boolean;
	footer?: string;
	footerRed?: boolean;
};

/**
 * Base64 is the one data-URL form both Elgato's setImage contract and stock
 * OpenDeck render reliably.
 */
function dataUrl(svg: string): string {
	return `data:image/svg+xml;base64,${Buffer.from(svg).toString("base64")}`;
}

function esc(s: string): string {
	return s.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
}

function truncate(s: string, maxChars: number): string {
	const chars = [...s];
	if (chars.length <= maxChars) {
		return s;
	}
	return chars.slice(0, maxChars - 1).join("") + "…";
}

/**
 * The agent's name as large as a 72-pixel key allows: short names large,
 * longer ones smaller, and names too long for one line split at a dash,
 * space or dot into two ("user-" / "management") before anything is cut.
 */
export function fitName(name: string): { lines: string[]; size: number } {
	const chars = [...name];
	if (chars.length <= 7) {
		return { lines: [name], size: 34 };
	}
	if (chars.length <= 9) {
		return { lines: [name], size: 28 };
	}
	if (chars.length <= 11) {
		return { lines: [name], size: 23 };
	}
	let best: string[] | undefined;
	for (let i = 1; i < chars.length - 1; i++) {
		if (!/[-_. ]/.test(chars[i])) {
			continue;
		}
		const head = chars.slice(0, chars[i] === " " ? i : i + 1).join("");
		const tail = chars.slice(i + 1).join("");
		const worst = Math.max([...head].length, [...tail].length);
		if (worst <= 10 && (!best || worst < Math.max(...best.map((l) => [...l].length)))) {
			best = [head, tail];
		}
	}
	if (best) {
		return { lines: best, size: 24 };
	}
	return { lines: [truncate(name, 12)], size: 21 };
}

/** Background for each state; the light fields take dark text. */
const FIELD: Record<AgentState, string> = {
	blocked: COL_RED,
	error: COL_PEACH,
	working: COL_YELLOW,
	busy: COL_BLUE,
	unseen: COL_TEAL,
	idle: COL_BG,
};

/** The word naming the state, so it is never carried by colour alone. */
function stateWord(agent: Term, state: AgentState): string {
	switch (state) {
		case "blocked":
			return agent.kind ? agent.kind.toUpperCase() : "BLOCKED";
		case "error":
			return "ERROR";
		case "working":
			return agent.progress != null ? `WORKING ${agent.progress}%` : "WORKING";
		case "unseen":
			return `${(agent.status || "done").toUpperCase()} · NEW`;
		default:
			return (agent.status || "idle").toUpperCase();
	}
}

/**
 * One agent, sized for the MK.2's 72-pixel keys. The whole background
 * carries its state: green while the window shows it, red blocked, peach
 * error, yellow working, blue when its sub-agents still work, teal for a
 * finished turn nobody has looked at, plain otherwise. Text: the space in
 * the corner, the agent's name as large as it fits, its session title (or
 * repository), and a footer naming the state.
 */
export function agentTile(agent: Term, state: AgentState, info: GitInfo, opt: TileOpts = {}): string {
	let background = COL_BG;
	let foreground = COL_TEXT;
	let sub = COL_SUBTEXT;
	if (!opt.dim) {
		background = opt.focused ? COL_GREEN : FIELD[state];
		if (background !== COL_BG) {
			[foreground, sub] = [COL_BG, COL_SURFACE];
		}
	}
	const second = agent.title || (info.repo !== agent.name ? info.repo : "");
	let footer = opt.footer ?? "";
	let items: FooterItem[] = [];
	if (!footer && !opt.dim) {
		if (state === "busy") {
			items = [{ glyph: "subagents", text: String(agent.subagents) }];
		} else {
			footer = stateWord(agent, state);
		}
	}
	const footerColor = opt.footerRed ? (background === COL_RED ? COL_BG : COL_RED) : sub;

	let svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 144 144">`;
	if (background !== COL_BG) {
		svg += `<rect width="144" height="144" fill="${background}"/>`;
	}
	if (opt.dim) {
		svg += `<g opacity="0.45">`;
	}
	svg += `<text x="8" y="22" fill="${sub}" font-family="sans-serif" font-size="18" font-weight="700">${esc(truncate(agent.spaceName.toUpperCase(), 11))}</text>`;
	const name = fitName(agent.name);
	const two = name.lines.length === 2;
	name.lines.forEach((line, i) => {
		const y = two ? 58 + i * 26 : 68 + name.size / 3;
		svg += `<text x="72" y="${round(y)}" fill="${foreground}" font-family="sans-serif" font-size="${name.size}" font-weight="700" text-anchor="middle">${esc(line)}</text>`;
	});
	if (second) {
		svg += `<text x="72" y="${two ? 110 : 108}" fill="${sub}" font-family="sans-serif" font-size="18" text-anchor="middle">${esc(truncate(second, 13))}</text>`;
	}
	if (opt.dim) {
		svg += `</g>`;
	}
	if (items.length) {
		svg += footerRow(items, 130, COL_BG);
	} else if (footer) {
		svg += `<text x="72" y="138" fill="${footerColor}" font-family="sans-serif" font-size="19" font-weight="700" text-anchor="middle">${esc(truncate(footer, 12))}</text>`;
	}
	svg += `</svg>`;
	return dataUrl(svg);
}

/** Summary order and colours: what needs you first. */
const STATES: { state: AgentState; colour: string; word: string }[] = [
	{ state: "blocked", colour: COL_RED, word: "BLOCKED" },
	{ state: "error", colour: COL_PEACH, word: "ERROR" },
	{ state: "working", colour: COL_YELLOW, word: "WORKING" },
	{ state: "busy", colour: COL_BLUE, word: "BUSY" },
	{ state: "unseen", colour: COL_TEAL, word: "NEW" },
	{ state: "idle", colour: COL_OVERLAY, word: "IDLE" },
];

export type SummaryLook = "list" | "ring";

export type SummaryOpts = {
	dim?: boolean;
	footer?: string;
	footerRed?: boolean;
};

function polar(cx: number, cy: number, r: number, degrees: number): string {
	const radians = ((degrees - 90) * Math.PI) / 180;
	return `${round(cx + r * Math.cos(radians))} ${round(cy + r * Math.sin(radians))}`;
}

/** Arcs drawn as paths: dash patterns differ between the hosts' renderers. */
function ring(counts: Counts | null, cx: number, cy: number, r: number, width: number): string {
	const present = counts ? STATES.filter((s) => counts[s.state] > 0) : [];
	if (!counts || counts.total === 0) {
		return `<circle cx="${cx}" cy="${cy}" r="${r}" fill="none" stroke="${COL_SURFACE}" stroke-width="${width}"/>`;
	}
	if (present.length === 1) {
		return `<circle cx="${cx}" cy="${cy}" r="${r}" fill="none" stroke="${present[0].colour}" stroke-width="${width}"/>`;
	}
	const gap = 4;
	let start = 0;
	let svg = "";
	for (const s of present) {
		const sweep = (360 * counts[s.state]) / counts.total;
		const from = start + gap / 2;
		const to = start + sweep - gap / 2;
		const large = to - from > 180 ? 1 : 0;
		svg += `<path d="M${polar(cx, cy, r, from)}A${r} ${r} 0 ${large} 1 ${polar(cx, cy, r, to)}" fill="none" stroke="${s.colour}" stroke-width="${width}"/>`;
		start += sweep;
	}
	return svg;
}

/** Text that fits inside the ring's hole, or across a list key: a flash, or why there are no counts. */
function centreMessage(message: string, colour: string): string {
	const size = [...message].length <= 8 ? 17 : 14;
	return text(72, 72 + size / 3, truncate(message, 11), size, colour, 700);
}

function summaryList(counts: Counts): string {
	const rows = STATES.filter((s) => counts[s.state] > 0).slice(0, 5);
	if (rows.length === 0) {
		return centreMessage("NO AGENTS", COL_OVERLAY);
	}
	const pitch = 27;
	let cy = 72 - ((rows.length - 1) * pitch) / 2;
	let svg = "";
	for (const row of rows) {
		svg += `<rect x="6" y="${round(cy - 9)}" width="18" height="18" rx="3" fill="${row.colour}"/>`;
		svg += `<text x="58" y="${round(cy + 8)}" fill="${COL_TEXT}" font-family="sans-serif" font-size="24" font-weight="700" text-anchor="end">${counts[row.state]}</text>`;
		svg += `<text x="64" y="${round(cy + 6)}" fill="${COL_SUBTEXT}" font-family="sans-serif" font-size="16" font-weight="700">${row.word}</text>`;
		cy += pitch;
	}
	return svg;
}

/**
 * One key counting every agent in scope, by state: a ring filling the key
 * with the total in its hole, or a list of the non-zero states. Colours
 * carry the meaning, so there is no footer; a press's feedback (FOCUSING…,
 * ALL CLEAR) and the reason for missing counts (CONNECTING, OFFLINE) show
 * in the centre instead. Without counts there are never stale numbers.
 */
export function summaryTile(counts: Counts | null, look: SummaryLook, opt: SummaryOpts = {}): string {
	let svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 144 144">`;
	if (opt.dim) {
		svg += `<g opacity="0.45">`;
	}
	const message = opt.footer ? centreMessage(opt.footer, opt.footerRed ? COL_RED : COL_TEXT) : "";
	if (look === "list" && counts) {
		svg += message || summaryList(counts);
	} else {
		svg += ring(counts, 72, 72, 55, 22);
		svg += message || text(72, 88, counts ? String(counts.total) : "–", 46, COL_TEXT, 700);
	}
	if (opt.dim) {
		svg += `</g>`;
	}
	svg += `</svg>`;
	return dataUrl(svg);
}

export type ControlFace = {
	caption: string;
	value: string;
	footer: string;
	tone: "blue" | "green" | "mauve";
	dim?: boolean;
	flash?: { text: string; ok: boolean };
};

const TONE: Record<ControlFace["tone"], string> = { blue: COL_BLUE, green: COL_GREEN, mauve: COL_MAUVE };

/** Splits a long value onto two lines at a space, when one exists. */
function valueLines(value: string): string[] {
	const chars = [...value];
	if (chars.length <= 9) {
		return [value];
	}
	const cut = value.lastIndexOf(" ", 10);
	if (cut > 0) {
		return [truncate(value.slice(0, cut), 10), truncate(value.slice(cut + 1).trim(), 10)];
	}
	return [truncate(value, 10)];
}

/**
 * A control key: what it does in small caps at the top, the command or
 * value large in the middle, and where a press goes at the bottom. A flash
 * replaces the footer briefly after a press.
 */
export function controlTile(face: ControlFace): string {
	const colour = TONE[face.tone];
	let svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 144 144">`;
	if (face.dim) {
		svg += `<g opacity="0.45">`;
	}
	svg += `<text x="8" y="22" fill="${COL_SUBTEXT}" font-family="sans-serif" font-size="16" font-weight="700">${esc(truncate(face.caption.toUpperCase(), 13))}</text>`;
	const lines = valueLines(face.value);
	if (lines.length === 2) {
		svg += text(72, 66, lines[0], 24, colour, 700);
		svg += text(72, 94, lines[1], 24, colour, 700);
	} else {
		const length = [...lines[0]].length;
		const size = length <= 1 ? 64 : length <= 4 ? 40 : length <= 7 ? 30 : 24;
		svg += text(72, 74 + size / 3, lines[0], size, colour, 700);
	}
	if (face.dim) {
		svg += `</g>`;
	}
	if (face.flash) {
		svg += text(72, 135, truncate(face.flash.text, 14), 17, face.flash.ok ? COL_GREEN : COL_RED, 700);
	} else if (face.footer) {
		svg += text(72, 135, truncate(face.footer, 14), 17, COL_SUBTEXT, 700);
	}
	svg += `</svg>`;
	return dataUrl(svg);
}

function text(x: number, y: number, value: string, size: number, colour: string, weight: number): string {
	return `<text x="${x}" y="${round(y)}" fill="${colour}" font-family="sans-serif" font-size="${size}" font-weight="${weight}" text-anchor="middle">${esc(value)}</text>`;
}

function round(n: number): number {
	return Number(n.toFixed(2));
}

/**
 * One of the two pager controls: a large arrow with the page indicator
 * below. accent highlights the arrow when the focused agent lies in its
 * direction; dim marks it inert while offline.
 */
export function pagerTile(left: boolean, current: number, total: number, accent: boolean, dim: boolean): string {
	const arrow = left ? "←" : "→";
	const arrowColor = accent ? COL_GREEN : COL_TEXT;
	let svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 144 144">`;
	if (dim) {
		svg += `<g opacity="0.45">`;
	}
	svg += `<text x="72" y="82" fill="${arrowColor}" font-family="sans-serif" font-size="58" font-weight="700" text-anchor="middle">${arrow}</text>`;
	svg += `<text x="72" y="128" fill="${COL_SUBTEXT}" font-family="sans-serif" font-size="24" font-weight="700" text-anchor="middle">${current}/${total}</text>`;
	if (dim) {
		svg += `</g>`;
	}
	svg += `</svg>`;
	return dataUrl(svg);
}

/** Back to the profile the deck was opened from. */
export function backTile(): string {
	let svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 144 144">`;
	svg += `<path d="M86 30L50 64L86 98" fill="none" stroke="${COL_TEXT}" stroke-width="14" stroke-linecap="round" stroke-linejoin="round"/>`;
	svg += text(72, 134, "BACK", 20, COL_SUBTEXT, 700);
	svg += `</svg>`;
	return dataUrl(svg);
}

/** The way into the Herdr Deck profile: the plugin's own ram icon. */
export function openTile(): string {
	return dataUrl(RAM_SVG);
}

export function emptyTile(): string {
	return dataUrl(
		`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 144 144"><circle cx="72" cy="72" r="7" fill="${COL_SURFACE}"/></svg>`,
	);
}

export function newSpaceTile(dim: boolean): string {
	let svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 144 144">`;
	if (dim) {
		svg += `<g opacity="0.45">`;
	}
	svg += `<text x="72" y="86" fill="${COL_GREEN}" font-family="sans-serif" font-size="64" font-weight="600" text-anchor="middle">+</text>`;
	svg += `<text x="72" y="130" fill="${COL_SUBTEXT}" font-family="sans-serif" font-size="18" font-weight="700" text-anchor="middle">NEW SPACE</text>`;
	if (dim) {
		svg += `</g>`;
	}
	svg += `</svg>`;
	return dataUrl(svg);
}

function messageTile(lines: string[], color: string): string {
	let svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 144 144">`;
	let y = 80 - 15 * (lines.length - 1);
	for (const line of lines) {
		svg += `<text x="72" y="${y}" fill="${color}" font-family="sans-serif" font-size="20" font-weight="700" text-anchor="middle">${esc(truncate(line, 11))}</text>`;
		y += 30;
	}
	svg += `</svg>`;
	return dataUrl(svg);
}

export function connectingTile(): string {
	return messageTile(["HERDR", "CONNECTING"], COL_OVERLAY);
}

export function noAgentsTile(scope: string): string {
	return messageTile(["NO AGENTS", scope === "ALL" ? "IN HERDR" : `IN ${scope.toUpperCase()}`], COL_OVERLAY);
}

export function offlineTile(): string {
	return messageTile(["HERDR", "OFFLINE"], COL_RED);
}
