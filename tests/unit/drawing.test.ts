import { expect, test } from "vitest";
import { drawingOf } from "../../src/app/drawing.ts";
import type { GraphData, GraphNode } from "../../src/site/graph-data.ts";

const node = (slug: string): GraphNode => ({
	slug,
	heading: slug,
	degree: 1,
	keywords: slug,
});

const edge = (source: number, target: number) => ({
	source,
	target,
	references: [],
});

// a ⇄ b が同じ層に並び、a → c は b の層の点を経由する
const data: GraphData = {
	nodes: [node("a"), node("b"), node("c"), node("d")],
	edges: [edge(0, 1), edge(0, 3), edge(1, 0), edge(1, 2), edge(3, 2)],
	clusterings: {
		louvain: { assignment: [0, 0, 0, 0], sizes: [4] },
		leiden: { assignment: [0, 0, 0, 0], sizes: [4] },
	},
	layouts: {
		condensation: [0, 0, 100, 0, 50, -200, 0, -100],
		forceatlas2: [0, 0, 1, 0, 2, 0, 3, 0],
	},
	bends: { condensation: { "1": [50, -100] } },
};

test("2 つ以上の層をまたぐ線を、経由する点の間の区間に分ける", () => {
	const drawing = drawingOf(data, "condensation", "louvain", {
		width: 400,
		height: 400,
	});
	expect(drawing.points.filter(({ bend }) => bend)).toHaveLength(1);
	const segments = drawing.segments.filter(({ edge }) => edge === 1);
	expect(
		segments.map(({ source, target, last }) => [source, target, last]),
	).toEqual([
		["a", "#1.0", false],
		["#1.0", "d", true],
	]);
	// 経由する点は、同じ層の用語と同じ高さに置く
	const bend = drawing.points.find(({ key }) => key === "#1.0");
	const d = drawing.points.find(({ key }) => key === "d");
	expect(bend?.y).toBe(d?.y);
});

test("同じ層の用語どうしを結ぶ線だけを、弧で描く", () => {
	const drawing = drawingOf(data, "condensation", "louvain", {
		width: 400,
		height: 400,
	});
	const curved = drawing.segments
		.filter(({ curvature }) => curvature !== 0)
		.map(({ key }) => key);
	expect(curved).toEqual(["0", "2"]);
});

test("層に分けない配置では、線を区間に分けない", () => {
	const drawing = drawingOf(data, "forceatlas2", "louvain", {
		width: 400,
		height: 400,
	});
	expect(drawing.levels).toBeUndefined();
	expect(drawing.segments.every(({ curvature }) => curvature === 0)).toBe(true);
	expect(drawing.segments.map(({ key }) => key)).toEqual([
		"0",
		"1",
		"2",
		"3",
		"4",
	]);
});
