import Graph from "graphology";
import { useEffect, useRef, useState } from "preact/hooks";
import Sigma from "sigma";
import {
	extremityArrow,
	pathCurved,
	pathLine,
	pathLoop,
} from "sigma/rendering";
import type { CameraState } from "sigma/types";
import {
	CLUSTER_COLORS,
	clusterColorIndex,
	OTHER_COLOR,
} from "../../site/colors.ts";
import {
	type GraphData,
	isLayered,
	type LayoutId,
	nodeRadius,
} from "../../site/graph-data.ts";
import { drawingOf } from "../drawing.ts";
import type { HierarchyLevel, Viewport } from "../hierarchy.ts";
import {
	type LabelCandidate,
	type PlacedLabels,
	placeLabels,
} from "../labels.ts";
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
		edge: "rgba(121, 116, 126, 0.22)",
		quietEdge: "rgba(121, 116, 126, 0.16)",
		dimmedEdge: "rgba(121, 116, 126, 0.06)",
		dimmedNode: "#e6e0e9",
		outgoing: "#6750a4",
		incoming: "#c0581e",
	},
	dark: {
		label: "#e6e0e9",
		labelBackdrop: "#2b2930",
		edge: "rgba(147, 143, 153, 0.25)",
		quietEdge: "rgba(147, 143, 153, 0.18)",
		dimmedEdge: "rgba(147, 143, 153, 0.08)",
		dimmedNode: "#36343b",
		outgoing: "#d0bcff",
		incoming: "#ffb68a",
	},
} as const;

/**
 * 同じ層の用語どうしを結ぶ線の描き方。曲がり具合は、線の curvature 属性で決める。
 * sigma.js は互いに参照し合う 2 語の線の曲がり具合を自動で振り分けて上書きするため、その振り分け (spread) を外す
 */
function sameLevelPath() {
	return { ...pathCurved(), spread: undefined };
}

/** 強調した用語の隣の用語は、この数までならラベルを必ず表示する。多いとラベルが重なるため、少なめにする */
const MAX_NEIGHBOR_LABELS = 12;

function nodeColor(cluster: number, sizes: readonly number[]): string {
	const index = clusterColorIndex(cluster, sizes);
	return index === undefined
		? OTHER_COLOR
		: (CLUSTER_COLORS[index] ?? OTHER_COLOR);
}

type Status =
	| { state: "loading" }
	| { state: "ready"; nodes: number; edges: number }
	| { state: "error"; message: string };

/** 描画する領域の大きさ */
function viewportOf(element: HTMLElement): Viewport {
	return { width: element.clientWidth, height: element.clientHeight };
}

/** 用語ごとの、参照先と参照元の用語と、参照先と参照元を合わせた線の数 */
interface Links {
	neighbors: Set<string>;
	degree: number;
}

function linksOf(data: GraphData): Map<string, Links> {
	const links = new Map(
		data.nodes.map((node) => [
			node.slug,
			{ neighbors: new Set<string>(), degree: 0 },
		]),
	);
	for (const edge of data.edges) {
		const source = data.nodes[edge.source]?.slug;
		const target = data.nodes[edge.target]?.slug;
		if (source === undefined || target === undefined) {
			continue;
		}
		for (const [from, to] of [
			[source, target],
			[target, source],
		] as const) {
			const link = links.get(from);
			if (link !== undefined) {
				link.neighbors.add(to);
				link.degree++;
			}
		}
	}
	return links;
}

/** グラフ全体を表示するときの視点 */
const HOME: CameraState = { x: 0.5, y: 0.5, ratio: 1, angle: 0 };

/**
 * ホイール操作 1 回分の拡大率を表す指数 (2 を底とする)。d3-zoom と同じく、スクロール量に比例させる。
 * トラックパッドのピンチ操作は、Ctrl キーを押したホイール操作として小さなスクロール量で届くため、
 * ほかの操作と同じくらいの速さになるように 10 倍する
 */
