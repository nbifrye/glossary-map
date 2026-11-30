import type { GraphEdge } from "../site/graph-data.ts";

/** 階層配置の層。y は、描画に使う座標 */
export interface HierarchyLevel {
	y: number;
	/** 層の名前。上から 1・2・… と数え、どの用語とも参照し合わない用語の行は「参照なし」とする */
	label: string;
}

/**
 * 階層配置の座標を、描画する領域の縦横比に合わせて縦に伸ばす。
 * 横幅に対して層の数が少ないと、縦長の画面では層が中央に詰まって見分けにくいため、
 * 全体が描画する領域の縦横比に近づくように層の間隔を決める。層の順序と、各層の中の並びは変えない
 */
export function fitHierarchy(
	positions: readonly number[],
	edges: readonly GraphEdge[],
	aspect: number,
): { positions: number[]; levels: HierarchyLevel[] } {
	const count = positions.length / 2;
	const ys = Array.from(
		{ length: count },
		(_, node) => positions[node * 2 + 1] ?? 0,
	);
	const xs = Array.from(
		{ length: count },
		(_, node) => positions[node * 2] ?? 0,
	);
	// y が大きいほど上の層
	const distinct = [...new Set(ys)].toSorted((a, b) => b - a);
	const levelOf = new Map(distinct.map((y, level) => [y, level]));
	const width = count > 0 ? Math.max(...xs) - Math.min(...xs) : 0;
	// 描画する領域の 9 割の高さに収まるように、層の間隔を決める
	const height = Math.max(width, 1) * aspect * 0.9;
	const gap = distinct.length > 1 ? height / (distinct.length - 1) : 1;

	const connected = new Set(
		edges.flatMap(({ source, target }) => [source, target]),
	);
	const members = Map.groupBy(
		Array.from({ length: count }, (_, node) => node),
		(node) => levelOf.get(ys[node] ?? 0) ?? 0,
	);
	let number = 0;
	const levels = distinct.map((_, level) => {
		const isolated =
			edges.length > 0 &&
			(members.get(level) ?? []).every((node) => !connected.has(node));
		if (!isolated) {
			number++;
		}
		return {
			y: 0 - level * gap,
			label: isolated ? "参照なし" : String(number),
		};
	});
	return {
		positions: Array.from({ length: count }, (_, node) => [
			xs[node] ?? 0,
			0 - (levelOf.get(ys[node] ?? 0) ?? 0) * gap,
		]).flat(),
		levels,
	};
}
