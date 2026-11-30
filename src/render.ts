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
const COL_WHITE = "#ffffff";
/** The agent on screen: a light grey, quieter than white next to the state colours. */
const COL_FOCUS = "#d4d6dc";
const COL_SUBTEXT = "#a6adc8";
const COL_RED = "#ff0033";
const COL_PEACH = "#ff6a00";
const COL_YELLOW = "#ffd000";
const COL_GREEN = "#00ff44";
const COL_BLUE = "#0080ff";
const COL_MAUVE = "#b030ff";
const COL_OVERLAY = "#6c7086";
const COL_TEAL = "#00e5c8";

export type TileOpts = {
	dim?: boolean;
	focused?: boolean;
	footer?: string;
	footerRed?: boolean;
	/** The space's colour, marked on the key while the deck shows every space. */
	mark?: string;
};

/** Advance widths of bold sans-serif capitals, in em (Helvetica Bold). */
const CAPS: Record<string, number> = {
	I: 0.28,
	J: 0.56,
	M: 0.83,
	W: 0.94,
	" ": 0.28,
	E: 0.67,
	F: 0.61,
	L: 0.61,
	T: 0.61,
	Z: 0.61,
	G: 0.78,
	O: 0.78,
	Q: 0.78,
	P: 0.67,
	S: 0.67,
	V: 0.67,
	X: 0.67,
	Y: 0.67,
};

/** Rough rendered width of a bold label; SVG text cannot be measured here. */
function labelWidth(label: string, size: number): number {
	return [...label].reduce((w, c) => w + (CAPS[c] ?? (/[A-Z]/.test(c) ? 0.72 : 0.6)) * size, 0);
}

const LABEL_SIZE = 18;
const DOT_GAP = 6;
const DOT_R = 6;

/**
 * The space label in the corner, always at the same place; while every space
 * is shown, a dot in the space's colour follows it (outlined on coloured
 * keys so it reads on any background). Labels too long for the dot are cut.
 */
function spaceLabel(name: string, sub: string, background: string, mark: string | undefined): string {
	let label = truncate(name, 11);
	const room = 136 - (mark ? DOT_GAP + DOT_R * 2 : 0);
	for (let n = [...label].length; n > 3 && labelWidth(label, LABEL_SIZE) > room; n--) {
		label = truncate(name, n - 1);
	}
	let svg = `<text x="8" y="22" fill="${sub}" font-family="sans-serif" font-size="${LABEL_SIZE}" font-weight="700">${esc(label)}</text>`;
	if (mark) {
		const cx = round(8 + labelWidth(label, LABEL_SIZE) + DOT_GAP + DOT_R);
		const outline = background === COL_BG ? "" : ` stroke="${COL_BG}" stroke-width="2"`;
		svg += `<circle cx="${cx}" cy="16" r="${DOT_R}" fill="${mark}"${outline}/>`;
	}
	return svg;
}

/** Black or white, whichever reads better on the colour (WCAG contrast). */
export function inkOn(hex: string): string {
	const lum = (h: string) => {
		const [r, g, b] = [1, 3, 5].map((i) => {
			const c = parseInt(h.slice(i, i + 2), 16) / 255;
			return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
		});
		return 0.2126 * r + 0.7152 * g + 0.0722 * b;
	};
	const l = lum(hex);
	const onBlack = (l + 0.05) / (lum(COL_BG) + 0.05);
	const onWhite = 1.05 / (l + 0.05);
	return onBlack >= onWhite ? COL_BG : COL_WHITE;
}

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
 * carries its state: red blocked, peach error, yellow working, blue when its
 * sub-agents still work, teal for a finished turn nobody has looked at, plain
 * otherwise. The agent Herdr shows (while Herdr is in front) turns light
 * grey instead, with its status colour as a bar behind the bottom word. Text: the space in
 * the corner, the agent's name as large as it fits, its session title (or
 * repository), and a footer naming the state.
 */
