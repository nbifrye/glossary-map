import { expect, test } from "vitest";
import {
	condensationLevels,
	longestPathLayers,
	orderLayers,
	stronglyConnected,
} from "../../src/site/condensation.ts";

test("互いに参照をたどって行き来できる用語を、1 つの強連結成分にまとめる", () => {
	// 0 → 1 → 2 → 0 の循環と、3 ⇄ 4 の相互参照。5 はどの循環にも含まれない
	const arcs = [
		[0, 1],
		[1, 2],
		[2, 0],
		[2, 3],
		[3, 4],
		[4, 3],
		[5, 0],
	] as const;
	expect(stronglyConnected(6, arcs)).toEqual([[0, 1, 2], [3, 4], [5]]);
});

test("用語が多くても、強連結成分を求められる", () => {
	const count = 100_000;
	const arcs = Array.from(
		{ length: count },
		(_, node) => [node, (node + 1) % count] as const,
	);
	expect(stronglyConnected(count, arcs)).toHaveLength(1);
});

test("最長経路で層を決め、参照先を参照元のうち最も下の層より下に置く", () => {
	// 0 → 1 → 2 と 0 → 2 があると、2 は 0 からの最長経路の長さ 2 の層に置く
	expect(
		longestPathLayers(4, [
			[0, 1],
			[1, 2],
			[0, 2],
			[3, 2],
		]),
	).toEqual([0, 1, 2, 0]);
});

test("循環があると、層を決められない", () => {
	expect(() =>
		longestPathLayers(2, [
			[0, 1],
			[1, 0],
		]),
	).toThrow();
});

test("線が交差しないように、層の中の並び順を決める", () => {
	// 0 → 3 と 1 → 2 は、初めの並び順では交差する
	expect(
		orderLayers(
			[0, 0, 1, 1],
			[
				[0, 3],
				[1, 2],
			],
		),
	).toEqual([
		[0, 1],
		[3, 2],
	]);
});

test("2 つ以上の層をまたぐ線の仮の点は、並び順の結果に含めない", () => {
	const layers = orderLayers(
		[0, 1, 2],
		[
			[0, 1],
			[1, 2],
			[0, 2],
		],
	);
	expect(layers).toEqual([[0], [1], [2]]);
});

test("強連結成分ごとに用語をまとめて層に並べ、参照し合わない用語は含めない", () => {
	// 1 ⇄ 2 が 1 つの成分になり、0 の下、3 の上の層に並ぶ。4 はどの用語とも参照し合わない
	expect(
		condensationLevels(5, [
			[0, 1],
			[1, 2],
			[2, 1],
			[2, 3],
		]),
	).toEqual([[[0]], [[1, 2]], [[3]]]);
});
