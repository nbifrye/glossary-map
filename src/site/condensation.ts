import { isotonic } from "./isotonic.ts";

/**
 * 強連結成分の階層配置の計算。
 * 互いに参照をたどって行き来できる用語の集まり (強連結成分) を 1 つの成分にまとめると、循環のない有向グラフ (DAG) が残る。
 * その DAG を最長経路で層に分け、層の中の用語の並び順を中央値法と隣接交換で調整してから、横の位置を決める
 */

/** 成分の並び順を調整する反復の回数。時間ではなく回数で打ち切り、同じデータから同じ配置を得る */
const ORDER_SWEEPS = 24;

/**
 * 強連結成分を求める (Tarjan 法)。成分ごとに用語の番号を昇順に並べ、成分は最初の用語の順に並べる。
 * 用語が多い場合に呼び出しの深さの上限を超えないように、再帰を使わずに深さ優先探索する
 */
export function stronglyConnected(
	count: number,
	arcs: readonly (readonly [number, number])[],
): number[][] {
	const following = adjacency(count, arcs);
	const index = new Array<number>(count).fill(-1);
	const low = new Array<number>(count).fill(0);
	const onStack = new Array<boolean>(count).fill(false);
	const stack: number[] = [];
	const components: number[][] = [];
	let clock = 0;
	for (let root = 0; root < count; root++) {
		if (index[root] !== -1) {
			continue;
		}
		const path: { node: number; next: number }[] = [{ node: root, next: 0 }];
		index[root] = clock;
		low[root] = clock++;
		stack.push(root);
		onStack[root] = true;
		while (path.length > 0) {
			const frame = path.at(-1) as { node: number; next: number };
			const { node } = frame;
			const neighbor = following[node]?.[frame.next];
			if (neighbor !== undefined) {
				frame.next++;
				if (index[neighbor] === -1) {
					index[neighbor] = clock;
					low[neighbor] = clock++;
					stack.push(neighbor);
					onStack[neighbor] = true;
					path.push({ node: neighbor, next: 0 });
				} else if (onStack[neighbor]) {
					low[node] = Math.min(low[node] ?? 0, index[neighbor] ?? 0);
				}
				continue;
			}
			path.pop();
			const parent = path.at(-1);
			if (parent !== undefined) {
				low[parent.node] = Math.min(low[parent.node] ?? 0, low[node] ?? 0);
			}
			if (low[node] === index[node]) {
				const component: number[] = [];
				let member: number | undefined;
				do {
					member = stack.pop() as number;
					onStack[member] = false;
					component.push(member);
				} while (member !== node);
				components.push(component.toSorted((a, b) => a - b));
			}
		}
	}
	return components.toSorted((a, b) => (a[0] ?? 0) - (b[0] ?? 0));
}

function adjacency(
	count: number,
	arcs: readonly (readonly [number, number])[],
): number[][] {
	const following = Array.from({ length: count }, () => [] as number[]);
	for (const [source, target] of arcs) {
		following[source]?.push(target);
	}
	return following;
}

/**
 * 最長経路による層の番号。どの成分からも参照されない成分を 0 とし、
 * 参照先の成分は、参照元の成分のうち最も下の層のさらに 1 つ下に置く
 */
export function longestPathLayers(
	count: number,
	arcs: readonly (readonly [number, number])[],
): number[] {
	const following = adjacency(count, arcs);
	const incoming = new Array<number>(count).fill(0);
	for (const [, target] of arcs) {
		incoming[target] = (incoming[target] ?? 0) + 1;
	}
	const layer = new Array<number>(count).fill(0);
	const ready = Array.from({ length: count }, (_, node) => node).filter(
		(node) => incoming[node] === 0,
	);
	for (let head = 0; head < ready.length; head++) {
		const node = ready[head] as number;
		for (const target of following[node] ?? []) {
			layer[target] = Math.max(layer[target] ?? 0, (layer[node] ?? 0) + 1);
			incoming[target] = (incoming[target] ?? 0) - 1;
			if (incoming[target] === 0) {
				ready.push(target);
			}
		}
	}
	if (ready.length !== count) {
		throw new Error("層を割り当てるには、循環のない有向グラフが必要です");
	}
	return layer;
}

/**
 * 重み付きの中央値 (Gansner ら, 1993)。隣の層でつながっている点がない場合は -1 を返し、その点は動かさない
 */
function weightedMedian(positions: number[]): number {
	const sorted = positions.toSorted((a, b) => a - b);
	const middle = Math.floor(sorted.length / 2);
	if (sorted.length === 0) {
		return -1;
	}
	if (sorted.length % 2 === 1) {
		return sorted[middle] ?? -1;
	}
	const lower = sorted[middle - 1] ?? 0;
	const upper = sorted[middle] ?? 0;
	if (sorted.length === 2) {
		return (lower + upper) / 2;
	}
	const left = lower - (sorted[0] ?? 0);
	const right = (sorted.at(-1) ?? 0) - upper;
	return left + right === 0
		? (lower + upper) / 2
		: (lower * right + upper * left) / (left + right);
}

