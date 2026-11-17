import { describe, expect, test } from "vitest";

import { herdrBundleId, herdrInFront } from "../src/front";

describe("herdrInFront", () => {
	test("can be turned off, which reads as unknown", async () => {
		await expect(herdrInFront({ HERDR_DECK_NO_FRONT: "1" })).resolves.toBeNull();
	});

	test("answers true, false or unknown, never throws", async () => {
		expect([true, false, null]).toContain(await herdrInFront({}));
	});

	test("knows Herdr's bundle id, which can be overridden", () => {
		expect(herdrBundleId({})).toBe("dev.herdr.app");
		expect(herdrBundleId({ HERDR_APP_BUNDLE_ID: "x.y" })).toBe("x.y");
	});
});
