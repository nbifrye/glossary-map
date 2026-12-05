import { expect, test } from "vitest";
import {
	condensationOrder,
	type LayeredOrder,
	longestPathLayers,
	orderLayers,
	placeLayers,
	stronglyConnected,
} from "../../src/site/condensation.ts";

/** 隣り合う層の間で交差する線の組の数。2 つ以上の層をまたぐ線は、経由する仮の点を結ぶ区間ごとに数える */
function crossingsOf(
	{ layers, bends }: LayeredOrder,
	arcs: readonly (readonly [number, number])[],
): number {
	const position = new Map(
		layers.flatMap((nodes, layer) =>
			nodes.map((node, index) => [node, { layer, index }] as const),
		),
	);
	const segments = arcs.flatMap(([source, target], arc) => {
		const path = [source, ...(bends[arc] ?? []), target];
		return path.slice(1).map((lower, i) => [path[i] ?? 0, lower] as const);
	});
	let total = 0;
	segments.forEach(([a, b], i) => {
		for (const [c, d] of segments.slice(i + 1)) {
			const [pa, pb, pc, pd] = [a, b, c, d].map((node) => position.get(node));
			if (
				pa === undefined ||
				pb === undefined ||
				pc === undefined ||
				pd === undefined ||
				pa.layer !== pc.layer ||
				pb.layer !== pd.layer ||
				pa.layer === pb.layer
			) {
				continue;
			}
			if ((pa.index - pc.index) * (pb.index - pd.index) < 0) {
				total++;
			}
		}
	});
	return total;
}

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
			[
				[0, 1],
				[2, 3],
			],
			[0, 1, 2, 3],
			[
				[0, 3],
				[1, 2],
			],
		),
	).toEqual({
		layers: [
			[0, 1],
			[3, 2],
		],
		bends: [[], []],
	});
});

test("2 つ以上の層をまたぐ線は、間の層に置いた仮の点を経由する", () => {
	const order = orderLayers(
		[[0], [1], [2]],
		[0, 1, 2],
		[
			[0, 1],
			[1, 2],
			[0, 2],
		],
	);
	expect(order.bends).toEqual([[], [], [3]]);
	expect(order.layers[1]?.toSorted()).toEqual([1, 3]);
});

test("同じ集まりの用語は、隣り合わせたまま並べ替える", () => {
	// 1 と 3 は同じ集まり。2 の線が 1 と 3 の間を通らないように、2 を集まりの外に出す
	const order = orderLayers(
		[[0], [1, 3, 2]],
		[0, 1, 2, 1],
		[
			[0, 2],
			[0, 1],
			[0, 3],
		],
	);
	const layer = order.layers[1] ?? [];
	expect(Math.abs(layer.indexOf(1) - layer.indexOf(3))).toBe(1);
});

test("成分の中の用語も、成分の外への線が交差しないように並べる", () => {
	// 0 ⇄ 1 が 1 つの成分になり、0 → 3 と 1 → 2 が交差しないように 2 と 3 を並べる
	const arcs = [
		[0, 1],
		[1, 0],
		[0, 3],
		[1, 2],
	] as const;
	const order = condensationOrder(4, arcs);
	expect(order.layers).toHaveLength(2);
	expect(crossingsOf(order, arcs)).toBe(0);
});

test("成分の間の参照は、用語どうしを結ぶ線ごとに交差を数える", () => {
	// 上の層に成分 {0, 1, 2} と {3}、下の層に {4} と {5} が並ぶ。成分どうしの線を 1 本ずつ数えると、
	// どの並び順でも交差は 1 つで変わらない。用語どうしの線は {0, 1, 2} から 5 へ 3 本あり、
	// 用語どうしの線ごとに数えると、交差は最も少なくて 1 つになる
	const arcs = [
		[0, 1],
		[1, 2],
		[2, 0],
		[0, 5],
		[1, 5],
		[2, 5],
		[2, 4],
		[3, 4],
		[3, 5],
	] as const;
	expect(crossingsOf(condensationOrder(6, arcs), arcs)).toBe(1);
});

test("強連結成分ごとに用語をまとめて層に並べ、参照し合わない用語は含めない", () => {
	// 1 ⇄ 2 が 1 つの成分になり、0 の下、3 の上の層に並ぶ。4 はどの用語とも参照し合わない
	const order = condensationOrder(5, [
		[0, 1],
		[1, 2],
		[2, 1],
		[2, 3],
	]);
	expect(order.layers.map((nodes) => nodes.toSorted())).toEqual([
		[0],
		[1, 2],
		[3],
	]);
	expect(order.components).toEqual([0, 1, 1, 2, -1]);
});

test("層の中の並び順を保って間隔を空け、層をまたぐ線の仮の点をまっすぐに並べる", () => {
	// 0 → 4 は、1 層目の仮の点 5 と 2 層目の仮の点 6 を経由する
	const order: LayeredOrder = {
		layers: [[0], [1, 5], [2, 6], [3, 4]],
		bends: [[], [], [], [5, 6]],
	};
	const arcs = [
		[0, 1],
		[1, 2],
		[2, 3],
		[0, 4],
	] as const;
	const x = placeLayers(order, arcs, 5, () => 10);
	for (const [left, right] of [
		[1, 5],
		[2, 6],
		[3, 4],
	] as const) {
		expect((x[right] ?? 0) - (x[left] ?? 0)).toBeGreaterThanOrEqual(10 - 1e-9);
	}
	expect(x[6]).toBeCloseTo(x[5] ?? 0);
});
