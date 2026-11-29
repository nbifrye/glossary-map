import { useEffect, useRef } from "preact/hooks";
import { CLUSTERING_NAMES } from "../../site/clusters.ts";
import type { TermData, TermReference } from "../../site/export.ts";
import { CLUSTERINGS, type GraphData } from "../../site/graph-data.ts";
import { applyReferences } from "../../site/rich-text.ts";
import { loadTerm } from "../api.ts";
import { Icon } from "../icons.tsx";
import { ReferenceNote } from "../notes.tsx";
import {
	appState,
	focusedCluster,
	navigate,
	openPanel,
	type SelectedEdge,
	selectedEdge,
	stateHref,
} from "../store.ts";
import { useAsync } from "../use-async.ts";
import { RichText } from "./RichText.tsx";
import { TermLink } from "./Sidebar.tsx";

/** 根拠の位置と判定した基準。参照元の用語に定義が複数ある場合は、定義の番号も示す */
function Evidence({
	reference,
	multipleDefinitions,
}: {
	reference: Omit<TermReference, "term">;
	multipleDefinitions: boolean;
}) {
	const position = `${multipleDefinitions ? `定義 ${reference.definition + 1} の ` : ""}${reference.start + 1} 〜 ${reference.end} 文字目`;
	return (
		<>
			「<span lang="en">{reference.text}</span>」 ({position}、基準:{" "}
			<a href={`#criterion-${reference.criterion}`}>
				<code>{reference.criterion}</code>
			</a>
			)
		</>
	);
}

/** 参照を相手の用語ごとにまとめて一覧にする */
function ReferenceList({
	references,
	graph,
	multipleDefinitions,
}: {
	references: TermReference[];
	graph: GraphData;
	multipleDefinitions: (term: string) => boolean;
}) {
	if (references.length === 0) {
		return <p>ありません。</p>;
	}
	const nodes = new Map(graph.nodes.map((node) => [node.slug, node]));
	return (
		<ul>
			{[...Map.groupBy(references, (reference) => reference.term)].map(
				([term, list]) => {
					const node = nodes.get(term);
					return (
						<li>
							{node === undefined ? term : <TermLink node={node} />}
							<ul>
								{list.map((reference) => (
									<li>
										<Evidence
											reference={reference}
											multipleDefinitions={multipleDefinitions(term)}
										/>
									</li>
								))}
							</ul>
						</li>
					);
				},
			)}
		</ul>
	);
}

