import { computed, signal } from "@preact/signals";
import type { EdgeReference, GraphNode } from "../site/graph-data.ts";
import { type AppState, parseState, stateSearch } from "./url.ts";

/** URL で表す表示の状態 */
export const appState = signal<AppState>(parseState(location.search));

/** glossary を省略したときに表示する用語集の ID。用語集の一覧を読み込んだ後に決まる */
export const defaultGlossary = signal<string | undefined>(undefined);

/** 表示している用語集の ID */
export const glossaryId = computed(
	() => appState.value.glossary ?? defaultGlossary.value,
);

/** グラフで選択した線 */
export interface SelectedEdge {
	source: GraphNode;
	target: GraphNode;
	references: EdgeReference[];
}

/** グラフで選択した線。用語を選択したり表示を切り替えたりすると解除する */
export const selectedEdge = signal<SelectedEdge | undefined>(undefined);

/** 狭い画面で、全画面のパネルとして開いている領域 */
export const openPanel = signal<"sidebar" | "detail" | undefined>(undefined);

const wideQuery = matchMedia("(min-width: 48rem)");

/** 広い画面かどうか。狭い画面では、サイドバーと詳細パネルを全画面のパネルとして開く */
export const isWide = signal(wideQuery.matches);
wideQuery.addEventListener("change", () => {
	isWide.value = wideQuery.matches;
});

const darkQuery = matchMedia("(prefers-color-scheme: dark)");

/** ダークモードかどうか。グラフの配色を切り替えるために使う */
export const prefersDark = signal(darkQuery.matches);
darkQuery.addEventListener("change", () => {
	prefersDark.value = darkQuery.matches;
});

/** 検索に一致した用語のスラッグ。グラフで強調して表示する */
export const searchMatches = signal<ReadonlySet<string>>(new Set());

/** 用語群の一覧で、開いて表示する用語群 */
export const focusedCluster = signal<{ cluster: number } | undefined>(
	undefined,
);

/** 表示の状態を変えた URL。リンクの href に使う */
export function stateHref(patch: Partial<AppState>): string {
	const next: AppState = { ...appState.value, ...patch };
	if (patch.glossary !== undefined && patch.term === undefined) {
		// 用語集を切り替えた場合は、用語の選択を解除する
		next.term = undefined;
	}
	return `${location.pathname}${stateSearch(next, defaultGlossary.value)}`;
}

/** 表示の状態を変え、History API で URL を更新する */
export function navigate(patch: Partial<AppState>) {
	const href = stateHref(patch);
	if (href !== `${location.pathname}${location.search}`) {
		history.pushState(null, "", href);
	}
	applyUrl();
}

function applyUrl() {
	appState.value = parseState(location.search);
	selectedEdge.value = undefined;
}

addEventListener("popstate", applyUrl);

/**
 * このページの中を指すリンク (クエリーパラメーターだけが異なるリンク) は、ページを読み込み直さずに表示を切り替える。
 * 修飾キーを押した場合は、新しいタブで開けるようにブラウザーに任せる
 */
document.addEventListener("click", (event) => {
	if (
		event.defaultPrevented ||
		event.button !== 0 ||
		event.metaKey ||
		event.ctrlKey ||
		event.shiftKey ||
		event.altKey
	) {
		return;
	}
	const anchor = (event.target as Element | null)?.closest("a");
	if (anchor === null || anchor === undefined || anchor.target !== "") {
		return;
	}
	const url = new URL(anchor.href);
	if (url.origin !== location.origin || url.pathname !== location.pathname) {
		return;
	}
	if (url.search === location.search && url.hash !== "") {
		// ページの中の要素へのリンクは、ブラウザーに任せる
		return;
	}
	event.preventDefault();
	history.pushState(null, "", `${url.pathname}${url.search}`);
	applyUrl();
});
