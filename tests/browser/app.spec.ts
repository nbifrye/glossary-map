import { expect, type Page, test } from "@playwright/test";

/**
 * グラフの表示を確かめる。WebGL 2 を使えない環境 (GPU のない環境のブラウザーなど) では、
 * 表示できなかったことを利用者に示していることを確かめて false を返す
 */
async function expectGraph(page: Page, status: RegExp): Promise<boolean> {
	const graph = page.locator(".graph");
	const message = page.locator("[data-graph-status]");
	await expect(graph).toHaveAttribute("data-graph-state", /ready|error/);
	const webgl2 = await page.evaluate(
		() => document.createElement("canvas").getContext("webgl2") !== null,
	);
	if (!webgl2) {
		await expect(graph).toHaveAttribute("data-graph-state", "error");
		await expect(message).toHaveText(/^グラフを表示できませんでした: /);
		return false;
	}
	// 失敗した場合は、画面に表示した理由をテストの結果に示す
	expect(
		await graph.getAttribute("data-graph-state"),
		(await message.textContent()) ?? "",
	).toBe("ready");
	await expect(graph.locator("canvas").first()).toBeVisible();
	await expect(message).toHaveText(status);
	return true;
}

/** ページを読み込み直していないことを確かめるための目印 */
async function markPage(page: Page) {
	await page.evaluate(() => {
		(window as unknown as { marker: boolean }).marker = true;
	});
}

async function expectSamePage(page: Page) {
	expect(
		await page.evaluate(
			() => (window as unknown as { marker?: boolean }).marker,
		),
	).toBe(true);
}

test("最初の用語集の全体グラフを表示する", async ({ page }) => {
	const errors: string[] = [];
	page.on("pageerror", (error) => errors.push(error.message));
	await page.goto("./");
	await expect(page.getByLabel("用語集", { exact: true })).toHaveValue(
		"sp800-63-4",
	);
	await expectGraph(page, /189 語の用語と 444 本の線を表示しています。/);
	expect(errors).toEqual([]);
});

test("検索して選んだ用語の詳細を、ページを読み込み直さずに表示する", async ({
	page,
}) => {
	await page.goto("./");
	await markPage(page);
	await page.getByLabel("検索", { exact: true }).fill("ハッシュ");
	await expect(page.locator(".search-results li")).toHaveCount(1);
	await page.getByRole("link", { name: "hash function" }).click();
	await expect(page).toHaveURL(/\?term=hash-function$/);
	await expect(page.locator("#detail-heading")).toHaveText("hash function");
	await expect(page.locator("#detail-heading")).toBeFocused();
	await expect(
		page.locator("#detail").getByText("ハッシュ関数", { exact: true }).first(),
	).toBeVisible();
	await expectSamePage(page);
});

test("全角の英字でも、NFKC で正規化して検索する", async ({ page }) => {
	await page.goto("./");
	await page.getByLabel("検索", { exact: true }).fill("ＨＡＳＨ");
	await expect(
		page
			.locator(".search-results")
			.getByRole("link", { name: "hash function" }),
	).toBeVisible();
});

test("原文中の参照箇所から参照先の用語に移り、戻ると元の用語に戻る", async ({
	page,
}) => {
	await page.goto("./?term=approved-cryptography");
	await markPage(page);
	await page.locator("a.reference", { hasText: "hash function" }).click();
	await expect(page).toHaveURL(/\?term=hash-function$/);
	await expect(page.locator("#detail-heading")).toHaveText("hash function");
	await page.goBack();
	await expect(page.locator("#detail-heading")).toHaveText(
		"approved cryptography",
	);
	await expectSamePage(page);
});

test("参照先と参照元を、根拠とともに確認できる", async ({ page }) => {
	await page.goto("./?term=approved-cryptography");
	const detail = page.locator("#detail");
	await expect(
		detail.getByRole("heading", { name: "参照先 (2 語)" }),
	).toBeVisible();
	await expect(
		detail.getByRole("heading", { name: "参照元 (1 語)" }),
	).toBeVisible();
	await expect(
		detail.getByText("「hash function」 (26 〜 38 文字目、emphasis)"),
	).toBeVisible();
	await detail
		.getByRole("link", { name: "authenticated protected channel" })
		.click();
	await expect(page).toHaveURL(/\?term=authenticated-protected-channel$/);
});

