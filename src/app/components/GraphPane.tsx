import Graph from "graphology";
import { useEffect, useRef, useState } from "preact/hooks";
import Sigma from "sigma";
import { extremityArrow } from "sigma/rendering";
import {
	CLUSTER_COLORS,
	clusterColorIndex,
	OTHER_COLOR,
} from "../../site/colors.ts";
import { type GraphData, layoutKey } from "../../site/graph-data.ts";
import {
	appState,
	navigate,
	openPanel,
	prefersDark,
	searchMatches,
	selectedEdge,
} from "../store.ts";

/** グラフの配色。ノードの色 (用語群) 以外を、ライトとダークで切り替える */
const THEMES = {
	light: {
		label: "#1d1b20",
		labelBackdrop: "#ffffff",
		edge: "rgba(121, 116, 126, 0.35)",
		dimmedEdge: "rgba(121, 116, 126, 0.06)",
		dimmedNode: "#e6e0e9",
		outgoing: "#6750a4",
		incoming: "#c0581e",
	},
	dark: {
		label: "#e6e0e9",
		labelBackdrop: "#2b2930",
		edge: "rgba(147, 143, 153, 0.35)",
		dimmedEdge: "rgba(147, 143, 153, 0.08)",
		dimmedNode: "#36343b",
		outgoing: "#d0bcff",
		incoming: "#ffb68a",
	},
} as const;

/** 強調した用語の隣の用語は、この数までならラベルを必ず表示する */
const MAX_NEIGHBOR_LABELS = 25;

function nodeColor(cluster: number, sizes: readonly number[]): string {
	const index = clusterColorIndex(cluster, sizes);
	return index === undefined
		? OTHER_COLOR
		: (CLUSTER_COLORS[index] ?? OTHER_COLOR);
}

function nodeSize(degree: number, selected: boolean): number {
	return (selected ? 6 : 3) + Math.sqrt(degree) * 1.5;
}

type Status =
	| { state: "loading" }
	| { state: "ready"; nodes: number; edges: number }
	| { state: "error"; message: string };

/** 線の色の凡例に使う、短い線の見本 */
function LineSwatch({ color }: { color: string }) {
	return (
		<svg width="24" height="8" viewBox="0 0 24 8" aria-hidden="true">
			<rect y="3" width="24" height="2" fill={color} />
		</svg>
	);
}

/**
 * グラフを描画する。sigma.js の描画器は 1 つだけ作って使い続け、
 * 表示するデータや配置が変わったときだけノードと線を入れ替える。
 * 選んだ用語・マウスを重ねた用語・検索に一致した用語が変わった場合は、表示の強調だけを変えて拡大率と表示位置を保つ
 */
