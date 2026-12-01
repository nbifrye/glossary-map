import { useEffect, useRef, useState } from "preact/hooks";
import { CLUSTERING_NAMES, summarizeClusters } from "../../site/clusters.ts";
import {
	CLUSTER_COLORS,
	clusterColorIndex,
	OTHER_COLOR,
} from "../../site/colors.ts";
import type { GlossarySummary } from "../../site/export.ts";
import type { GraphData, GraphNode } from "../../site/graph-data.ts";
import { normalize } from "../../site/search.ts";
import { Icon } from "../icons.tsx";
import { ClusterNote, ReferenceNote } from "../notes.tsx";
import {
	appState,
	focusedCluster,
	navigate,
	searchMatches,
	stateHref,
} from "../store.ts";
import type { AsyncState } from "../use-async.ts";

/** 用語へのリンク。見出しと異なる場合は訳文を添える */
export function TermLink({ node }: { node: GraphNode }) {
	return (
		<>
			<a href={stateHref({ term: node.slug })} lang="en">
				{node.heading}
			</a>
			{node.translation !== undefined && (
				<>
					{" "}
					<span class="translation">{node.translation}</span>
				</>
			)}
		</>
	);
}

function Controls({ glossaries }: { glossaries: GlossarySummary[] }) {
	const state = appState.value;
	return (
		<form class="section" onSubmit={(event) => event.preventDefault()}>
			<h2 class="visually-hidden">表示の設定</h2>
			<div class="field">
				<label for="control-glossary">用語集</label>
				<select
					id="control-glossary"
					value={state.glossary ?? glossaries[0]?.id}
					onChange={(event) =>
						navigate({ glossary: event.currentTarget.value })
					}
				>
					{glossaries.map((glossary) => (
						<option value={glossary.id}>{glossary.title}</option>
					))}
				</select>
				<Icon name="dropDown" class="field-trailing" />
			</div>
			<div class="field">
				<label for="control-view">表示</label>
				<select
					id="control-view"
					value={state.term === undefined ? "full" : state.view}
					disabled={state.term === undefined}
					aria-describedby="control-view-hint"
					onChange={(event) =>
						navigate({
							view:
								event.currentTarget.value === "neighborhood"
									? "neighborhood"
									: "full",
						})
					}
				>
					<option value="full">全体グラフ</option>
					<option value="neighborhood">周辺グラフ</option>
				</select>
				<Icon name="dropDown" class="field-trailing" />
			</div>
			<p id="control-view-hint" class="supporting-text">
				周辺グラフは、用語を選んでいるときに表示できます。
			</p>
			<div class="field">
				<label for="control-cluster">用語群</label>
				<select
					id="control-cluster"
					value={state.cluster}
					onChange={(event) =>
						navigate({
							cluster:
								event.currentTarget.value === "leiden" ? "leiden" : "louvain",
						})
					}
				>
					<option value="louvain">Louvain 法</option>
					<option value="leiden">Leiden 法</option>
				</select>
				<Icon name="dropDown" class="field-trailing" />
			</div>
			<div class="field">
				<label for="control-layout">配置</label>
				<select
					id="control-layout"
					value={state.layout}
					onChange={(event) => {
						const value = event.currentTarget.value;
						navigate({
							layout:
								value === "clusters" || value === "hierarchy"
									? value
									: "forceatlas2",
						});
					}}
				>
					<option value="forceatlas2">ForceAtlas2</option>
					<option value="clusters">用語群別</option>
					<option value="hierarchy">階層</option>
				</select>
				<Icon name="dropDown" class="field-trailing" />
			</div>
		</form>
	);
}

function Search({ graph }: { graph: GraphData }) {
	const [query, setQuery] = useState("");
	const normalized = normalize(query.trim());
	const results =
		normalized === ""
			? []
			: graph.nodes.filter((node) => node.keywords.includes(normalized));
	// 検索に一致した用語を、グラフでも強調する
	useEffect(() => {
		searchMatches.value = new Set(results.map((node) => node.slug));
	}, [normalized, graph]);
	useEffect(
		() => () => {
			searchMatches.value = new Set();
		},
		[],
	);
	return (
		<search class="section">
			<h2 class="visually-hidden">検索</h2>
			<div class="field">
				<label for="search-query">見出しと訳文で検索</label>
				<Icon name="search" class="field-leading" />
				<input
					id="search-query"
					type="search"
					autocomplete="off"
					value={query}
					onInput={(event) => setQuery(event.currentTarget.value)}
				/>
			</div>
			<p aria-live="polite" class="supporting-text">
				{normalized === ""
					? ""
					: `${results.length} 語の用語が見つかりました。`}
			</p>
			{results.length > 0 && (
				<ul class="list search-results">
					{results.map((node) => (
						<li>
							<a class="list-item" href={stateHref({ term: node.slug })}>
								<span class="headline" lang="en">
									{node.heading}
								</span>
								{node.translation !== undefined && (
									<span class="supporting">{node.translation}</span>
								)}
							</a>
						</li>
					))}
				</ul>
			)}
		</search>
	);
}

function Swatch({ color }: { color: string }) {
	return (
		<svg
			class="swatch"
			width="12"
			height="12"
			viewBox="0 0 12 12"
			aria-hidden="true"
		>
			<circle cx="6" cy="6" r="6" fill={color} />
		</svg>
	);
}