function TermDetail({ term, graph }: { term: TermData; graph: GraphData }) {
	const heading = useRef<HTMLHeadingElement>(null);
	// 用語を選んだら、キーボードやスクリーンリーダーで続けて読めるように見出しへ移動する
	useEffect(() => {
		heading.current?.focus({ preventScroll: false });
	}, [term.slug]);

	const nodes = new Map(graph.nodes.map((node) => [node.slug, node]));
	const index = graph.nodes.findIndex((node) => node.slug === term.slug);
	const multiple = term.definitions.length > 1;
	const outgoingTerms = new Set(term.outgoing.map(({ term }) => term));
	const incomingTerms = new Set(term.incoming.map(({ term }) => term));
	return (
		<article aria-labelledby="detail-heading">
			<h2
				id="detail-heading"
				class="term-title"
				lang="en"
				tabIndex={-1}
				ref={heading}
			>
				{term.heading}
			</h2>
			{term.translation !== term.heading && (
				<p class="term-translation">{term.translation}</p>
			)}
			{term.definitions.map((definition, number) => (
				<section class="card">
					<h3>{multiple ? `定義 ${number + 1}` : "定義"}</h3>
					<h4>原文</h4>
					<div class="source" lang="en">
						<RichText
							blocks={applyReferences(
								definition.source,
								term.outgoing
									.filter((reference) => reference.definition === number)
									.map((reference) => ({
										start: reference.start,
										end: reference.end,
										href: stateHref({ term: reference.term }),
									})),
							)}
						/>
					</div>
					<h4>訳文</h4>
					<div class="translation">
						<RichText blocks={applyReferences(definition.translation, [])} />
					</div>
					<p class="location">
						<Icon name="article" />
						<span>原典の該当箇所:</span>{" "}
						{definition.location.url !== undefined ? (
							<a href={definition.location.url}>
								{definition.location.label ?? "原典を開く"}
							</a>
						) : (
							definition.location.label
						)}
					</p>
				</section>
			))}
			<section class="panel-section">
				<h3>参照</h3>
				<ReferenceNote />
				<h4>参照先 ({outgoingTerms.size} 語)</h4>
				<p>この用語の定義が参照している用語です。</p>
				<ReferenceList
					references={term.outgoing}
					graph={graph}
					multipleDefinitions={() => multiple}
				/>
				<h4>参照元 ({incomingTerms.size} 語)</h4>
				<p>定義の中でこの用語を参照している用語です。</p>
				<ReferenceList
					references={term.incoming}
					graph={graph}
					multipleDefinitions={(slug) =>
						nodes.get(slug)?.multipleDefinitions === true
					}
				/>
			</section>
			<section class="panel-section">
				<h3>所属する用語群</h3>
				<dl class="fields">
					{CLUSTERINGS.map((clustering) => {
						const { assignment, sizes } = graph.clusterings[clustering];
						const cluster = assignment[index] ?? 0;
						const size = sizes[cluster] ?? 0;
						return (
							<>
								<dt>{CLUSTERING_NAMES[clustering]}</dt>
								<dd>
									{size >= 2 ? (
										<button
											type="button"
											class="tonal-button"
											onClick={() => {
												navigate({ cluster: clustering, term: term.slug });
												focusedCluster.value = { cluster };
												openPanel.value = "sidebar";
											}}
										>
											用語群 {cluster + 1} ({size} 語)
										</button>
									) : (
										"どの用語ともまとまっていません"
									)}
								</dd>
							</>
						);
					})}
				</dl>
			</section>
		</article>
	);
}

function EdgeDetail({ edge }: { edge: SelectedEdge }) {
	const { source, target } = edge;
	return (
		<article aria-labelledby="detail-heading">
			<h2 id="detail-heading" class="term-title">
				参照の根拠
			</h2>
			<p>
				<TermLink node={source} />
				{" から "}
				<TermLink node={target} />
				{" への参照です。"}
			</p>
			<ReferenceNote />
			<ul>
				{edge.references.map((reference) => (
					<li>
						<Evidence
							reference={reference}
							multipleDefinitions={source.multipleDefinitions === true}
						/>
					</li>
				))}
			</ul>
		</article>
	);
}

export function DetailPanel({
	glossary,
	graph,
}: {
	glossary: string;
	graph: GraphData;
}) {
	const { term } = appState.value;
	const edge = selectedEdge.value;
	const data = useAsync(
		term === undefined ? undefined : `${glossary}/${term}`,
		term === undefined ? undefined : () => loadTerm(glossary, term),
	);
	return (
		<>
			<div class="sheet-header">
				<button
					type="button"
					class="icon-button back narrow-only"
					aria-label="グラフを表示"
					onClick={() => {
						openPanel.value = undefined;
					}}
				>
					<Icon name="arrowBack" />
				</button>
				<button
					type="button"
					class="icon-button"
					aria-label={edge !== undefined ? "根拠を閉じる" : "選択を解除"}
					onClick={() => {
						if (edge !== undefined) {
							selectedEdge.value = undefined;
						} else {
							navigate({ term: undefined, view: "full" });
						}
						openPanel.value = undefined;
					}}
				>
					<Icon name="close" />
				</button>
			</div>
			{edge !== undefined ? (
				<EdgeDetail edge={edge} />
			) : data.status === "ready" ? (
				<TermDetail term={data.data} graph={graph} />
			) : data.status === "error" ? (
				<p role="alert">用語を読み込めませんでした: {data.message}</p>
			) : data.status === "loading" ? (
				<p>読み込んでいます。</p>
			) : null}
		</>
	);
}
