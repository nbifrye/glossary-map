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

export interface PlacedLabels {
	/** ラベルを表示するノード */
	visible: Set<string>;
	/** ラベルをノードの左側に表示するノード */
	left: Set<string>;
}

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
}

/**
 * 表示するラベルを、候補の順 (優先する順) に選ぶ。ほかのラベルやノード (先頭の数件はラベルだけ) と重なるものと、
 * 画面の面積あたりの上限を超えるものは表示しない (必ず表示する候補を除く)。
 * ラベルはノードの右側に置き、描画する領域の右端からはみ出す場合は左側に置く。どちらにも収まらなければ表示しない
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
	const left = new Set<string>();
	let count = 0;
	for (const candidate of inside) {
		const { key, x, y, radius, width, forced } = candidate;
		if (!forced && (radius < MIN_RADIUS || count >= limit)) {
			continue;
		}
		const top = y - LABEL_HEIGHT / 2;
		const bottom = y + LABEL_HEIGHT / 2;
		const right: Box = {
			left: x + radius + LABEL_GAP,
			right: x + radius + LABEL_GAP + width,
			top,
			bottom,
		};
		const leftBox: Box = {
			left: x - radius - LABEL_GAP - width,
			right: x - radius - LABEL_GAP,
			top,
			bottom,
		};
		const fitsRight = right.right <= viewport.width;
		const fitsLeft = leftBox.left >= 0;
		const box =
			fitsRight || (!fitsLeft && forced)
				? right
				: fitsLeft
					? leftBox
					: undefined;
		if (box === undefined) {
			continue;
		}
		// 余白を含めた範囲で、ほかのラベルやノードと重ならないか調べる
		const padded: Box = {
			left: box.left - LABEL_MARGIN,
			right: box.right + LABEL_MARGIN,
			top: box.top - LABEL_MARGIN / 2,
			bottom: box.bottom + LABEL_MARGIN / 2,
		};
		if (!forced && index.collides(padded, key, count < PROMINENT_LABELS)) {
			continue;
		}
		index.add(box);
		visible.add(key);
		if (box === leftBox) {
			left.add(key);
		}
		if (!forced) {
			count++;
		}
	}
	return { visible, left };
}
