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

// a ⇄ b が同じ層に並び、a → d は b の層をまたぐ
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
};

test("2 つ以上の層をまたぐ線も、参照元と参照先の用語を直接結ぶ", () => {
	const drawing = drawingOf(data, "condensation", "louvain", {
		width: 400,
		height: 400,
	});
	expect(drawing.points.map(({ key }) => key)).toEqual(["a", "b", "c", "d"]);
	expect(
		drawing.edges.map(({ key, source, target }) => [key, source, target]),
	).toEqual([
		["0", "a", "b"],
		["1", "a", "d"],
		["2", "b", "a"],
		["3", "b", "c"],
		["4", "d", "c"],
	]);
});

test("同じ層の用語どうしを結ぶ線だけを、弧で描く", () => {
	const drawing = drawingOf(data, "condensation", "louvain", {
		width: 400,
		height: 400,
	});
	const curved = drawing.edges
		.filter(({ curvature }) => curvature !== 0)
		.map(({ key }) => key);
	expect(curved).toEqual(["0", "2"]);
});

test("層に分けない配置では、線を弧で描かない", () => {
	const drawing = drawingOf(data, "forceatlas2", "louvain", {
		width: 400,
		height: 400,
	});
	expect(drawing.levels).toBeUndefined();
	expect(drawing.edges.every(({ curvature }) => curvature === 0)).toBe(true);
});
