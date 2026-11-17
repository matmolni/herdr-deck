import { afterEach, describe, expect, test } from "vitest";

import { HcClient, HcError, type HcEvent, hcSocketPath } from "../src/hc";
import { FakeCore, tempSocket } from "./sockets";

const cleanups: (() => Promise<void> | void)[] = [];
afterEach(async () => {
	for (const fn of cleanups.splice(0).reverse()) {
		await fn();
	}
});

async function core(handle: ConstructorParameters<typeof FakeCore>[1]) {
	const sock = tempSocket("hc.sock");
	const fake = await new FakeCore(sock.path, handle).start();
	const client = new HcClient(sock.path, 500);
	cleanups.push(sock.cleanup, () => fake.stop(), () => client.close());
	return { fake, client };
}

describe("hcSocketPath", () => {
	test("HC_SOCKET wins", () => {
		expect(hcSocketPath({ HC_SOCKET: "/x.sock" })).toBe("/x.sock");
	});

	test("session and state folder resolve like hc", () => {
		expect(hcSocketPath({ HC_SESSION: "dp", XDG_STATE_HOME: "/st" })).toBe("/st/herdr-core/dp/dp.sock");
		expect(hcSocketPath({ XDG_STATE_HOME: "/st" })).toBe("/st/herdr-core/default/default.sock");
	});
});

describe("request", () => {
	test("sends JSON-RPC and resolves with the result", async () => {
		const { fake, client } = await core(() => ({ result: { terminals: [] } }));
		await expect(client.request("terminal.list", { all: false })).resolves.toEqual({ terminals: [] });
		expect(fake.calls[0]).toMatchObject({ method: "terminal.list", params: { all: false } });
	});

	test("a refusal becomes an HcError carrying the core's kind", async () => {
		const { client } = await core(() => ({ error: { kind: "blocked", message: "t7 is blocked" } }));
		const err = await client.request("terminal.send", {}).catch((e: unknown) => e);
		expect(err).toBeInstanceOf(HcError);
		expect((err as HcError).kind).toBe("blocked");
	});

	test("no core is a plain transport error", async () => {
		const sock = tempSocket("none.sock");
		cleanups.push(sock.cleanup);
		const err = await new HcClient(sock.path, 300).request("terminal.list").catch((e: unknown) => e);
		expect(err).not.toBeInstanceOf(HcError);
		expect((err as NodeJS.ErrnoException).code).toBe("ENOENT");
	});
});

describe("subscribe", () => {
	test("resolves with the snapshot, forwards events and missed notices, skips heartbeats", async () => {
		const { fake, client } = await core(() => ({ result: { seq: 4, terminals: [{ address: "t1" }] } }));
		const events: HcEvent[] = [];
		let closed = 0;
		const result = await client.subscribe({}, (e) => events.push(e), () => closed++);
		expect(result.terminals).toEqual([{ address: "t1" }]);

		fake.notify("event", { type: "status", terminal: "t1", seq: 5, data: { status: { state: "working" } } });
		fake.notify("heartbeat", { seq: 5 });
		fake.notify("missed", { seq: 9, terminals: [] });
		await new Promise((resolve) => setTimeout(resolve, 50));
		expect(events.map((e) => e.type)).toEqual(["status", "missed"]);

		fake.dropStreams();
		await new Promise((resolve) => setTimeout(resolve, 50));
		expect(closed).toBe(1);
	});

	test("a refused subscription rejects without calling onClose", async () => {
		const { client } = await core(() => ({ error: { kind: "machine_unknown", message: "no" } }));
		let closed = 0;
		await expect(client.subscribe({}, () => {}, () => closed++)).rejects.toBeInstanceOf(HcError);
		await new Promise((resolve) => setTimeout(resolve, 30));
		expect(closed).toBe(0);
	});
});
