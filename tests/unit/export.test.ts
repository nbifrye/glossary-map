import { expect, test } from "vitest";
import { loadSite } from "../../src/site/data.ts";
import { glossarySummaries, termData } from "../../src/site/export.ts";
import { computeGraph } from "../../src/site/graph.ts";

const root = "tests/fixtures/glossaries";

test("用語集の一覧に、原典の情報・基準・件数を含める", async () => {
	const [summary] = glossarySummaries(await loadSite(root));
	expect(summary).toMatchObject({
		id: "example",
		title: "検証用の用語集",
		termCount: 2,
		referenceCount: 2,
	});
	expect(summary?.criteria.map(({ id }) => id)).toEqual(["link", "heading"]);
});

test("用語のデータに、定義・参照先・参照元・周辺グラフを含める", async () => {
	const [entry] = await loadSite(root);
	if (entry === undefined) {
		throw new Error("用語集がありません");
	}
	const data = termData(entry, computeGraph(entry), "subscriber");
	expect(data.heading).toBe("subscriber");
	expect(data.translation).toBe("加入者");
	expect(data.definitions).toHaveLength(1);
	expect(data.outgoing).toEqual([
		expect.objectContaining({
			term: "identity-service",
			text: "identity service",
		}),
	]);
	expect(data.incoming).toEqual([
		expect.objectContaining({ term: "identity-service", text: "subscriber" }),
	]);
	expect(data.neighborhood.nodes.map(({ slug }) => slug)).toEqual([
		"identity-service",
		"subscriber",
	]);
});

test("存在しない用語を指定した場合は例外を投げる", async () => {
	const [entry] = await loadSite(root);
	if (entry === undefined) {
		throw new Error("用語集がありません");
	}
	expect(() => termData(entry, computeGraph(entry), "none")).toThrow(
		"用語 none がありません",
	);
});
