/** ラベルを表示する候補。座標と大きさは画面のピクセル */
export interface LabelCandidate {
	key: string;
	x: number;
	y: number;
	/** ノードの半径 */
	radius: number;
	/** ラベルの幅 */
	width: number;
	/** 重なっても必ず表示するラベル (選んだ用語など) */
	forced: boolean;
}

/** ノードに対してラベルを置く位置 */
export type LabelSide = "right" | "left" | "above" | "below";

export interface PlacedLabels {
	/** ラベルを表示するノード */
	visible: Set<string>;
	/** ラベルをノードの右側以外に表示するノードと、その位置 */
	sides: Map<string, Exclude<LabelSide, "right">>;
}

/** ラベルを置く位置を試す順 */
const SIDES: readonly LabelSide[] = ["right", "left", "above", "below"];

/** ラベルの高さと、ノードとラベルの間隔 (ピクセル) */
const LABEL_HEIGHT = 16;
const LABEL_GAP = 4;
/** ラベルどうしの間に空ける余白 (ピクセル) */
const LABEL_MARGIN = 6;
/** 描画した半径がこれより小さいノードには、必ず表示するものを除いてラベルを表示しない */
const MIN_RADIUS = 3.5;
/** 画面の面積あたりのラベルの数の上限。この面積 (平方ピクセル) ごとに 1 つまで表示する */
const AREA_PER_LABEL = 15000;
/**
 * 候補の先頭からこの数のラベルは、ノードとは重なってもよいものとする (ほかのラベルとは重ならない)。
 * ノードが密集している所でも、中心となる用語のラベルは表示するため
 */
const PROMINENT_LABELS = 5;
/** 重なりを調べるための格子の大きさ (ピクセル) */
const CELL = 64;

interface Box {
	left: number;
	right: number;
	top: number;
	bottom: number;
	/** ノードの円の場合は、そのノードの key */
	node?: string;
}

const overlaps = (a: Box, b: Box) =>
	a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;

/** 箱を格子に登録し、重なりを速く調べる */
class BoxIndex {
	private readonly cells = new Map<string, Box[]>();

	private keys(box: Box): string[] {
		const keys: string[] = [];
		for (
			let x = Math.floor(box.left / CELL);
			x <= Math.floor(box.right / CELL);
			x++
		) {
			for (
				let y = Math.floor(box.top / CELL);
				y <= Math.floor(box.bottom / CELL);
				y++
			) {
				keys.push(`${x},${y}`);
			}
		}
		return keys;
	}

	add(box: Box) {
		for (const key of this.keys(box)) {
			const cell = this.cells.get(key);
			if (cell === undefined) {
				this.cells.set(key, [box]);
			} else {
				cell.push(box);
			}
		}
	}

	/** owner のノード自身の円を除いて、重なる箱があるか。labelsOnly が true なら、ラベルとの重なりだけを調べる */
	collides(box: Box, owner: string, labelsOnly: boolean): boolean {
		return this.keys(box).some((key) =>
			(this.cells.get(key) ?? []).some(
				(other) =>
					other.node !== owner &&
					!(labelsOnly && other.node !== undefined) &&
					overlaps(box, other),
			),
		);
	}

	/** owner のノード自身の円を除いて、重なるノードの数 */
	countNodes(box: Box, owner: string): number {
		const nodes = new Set<string>();
		for (const key of this.keys(box)) {
			for (const other of this.cells.get(key) ?? []) {
				if (
					other.node !== undefined &&
					other.node !== owner &&
					overlaps(box, other)
				) {
					nodes.add(other.node);
				}
			}
		}
		return nodes.size;
	}
}

/** ノードに対して side の位置に置いたラベルの範囲 */
function labelBox(candidate: LabelCandidate, side: LabelSide): Box {
	const { x, y, radius, width } = candidate;
	const start = radius + LABEL_GAP;
	switch (side) {
		case "right":
		case "left": {
			const left = side === "right" ? x + start : x - start - width;
			return {
				left,
				right: left + width,
				top: y - LABEL_HEIGHT / 2,
				bottom: y + LABEL_HEIGHT / 2,
			};
		}
		case "above":
		case "below": {
			const top = side === "below" ? y + start : y - start - LABEL_HEIGHT;
			return {
				left: x - width / 2,
				right: x + width / 2,
				top,
				bottom: top + LABEL_HEIGHT,
			};
		}
	}
}

/** 余白を含めた範囲 */
function padded(box: Box): Box {
	return {
		left: box.left - LABEL_MARGIN,
		right: box.right + LABEL_MARGIN,
		top: box.top - LABEL_MARGIN / 2,
		bottom: box.bottom + LABEL_MARGIN / 2,
	};
}

/**
 * 表示するラベルを、候補の順 (優先する順) に選ぶ。
 * ラベルは、ノードの右・左・上・下の順に、描画する領域に収まり、ほかのラベルやノードと重ならない位置に置く。
 * そのような位置がないラベルと、画面の面積あたりの上限を超えるラベルは表示しない。
 * ただし、先頭の数件は、重なるノードが最も少ない位置にも置き、必ず表示する候補は重なっても表示する (重ならない位置があればそこに置く)
 */
export function placeLabels(
	candidates: readonly LabelCandidate[],
	viewport: { width: number; height: number },
): PlacedLabels {
	const index = new BoxIndex();
	const inside = candidates.filter(
		({ x, y }) =>
			x >= 0 && x <= viewport.width && y >= 0 && y <= viewport.height,
	);
	// ノードの円も、ラベルを置けない場所として登録する
	for (const { key, x, y, radius } of inside) {
		index.add({
			left: x - radius,
			right: x + radius,
			top: y - radius,
			bottom: y + radius,
			node: key,
		});
	}
	const limit = Math.max(
		1,
		Math.floor((viewport.width * viewport.height) / AREA_PER_LABEL),
	);
	const visible = new Set<string>();
	const sides = new Map<string, Exclude<LabelSide, "right">>();
	let count = 0;
	for (const candidate of inside) {
		const { key, radius, forced } = candidate;
		if (!forced && (radius < MIN_RADIUS || count >= limit)) {
			continue;
		}
		const fitting = SIDES.map((side) => ({
			side,
			box: labelBox(candidate, side),
		})).filter(
			({ box }) =>
				box.left >= 0 &&
				box.right <= viewport.width &&
				box.top >= 0 &&
				box.bottom <= viewport.height,
		);
		const free = fitting.find(
			({ box }) => !index.collides(padded(box), key, false),
		);
		const placed =
			free ??
			(forced
				? (fitting[0] ?? { side: "right", box: labelBox(candidate, "right") })
				: count < PROMINENT_LABELS
					? leastCrowded(
							fitting.filter(
								({ box }) => !index.collides(padded(box), key, true),
							),
							(box) => index.countNodes(padded(box), key),
						)
					: undefined);
		if (placed === undefined) {
			continue;
		}
		index.add(placed.box);
		visible.add(key);
		if (placed.side !== "right") {
			sides.set(key, placed.side);
		}
		if (!forced) {
			count++;
		}
	}
	return { visible, sides };
}

/** 重なるノードが最も少ない位置。同じ数なら先の位置を選ぶ */
function leastCrowded<T extends { box: Box }>(
	options: readonly T[],
	crowd: (box: Box) => number,
): T | undefined {
	let best: T | undefined;
	let fewest = Number.POSITIVE_INFINITY;
	for (const option of options) {
		const count = crowd(option.box);
		if (count < fewest) {
			best = option;
			fewest = count;
		}
	}
	return best;
}
