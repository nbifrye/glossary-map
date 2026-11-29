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
import { appState, navigate, openPanel, selectedEdge } from "../store.ts";

const EDGE_COLOR = "#c3c2b7";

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

/**
 * グラフを描画する。sigma.js の描画器は 1 つだけ作って使い続け、
 * 表示するデータや配置が変わったときだけノードと線を入れ替える。
 * 用語の選択だけが変わった場合は、ノードの大きさだけを変えて拡大率と表示位置を保つ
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
	const [status, setStatus] = useState<Status>({ state: "loading" });
	const { cluster, layout } = appState.value;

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
						color: EDGE_COLOR,
					});
				}
			});
			current.current = data;
			if (renderer.current === undefined) {
				const created = new Sigma(target, container.current, {
					primitives: {
						edges: { extremities: [extremityArrow()], defaultHead: "arrow" },
					},
					settings: {
						enableEdgeEvents: true,
						enableNodeDrag: true,
						// 配置ごとに座標の尺度が違っても同じ大きさで描くように、ノードの大きさを画面のピクセルで指定する
						itemSizesReference: "screen",
					},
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
				renderer.current = created;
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

	return (
		<div
			class="graph"
			data-graph-state={status.state === "loading" ? undefined : status.state}
		>
			<div class="graph-canvas" ref={container} />
			<p class="graph-status" data-graph-status aria-live="polite">
				{status.state === "loading"
					? "グラフを読み込んでいます。"
					: status.state === "ready"
						? `${status.nodes} 語の用語と ${status.edges} 本の線を表示しています。`
						: `グラフを表示できませんでした: ${status.message}`}
			</p>
		</div>
	);
}
