import type { GraphEdge } from "../site/graph-data.ts";

/** 階層配置の層。y は、描画に使う座標 */
export interface HierarchyLevel {
	y: number;
	/** どの用語とも参照し合わない用語だけを並べた行か */
	isolated: boolean;
}

/** 描画する領域の大きさ (px) */
export interface Viewport {
	width: number;
	height: number;
}

/** sigma.js が描画する領域の端に空ける余白 (px)。sigma.js の既定値に合わせる */
const STAGE_PADDING = 30;
/** 同じ層で隣り合うノードの間に、少なくとも空ける間隔 (px) */
const NODE_GAP = 3;
/** 1 つの層の中でノードを上下にずらして並べる段の、最大の数 */
const MAX_ROWS = 3;
/** 段をずらす幅。層の間隔に対する割合 */
const ROW_SPREAD = 0.5;

/**
 * 階層配置の座標を、描画する領域の大きさに合わせて調整する。
 *
 * - 横幅に対して層の数が少ないと、縦長の画面では層が中央に詰まって見分けにくいため、
 *   全体が描画する領域の縦横比に近づくように層の間隔を決める
 * - 狭い画面ではグラフ全体が縮小され、同じ層のノードが重なるため、
 *   層ごとに、並び順を保ったまま重ならないようにノードを横に広げる。
 *   横幅に収まらない層では、ノードを交互に上下にずらして並べる
 *
 * radii は、各ノードを描く半径 (px)
 */
export function fitHierarchy(
	positions: readonly number[],
	edges: readonly GraphEdge[],
	radii: readonly number[],
	viewport: Viewport,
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
	const left = count > 0 ? Math.min(...xs) : 0;
	const width = count > 0 ? Math.max(...xs) - left : 0;
	const usableWidth = viewport.width - 2 * STAGE_PADDING;
	const usableHeight = viewport.height - 2 * STAGE_PADDING;
	const measurable = usableWidth > 0 && usableHeight > 0;
	// 全体が、余白を除いた描画する領域と同じ縦横比になるように層の間隔を決める
	const height =
		Math.max(width, 1) * (measurable ? usableHeight / usableWidth : 1);
	const gap = distinct.length > 1 ? height / (distinct.length - 1) : 1;
	// グラフの座標の 1 が、描画する領域で何 px になるか。
	// sigma.js は、余白を除いた領域にグラフ全体が収まるように、縦横比を保って縮小する
	const scale = measurable ? usableWidth / Math.max(width, 1) : 1;

	const connected = new Set(
		edges.flatMap(({ source, target }) => [source, target]),
	);
	const members = Map.groupBy(
		Array.from({ length: count }, (_, node) => node),
		(node) => levelOf.get(ys[node] ?? 0) ?? 0,
	);
	const fitted = xs.flatMap((x) => [x, 0]);
	const levels = distinct.map((_, level) => {
		const y = 0 - level * gap;
		const nodes = (members.get(level) ?? []).toSorted(
			(a, b) => (xs[a] ?? 0) - (xs[b] ?? 0) || a - b,
		);
		const placed = spreadLevel(
			nodes.map((node) => xs[node] ?? 0),
			nodes.map((node) => ((radii[node] ?? 0) + NODE_GAP / 2) / scale),
			left,
			width,
			gap * ROW_SPREAD,
		);
		nodes.forEach((node, index) => {
			fitted[node * 2] = placed.xs[index] ?? 0;
			fitted[node * 2 + 1] = y + (placed.offsets[index] ?? 0);
		});
		return {
			y,
			isolated: edges.length > 0 && nodes.every((node) => !connected.has(node)),
		};
	});
	return { positions: fitted, levels };
}

/**
 * 1 つの層のノードを、並び順を保ったまま重ならないように並べ直す。
 * xs は左から順に並べた各ノードの x 座標、extents は各ノードが左右に占める幅 (半径と間隔の半分) で、
 * どちらもグラフの座標で表す。ノードは left から left + width の間に収める。
 * 1 段で収まらない場合は、ノードを順に上下の段に振り分け、spread の幅の中でずらす
 */
export function spreadLevel(
	xs: readonly number[],
	extents: readonly number[],
	left: number,
	width: number,
	spread: number,
): { xs: number[]; offsets: number[] } {
	let rows = 1;
	let offsets = offsetsOf(xs.length, rows, spread);
	let before = minimumGaps(extents, offsets, rows);
	while (rows < MAX_ROWS && (before.at(-1) ?? 0) > width) {
		rows++;
		offsets = offsetsOf(xs.length, rows, spread);
		before = minimumGaps(extents, offsets, rows);
	}
	const total = before.at(-1) ?? 0;
	if (total > width) {
		// 段を分けても収まらない場合は、必要な距離の比で横幅を分ける
		return {
			xs: before.map((distance) => left + (width * distance) / total),
			offsets,
		};
	}
	// 必要な距離を差し引いた座標を、元の位置からの移動量 (の 2 乗和) が最小になるように単調に並べ、
	// 横幅に収まる範囲に切り詰める
	const shifted = isotonic(xs.map((x, index) => x - (before[index] ?? 0)));
	return {
		xs: shifted.map(
			(x, index) =>
				Math.min(Math.max(x, left), left + width - total) +
				(before[index] ?? 0),
		),
		offsets,
	};
}

/** 左から順に並べたノードを rows 段に振り分けたときの、層の中心からの縦のずれ */
function offsetsOf(count: number, rows: number, spread: number): number[] {
	return Array.from({ length: count }, (_, index) =>
		rows === 1 ? 0 : ((index % rows) / (rows - 1) - 0.5) * spread,
	);
}

/**
 * 各ノードと、いちばん左のノードとの間に、少なくとも空ける横の距離。
 * 近くのノード (同じ段で隣り合うノードまで) と重ならないように決める。縦にずれている分だけ短くなる
 */
function minimumGaps(
	extents: readonly number[],
	offsets: readonly number[],
	rows: number,
): number[] {
	const gaps: number[] = [];
	extents.forEach((extent, index) => {
		let gap = 0;
		for (let other = Math.max(index - rows, 0); other < index; other++) {
			const distance = extent + (extents[other] ?? 0);
			const dy = (offsets[index] ?? 0) - (offsets[other] ?? 0);
			gap = Math.max(
				gap,
				(gaps[other] ?? 0) +
					Math.sqrt(Math.max(distance * distance - dy * dy, 0)),
			);
		}
		gaps.push(gap);
	});
	return gaps;
}

/** 値の並びに最も近い (差の 2 乗和が最小の) 単調非減少な並びを求める (pool adjacent violators) */
function isotonic(values: readonly number[]): number[] {
	const blocks: { total: number; count: number }[] = [];
	for (const value of values) {
		blocks.push({ total: value, count: 1 });
		for (;;) {
			const last = blocks.at(-1);
			const previous = blocks.at(-2);
			if (
				last === undefined ||
				previous === undefined ||
				previous.total / previous.count <= last.total / last.count
			) {
				break;
			}
			blocks.pop();
			previous.total += last.total;
			previous.count += last.count;
		}
	}
	return blocks.flatMap(({ total, count }) =>
		Array<number>(count).fill(total / count),
	);
}