/** 層に並べた点と、線が経由する仮の点 */
export interface LayeredOrder {
	/** 層ごとの、左から順に並べた点。用語の数以上の番号は仮の点 */
	layers: number[][];
	/** 線ごとの、上から順に経由する仮の点。隣り合う層を結ぶ線と、同じ層の点を結ぶ線では空にする */
	bends: number[][];
}

/**
 * items のうち value が 0 以上のものだけを value の順に並べ替え、ほかのものは元の位置に残す。
 * value が等しい場合は、元の並び順を保つ
 */
function arrange<T>(items: readonly T[], value: (item: T) => number): T[] {
	const values = items.map(value);
	const movable = items
		.map((_, index) => index)
		.filter((index) => (values[index] ?? -1) >= 0)
		.toSorted((a, b) => (values[a] ?? 0) - (values[b] ?? 0) || a - b);
	let next = 0;
	return items.map((item, index) =>
		(values[index] ?? -1) >= 0 ? (items[movable[next++] ?? index] as T) : item,
	);
}

/**
 * 層の中の並び順を、線の交差が少なくなるように決める (Gansner ら, 1993)。
 * initial は層ごとの初めの並び順で、groups は用語ごとの集まりの番号 (0 以上) を表す。
 * 同じ集まりの用語は、initial でも結果でも隣り合わせて並べる。
 * 2 つ以上の層をまたぐ線には、間の層ごとに仮の点を置き、仮の点はそれぞれ 1 つの集まりとして扱う。
 * 上から下へ、下から上へと交互に、隣の層でつながっている点の位置の中央値で集まりを並べ替え、
 * 集まりの中の用語も同じく中央値で並べ替える。そのたびに、隣り合う集まりどうしと、
 * 集まりの中で隣り合う用語どうしを入れ替えて交差を減らす。
 * 交差は、用語どうしを結ぶ線ごとに数える。反復のうち交差が最も少なかった並び順を返す
 */
