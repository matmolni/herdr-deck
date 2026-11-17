/**
 * The Herdr desktop app (herdr-app): which space, tab and agent its window
 * shows, and the commands that change that. Talks to the window's socket —
 * `{ status }` and `{ do, args }`, one request per connection — and falls
 * back to the documented `herdr-app` CLI when the socket answers in a shape
 * this build does not expect.
 */
import { execFile } from "node:child_process";
import { existsSync, realpathSync } from "node:fs";
import { readFile } from "node:fs/promises";
import net from "node:net";
import { homedir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);

const DEFAULT_TIMEOUT_MS = 2500;
const OPEN_WAIT_MS = 10_000;
const OPEN_POLL_MS = 250;

/** What the window shows: ids of the space, tab and focused terminal. */
export type AppStatus = { space: string | null; tab: string | null; terminal: string | null };

/** The window understood the request and refused it. */
export class AppError extends Error {
	public override readonly name = "AppError";
}

/** No window is running (or its socket is gone). */
export class AppOffline extends Error {
	public override readonly name = "AppOffline";
}

/** The socket answered, but not in a shape this build knows. */
class AppProtocolError extends Error {}

export function appHome(env: NodeJS.ProcessEnv = process.env): string {
	return env.HERDR_APP_HOME || join(homedir(), ".config", "herdr-app");
}

/**
 * The herdr-app CLI: HERDR_APP_PATH, the link the installer puts in
 * ~/.local/bin, then the binary inside the app bundle. The host runs
 * plugins with a minimal PATH, so a bare name is the last resort.
 */
export function appBinary(env: NodeJS.ProcessEnv = process.env): string {
	const candidates = [
		env.HERDR_APP_PATH,
		join(homedir(), ".local", "bin", "herdr-app"),
		"/Applications/Herdr.app/Contents/MacOS/Herdr",
		join(homedir(), "Applications", "Herdr.app", "Contents", "MacOS", "Herdr"),
	];
	return candidates.find((path) => path && existsSync(path)) ?? "herdr-app";
}

/** The .app bundle to raise: HERDR_APP_BUNDLE, else the one the CLI resolves into. */
export function appBundle(env: NodeJS.ProcessEnv = process.env): string {
	if (env.HERDR_APP_BUNDLE) {
		return env.HERDR_APP_BUNDLE;
	}
	try {
		const real = realpathSync(appBinary(env));
		const idx = real.indexOf(".app/");
		if (idx >= 0) {
			return real.slice(0, idx + 4);
		}
	} catch {
		// Not installed where we looked; fall through.
	}
	return "/Applications/Herdr.app";
}

export type HerdrAppOptions = {
	home?: string;
	timeoutMs?: number;
	/** Opening and raising the window; tests and the e2e run replace it. */
	open?: (bundle: string) => Promise<void>;
};

async function openBundle(bundle: string): Promise<void> {
	if (process.platform !== "darwin" || process.env.HERDR_DECK_NO_RAISE === "1") {
		return;
	}
	await execFileAsync("open", ["-a", bundle]);
}

export class HerdrApp {
	private readonly home: string;
	private readonly open: (bundle: string) => Promise<void>;
	private readonly socketPath: string;
	private readonly timeoutMs: number;

	constructor(opts: HerdrAppOptions = {}) {
		this.home = opts.home ?? appHome();
		this.socketPath = join(this.home, "herdr-app.sock");
		this.timeoutMs = opts.timeoutMs ?? DEFAULT_TIMEOUT_MS;
		this.open = opts.open ?? openBundle;
	}

	/** Opens the window when none is running and waits until it answers. */
	public async ensureOpen(): Promise<void> {
		try {
			await this.status();
			return;
		} catch (err) {
			if (!(err instanceof AppOffline)) {
				throw err;
			}
		}
		await this.raise();
		const deadline = Date.now() + OPEN_WAIT_MS;
		for (;;) {
			await new Promise((resolve) => setTimeout(resolve, OPEN_POLL_MS));
			try {
				await this.status();
				return;
			} catch (err) {
				if (!(err instanceof AppOffline) || Date.now() > deadline) {
					throw err;
				}
			}
		}
	}

