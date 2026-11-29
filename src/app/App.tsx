import { useEffect } from "preact/hooks";
import type { GlossarySummary } from "../site/export.ts";
import { loadGlossaries, loadGraph, loadTerm } from "./api.ts";
import { DetailPanel } from "./components/DetailPanel.tsx";
import { GraphPane } from "./components/GraphPane.tsx";
import { Sidebar } from "./components/Sidebar.tsx";
import {
	appState,
	defaultGlossary,
	glossaryId,
	isWide,
	openPanel,
	selectedEdge,
} from "./store.ts";
import { useAsync } from "./use-async.ts";

export function App() {
	const glossaries = useAsync("glossaries", loadGlossaries);
	const list: GlossarySummary[] =
		glossaries.status === "ready" ? glossaries.data : [];
	useEffect(() => {
		defaultGlossary.value = list[0]?.id;
	}, [glossaries.status]);

	const id = glossaryId.value;
	const glossary = list.find((candidate) => candidate.id === id);
	const graph = useAsync(
		glossary?.id,
		glossary === undefined ? undefined : () => loadGraph(glossary.id),
	);
	const { term, view } = appState.value;
	const wide = isWide.value;
	// 周辺グラフは、用語を選んでいるときにだけ表示する。狭い画面では周辺グラフだけを表示する
	const neighborhood = term !== undefined && (view === "neighborhood" || !wide);
	const termData = useAsync(
		neighborhood && glossary !== undefined
			? `${glossary.id}/${term}`
			: undefined,
		neighborhood && glossary !== undefined && term !== undefined
			? () => loadTerm(glossary.id, term)
			: undefined,
	);
	const graphData = neighborhood
		? termData.status === "ready"
			? termData.data.neighborhood
			: undefined
		: graph.status === "ready"
			? graph.data
			: undefined;
	const detailOpen = term !== undefined || selectedEdge.value !== undefined;

	// 狭い画面で用語を選んだら、詳細を全画面のパネルとして開く
	useEffect(() => {
		if (!isWide.peek() && term !== undefined) {
			openPanel.value = "detail";
		}
	}, [term]);

	useEffect(() => {
		document.title =
			glossary === undefined
				? "Glossary Map"
				: `${glossary.title} | Glossary Map`;
	}, [glossary]);

	return (
		<div
			class="app"
			data-detail={detailOpen ? "open" : undefined}
			data-panel={openPanel.value}
		>
			<header class="app-header">
				<h1>Glossary Map</h1>
				<button
					type="button"
					class="narrow-only"
					aria-expanded={openPanel.value === "sidebar"}
					aria-controls="sidebar"
					onClick={() => {
						openPanel.value =
							openPanel.value === "sidebar" ? undefined : "sidebar";
					}}
				>
					{openPanel.value === "sidebar" ? "グラフを表示" : "検索と設定"}
				</button>
				{detailOpen && (
					<button
						type="button"
						class="narrow-only"
						aria-controls="detail"
						onClick={() => {
							openPanel.value = "detail";
						}}
					>
						用語の詳細
					</button>
				)}
			</header>
			<aside id="sidebar" class="sidebar" aria-label="検索と設定">
				{glossaries.status === "error" ? (
					<p role="alert">
						用語集の一覧を読み込めませんでした: {glossaries.message}
					</p>
				) : (
					<Sidebar glossaries={list} glossary={glossary} graph={graph} />
				)}
				{glossaries.status === "ready" &&
					id !== undefined &&
					glossary === undefined && (
						<p role="alert">用語集 {id} は見つかりません。</p>
					)}
			</aside>
			<main class="main" aria-label="グラフ">
				{!wide && term === undefined ? (
					<p class="graph-placeholder">
						「検索と設定」から用語を選ぶと、その用語の周辺グラフを表示します。
					</p>
				) : (
					<GraphPane data={graphData} term={term} />
				)}
			</main>
			{detailOpen && glossary !== undefined && graph.status === "ready" && (
				<aside id="detail" class="detail" aria-label="用語の詳細">
					<DetailPanel glossary={glossary.id} graph={graph.data} />
				</aside>
			)}
		</div>
	);
}
