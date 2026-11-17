import { mkdtempSync, rmSync } from "node:fs";
import net from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";

/** A unix socket in a short temp folder (macOS caps socket paths near 104 bytes). */
export function tempSocket(name: string): { path: string; cleanup: () => void } {
	const dir = mkdtempSync(join(tmpdir(), "hd-"));
	return { path: join(dir, name), cleanup: () => rmSync(dir, { recursive: true, force: true }) };
}

type Rpc = { id: number; method: string; params: Record<string, unknown> };

/**
 * A stand-in herdr-core: answers JSON-RPC lines through `handle`, and keeps
 * subscribed connections so a test can push notifications to them.
 */
export class FakeCore {
	public readonly calls: Rpc[] = [];
	public readonly streams: net.Socket[] = [];
	private readonly server: net.Server;

	constructor(
		public readonly path: string,
		private readonly handle: (rpc: Rpc) => { result?: unknown; error?: { kind: string; message: string } },
	) {
		this.server = net.createServer((socket) => {
			let buf = "";
			socket.on("error", () => {});
			socket.on("data", (chunk) => {
				buf += chunk.toString();
				for (let i = buf.indexOf("\n"); i >= 0; i = buf.indexOf("\n")) {
					const rpc = JSON.parse(buf.slice(0, i)) as Rpc;
					buf = buf.slice(i + 1);
					this.calls.push(rpc);
					const reply = this.handle(rpc);
					const body = reply.error
						? { error: { code: -32000, message: reply.error.message, data: { kind: reply.error.kind } } }
						: { result: reply.result };
					socket.write(JSON.stringify({ jsonrpc: "2.0", id: rpc.id, ...body }) + "\n");
					if (rpc.method === "events.subscribe" && !reply.error) {
						this.streams.push(socket);
					}
				}
			});
		});
	}

	public dropStreams(): void {
		for (const stream of this.streams.splice(0)) {
			stream.destroy();
		}
	}

	public notify(method: string, params: unknown): void {
		for (const stream of this.streams) {
			stream.write(JSON.stringify({ jsonrpc: "2.0", method, params }) + "\n");
		}
	}

	public async start(): Promise<this> {
		await new Promise<void>((resolve) => this.server.listen(this.path, resolve));
		return this;
	}

	public async stop(): Promise<void> {
		this.dropStreams();
		await new Promise<void>((resolve) => this.server.close(() => resolve()));
	}
}

/** A stand-in Herdr window socket: one JSON request per connection, reply, close. */
export class FakeWindow {
	public readonly requests: Record<string, unknown>[] = [];
	private readonly server: net.Server;

	constructor(
		public readonly path: string,
		private readonly handle: (request: Record<string, unknown>) => unknown,
	) {
		this.server = net.createServer((socket) => {
			let buf = "";
			socket.on("error", () => {});
			socket.on("data", (chunk) => {
				buf += chunk.toString();
				const cut = buf.indexOf("\n");
				if (cut < 0) {
					return;
				}
				const request = JSON.parse(buf.slice(0, cut)) as Record<string, unknown>;
				this.requests.push(request);
				socket.end(JSON.stringify(this.handle(request)) + "\n");
			});
		});
	}

	public async start(): Promise<this> {
		await new Promise<void>((resolve) => this.server.listen(this.path, resolve));
		return this;
	}

	public async stop(): Promise<void> {
		await new Promise<void>((resolve) => this.server.close(() => resolve()));
	}
}
