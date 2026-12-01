import { expect, test } from "vitest";
import { fitHierarchy } from "../../src/app/hierarchy.ts";
import type { GraphEdge } from "../../src/site/graph-data.ts";

const edge = (source: number, target: number): GraphEdge => ({
	source,
	target,
	references: [],
});

// 3 つの層と、参照し合わない用語の行。横幅は 200
const positions = [0, 0, 200, 0, 100, -100, 100, -200, 50, -300];
const edges = [edge(0, 2), edge(1, 2), edge(2, 3)];

test("層の順序と横の位置を保ち、縦横比に合わせて層の間隔を広げる", () => {
	const { positions: fitted } = fitHierarchy(positions, edges, 2);
	// 高さは横幅 200 × 縦横比 2 × 0.9 = 360 で、4 行を 3 つの間隔に分ける
	expect(fitted).toEqual([0, 0, 200, 0, 100, -120, 100, -240, 50, -360]);
});

test("層の名前は上から順に番号とし、参照し合わない用語の行は「参照なし」とする", () => {
	const { levels } = fitHierarchy(positions, edges, 1);
	expect(levels.map(({ label }) => label)).toEqual(["1", "2", "3", "参照なし"]);
	expect(levels.map(({ y }) => y)).toEqual([0, -60, -120, -180]);
});

test("線がない場合は、すべての用語を 1 つ目の層として扱う", () => {
	const { levels } = fitHierarchy([0, 0, 10, 0], [], 1);
	expect(levels).toEqual([{ y: 0, label: "1" }]);
});