export function agentTile(agent: Term, state: AgentState, info: GitInfo, opt: TileOpts = {}): string {
	let background = COL_BG;
	let foreground = COL_TEXT;
	let sub = COL_SUBTEXT;
	if (!opt.dim) {
		background = opt.focused ? COL_FOCUS : FIELD[state];
		if (background !== COL_BG) {
			[foreground, sub] = [COL_BG, COL_BG];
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
	// The selected agent keeps a status colour on a full-width bar along the
	// bottom; idle and seen have no colour of their own, so they get none.
	const bar = opt.focused && !opt.dim && FIELD[state] !== COL_BG ? (opt.footerRed ? COL_BG : FIELD[state]) : undefined;
	const barInk = bar === COL_BG ? COL_TEXT : COL_BG;
	const footerColor = opt.footerRed ? (background === COL_RED ? COL_BG : COL_RED) : bar ? barInk : sub;

	let svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 144 144">`;
	if (background !== COL_BG) {
		svg += `<rect width="144" height="144" fill="${background}"/>`;
	}
	if (opt.dim) {
		svg += `<g opacity="0.45">`;
	}
	svg += spaceLabel(agent.spaceName.toUpperCase(), sub, background, opt.dim ? undefined : opt.mark);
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
	if (bar) {
		svg += `<rect x="0" y="116" width="144" height="28" fill="${bar}"/>`;
	}
	if (items.length) {
		svg += footerRow(items, 130, bar ? barInk : COL_BG);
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
	/** Overrides the tone's colour for the value, e.g. white for ALL on the Scope key. */
	color?: string;
	/** Fills the key with this colour (a space's own); all text then takes black or white. */
	fill?: string;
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
	const ink = face.fill ? inkOn(face.fill) : undefined;
	const colour = ink ?? face.color ?? TONE[face.tone];
	const quiet = ink ?? COL_SUBTEXT;
	let svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 144 144">`;
	if (face.fill) {
		svg += `<rect width="144" height="144" fill="${face.fill}"/>`;
	}
	if (face.dim) {
		svg += `<g opacity="0.45">`;
	}
	svg += `<text x="8" y="22" fill="${quiet}" font-family="sans-serif" font-size="16" font-weight="700">${esc(truncate(face.caption.toUpperCase(), 13))}</text>`;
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
		svg += text(72, 135, truncate(face.footer, 14), 17, quiet, 700);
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
 * below. The arrow is white when there is a page in its direction and grey
 * at the first or last page; dim marks it inert while offline.
 */
export function pagerTile(left: boolean, current: number, total: number, dim: boolean): string {
	const arrow = left ? "←" : "→";
	const more = left ? current > 1 : current < total;
	const arrowColor = more ? COL_TEXT : COL_OVERLAY;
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

/**
 * One choice while the Scope key's picker is open: the whole key in the
 * space's colour (dark with white text when it has none), its name in
 * black or white, its agent count, and how many need you. The scope in
 * force carries an inset ring in the text colour.
 */
export function scopeOptionTile(name: string, color: string | undefined, counts: Counts, current: boolean): string {
	const ink = color ? inkOn(color) : COL_WHITE;
	const label = fitName(name);
	let svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 144 144">`;
	if (color) {
		svg += `<rect width="144" height="144" fill="${color}"/>`;
	}
	if (current) {
		svg += `<rect x="7" y="7" width="130" height="130" rx="14" fill="none" stroke="${ink}" stroke-width="6"/>`;
	}
	const two = label.lines.length === 2;
	label.lines.forEach((line, i) => {
		const y = two ? 56 + i * 26 : 70 + label.size / 3;
		svg += text(72, y, line, label.size, ink, 700);
	});
	const urgent = counts.blocked + counts.error;
	if (urgent) {
		svg += text(72, 110, `${urgent} NEED${urgent === 1 ? "S" : ""} YOU`, 16, color ? ink : COL_RED, 700);
	}
	svg += text(72, 128, `${counts.total} AGENT${counts.total === 1 ? "" : "S"}`, 17, ink, 700);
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
