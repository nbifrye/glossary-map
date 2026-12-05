/**
 * 値の並びに最も近い (重み付きの差の 2 乗和が最小の) 単調非減少な並びを求める (pool adjacent violators)。
 * weights を省くと、すべての値の重みを 1 とする
 */
export function isotonic(
	values: readonly number[],
	weights?: readonly number[],
): number[] {
	const blocks: { total: number; weight: number; count: number }[] = [];
	values.forEach((value, index) => {
		const weight = weights?.[index] ?? 1;
		blocks.push({ total: value * weight, weight, count: 1 });
		for (;;) {
			const last = blocks.at(-1);
			const previous = blocks.at(-2);
			if (
				last === undefined ||
				previous === undefined ||
				previous.total / previous.weight <= last.total / last.weight
			) {
				break;
			}
			blocks.pop();
			previous.total += last.total;
			previous.weight += last.weight;
			previous.count += last.count;
		}
	});
	return blocks.flatMap(({ total, weight, count }) =>
		Array<number>(count).fill(total / weight),
	);
}
