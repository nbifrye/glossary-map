import { mkdir, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { loadSite } from "../src/site/data.ts";
import { glossarySummaries, termData } from "../src/site/export.ts";
import { computeGraph } from "../src/site/graph.ts";

/** ブラウザーで読み込む JSON を、Vite がそのまま配信する public/data に出力する */
const output = process.argv[2] ?? "public/data";

const site = await loadSite();
await rm(output, { recursive: true, force: true });
await mkdir(output, { recursive: true });

const write = async (path: string, value: unknown) => {
	await writeFile(join(output, path), JSON.stringify(value));
};

await write("glossaries.json", glossarySummaries(site));
for (const entry of site) {
	const id = entry.glossary.id;
	const graph = computeGraph(entry);
	await mkdir(join(output, id, "terms"), { recursive: true });
	await write(join(id, "graph.json"), graph);
	for (const { slug } of entry.terms) {
		await write(
			join(id, "terms", `${slug}.json`),
			termData(entry, graph, slug),
		);
	}
}
console.log(`${site.length} 件の用語集のデータを ${output} に出力しました`);
