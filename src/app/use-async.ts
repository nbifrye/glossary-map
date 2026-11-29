import { useEffect, useState } from "preact/hooks";

export type AsyncState<T> =
	| { status: "idle" }
	| { status: "loading" }
	| { status: "ready"; data: T }
	| { status: "error"; message: string };

/** 非同期の読み込みの状態。key が変わると読み込み直す。load が undefined の場合は何も読み込まない */
export function useAsync<T>(
	key: string | undefined,
	load: (() => Promise<T>) | undefined,
): AsyncState<T> {
	const [state, setState] = useState<AsyncState<T>>({ status: "idle" });
	useEffect(() => {
		if (load === undefined) {
			setState({ status: "idle" });
			return;
		}
		let active = true;
		setState({ status: "loading" });
		load().then(
			(data) => active && setState({ status: "ready", data }),
			(error: unknown) =>
				active &&
				setState({
					status: "error",
					message: error instanceof Error ? error.message : String(error),
				}),
		);
		return () => {
			active = false;
		};
	}, [key]);
	return state;
}