test("用語の選択を解除すると、詳細パネルを閉じる", async ({ page }) => {
	await page.goto("./?term=hash-function");
	await page.getByRole("button", { name: "選択を解除" }).click();
	await expect(page).toHaveURL(/\/glossary-map\/$/);
	await expect(page.locator("#detail")).toHaveCount(0);
});

test("用語を選ぶと、線の色の凡例を表示する", async ({ page }) => {
	await page.goto("./");
	if (
		!(await expectGraph(page, /189 語の用語と 444 本の線を表示しています。/))
	) {
		return;
	}
	await expect(page.locator(".graph-legend")).toHaveCount(0);
	await page.goto("./?term=hash-function");
	await expectGraph(page, /189 語の用語と 444 本の線を表示しています。/);
	await expect(page.locator(".graph-legend")).toHaveText(/参照先.*参照元/);
});

test("階層配置では、層ごとに帯を表示する", async ({ page }) => {
	await page.goto("./?layout=hierarchy");
	if (
		!(await expectGraph(page, /189 語の用語と 444 本の線を表示しています。/))
	) {
		return;
	}
	// 参照し合わない用語の行を含めて 16 行
	const bands = page.locator(".guide-band");
	await expect(bands).toHaveCount(16);
	// ほかの配置に切り替えると、帯を消す
	await page.getByLabel("配置", { exact: true }).selectOption("forceatlas2");
	await expect(bands).toHaveCount(0);
});

test("強連結成分を凝縮する階層配置でも、層ごとに帯を表示する", async ({
	page,
}) => {
	await page.goto("./?layout=condensation");
	if (
		!(await expectGraph(page, /189 語の用語と 444 本の線を表示しています。/))
	) {
		return;
	}
	await expect(page.getByLabel("配置", { exact: true })).toHaveValue(
		"condensation",
	);
	// 参照し合わない用語の行を含めて 9 行
	await expect(page.locator(".guide-band")).toHaveCount(9);
});

test("カーソルの位置を中心に拡大し、ドラッグでは平行移動しない", async ({
	page,
}) => {
	await page.goto("./?layout=hierarchy");
	if (
		!(await expectGraph(page, /189 語の用語と 444 本の線を表示しています。/))
	) {
		return;
	}
	const canvas = await page.locator(".graph-canvas").boundingBox();
	const band = page.locator(".guide-band").first();
	const before = await band.boundingBox();
	if (canvas === null || before === null) {
		throw new Error("グラフの領域が見つかりません");
	}
	// いちばん上の層の帯の上で拡大すると、拡大した帯もカーソルの位置に残る
	const x = canvas.x + canvas.width / 4;
	const y = before.y + before.height / 2;
	await page.mouse.move(x, y);
	await page.mouse.wheel(0, -100);
	// スクロール量 100 のホイール操作では、2 の 0.2 乗倍 (約 1.15 倍) に拡大する
	await expect
		.poll(async () => (await band.boundingBox())?.height ?? 0)
		.toBeCloseTo(before.height * 2 ** 0.2, 0);
	const zoomed = await band.boundingBox();
	expect(zoomed?.y).toBeLessThan(y);
	expect((zoomed?.y ?? 0) + (zoomed?.height ?? 0)).toBeGreaterThan(y);
	// ドラッグしても、帯の位置は変わらない
	await page.mouse.down();
	await page.mouse.move(x + 100, y + 100, { steps: 5 });
	await page.mouse.up();
	expect(await band.boundingBox()).toEqual(zoomed);
	// 元の大きさまで縮小すると、全体を表示したときの位置に戻る
	await page.mouse.move(canvas.x + canvas.width - 40, canvas.y + 40);
	await page.mouse.wheel(0, 100);
	await expect
		.poll(async () => (await band.boundingBox())?.y ?? 0)
		.toBeCloseTo(before.y, 0);
});