export function orderLayers(
	initial: readonly (readonly number[])[],
	groups: readonly number[],
	arcs: readonly (readonly [number, number])[],
	sweeps = ORDER_SWEEPS,
): LayeredOrder {
	const count = groups.length;
	const level = new Array<number>(count).fill(-1);
	initial.forEach((nodes, layer) => {
		for (const node of nodes) {
			level[node] = layer;
		}
	});
	const group = [...groups];
	const previous = Array.from({ length: count }, () => [] as number[]);
	const following = Array.from({ length: count }, () => [] as number[]);
	const sides = [previous, following];
	const order = initial.map((nodes) => [...nodes]);
	const bends = arcs.map(([source, target]) => {
		const top = level[source] ?? -1;
		const bottom = level[target] ?? -1;
		if (top < 0 || bottom < top) {
			throw new Error("線は、上の層の点から下の層の点へ向かう必要があります");
		}
		const chain: number[] = [];
		if (top === bottom) {
			return chain;
		}
		let upper = source;
		for (let layer = top + 1; layer < bottom; layer++) {
			const virtual = level.length;
			level.push(layer);
			group.push(-1 - virtual);
			previous.push([]);
			following.push([]);
			following[upper]?.push(virtual);
			previous[virtual]?.push(upper);
			order[layer]?.push(virtual);
			chain.push(virtual);
			upper = virtual;
		}
		following[upper]?.push(target);
		previous[target]?.push(upper);
		return chain;
	});
	const position = new Array<number>(level.length).fill(0);
	const place = (nodes: number[], arranged: readonly number[]) => {
		arranged.forEach((node, i) => {
			nodes[i] = node;
			position[node] = i;
		});
	};
	for (const nodes of order) {
		place(nodes, nodes);
	}
	/** 層の点を、同じ集まりが続く区切りごとに分ける */
	const bundle = (nodes: readonly number[]) => {
		const bundles: number[][] = [];
		for (const node of nodes) {
			const last = bundles.at(-1);
			if (last !== undefined && group[last[0] ?? -1] === group[node]) {
				last.push(node);
			} else {
				bundles.push([node]);
			}
		}
		return bundles;
	};

	/** 隣り合う層の間の線の交差の数。下の層の位置の転倒の数として数える (Barth ら, 2004) */
	const crossings = () => {
		let total = 0;
		for (let layer = 0; layer + 1 < order.length; layer++) {
			const lower = order[layer + 1] ?? [];
			const tree = new Array<number>(lower.length + 1).fill(0);
			let seen = 0;
			for (const node of order[layer] ?? []) {
				const targets = (following[node] ?? [])
					.map((target) => position[target] ?? 0)
					.toSorted((a, b) => a - b);
				for (const target of targets) {
					let atMost = 0;
					for (let i = target + 1; i > 0; i -= i & -i) {
						atMost += tree[i] ?? 0;
					}
					total += seen - atMost;
					for (let i = target + 1; i < tree.length; i += i & -i) {
						tree[i] = (tree[i] ?? 0) + 1;
					}
					seen++;
				}
			}
		}
		return total;
	};

	/**
	 * left と right の前後を入れ替えると、2 つの点に接する線どうしの交差がいくつ減るか。
	 * left を左に置いたときに交差する組と、right を左に置いたときに交差する組を、1 回の走査で数える
	 */
	const swapGain = (left: number, right: number) => {
		let gain = 0;
		for (const adjacent of sides) {
			const lefts = adjacent[left] ?? [];
			const rights = adjacent[right] ?? [];
			for (let i = 0; i < lefts.length; i++) {
				const p = position[lefts[i] ?? 0] ?? 0;
				for (let j = 0; j < rights.length; j++) {
					const q = position[rights[j] ?? 0] ?? 0;
					gain += p > q ? 1 : p < q ? -1 : 0;
				}
			}
		}
		return gain;
	};

	/**
	 * 隣り合う集まりを入れ替えると、交差がいくつ減るか。
	 * 2 つの集まりの点の前後はすべて入れ替わり、ほかの点との前後は変わらない
	 */
	const bundleGain = (left: readonly number[], right: readonly number[]) => {
		let gain = 0;
		for (const a of left) {
			for (const b of right) {
				gain += swapGain(a, b);
			}
		}
		return gain;
	};

	/** 隣り合う点を、交差が減る場合に入れ替える。入れ替えた場合は true を返す */
	const swapNeighbors = (members: number[]) => {
		let improved = false;
		for (let i = 0; i + 1 < members.length; i++) {
			const left = members[i] as number;
			const right = members[i + 1] as number;
			if (swapGain(left, right) > 0) {
				members[i] = right;
				members[i + 1] = left;
				improved = true;
			}
		}
		return improved;
	};

	/** 2 つ以上の点から成る集まりを含む層か。層の点の集まりは、並び順を変えても変わらない */
	const grouped = order.map(
		(nodes) => new Set(nodes.map((node) => group[node])).size < nodes.length,
	);

	const transpose = () => {
		for (let improved = true; improved; ) {
			improved = false;
			order.forEach((nodes, layer) => {
				if (!grouped[layer]) {
					if (swapNeighbors(nodes)) {
						place(nodes, nodes);
						improved = true;
					}
					return;
				}
				const bundles = bundle(nodes);
				for (let i = 0; i + 1 < bundles.length; i++) {
					const left = bundles[i] as number[];
					const right = bundles[i + 1] as number[];
					if (bundleGain(left, right) > 0) {
						bundles[i] = right;
						bundles[i + 1] = left;
						improved = true;
					}
				}
				for (const members of bundles) {
					if (swapNeighbors(members)) {
						improved = true;
					}
				}
				place(nodes, bundles.flat());
			});
		}
	};

	let best = order.map((nodes) => [...nodes]);
	let fewest = crossings();
	for (let sweep = 0; sweep < sweeps; sweep++) {
		const downward = sweep % 2 === 0;
		const adjacent = downward ? previous : following;
		const neighbors = (node: number) =>
			(adjacent[node] ?? []).map((other) => position[other] ?? 0);
		const targets = downward ? order.slice(1) : order.slice(0, -1).toReversed();
		for (const nodes of targets) {
			const arranged = arrange(bundle(nodes), (members) =>
				weightedMedian(members.flatMap(neighbors)),
			).flatMap((members) =>
				arrange(members, (node) => weightedMedian(neighbors(node))),
			);
			place(nodes, arranged);
		}
		transpose();
		const total = crossings();
		if (total < fewest) {
			fewest = total;
			best = order.map((nodes) => [...nodes]);
		}
	}
	return { layers: best, bends };
}

/** 強連結成分の階層配置の、層の中の並び順 */
export interface CondensationOrder extends LayeredOrder {
	/** 用語ごとの成分の番号。どの用語とも参照し合わない用語は -1 */
	components: number[];
}

/**
 * 強連結成分を 1 つの点にまとめた DAG で層を決め、用語を層に並べる。同じ成分の用語は、同じ層に隣り合わせて並べる。
 * どの用語とも参照し合わない用語は、層に含めない
 */
