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

/** グラフに描く点。用語のノードと、線が経由する点 */
export interface DrawnPoint {
	key: string;
	x: number;
	y: number;
	/** 線が経由する点か */
	bend: boolean;
}

/** グラフに描く線の区間。2 つ以上の層をまたぐ線は、経由する点の間の区間ごとに分ける */
export interface DrawnSegment {
	key: string;
	source: string;
	target: string;
	/** edges の番号 */
	edge: number;
	/** 線の参照元と参照先の用語のスラッグ */
	from: string;
	to: string;
	/** 線の参照先の用語で終わる区間か。矢印は、この区間にだけ描く */
	last: boolean;
	/**
	 * 線を弧で描くときの曲がり具合。直線で描く線では 0 にする。
	 * 同じ層の用語どうしを結ぶ線は、間にある用語やほかの線と重ならないように弧で描く。
	 * 向きによって弧が層の上と下に分かれ、互いに参照し合う 2 語の線も重ならない
	 */
	curvature: number;
}

export interface Drawing {
	points: DrawnPoint[];
	segments: DrawnSegment[];
	/** 層に分ける配置で表示する層。ほかの配置では undefined */
	levels: HierarchyLevel[] | undefined;
}

/** 同じ層の用語どうしを結ぶ線の曲がり具合。弧の高さは、両端の距離のおよそ 0.15 倍になる */
const SAME_LEVEL_CURVATURE = 0.3;

/** 線が経由する点のキー。スラッグには使わない文字で始め、用語のノードと区別する */
function bendKey(edge: number, index: number): string {
	return `#${edge}.${index}`;
}

/**
 * 配置の結果から、グラフに描く点と線を求める。
 * 層に分ける配置では、描画する領域の大きさに合わせて、線が経由する点を含めて層の間隔と層の中の並びを調整する
 */
export function drawingOf(
	data: GraphData,
	layout: LayoutId,
	cluster: ClusteringId,
	viewport: Viewport,
): Drawing {
	const key = layoutKey(layout, cluster);
	const positions = data.layouts[key];
	if (positions === undefined) {
		throw new Error("配置の結果がありません");
	}
	const count = data.nodes.length;
	const routes = Object.entries(data.bends[key] ?? {}).map(
		([edge, coordinates]) => ({ edge: Number(edge), coordinates }),
	);
	const combined = [
		...positions,
		...routes.flatMap(({ coordinates }) => coordinates),
	];
	const layered = isLayered(layout);
	const fitted = layered
		? fitHierarchy(
				combined,
				data.edges,
				[
					...data.nodes.map((node) => nodeRadius(node.degree)),
					...Array<number>((combined.length - positions.length) / 2).fill(0),
				],
				viewport,
			)
		: { positions: combined, levels: undefined };
	const at = (point: number) => ({
		x: fitted.positions[point * 2] ?? 0,
		y: fitted.positions[point * 2 + 1] ?? 0,
	});
	const points: DrawnPoint[] = data.nodes.map((node, index) => ({
		key: node.slug,
		...at(index),
		bend: false,
	}));
	const bends = new Map<number, string[]>();
	let next = count;
	for (const { edge, coordinates } of routes) {
		const keys = Array.from({ length: coordinates.length / 2 }, (_, index) =>
			bendKey(edge, index),
		);
		for (const point of keys) {
			points.push({ key: point, ...at(next++), bend: true });
		}
		bends.set(edge, keys);
	}
	const segments = data.edges.flatMap((edge, index): DrawnSegment[] => {
		const from = data.nodes[edge.source]?.slug;
		const to = data.nodes[edge.target]?.slug;
		if (from === undefined || to === undefined) {
			return [];
		}
		const path = [from, ...(bends.get(index) ?? []), to];
		const sameLevel =
			layered &&
			path.length === 2 &&
			positions[edge.source * 2 + 1] === positions[edge.target * 2 + 1];
		return path.slice(1).map((target, part) => ({
			key: path.length === 2 ? String(index) : `${index}.${part}`,
			source: path[part] ?? from,
			target,
			edge: index,
			from,
			to,
			last: part === path.length - 2,
			curvature: sameLevel ? SAME_LEVEL_CURVATURE : 0,
		}));
	});
	return { points, segments, levels: fitted.levels };
}
