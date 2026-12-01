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
	test("先頭の数件を除き、どの位置でもほかのノードと重なるラベルは表示しない", () => {
		// 画面を小さなノードで埋め、どの位置に置いてもラベルがノードと重なるようにする
		const small = Array.from({ length: 41 * 31 }, (_, index) =>
			candidate(`s${index}`, (index % 41) * 10, Math.floor(index / 41) * 10, {
				radius: 3,
			}),
		);
		// 先頭の 5 件は、ノードと重なっても表示する
		const large = Array.from({ length: 6 }, (_, index) =>
			candidate(`large${index}`, 55, 30 + index * 50),
		);
		const { visible } = placeLabels([...large, ...small], viewport);
		expect([...visible]).toEqual([
			"large0",
			"large1",
			"large2",
			"large3",
			"large4",
		]);
	});

	test("先頭の数件は、どの位置でもノードと重なる場合、重なるノードが最も少ない位置に置く", () => {
		const small = (key: string, x: number, y: number) =>
			candidate(key, x, y, { radius: 3 });
		const { sides } = placeLabels(
			[
				candidate("a", 200, 100),
				// 右に 3 つ、左に 1 つ、上と下に 2 つずつ
				small("r1", 230, 100),
				small("r2", 260, 100),
				small("r3", 290, 100),
				small("l1", 150, 100),
				small("u1", 170, 85),
				small("u2", 230, 85),
				small("d1", 170, 117),
				small("d2", 230, 117),
			],
			viewport,
		);
		expect([...sides]).toEqual([["a", "left"]]);
	});

	test("左右に置くとほかのノードと重なるラベルは、ノードの上か下に置く", () => {
		const { visible, sides } = placeLabels(
			[
				candidate("a", 200, 100),
				// ラベルを表示しない小さなノードを、左右に置く
				candidate("left", 185, 100, { radius: 3 }),
				candidate("right", 215, 100, { radius: 3 }),
			],
			viewport,
		);
		expect([...visible]).toEqual(["a"]);
		expect([...sides]).toEqual([["a", "above"]]);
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

	test("どの位置にも収まらないラベルは表示しない", () => {
		const { visible } = placeLabels(
			[candidate("wide", 200, 100, { width: 500 })],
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
		const { visible, sides } = placeLabels(
			[candidate("a", 350, 100), candidate("b", 100, 200)],
			viewport,
		);
		expect([...visible]).toEqual(["a", "b"]);
		expect([...sides]).toEqual([["a", "left"]]);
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
