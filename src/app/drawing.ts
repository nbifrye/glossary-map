import {
	type ClusteringId,
	type GraphData,
	isLayered,
	type LayoutId,
	layoutKey,
	nodeRadius,
} from "../site/graph-data.ts";
import {
	fitHierarchy,
	type HierarchyLevel,
	type Viewport,
} from "./hierarchy.ts";

/** グラフに描く用語のノード */
export interface DrawnPoint {
	key: string;
	x: number;
	y: number;
}

/** グラフに描く線 */
export interface DrawnEdge {
	key: string;
	source: string;
	target: string;
	/**
	 * 線を弧で描くときの曲がり具合。直線で描く線では 0 にする。
	 * 同じ層の用語どうしを結ぶ線は、間にある用語やほかの線と重ならないように弧で描く。
	 * 向きによって弧が層の上と下に分かれ、互いに参照し合う 2 語の線も重ならない
	 */
	curvature: number;
}

export interface Drawing {
	points: DrawnPoint[];
	edges: DrawnEdge[];
	/** 層に分ける配置で表示する層。ほかの配置では undefined */
	levels: HierarchyLevel[] | undefined;
}

/** 同じ層の用語どうしを結ぶ線の曲がり具合。弧の高さは、両端の距離のおよそ 0.15 倍になる */
const SAME_LEVEL_CURVATURE = 0.3;

/**
 * 配置の結果から、グラフに描く点と線を求める。
 * 層に分ける配置では、描画する領域の大きさに合わせて、層の間隔と層の中の並びを調整する
 */
export function drawingOf(
	data: GraphData,
	layout: LayoutId,
	cluster: ClusteringId,
	viewport: Viewport,
): Drawing {
	const positions = data.layouts[layoutKey(layout, cluster)];
	if (positions === undefined) {
		throw new Error("配置の結果がありません");
	}
	const layered = isLayered(layout);
	const fitted = layered
		? fitHierarchy(
				positions,
				data.edges,
				data.nodes.map((node) => nodeRadius(node.degree)),
				viewport,
			)
		: { positions, levels: undefined };
	const points: DrawnPoint[] = data.nodes.map((node, index) => ({
		key: node.slug,
		x: fitted.positions[index * 2] ?? 0,
		y: fitted.positions[index * 2 + 1] ?? 0,
	}));
	const edges = data.edges.flatMap((edge, index): DrawnEdge[] => {
		const source = data.nodes[edge.source]?.slug;
		const target = data.nodes[edge.target]?.slug;
		if (source === undefined || target === undefined) {
			return [];
		}
		const sameLevel =
			layered &&
			positions[edge.source * 2 + 1] === positions[edge.target * 2 + 1];
		return [
			{
				key: String(index),
				source,
				target,
				curvature: sameLevel ? SAME_LEVEL_CURVATURE : 0,
			},
		];
	});
	return { points, edges, levels: fitted.levels };
}
