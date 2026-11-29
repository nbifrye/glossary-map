import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

test("トップページを表示できる", async ({ page }) => {
	await page.goto("./");
	await expect(page.getByRole("heading", { level: 1 })).toHaveText(
		"Glossary Map",
	);
});

test("Content Security Policy でインラインのスクリプトとスタイルを許可しない", async ({
	page,
}) => {
	await page.goto("./");
	const content = await page
		.locator('meta[http-equiv="content-security-policy"]')
		.getAttribute("content");
	const directives = new Map(
		(content ?? "")
			.split(";")
			.filter((directive) => directive.trim())
			.map((directive): [string, string[]] => {
				const [name = "", ...sources] = directive.trim().split(/\s+/);
				return [name, sources];
			}),
	);
	expect(directives.get("default-src")).toEqual(["'self'"]);
	expect(directives.get("script-src")).toEqual(["'self'"]);
	expect(directives.get("style-src")).toEqual(["'self'"]);
	expect(directives.get("object-src")).toEqual(["'none'"]);
	expect(directives.get("base-uri")).toEqual(["'self'"]);
	expect(directives.get("form-action")).toEqual(["'self'"]);
});

const states = [
	{ name: "用語を選んでいない状態", path: "./" },
	{ name: "用語を選んだ状態", path: "./?term=hash-function" },
	{
		name: "用語群の一覧を開いた状態",
		path: "./?glossary=sp800-63b-4&term=authenticator&cluster=leiden",
	},
];

for (const { name, path } of states) {
	test(`${name}にアクセシビリティの違反がない`, async ({ page }) => {
		await page.goto(path);
		await expect(page.locator("[data-graph-status]")).not.toHaveText(
			"グラフを読み込んでいます。",
		);
		if (path.includes("term=")) {
			await expect(page.locator("#detail-heading")).toBeVisible();
		}
		for (const summary of await page.locator("summary").all()) {
			await summary.click();
		}
		const results = await new AxeBuilder({ page })
			// グラフの描画領域は、要件で WCAG 2.1 AA の対象外としている
			.exclude(".graph-canvas")
			.withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
			.analyze();
		expect(results.violations).toEqual([]);
	});
}
