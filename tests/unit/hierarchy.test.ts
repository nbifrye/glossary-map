import { expect, test } from "vitest";
import { fitHierarchy, spreadLevel } from "../../src/app/hierarchy.ts";
import type { GraphEdge } from "../../src/site/graph-data.ts";

const edge = (source: number, target: number): GraphEdge => ({
	source,
	target,
	references: [],
});

// 3 つの層と、参照し合わない用語の行。横幅は 200
const positions = [0, 0, 200, 0, 100, -100, 100, -200, 50, -300];
const edges = [edge(0, 2), edge(1, 2), edge(2, 3)];
const radii = [5, 5, 5, 5, 5];

test("層の順序と横の位置を保ち、描画する領域の縦横比に合わせて層の間隔を広げる", () => {
	// 余白 (30 px) を除くと 200 × 360 px で、グラフの座標の 1 が 1 px になる大きさ
	const { positions: fitted } = fitHierarchy(positions, edges, radii, {
		width: 260,
		height: 420,
	});
	// 余白を除いた領域と同じ縦横比になるように高さを 360 とし、4 行を 3 つの間隔に分ける
	expect(fitted).toEqual([0, 0, 200, 0, 100, -120, 100, -240, 50, -360]);
});

test("参照し合わない用語の行を見分けられるようにする", () => {
	const { levels } = fitHierarchy(positions, edges, radii, {
		width: 260,
		height: 240,
	});
	expect(levels).toEqual([
		{ y: 0, isolated: false },
		{ y: -60, isolated: false },
		{ y: -120, isolated: false },
		{ y: -180, isolated: true },
	]);
});

test("線がない場合は、すべての用語を 1 つの層として扱う", () => {
	const { levels } = fitHierarchy([0, 0, 10, 0], [], [1, 1], {
		width: 100,
		height: 100,
	});
	expect(levels).toEqual([{ y: 0, isolated: false }]);
});

test("描画する領域が狭いときは、同じ層のノードが重ならないように並び順を保って広げる", () => {
	// 横幅 100 のグラフを 50 px に縮めて描くため、半径 5 px のノードは間隔が 20 では重なる
	const crowded = [0, 0, 40, 0, 60, 0, 100, 0, 50, -50];
	const { positions: fitted } = fitHierarchy(
		crowded,
		[edge(0, 4), edge(1, 4), edge(2, 4), edge(3, 4)],
		[5, 5, 5, 5, 5],
		{ width: 110, height: 110 },
	);
	// 半径の和と間隔 (10 + 3 px) をグラフの座標 (1 px = 2) に直した 26 だけ離し、
	// 元の位置からの移動が最小になるように、中央の 2 つを左右に 3 ずつ動かす
	expect([0, 1, 2, 3].map((node) => fitted[node * 2])).toEqual([
		0, 37, 63, 100,
	]);
	// 1 段に収まるため、上下にはずらさない
	expect([0, 1, 2, 3].map((node) => fitted[node * 2 + 1])).toEqual([
		0, 0, 0, 0,
	]);
});

test("重ならないノードは動かさない", () => {
	expect(spreadLevel([0, 50, 100], [10, 10, 10], 0, 100, 20)).toEqual({
		xs: [0, 50, 100],
		offsets: [0, 0, 0],
	});
});

test("横幅に収まらない層は、ノードを交互に上下の段にずらす", () => {
	// 4 つのノードを 1 段に並べるには 60 必要だが、横幅は 40 しかない
	const { xs, offsets } = spreadLevel(
		[0, 10, 20, 30],
		[10, 10, 10, 10],
		0,
		40,
		20,
	);
	expect(offsets).toEqual([-10, 10, -10, 10]);
	// 上下に 20 ずれた隣のノードとは横に離さなくても重ならないが、同じ段のノードとは 20 離す。
	// 元の位置からの移動が最小になるように、中央の 2 つを 5 ずつ外側に動かす
	expect(xs).toEqual([0, 5, 25, 30]);
});

test("段を分けても収まらない層は、必要な距離の比で横幅を分ける", () => {
	const { xs } = spreadLevel(
		[0, 0, 0, 0, 0],
		[100, 100, 100, 100, 100],
		0,
		40,
		1,
	);
	expect(xs[0]).toBe(0);
	expect(xs[4]).toBeCloseTo(40);
	expect(xs.toSorted((a, b) => a - b)).toEqual(xs);
});