test("用語を選んでいるときは周辺グラフに切り替えられる", async ({ page }) => {
	await page.goto("./");
	await expect(page.getByLabel("表示", { exact: true })).toBeDisabled();
	await page.goto("./?term=approved-cryptography");
	await expectGraph(page, /189 語の用語と 444 本の線を表示しています。/);
	await page.getByLabel("表示", { exact: true }).selectOption("neighborhood");
	await expect(page).toHaveURL(
		/\?term=approved-cryptography&view=neighborhood$/,
	);
	await expectGraph(page, /4 語の用語と 3 本の線を表示しています。/);
	await page.goBack();
	await expect(page.getByLabel("表示", { exact: true })).toHaveValue("full");
});

test("用語集を切り替えると、用語の選択を解除する", async ({ page }) => {
	await page.goto("./?term=hash-function");
	await page.getByLabel("用語集", { exact: true }).selectOption("sp800-63b-4");
	await expect(page).toHaveURL(/\?glossary=sp800-63b-4$/);
	await expect(page.locator("#detail")).toHaveCount(0);
	await expectGraph(page, /124 語の用語と \d+ 本の線を表示しています。/);
	await expect(page).toHaveTitle(/^NIST SP 800-63B-4 /);
});

test("用語群と配置のアルゴリズムを URL で共有し、履歴を戻ると元の表示に戻る", async ({
	page,
}) => {
	await page.goto("./");
	const cluster = page.getByLabel("用語群", { exact: true });
	const layout = page.getByLabel("配置", { exact: true });
	await expect(page.locator("#clusters-heading")).toHaveText(
		"用語群 (Louvain 法)",
	);

	await cluster.selectOption("leiden");
	await expect(page).toHaveURL(/\?cluster=leiden$/);
	await expect(page.locator("#clusters-heading")).toHaveText(
		"用語群 (Leiden 法)",
	);
	await layout.selectOption("hierarchy");
	await expect(page).toHaveURL(/\?cluster=leiden&layout=hierarchy$/);

	await page.goBack();
	await expect(layout).toHaveValue("forceatlas2");
	await expect(cluster).toHaveValue("leiden");
	await page.goBack();
	await expect(cluster).toHaveValue("louvain");

	// URL に直接アクセスしても、同じ表示になる
	await page.goto("./?cluster=leiden&layout=clusters");
	await expect(cluster).toHaveValue("leiden");
	await expect(layout).toHaveValue("clusters");
	await expect(page.locator("#clusters-heading")).toHaveText(
		"用語群 (Leiden 法)",
	);
});

test("用語の詳細から、所属する用語群を開ける", async ({ page }) => {
	await page.goto("./?term=hash-function");
	const button = page
		.locator("#detail")
		.getByRole("button", { name: /^用語群 \d+/ })
		.first();
	const number = ((await button.textContent()) ?? "").match(
		/用語群 (\d+)/,
	)?.[1];
	await button.click();
	const details = page.locator(`#cluster-${number}`);
	await expect(details).toHaveAttribute("open", "");
	await expect(
		details.getByRole("link", { name: "hash function" }).first(),
	).toBeVisible();
});

test("存在しない用語を指定した場合は、読み込めなかったことを示す", async ({
	page,
}) => {
	await page.goto("./?term=no-such-term");
	await expect(page.locator("#detail").getByRole("alert")).toHaveText(
		/^用語を読み込めませんでした: /,
	);
});

test.describe("狭い画面", () => {
	test.use({ viewport: { width: 375, height: 800 } });

	test("最初から全体グラフを表示し、選んだ用語の詳細と周辺グラフを表示できる", async ({
		page,
	}) => {
		await page.goto("./");
		await expectGraph(page, /189 語の用語と 444 本の線を表示しています。/);
		await page.getByRole("button", { name: "検索と設定" }).click();
		await page.getByLabel("検索", { exact: true }).fill("approved");
		await page.getByRole("link", { name: "approved cryptography" }).click();
		await expect(page.locator("#detail-heading")).toBeVisible();
		await page.getByRole("button", { name: "グラフを表示" }).click();
		await expect(page.locator("#detail")).toBeHidden();
		await expectGraph(page, /189 語の用語と 444 本の線を表示しています。/);
		await page.getByRole("button", { name: "検索と設定" }).click();
		await page.getByLabel("表示", { exact: true }).selectOption("neighborhood");
		await page.getByRole("button", { name: "グラフを表示" }).click();
		await expectGraph(page, /4 語の用語と 3 本の線を表示しています。/);
	});
});
