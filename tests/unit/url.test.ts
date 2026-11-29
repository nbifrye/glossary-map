import { describe, expect, test } from "vitest";
import { DEFAULT_STATE, parseState, stateSearch } from "../../src/app/url.ts";

describe("parseState", () => {
	test("クエリーパラメーターから表示の状態を読む", () => {
		expect(
			parseState(
				"?glossary=sp800-63b-4&term=authenticator&view=neighborhood&cluster=leiden&layout=hierarchy",
			),
		).toEqual({
			glossary: "sp800-63b-4",
			term: "authenticator",
			view: "neighborhood",
			cluster: "leiden",
			layout: "hierarchy",
		});
	});

	test("ない値と不正な値は既定値にする", () => {
		expect(parseState("")).toEqual(DEFAULT_STATE);
		expect(parseState("?term=&view=graph&cluster=x&layout=")).toEqual(
			DEFAULT_STATE,
		);
	});
});

describe("stateSearch", () => {
	test("既定値と同じものは含めない", () => {
		expect(stateSearch(DEFAULT_STATE)).toBe("");
		expect(
			stateSearch({ ...DEFAULT_STATE, glossary: "sp800-63-4" }, "sp800-63-4"),
		).toBe("");
	});

	test("既定値と異なるものを、決まった順に並べる", () => {
		expect(
			stateSearch(
				{
					glossary: "sp800-63b-4",
					term: "authenticator",
					view: "neighborhood",
					cluster: "leiden",
					layout: "clusters",
				},
				"sp800-63-4",
			),
		).toBe(
			"?glossary=sp800-63b-4&term=authenticator&view=neighborhood&cluster=leiden&layout=clusters",
		);
	});

	test("読んだ状態を書き戻すと、同じクエリーパラメーターになる", () => {
		const search = "?term=hash-function&layout=hierarchy";
		expect(stateSearch(parseState(search))).toBe(search);
	});
});