export function condensationOrder(
	count: number,
	arcs: readonly (readonly [number, number])[],
): CondensationOrder {
	const connected = new Set(arcs.flat());
	const members = stronglyConnected(count, arcs).filter((nodes) =>
		nodes.some((node) => connected.has(node)),
	);
	const components = new Array<number>(count).fill(-1);
	members.forEach((nodes, component) => {
		for (const node of nodes) {
			components[node] = component;
		}
	});
	const condensed = new Map<string, [number, number]>();
	for (const [source, target] of arcs) {
		const from = components[source] ?? -1;
		const to = components[target] ?? -1;
		if (from !== to) {
			condensed.set(`${from}-${to}`, [from, to]);
		}
	}
	const condensedArcs = [...condensed.values()].toSorted(
		(a, b) => a[0] - b[0] || a[1] - b[1],
	);
	const layers = longestPathLayers(members.length, condensedArcs);
	const initial = Array.from(
		{ length: Math.max(-1, ...layers) + 1 },
		() => [] as number[],
	);
	members.forEach((nodes, component) => {
		initial[layers[component] ?? 0]?.push(...nodes);
	});
	return { ...orderLayers(initial, components, arcs), components };
}

/** 横の位置を求め直す反復の回数 */
const PLACEMENT_SWEEPS = 32;

/**
 * 線の両端の点の種類 (用語か仮の点か) に応じた、横の位置をそろえる重み。
 * 両端が仮の点の線を最も重くし、2 つ以上の層をまたぐ線の途中をまっすぐにする (Gansner ら, 1993)
 */
const ALIGNMENT_WEIGHTS = [1, 2, 8] as const;

/** 隣の層とつながっていない点を、ほかの点に押されて動けるようにするための小さな重み */
const LOOSE_WEIGHT = 0.01;

/**
 * 層に並べた点の横の位置を決める。count 以上の番号は仮の点を表す。
 * 並び順を保ち、隣り合う点の間を separation 以上空ける。そのうえで、層をまたぐ線の両端の横の位置の差の
 * 2 乗の重み付きの和が小さくなるように、層ごとに位置を求め直すことを、上から下へ、下から上へと交互に繰り返す
 */
export function placeLayers(
	order: LayeredOrder,
	arcs: readonly (readonly [number, number])[],
	count: number,
	separation: (left: number, right: number) => number,
	sweeps = PLACEMENT_SWEEPS,
): number[] {
	const size = order.bends
		.flat()
		.reduce((largest, point) => Math.max(largest, point + 1), count);
	const level = new Array<number>(size).fill(-1);
	order.layers.forEach((nodes, layer) => {
		for (const node of nodes) {
			level[node] = layer;
		}
	});
	const neighbors = Array.from(
		{ length: size },
		() => [] as { node: number; weight: number }[],
	);
	arcs.forEach(([source, target], index) => {
		if (level[source] === level[target]) {
			return;
		}
		const path = [source, ...(order.bends[index] ?? []), target];
		for (let i = 0; i + 1 < path.length; i++) {
			const a = path[i] as number;
			const b = path[i + 1] as number;
			const weight =
				ALIGNMENT_WEIGHTS[Number(a >= count) + Number(b >= count)] ?? 1;
			neighbors[a]?.push({ node: b, weight });
			neighbors[b]?.push({ node: a, weight });
		}
	});
	const x = new Array<number>(size).fill(0);
	const align = (
		nodes: readonly number[],
		desired: readonly number[],
		weights?: readonly number[],
	) => {
		const before: number[] = [];
		nodes.forEach((node, i) => {
			const left = nodes[i - 1];
			before.push(
				left === undefined ? 0 : (before[i - 1] ?? 0) + separation(left, node),
			);
		});
		const shifted = isotonic(
			desired.map((value, i) => value - (before[i] ?? 0)),
			weights,
		);
		nodes.forEach((node, i) => {
			x[node] = (shifted[i] ?? 0) + (before[i] ?? 0);
		});
		return before.at(-1) ?? 0;
	};
	for (const nodes of order.layers) {
		const width = align(
			nodes,
			nodes.map(() => 0),
		);
		for (const node of nodes) {
			x[node] = (x[node] ?? 0) - width / 2;
		}
	}
	for (let sweep = 0; sweep < sweeps; sweep++) {
		const layers = sweep % 2 === 0 ? order.layers : order.layers.toReversed();
		for (const nodes of layers) {
			const weights = nodes.map((node) =>
				(neighbors[node] ?? []).reduce((sum, { weight }) => sum + weight, 0),
			);
			const desired = nodes.map((node, i) => {
				const total = weights[i] ?? 0;
				return total > 0
					? (neighbors[node] ?? []).reduce(
							(sum, { node: other, weight }) => sum + (x[other] ?? 0) * weight,
							0,
						) / total
					: (x[node] ?? 0);
			});
			align(
				nodes,
				desired,
				weights.map((weight) => (weight > 0 ? weight : LOOSE_WEIGHT)),
			);
		}
	}
	return x;
}
