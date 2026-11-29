import type { GlossarySummary, TermData } from "../site/export.ts";
import type { GraphData } from "../site/graph-data.ts";

const base = `${import.meta.env.BASE_URL}data/`;
const cache = new Map<string, Promise<unknown>>();

/** JSON を読み込む。同じ URL は 1 回だけ読み込み、失敗した場合は次に呼んだときに読み込み直す */
function load<T>(path: string): Promise<T> {
	let data = cache.get(path);
	if (data === undefined) {
		data = fetch(`${base}${path}`).then((response) => {
			if (!response.ok) {
				throw new Error(
					response.status === 404
						? "データが見つかりません"
						: `HTTP ${response.status}`,
				);
			}
			return response.json();
		});
		data.catch(() => cache.delete(path));
		cache.set(path, data);
	}
	return data as Promise<T>;
}

export const loadGlossaries = () => load<GlossarySummary[]>("glossaries.json");

export const loadGraph = (glossary: string) =>
	load<GraphData>(`${glossary}/graph.json`);

export const loadTerm = (glossary: string, term: string) =>
	load<TermData>(`${glossary}/terms/${encodeURIComponent(term)}.json`);