	/** Brings the window to the front (opening it if needed). */
	public raise(): Promise<void> {
		return this.open(appBundle());
	}

	/** Runs an app command (see `herdr-app commands`), socket first. */
	public async run(command: string, args: Record<string, unknown> = {}): Promise<unknown> {
		try {
			return await this.ask({ do: command, args });
		} catch (err) {
			if (!(err instanceof AppProtocolError)) {
				throw err;
			}
		}
		return this.cli("do", command, JSON.stringify(args));
	}

	/**
	 * Space colours as the app keeps them for its mods (`space.colors` in
	 * shared.json: space id to a colour name or #rrggbb). Not a documented
	 * interface, so anything unreadable is simply no colours.
	 */
	public async spaceColors(): Promise<Record<string, string>> {
		try {
			const shared = JSON.parse(await readFile(join(this.home, "shared.json"), "utf8")) as Record<string, unknown>;
			const colors = shared["space.colors"];
			if (colors && typeof colors === "object" && !Array.isArray(colors)) {
				return Object.fromEntries(Object.entries(colors).filter(([, v]) => typeof v === "string")) as Record<string, string>;
			}
		} catch {
			// No file, or not JSON: no colours.
		}
		return {};
	}

	public async status(): Promise<AppStatus> {
		let reply: Record<string, unknown>;
		try {
			reply = (await this.ask({ status: {} })) as Record<string, unknown>;
		} catch (err) {
			if (!(err instanceof AppProtocolError)) {
				throw err;
			}
			reply = (await this.cli("status")) as Record<string, unknown>;
		}
		const str = (value: unknown) => (typeof value === "string" && value ? value : null);
		return { space: str(reply.space), tab: str(reply.tab), terminal: str(reply.agent) };
	}

	private ask(request: object): Promise<unknown> {
		return new Promise((resolve, reject) => {
			const socket = net.connect(this.socketPath);
			let buf = "";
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
			const timer = setTimeout(() => finish(() => reject(new Error("herdr-app socket timeout"))), this.timeoutMs);
			const parse = () => {
				const line = buf.split("\n")[0].trim();
				let reply: unknown;
				try {
					reply = JSON.parse(line);
				} catch {
					finish(() => reject(new AppProtocolError(`unreadable reply: ${line.slice(0, 80)}`)));
					return;
				}
				const error = (reply as { error?: unknown } | null)?.error;
				if (typeof error === "string") {
					// "expected { do }, { ls }…": the request shape changed under us.
					const drift = /^expected \{/.test(error);
					finish(() => reject(drift ? new AppProtocolError(error) : new AppError(error)));
					return;
				}
				finish(() => resolve(reply));
			};
			socket.on("error", (err: NodeJS.ErrnoException) => {
				const gone = err.code === "ENOENT" || err.code === "ECONNREFUSED";
				finish(() => reject(gone ? new AppOffline("Herdr is not running") : err));
			});
			socket.on("data", (chunk) => {
				buf += chunk.toString();
				if (buf.includes("\n")) {
					parse();
				}
			});
			socket.on("end", () => (buf.trim() ? parse() : finish(() => reject(new AppProtocolError("empty reply")))));
			socket.write(JSON.stringify(request) + "\n");
		});
	}

	private async cli(...args: string[]): Promise<unknown> {
		try {
			const { stdout } = await execFileAsync(appBinary(), args, {
				timeout: this.timeoutMs * 2,
				env: { ...process.env, HERDR_APP_HOME: this.socketPath.slice(0, -"/herdr-app.sock".length) },
			});
			return stdout.trim() ? JSON.parse(stdout) : {};
		} catch (err) {
			const stdout = (err as { stdout?: string }).stdout ?? "";
			try {
				const error = (JSON.parse(stdout) as { error?: unknown }).error;
				if (typeof error === "string") {
					throw new AppError(error);
				}
			} catch (parsed) {
				if (parsed instanceof AppError) {
					throw parsed;
				}
			}
			throw err;
		}
	}
}
