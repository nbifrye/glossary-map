import { describe, expect, test } from "vitest";
import { type LabelCandidate, placeLabels } from "../../src/app/labels.ts";

const viewport = { width: 400, height: 300 };
const candidate = (
	key: string,
	x: number,
	y: number,
	options: Partial<LabelCandidate> = {},
): LabelCandidate => ({
	key,
	x,
	y,
	radius: 5,
	width: 100,
	forced: false,
	...options,
});

describe("placeLabels", () => {
	test("先頭の数件を除き、ほかのノードと重なるラベルは表示しない", () => {
		// 先頭の 5 件は、ノードと重なっても表示する
		const top = Array.from({ length: 5 }, (_, index) =>
			candidate(`top${index}`, 10, 20 + index * 30, { width: 40 }),
		);
		const { visible } = placeLabels(
			[...top, candidate("a", 200, 250), candidate("b", 270, 250)],
			viewport,
		);
		expect([...visible]).toEqual(["top0", "top1", "top2", "top3", "top4", "b"]);
	});

	test("画面の面積あたりの上限を超えるラベルは表示しない", () => {
		// 400 × 300 の画面では、8 つまで表示する
		const many = Array.from({ length: 20 }, (_, index) =>
			candidate(
				`n${index}`,
				10 + (index % 2) * 200,
				10 + Math.floor(index / 2) * 28,
				{
					width: 50,
				},
			),
		);
		const { visible } = placeLabels(many, viewport);
		expect(visible.size).toBe(8);
	});

	test("左右どちらにも収まらないラベルは表示しない", () => {
		const { visible } = placeLabels(
			[candidate("wide", 200, 100, { width: 300 })],
			viewport,
		);
		expect(visible.size).toBe(0);
	});

	test("先の候補と重なるラベルは表示しない", () => {
		const { visible } = placeLabels(
			[
				candidate("a", 50, 100),
				candidate("b", 30, 110),
				candidate("c", 50, 150),
			],
			viewport,
		);
		expect([...visible]).toEqual(["a", "c"]);
	});

	test("必ず表示する候補は、重なっても表示する", () => {
		const { visible } = placeLabels(
			[candidate("a", 50, 100), candidate("b", 30, 110, { forced: true })],
			viewport,
		);
		expect([...visible]).toEqual(["a", "b"]);
	});

	test("右端からはみ出すラベルは、ノードの左側に置く", () => {
		const { visible, left } = placeLabels(
			[candidate("a", 350, 100), candidate("b", 100, 200)],
			viewport,
		);
		expect([...visible]).toEqual(["a", "b"]);
		expect([...left]).toEqual(["a"]);
	});

	test("小さなノードと、描画する領域の外のノードにはラベルを表示しない", () => {
		const { visible } = placeLabels(
			[
				candidate("small", 50, 50, { radius: 2 }),
				candidate("outside", -10, 50),
				candidate("forced-small", 50, 200, { radius: 2, forced: true }),
			],
			viewport,
		);
		expect([...visible]).toEqual(["forced-small"]);
	});
});
