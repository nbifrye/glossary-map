/**
 * 強連結成分の階層配置の計算。
 * 互いに参照をたどって行き来できる用語の集まり (強連結成分) を 1 つの成分にまとめると、循環のない有向グラフ (DAG) が残る。
 * その DAG を最長経路で層に分け、層の中の成分の並び順を中央値法と隣接交換で調整する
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

/**
 * 層の中の並び順を、線の交差が少なくなるように決める (Gansner ら, 1993)。
 * 2 つ以上の層をまたぐ線には、間の層ごとに仮の点を置く。上から下へ、下から上へと交互に、
 * 隣の層でつながっている点の位置の中央値で並べ替え、そのたびに隣り合う点を入れ替えて交差を減らす。
 * 反復のうち交差が最も少なかった並び順を、仮の点を除いて返す
 */
export function orderLayers(
	layers: readonly number[],
	arcs: readonly (readonly [number, number])[],
	sweeps = ORDER_SWEEPS,
): number[][] {
	const count = layers.length;
	const level = [...layers];
	const previous = Array.from({ length: count }, () => [] as number[]);
	const following = Array.from({ length: count }, () => [] as number[]);
	const sides = [previous, following];
	for (const [source, target] of arcs) {
		let upper = source;
		for (
			let layer = (level[source] ?? 0) + 1;
			layer < (level[target] ?? 0);
			layer++
		) {
			const virtual = level.length;
			level.push(layer);
			previous.push([]);
			following.push([]);
			following[upper]?.push(virtual);
			previous[virtual]?.push(upper);
			upper = virtual;
		}
		following[upper]?.push(target);
		previous[target]?.push(upper);
	}
	const order = Array.from(
		{ length: Math.max(-1, ...layers) + 1 },
		() => [] as number[],
	);
	level.forEach((layer, node) => {
		order[layer]?.push(node);
	});
	const position = new Array<number>(level.length).fill(0);
	const index = () => {
		for (const nodes of order) {
			nodes.forEach((node, i) => {
				position[node] = i;
			});
		}
	};
	index();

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
	 * left と right を入れ替えると、2 つの点に接する線どうしの交差がいくつ減るか。
	 * left を左に置いたときに交差する組と、right を左に置いたときに交差する組を、1 回の走査で数える
	 */
	const swapGain = (left: number, right: number) => {
		let gain = 0;
		for (const adjacent of sides) {
			for (const a of adjacent[left] ?? []) {
				const p = position[a] ?? 0;
				for (const b of adjacent[right] ?? []) {
					const q = position[b] ?? 0;
					gain += p > q ? 1 : p < q ? -1 : 0;
				}
			}
		}
		return gain;
	};

	const transpose = () => {
		for (let improved = true; improved; ) {
			improved = false;
			for (const nodes of order) {
				for (let i = 0; i + 1 < nodes.length; i++) {
					const left = nodes[i] as number;
					const right = nodes[i + 1] as number;
					if (swapGain(left, right) > 0) {
						nodes[i] = right;
						nodes[i + 1] = left;
						position[right] = i;
						position[left] = i + 1;
						improved = true;
					}
				}
			}
		}
	};

	let best = order.map((nodes) => [...nodes]);
	let fewest = crossings();
	for (let sweep = 0; sweep < sweeps; sweep++) {
		const downward = sweep % 2 === 0;
		const adjacent = downward ? previous : following;
		const targets = downward ? order.slice(1) : order.slice(0, -1).toReversed();
		for (const nodes of targets) {
			const value = new Map(
				nodes.map((node) => [
					node,
					weightedMedian(
						(adjacent[node] ?? []).map((other) => position[other] ?? 0),
					),
				]),
			);
			const movable = nodes
				.filter((node) => (value.get(node) ?? -1) >= 0)
				.toSorted(
					(a, b) =>
						(value.get(a) ?? 0) - (value.get(b) ?? 0) ||
						(position[a] ?? 0) - (position[b] ?? 0),
				);
			let next = 0;
			nodes.forEach((node, i) => {
				if ((value.get(node) ?? -1) >= 0) {
					nodes[i] = movable[next++] as number;
				}
			});
			nodes.forEach((node, i) => {
				position[node] = i;
			});
		}
		transpose();
		const total = crossings();
		if (total < fewest) {
			fewest = total;
			best = order.map((nodes) => [...nodes]);
		}
	}
	return best.map((nodes) => nodes.filter((node) => node < count));
}

/**
 * 強連結成分を 1 つの点にまとめた DAG の層と、層の中の並び順。用語の番号を、成分ごとにまとめて層ごとに並べる。
 * どの用語とも参照し合わない用語は含めない
 */
export function condensationLevels(
	count: number,
	arcs: readonly (readonly [number, number])[],
): number[][][] {
	const connected = new Set(arcs.flat());
	const components = stronglyConnected(count, arcs).filter((members) =>
		members.some((node) => connected.has(node)),
	);
	const componentOf = new Map(
		components.flatMap((members, component) =>
			members.map((node) => [node, component] as const),
		),
	);
	const condensed = new Map<string, [number, number]>();
	for (const [source, target] of arcs) {
		const from = componentOf.get(source) ?? 0;
		const to = componentOf.get(target) ?? 0;
		if (from !== to) {
			condensed.set(`${from}-${to}`, [from, to]);
		}
	}
	const condensedArcs = [...condensed.values()].toSorted(
		(a, b) => a[0] - b[0] || a[1] - b[1],
	);
	const layers = longestPathLayers(components.length, condensedArcs);
	return orderLayers(layers, condensedArcs).map((nodes) =>
		nodes.map((component) => components[component] ?? []),
	);
}
