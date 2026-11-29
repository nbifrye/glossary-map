import {
	CLUSTERINGS,
	type ClusteringId,
	LAYOUTS,
	type LayoutId,
} from "../site/graph-data.ts";

export const VIEWS = ["full", "neighborhood"] as const;
export type ViewId = (typeof VIEWS)[number];

/** URL のクエリーパラメーターで表す表示の状態 */
export interface AppState {
	/** 用語集の ID。省略した場合は最初の用語集 */
	glossary: string | undefined;
	/** 選択した用語のスラッグ */
	term: string | undefined;
	view: ViewId;
	cluster: ClusteringId;
	layout: LayoutId;
}

export const DEFAULT_STATE: AppState = {
	glossary: undefined,
	term: undefined,
	view: "full",
	cluster: "louvain",
	layout: "forceatlas2",
};

function pick<T extends string>(
	values: readonly T[],
	value: string | null,
	fallback: T,
): T {
	return values.find((candidate) => candidate === value) ?? fallback;
}

/** クエリーパラメーターから表示の状態を読む。不正な値は既定値にする */
export function parseState(search: string): AppState {
	const params = new URLSearchParams(search);
	return {
		glossary: params.get("glossary") || undefined,
		term: params.get("term") || undefined,
		view: pick(VIEWS, params.get("view"), DEFAULT_STATE.view),
		cluster: pick(CLUSTERINGS, params.get("cluster"), DEFAULT_STATE.cluster),
		layout: pick(LAYOUTS, params.get("layout"), DEFAULT_STATE.layout),
	};
}

/**
 * 表示の状態をクエリーパラメーターにする。既定値と同じものは含めない。
 * defaultGlossary には、glossary を省略したときに表示する用語集の ID を渡す
 */
export function stateSearch(state: AppState, defaultGlossary?: string): string {
	const params = new URLSearchParams();
	if (state.glossary !== undefined && state.glossary !== defaultGlossary) {
		params.set("glossary", state.glossary);
	}
	if (state.term !== undefined) {
		params.set("term", state.term);
	}
	for (const key of ["view", "cluster", "layout"] as const) {
		if (state[key] !== DEFAULT_STATE[key]) {
			params.set(key, state[key]);
		}
	}
	const search = params.toString();
	return search === "" ? "" : `?${search}`;
}