function wheelExponent(event: WheelEvent): number {
	const unit =
		event.deltaMode === WheelEvent.DOM_DELTA_LINE
			? 0.05
			: event.deltaMode === WheelEvent.DOM_DELTA_PAGE
				? 1
				: 0.002;
	return -event.deltaY * unit * (event.ctrlKey ? 10 : 1);
}

/**
 * 視点が、カーソルや指の位置を中心にした拡大・縮小でしか動かないようにする。
 * ドラッグでは平行移動しないようにし、2 本の指によるピンチ操作は、指の中点を中心にした
 * 拡大・縮小だけにする (sigma.js のピンチ操作は、指の動きに合わせて平行移動もするため)。
 * ホイール操作は、スクロール量に応じて拡大・縮小する (sigma.js は、スクロール量によらず 1 回ごとに 1.7 倍
 * 拡大・縮小するため、細かいホイール操作が続くトラックパッドでは、少し動かしただけで大きく拡大・縮小する)。
 * また、元の大きさまで縮小すれば全体を表示した状態に戻るように、全体を表示したときの範囲の外は表示しない
 */
function restrictCamera(sigma: Sigma) {
	const camera = sigma.getCamera();
	sigma.getMouseCaptor().on("mousemovebody", (event) => {
		event.preventSigmaDefault();
	});
	sigma.getMouseCaptor().on("wheel", (event) => {
		event.preventSigmaDefault();
		if (!(event.original instanceof WheelEvent)) {
			return;
		}
		// ページのスクロールやブラウザの拡大・縮小をしないようにする
		event.original.preventDefault();
		const ratio = camera.getBoundedRatio(
			camera.ratio / 2 ** wheelExponent(event.original),
		);
		if (ratio !== camera.ratio) {
			camera.setState(sigma.getViewportZoomedState(event, ratio));
		}
	});
	sigma.getTouchCaptor().on("touchmove", (event) => {
		event.preventSigmaDefault();
		const [a, b] = event.touches;
		const [previousA, previousB] = event.previousTouches;
		if (
			a === undefined ||
			b === undefined ||
			previousA === undefined ||
			previousB === undefined
		) {
			return;
		}
		const distance = Math.hypot(a.x - b.x, a.y - b.y);
		const previousDistance = Math.hypot(
			previousA.x - previousB.x,
			previousA.y - previousB.y,
		);
		if (distance === 0 || previousDistance === 0) {
			return;
		}
		const ratio = camera.getBoundedRatio(
			(camera.ratio * previousDistance) / distance,
		);
		const center = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
		camera.setState(sigma.getViewportZoomedState(center, ratio));
	});
	camera.on("updated", (state) => {
		// 全体を表示したときに、画面の端に表示される位置 (視点の中心からの距離)
		const corner = sigma.viewportToFramedGraph(
			{ x: 0, y: 0 },
			{ cameraState: HOME },
		);
		const clamp = (value: number, edge: number) => {
			const limit = Math.max(0, (1 - state.ratio) * Math.abs(edge - 0.5));
			return Math.min(Math.max(value, 0.5 - limit), 0.5 + limit);
		};
		const x = clamp(state.x, corner.x);
		const y = clamp(state.y, corner.y);
		if (x !== state.x || y !== state.y) {
			camera.setState({ x, y });
		}
	});
}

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
	const guides = useRef<HTMLDivElement>(null);
	/** 層に分ける配置で表示している層。ほかの配置では undefined */
	const levels = useRef<HierarchyLevel[] | undefined>(undefined);
	const shownLayout = useRef<LayoutId | undefined>(undefined);
	const renderer = useRef<Sigma | undefined>(undefined);
	const graph = useRef(new Graph({ type: "directed", multi: false }));
	const current = useRef<GraphData | undefined>(undefined);
	const links = useRef(new Map<string, Links>());
	// 描画器の reducer から参照する、強調の状態
	const highlight = useRef({
		selected: undefined as string | undefined,
		hovered: undefined as string | undefined,
		matches: new Set<string>() as ReadonlySet<string>,
		dark: false,
		/** ラベルを表示するノードと、ラベルを右側以外に表示するノードの位置 */
		labels: { visible: new Set<string>(), sides: new Map() } as PlacedLabels,
		/** 表示するラベルの選び直しを、次の描画の前に予約する */
		scheduleLabels: () => {},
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

	// 層に分ける配置では、描画する領域の大きさが変わったら層の間隔を合わせ直す
	useEffect(() => {
		const element = container.current;
		if (element === null) {
			return;
		}
		const observer = new ResizeObserver(() => {
			const data = current.current;
			const { cluster } = appState.peek();
			const layout = shownLayout.current;
			if (data === undefined || layout === undefined || !isLayered(layout)) {
				return;
			}
			const drawing = drawingOf(data, layout, cluster, viewportOf(element));
			levels.current = drawing.levels;
			for (const { key, x, y } of drawing.points) {
				if (graph.current.hasNode(key)) {
					graph.current.mergeNodeAttributes(key, { x, y });
				}
			}
			highlight.current.scheduleLabels();
		});
		observer.observe(element);
		return () => observer.disconnect();
	}, []);

	/**
	 * 層に分ける配置の層の帯を、グラフの表示位置に合わせて描く。
	 * 帯は横向きのため、グラフを回転できないようにしている
	 */
	function drawGuides() {
		const element = guides.current;
		const shown = levels.current;
		const sigma = renderer.current;
		if (element === null) {
			return;
		}
		if (shown === undefined || sigma === undefined) {
			element.replaceChildren();
			return;
		}
		if (element.children.length !== shown.length) {
			element.replaceChildren(
				...shown.map((_, index) => {
					const band = document.createElement("div");
					band.className = index % 2 === 0 ? "guide-band" : "guide-band alt";
					return band;
				}),
			);
		}
		const ys = shown.map(({ y }) => sigma.graphToViewport({ x: 0, y }).y);
		const half = (index: number) => {
			const next = ys[index + 1];
			const previous = ys[index - 1];
			const y = ys[index] ?? 0;
			return next !== undefined
				? (next - y) / 2
				: previous !== undefined
					? (y - previous) / 2
					: 24;
		};
		ys.forEach((y, index) => {
			const band = element.children[index] as HTMLElement | undefined;
			const top =
				index === 0 ? y - half(index) : (y + (ys[index - 1] ?? y)) / 2;
			const bottom = y + half(index);
			if (band !== undefined) {
				band.style.top = `${top}px`;
				band.style.height = `${Math.max(bottom - top, 0)}px`;
			}
		});
	}

	// 表示するデータ・用語群・配置が変わったら、ノードと線を入れ替える
	useEffect(() => {
		if (data === undefined || container.current === null) {
			return;
		}
		try {
			const drawing = drawingOf(
				data,
				layout,
				cluster,
				viewportOf(container.current),
			);
			levels.current = drawing.levels;
			shownLayout.current = layout;
			const clustering = data.clusterings[cluster];
			const target = graph.current;
			target.clear();
			drawing.points.forEach(({ key, x, y, bend }, index) => {
				const node = data.nodes[index];
				// 線が経由する点は、線をつなぐためだけに置き、大きさを持たせない
				target.addNode(
					key,
					bend || node === undefined
						? { x, y, size: 0, bend: true }
						: {
								label: node.heading,
								x,
								y,
								size: nodeRadius(node.degree, node.slug === term),
								color: nodeColor(
									clustering.assignment[index] ?? 0,
									clustering.sizes,
								),
							},
				);
			});
			for (const segment of drawing.segments) {
				const edge = data.edges[segment.edge];
				target.addEdgeWithKey(segment.key, segment.source, segment.target, {
					size: 1 + Math.log2(edge?.references.length ?? 1),
					edge: segment.edge,
					from: segment.from,
					to: segment.to,
					last: segment.last,
					path: segment.curvature === 0 ? "straight" : "curved",
					curvature: segment.curvature,
				});
			}
			links.current = linksOf(data);
			current.current = data;
			drawGuides();
			if (renderer.current === undefined) {
				renderer.current = createRenderer(container.current, target);
			} else {
				// 表示するデータや配置が変わったら、全体が見えるように視点を戻す
				renderer.current.getCamera().setState(HOME);
			}
			highlight.current.scheduleLabels();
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
			if (attributes.bend === true) {
				return;
			}
			const size = nodeRadius(degrees.get(slug) ?? 0, slug === term);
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
		highlight.current.scheduleLabels();
	}, [term, matches, dark]);

	/** 強調の状態に応じて、ノードと線の見た目を変える描画器を作る */
	function createRenderer(element: HTMLElement, target: Graph): Sigma {
		const state = highlight.current;
		/** 強調する用語。マウスを重ねた用語を、選んだ用語より優先する */
		const focus = () => state.hovered ?? state.selected;
		const colors = () => (state.dark ? THEMES.dark : THEMES.light);
		const created = new Sigma(target, element, {
			primitives: {
				edges: {
					paths: [pathLine(), pathLoop(), sameLevelPath()],
					extremities: [extremityArrow()],
					defaultHead: "none",
				},
			},
			settings: {
				enableEdgeEvents: true,
				// グラフは拡大・縮小だけできるようにする。タッチ操作で意図せず視点や配置が変わらないように、
				// 回転・ノードの移動はできないようにする。拡大・縮小の中心をカーソルや指の位置にするため、
				// 視点の移動は無効にせず、ドラッグによる平行移動だけを restrictCamera で止める
				enableNodeDrag: false,
				enableCameraRotation: false,
				enableCameraMouseRotation: false,
				// 配置ごとに座標の尺度が違っても同じ大きさで描くように、ノードの大きさを画面のピクセルで指定する
				itemSizesReference: "screen",
			},
			nodeReducer: (key, display, attributes) => {
				if (attributes.bend === true) {
					return display;
				}
				const theme = colors();
				// ラベルは、重ならないように選んだもの (placeLabels の結果) だけを表示する
				const shown = {
					...display,
					labelColor: theme.label,
					backdropColor: theme.labelBackdrop,
					labelVisibility: state.labels.visible.has(key)
						? ("visible" as const)
						: ("hidden" as const),
					labelPosition: state.labels.sides.get(key) ?? ("right" as const),
				};
				const dimmed = { ...shown, color: theme.dimmedNode, zIndex: 0 };
				const center = focus();
				if (center !== undefined && target.hasNode(center)) {
					if (key === center) {
						return { ...shown, zIndex: 2 };
					}
					return links.current.get(center)?.neighbors.has(key)
						? { ...shown, zIndex: 1 }
						: dimmed;
				}
				if (state.matches.size > 0) {
					return state.matches.has(key) ? { ...shown, zIndex: 1 } : dimmed;
				}
				return key === state.selected ? { ...shown, zIndex: 2 } : shown;
			},
			edgeReducer: (_key, reduced, attributes) => {
				// sigma.js は線の描き方 (path) を属性から読まないため、描画器に渡す値に含める
				const display = { ...reduced, path: attributes.path as string };
				const theme = colors();
				const center = focus();
				const source = attributes.from as string;
				const targetNode = attributes.to as string;
				// 2 つ以上の層をまたぐ線は、参照先の用語で終わる区間にだけ矢印を描く
				const head = attributes.last === true ? "arrow" : "none";
				// 層に分ける配置では、線の向きがおおむね上から下と配置から分かるため、
				// 線が混み合って見えないように、強調する線にだけ矢印を描き、ほかの線を薄くする。
				// 同じ層の用語どうしを結ぶ線は、配置から向きが分からないため、常に矢印を描く
				const quiet = isLayered(shownLayout.current);
				const plain = quiet
					? {
							...display,
							color: theme.quietEdge,
							head: attributes.path === "curved" ? head : "none",
						}
					: { ...display, color: theme.edge, head };
				if (center !== undefined && target.hasNode(center)) {
					if (source === center || targetNode === center) {
						return {
							...display,
							color: source === center ? theme.outgoing : theme.incoming,
							size: display.size + 1,
							head,
							zIndex: 1,
						};
					}
					return { ...plain, color: theme.dimmedEdge, zIndex: 0 };
				}
				if (state.matches.size > 0) {
					return state.matches.has(source) && state.matches.has(targetNode)
						? { ...display, color: theme.edge, head }
						: { ...plain, color: theme.dimmedEdge };
				}
				return plain;
			},
		});
		/** ラベルの幅を測るための canvas。sigma の既定のラベルの書体 (14px sans-serif) で測る */
		const measure = document.createElement("canvas").getContext("2d");
		const widths = new Map<string, number>();
		const labelWidth = (label: string) => {
			let width = widths.get(label);
			if (width === undefined) {
				if (measure !== null) {
					measure.font = "14px sans-serif";
				}
				width = measure?.measureText(label).width ?? label.length * 8;
				widths.set(label, width);
			}
			return width;
		};
		/** 表示するラベルを、優先する順に重ならないものだけ選び直す */
		const updateLabels = () => {
			const center = focus();
			const hasCenter = center !== undefined && target.hasNode(center);
			const link = hasCenter ? links.current.get(center) : undefined;
			const neighbors = link?.neighbors;
			const forcedNeighbors =
				link !== undefined && link.degree <= MAX_NEIGHBOR_LABELS;
			const ratio = created.getCamera().ratio;
			const priority = (key: string) =>
				key === center || key === state.selected
					? 3
					: neighbors?.has(key) || state.matches.has(key)
						? 2
						: 1;
			const candidates: (LabelCandidate & {
				priority: number;
				size: number;
			})[] = [];
			target.forEachNode((key, attributes) => {
				if (attributes.bend === true) {
					return;
				}
				// 薄く表示しているノードには、ラベルを表示しない
				if (neighbors !== undefined && key !== center && !neighbors.has(key)) {
					return;
				}
				if (
					neighbors === undefined &&
					state.matches.size > 0 &&
					!state.matches.has(key)
				) {
					return;
				}
				const position = created.graphToViewport({
					x: attributes.x as number,
					y: attributes.y as number,
				});
				const size = attributes.size as number;
				const level = priority(key);
				candidates.push({
					key,
					x: position.x,
					y: position.y,
					// ノードの大きさは、拡大率の平方根に反比例して描かれる
					radius: size / Math.sqrt(ratio),
					width: labelWidth(String(attributes.label ?? "")),
					forced:
						level === 3 || (forcedNeighbors && neighbors?.has(key) === true),
					priority: level,
					size,
				});
			});
			candidates.sort((a, b) => b.priority - a.priority || b.size - a.size);
			state.labels = placeLabels(candidates, created.getDimensions());
			created.refresh({ skipIndexation: true });
		};
		let scheduled = 0;
		state.scheduleLabels = () => {
			cancelAnimationFrame(scheduled);
			scheduled = requestAnimationFrame(updateLabels);
		};
		restrictCamera(created);
		created.getCamera().on("updated", state.scheduleLabels);
		created.on("resize", state.scheduleLabels);
		created.on("afterRender", drawGuides);
		created.on("enterNode", ({ node }) => {
			if (target.getNodeAttribute(node, "bend") === true) {
				return;
			}
			state.hovered = node;
			state.scheduleLabels();
		});
		created.on("leaveNode", () => {
			state.hovered = undefined;
			state.scheduleLabels();
		});
		created.on("clickNode", ({ node }) => {
			if (target.getNodeAttribute(node, "bend") === true) {
				return;
			}
			navigate({ term: node });
			openPanel.value = "detail";
		});
		created.on("clickEdge", ({ edge }) => {
			const shown = current.current;
			const selected =
				shown?.edges[target.getEdgeAttribute(edge, "edge") as number];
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
			<div class="graph-stage">
				<div class="graph-guides" ref={guides} aria-hidden="true" />
				<div class="graph-canvas" ref={container} />
			</div>
			<div class="graph-status">
				{/* 表示している用語と線の数は、スクリーンリーダーにだけ伝える */}
				<p
					data-graph-status
					aria-live="polite"
					class={status.state === "ready" ? "visually-hidden" : undefined}
				>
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
							参照先
						</span>
						<span>
							<LineSwatch color={theme.incoming} />
							参照元
						</span>
					</p>
				)}
			</div>
		</div>
	);
}