export function GraphPane({
	data,
	term,
}: {
	data: GraphData | undefined;
	term: string | undefined;
}) {
	const container = useRef<HTMLDivElement>(null);
	const renderer = useRef<Sigma | undefined>(undefined);
	const graph = useRef(new Graph({ type: "directed", multi: false }));
	const current = useRef<GraphData | undefined>(undefined);
	// 描画器の reducer から参照する、強調の状態
	const highlight = useRef({
		selected: undefined as string | undefined,
		hovered: undefined as string | undefined,
		matches: new Set<string>() as ReadonlySet<string>,
		dark: false,
	});
	const [status, setStatus] = useState<Status>({ state: "loading" });
	const { cluster, layout } = appState.value;
	const dark = prefersDark.value;
	const matches = searchMatches.value;
	const theme = dark ? THEMES.dark : THEMES.light;

	useEffect(
		() => () => {
			renderer.current?.kill();
			renderer.current = undefined;
		},
		[],
	);

	// 表示するデータ・用語群・配置が変わったら、ノードと線を入れ替える
	useEffect(() => {
		if (data === undefined || container.current === null) {
			return;
		}
		try {
			const positions = data.layouts[layoutKey(layout, cluster)];
			if (positions === undefined) {
				throw new Error("配置の結果がありません");
			}
			const clustering = data.clusterings[cluster];
			const target = graph.current;
			target.clear();
			data.nodes.forEach((node, index) => {
				target.addNode(node.slug, {
					label: node.heading,
					x: positions[index * 2] ?? 0,
					y: positions[index * 2 + 1] ?? 0,
					size: nodeSize(node.degree, node.slug === term),
					color: nodeColor(clustering.assignment[index] ?? 0, clustering.sizes),
				});
			});
			data.edges.forEach((edge, index) => {
				const source = data.nodes[edge.source]?.slug;
				const targetSlug = data.nodes[edge.target]?.slug;
				if (source !== undefined && targetSlug !== undefined) {
					target.addEdgeWithKey(String(index), source, targetSlug, {
						size: 1 + Math.log2(edge.references.length),
					});
				}
			});
			current.current = data;
			if (renderer.current === undefined) {
				renderer.current = createRenderer(container.current, target);
			} else {
				// 表示するデータや配置が変わったら、全体が見えるように視点を戻す
				renderer.current
					.getCamera()
					.setState({ x: 0.5, y: 0.5, ratio: 1, angle: 0 });
			}
			setStatus({
				state: "ready",
				nodes: data.nodes.length,
				edges: data.edges.length,
			});
		} catch (error) {
			setStatus({
				state: "error",
				message: error instanceof Error ? error.message : String(error),
			});
		}
	}, [data, cluster, layout]);

	// 用語の選択が変わったら、選んだ用語のノードを大きくする
	useEffect(() => {
		const target = graph.current;
		const degrees = new Map(
			current.current?.nodes.map((node) => [node.slug, node.degree]),
		);
		target.forEachNode((slug, attributes) => {
			const size = nodeSize(degrees.get(slug) ?? 0, slug === term);
			if (attributes.size !== size) {
				target.setNodeAttribute(slug, "size", size);
			}
		});
	}, [term]);

	// 強調の状態が変わったら、描画し直す
	useEffect(() => {
		highlight.current.selected = term;
		highlight.current.matches = matches;
		highlight.current.dark = dark;
		renderer.current?.refresh({ skipIndexation: true });
	}, [term, matches, dark]);

	/** 強調の状態に応じて、ノードと線の見た目を変える描画器を作る */
	function createRenderer(element: HTMLElement, target: Graph): Sigma {
		const state = highlight.current;
		/** 強調する用語。マウスを重ねた用語を、選んだ用語より優先する */
		const focus = () => state.hovered ?? state.selected;
		const colors = () => (state.dark ? THEMES.dark : THEMES.light);
		const created = new Sigma(target, element, {
			primitives: {
				edges: { extremities: [extremityArrow()], defaultHead: "arrow" },
			},
			settings: {
				enableEdgeEvents: true,
				enableNodeDrag: true,
				// 配置ごとに座標の尺度が違っても同じ大きさで描くように、ノードの大きさを画面のピクセルで指定する
				itemSizesReference: "screen",
			},
			nodeReducer: (key, display) => {
				const theme = colors();
				const shown = {
					...display,
					labelColor: theme.label,
					backdropColor: theme.labelBackdrop,
				};
				const center = focus();
				if (center !== undefined && target.hasNode(center)) {
					if (key === center) {
						return { ...shown, labelVisibility: "visible", zIndex: 2 };
					}
					if (target.areNeighbors(key, center)) {
						return {
							...shown,
							labelVisibility:
								target.degree(center) <= MAX_NEIGHBOR_LABELS
									? "visible"
									: "auto",
							zIndex: 1,
						};
					}
					return {
						...shown,
						color: theme.dimmedNode,
						labelVisibility: "hidden",
						zIndex: 0,
					};
				}
				if (state.matches.size > 0) {
					return state.matches.has(key)
						? { ...shown, labelVisibility: "visible", zIndex: 1 }
						: {
								...shown,
								color: theme.dimmedNode,
								labelVisibility: "hidden",
								zIndex: 0,
							};
				}
				return key === state.selected
					? { ...shown, labelVisibility: "visible", zIndex: 2 }
					: shown;
			},
			edgeReducer: (key, display) => {
				const theme = colors();
				const center = focus();
				const source = target.source(key);
				const targetNode = target.target(key);
				if (center !== undefined && target.hasNode(center)) {
					if (source === center) {
						return {
							...display,
							color: theme.outgoing,
							size: display.size + 1,
							zIndex: 1,
						};
					}
					if (targetNode === center) {
						return {
							...display,
							color: theme.incoming,
							size: display.size + 1,
							zIndex: 1,
						};
					}
					return { ...display, color: theme.dimmedEdge, zIndex: 0 };
				}
				if (state.matches.size > 0) {
					return state.matches.has(source) && state.matches.has(targetNode)
						? { ...display, color: theme.edge }
						: { ...display, color: theme.dimmedEdge };
				}
				return { ...display, color: theme.edge };
			},
		});
		created.on("enterNode", ({ node }) => {
			state.hovered = node;
			created.refresh({ skipIndexation: true });
		});
		created.on("leaveNode", () => {
			state.hovered = undefined;
			created.refresh({ skipIndexation: true });
		});
		created.on("clickNode", ({ node }) => {
			navigate({ term: node });
			openPanel.value = "detail";
		});
		created.on("clickEdge", ({ edge }) => {
			const shown = current.current;
			const selected = shown?.edges[Number(edge)];
			if (shown === undefined || selected === undefined) {
				return;
			}
			const source = shown.nodes[selected.source];
			const targetNode = shown.nodes[selected.target];
			if (source !== undefined && targetNode !== undefined) {
				selectedEdge.value = {
					source,
					target: targetNode,
					references: selected.references,
				};
				openPanel.value = "detail";
			}
		});
		return created;
	}

	return (
		<div
			class="graph"
			data-graph-state={status.state === "loading" ? undefined : status.state}
		>
			<div class="graph-canvas" ref={container} />
			<div class="graph-status">
				<p data-graph-status aria-live="polite">
					{status.state === "loading"
						? "グラフを読み込んでいます。"
						: status.state === "ready"
							? `${status.nodes} 語の用語と ${status.edges} 本の線を表示しています。`
							: `グラフを表示できませんでした: ${status.message}`}
				</p>
				{status.state === "ready" && term !== undefined && (
					<p class="graph-legend">
						<span>
							<LineSwatch color={theme.outgoing} />
							選んだ用語から参照先への線
						</span>
						<span>
							<LineSwatch color={theme.incoming} />
							参照元から選んだ用語への線
						</span>
					</p>
				)}
			</div>
		</div>
	);
}