function ClusterList({ graph }: { graph: GraphData }) {
	const clustering = appState.value.cluster;
	const summaries = summarizeClusters(graph, clustering);
	const groups = summaries.filter(({ members }) => members.length >= 2);
	const singles = summaries.filter(({ members }) => members.length === 1);
	const list = useRef<HTMLDivElement>(null);
	const focused = focusedCluster.value;

	// 用語の詳細から用語群を選んだ場合は、その用語群を開いて表示する
	useEffect(() => {
		if (focused === undefined) {
			return;
		}
		const details = list.current?.querySelector<HTMLDetailsElement>(
			`#cluster-${focused.cluster + 1}`,
		);
		if (details) {
			details.open = true;
			details.scrollIntoView({ block: "nearest" });
			details.querySelector("summary")?.focus();
		}
		focusedCluster.value = undefined;
	}, [focused]);

	const node = (index: number) => graph.nodes[index] as GraphNode;
	return (
		<section class="section" aria-labelledby="clusters-heading">
			<h2 id="clusters-heading">用語群 ({CLUSTERING_NAMES[clustering]})</h2>
			<p>
				{groups.length} 個の用語群と、どの用語ともまとまらなかった{" "}
				{singles.length} 語の用語があります。
			</p>
			<div ref={list}>
				{groups.map(({ cluster, members, edges }) => {
					const color = clusterColorIndex(
						cluster,
						graph.clusterings[clustering].sizes,
					);
					const references = edges.reduce(
						(sum, edge) => sum + edge.references.length,
						0,
					);
					return (
						<details
							id={`cluster-${cluster + 1}`}
							key={`${clustering}-${cluster}`}
						>
							<summary>
								<Swatch
									color={
										color === undefined
											? OTHER_COLOR
											: (CLUSTER_COLORS[color] ?? OTHER_COLOR)
									}
								/>
								<span class="summary-text">
									用語群 {cluster + 1} ({members.length} 語、用語群内の参照{" "}
									{references} 件)
								</span>
								<Icon name="expandMore" class="expand-icon" />
							</summary>
							<h3>構成する用語</h3>
							<ul class="terms">
								{members.map((member) => (
									<li>
										<TermLink node={node(member)} />
									</li>
								))}
							</ul>
							<h3>用語群内の参照</h3>
							{edges.length === 0 ? (
								<p>ありません。</p>
							) : (
								<ul class="terms">
									{edges.map((edge) => (
										<li>
											<TermLink node={node(edge.source)} />
											{" から "}
											<TermLink node={node(edge.target)} />
											{` へ (${edge.references.length} 件)`}
										</li>
									))}
								</ul>
							)}
						</details>
					);
				})}
				{singles.length > 0 && (
					<details key={`${clustering}-singles`}>
						<summary>
							<Swatch color={OTHER_COLOR} />
							<span class="summary-text">
								どの用語ともまとまらなかった用語 ({singles.length} 語)
							</span>
							<Icon name="expandMore" class="expand-icon" />
						</summary>
						<ul class="terms">
							{singles.map(({ members }) =>
								members.map((member) => (
									<li>
										<TermLink node={node(member)} />
									</li>
								)),
							)}
						</ul>
					</details>
				)}
			</div>
		</section>
	);
}

function About({ glossary }: { glossary: GlossarySummary }) {
	const { source } = glossary;
	return (
		<section class="section" aria-labelledby="about-heading">
			<h2 id="about-heading">この用語集について</h2>
			<p>
				{glossary.termCount} 語の用語と、{glossary.referenceCount}{" "}
				件の参照があります。
			</p>
			<ReferenceNote />
			<ClusterNote />
			<h3>原典</h3>
			<dl class="fields">
				<dt>名称</dt>
				<dd lang="en">{source.name}</dd>
				<dt>バージョン</dt>
				<dd lang="en">{source.version}</dd>
				<dt>公開日</dt>
				<dd>{source.published}</dd>
				<dt>URL</dt>
				<dd>
					<a href={source.url}>{source.url}</a>
				</dd>
				<dt>取得日</dt>
				<dd>{source.retrieved}</dd>
			</dl>
			<h3>参照と判定する基準</h3>
			<dl class="criteria">
				{glossary.criteria.map((criterion) => (
					<>
						<dt id={`criterion-${criterion.id}`}>
							<code>{criterion.id}</code>
						</dt>
						<dd>{criterion.description}</dd>
					</>
				))}
			</dl>
		</section>
	);
}

export function Sidebar({
	glossaries,
	glossary,
	graph,
}: {
	glossaries: GlossarySummary[];
	glossary: GlossarySummary | undefined;
	graph: AsyncState<GraphData>;
}) {
	return (
		<>
			<Controls glossaries={glossaries} />
			{graph.status === "ready" && (
				<>
					<Search graph={graph.data} />
					<ClusterList graph={graph.data} />
				</>
			)}
			{graph.status === "error" && (
				<p role="alert">用語集を読み込めませんでした: {graph.message}</p>
			)}
			{glossary !== undefined && <About glossary={glossary} />}
		</>
	);
}
