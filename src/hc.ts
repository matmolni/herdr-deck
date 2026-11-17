/**
 * Client for herdr-core's socket API (the core behind `hc`): JSON-RPC 2.0,
 * one message per line. Each request gets its own connection; the
 * events.subscribe stream gets a dedicated one that then carries only
 * notifications.
 */
import net from "node:net";
import { homedir } from "node:os";
import { join } from "node:path";

const DEFAULT_TIMEOUT_MS = 2500;

/** The core sends a heartbeat every 15 s; three missed ones mean the stream is dead. */
const STREAM_SILENCE_MS = 45_000;

/** One OSC 7501 record: the program's own word for what it is doing. */
export type HcStatus = {
	state: string;
	app?: string;
	/** permission, question or auth, when a blocked program said which. */
	kind?: string | null;
	msg?: string;
	progress?: number | null;
	title?: string;
};

/** The fields of a terminal the deck reads; the core sends more. */
export type HcTerminal = {
	address: string;
	state: string;
	cwd: string;
	status?: HcStatus | null;
	/** Goes up each time the status leaves `working`. */
	turn?: number;
	title?: string;
	name?: string | null;
	parent?: string | null;
	labels?: Record<string, string>;
	foreground?: { cwd: string; name: string } | null;
};

/** An `event` notification: a fact about one terminal changed (or a doc). */
export type HcEvent = { type: string; terminal?: string; seq?: number; data?: Record<string, unknown> };

export type SubscribeResult = { seq: number; terminals: HcTerminal[] };

/**
 * The core understood the request and refused it; `kind` is its stable
 * error word (not_found, blocked, finished, unavailable, invalid_params…).
 * Transport failures stay plain Errors.
 */
export class HcError extends Error {
	public override readonly name = "HcError";

	constructor(
		public readonly kind: string,
		message: string,
	) {
		super(message);
	}
}

/**
 * The core's socket, resolved the way hc does: HC_SOCKET wins, else
 * `$XDG_STATE_HOME/herdr-core/<session>/<session>.sock` with the session
 * from HC_SESSION (default "default"). Matching it keeps sandboxed cores
 * (the e2e run) isolated from the real one.
 */
export function hcSocketPath(env: NodeJS.ProcessEnv = process.env): string {
	if (env.HC_SOCKET) {
		return env.HC_SOCKET;
	}
	const session = env.HC_SESSION || "default";
	const state = env.XDG_STATE_HOME || join(homedir(), ".local", "state");
	return join(state, "herdr-core", session, `${session}.sock`);
}

type RpcError = { code?: number; message?: string; data?: { kind?: string } };

type Message = {
	id?: number | string | null;
	result?: unknown;
	error?: RpcError;
	method?: string;
	params?: unknown;
};

function errorFrom(error: RpcError | undefined): HcError {
	return new HcError(error?.data?.kind ?? "error", error?.message ?? "herdr-core refused the request");
}

function readLines(socket: net.Socket, onMessage: (message: Message) => void): void {
	let buf = "";
	socket.on("data", (chunk) => {
		buf += chunk.toString();
		for (let i = buf.indexOf("\n"); i >= 0; i = buf.indexOf("\n")) {
			const line = buf.slice(0, i).trim();
			buf = buf.slice(i + 1);
			if (!line) {
				continue;
			}
			try {
				onMessage(JSON.parse(line) as Message);
			} catch {
				// An unparseable line must not poison the stream.
			}
		}
	});
}

export class HcClient {
	private nextId = 1;
	private readonly streams = new Set<net.Socket>();

	constructor(
		private readonly path: string = hcSocketPath(),
		private readonly timeoutMs: number = DEFAULT_TIMEOUT_MS,
	) {}

	public close(): void {
		for (const stream of this.streams) {
			stream.destroy();
		}
		this.streams.clear();
	}

	/** One request on its own connection; the core keeps it open, so we close it. */
	public request<T = unknown>(method: string, params: object = {}, timeoutMs = this.timeoutMs): Promise<T> {
		return new Promise((resolve, reject) => {
			const id = this.nextId++;
			const socket = net.connect(this.path);
			let settled = false;
			const finish = (outcome: () => void) => {
				if (settled) {
					return;
				}
				settled = true;
				clearTimeout(timer);
				socket.destroy();
				outcome();
			};
			const timer = setTimeout(() => finish(() => reject(new Error(`herdr-core timeout: ${method}`))), timeoutMs);
			socket.on("error", (err) => finish(() => reject(err)));
			socket.on("close", () => finish(() => reject(new Error("herdr-core closed the connection"))));
			readLines(socket, (message) => {
				if (message.id === id || (message.id == null && message.error)) {
					finish(() => (message.error ? reject(errorFrom(message.error)) : resolve(message.result as T)));
				}
			});
			socket.write(JSON.stringify({ jsonrpc: "2.0", id, method, params }) + "\n");
		});
	}

	/**
	 * Opens the event stream. Resolves with the core's snapshot of matching
	 * terminals; every later fact change goes to onEvent (a `missed` notice
	 * arrives as an event of type "missed"). onClose fires once when the
	 * stream ends for any reason, including heartbeats going silent.
	 */
	public subscribe(
		params: object,
		onEvent: (event: HcEvent) => void,
		onClose: () => void,
	): Promise<SubscribeResult> {
		return new Promise((resolve, reject) => {
			const id = this.nextId++;
			const socket = net.connect(this.path);
			this.streams.add(socket);
			let started = false;
			let watchdog: NodeJS.Timeout | undefined;
			const feed = () => {
				clearTimeout(watchdog);
				watchdog = setTimeout(() => socket.destroy(), STREAM_SILENCE_MS);
			};
			const timer = setTimeout(() => {
				socket.destroy();
				reject(new Error("herdr-core timeout: events.subscribe"));
			}, this.timeoutMs);
			socket.on("error", () => {});
			socket.on("close", () => {
				clearTimeout(timer);
				clearTimeout(watchdog);
				this.streams.delete(socket);
				if (started) {
					onClose();
				} else {
					reject(new Error("herdr-core closed the stream before it started"));
				}
			});
			readLines(socket, (message) => {
				if (!started) {
					if (message.id === id || (message.id == null && message.error)) {
						clearTimeout(timer);
						if (message.error) {
							socket.destroy();
							reject(errorFrom(message.error));
							return;
						}
						started = true;
						feed();
						resolve(message.result as SubscribeResult);
					}
					return;
				}
				feed();
				if (message.method === "event") {
					onEvent((message.params ?? {}) as HcEvent);
				} else if (message.method && message.method !== "heartbeat") {
					onEvent({ type: message.method, data: message.params as Record<string, unknown> });
				}
			});
			socket.write(JSON.stringify({ jsonrpc: "2.0", id, method: "events.subscribe", params }) + "\n");
		});
	}
}
