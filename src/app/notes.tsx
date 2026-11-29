import { Icon } from "./icons.tsx";

/** 参照についての注意書き */
export function ReferenceNote() {
	return (
		<div class="note">
			<Icon name="info" />
			<p>
				参照は、ある用語の定義の中でほかの用語を指している箇所を示します。概念上の必須の依存関係や、推奨される学習順序を示すものではありません。
			</p>
		</div>
	);
}

/** 用語群についての注意書き */
export function ClusterNote() {
	return (
		<div class="note">
			<Icon name="info" />
			<p>
				用語群は、参照をもとに自動的に算出した、参照が密な用語のまとまりです。原典の公式な分類ではありません。グラフでは、用語群ごとにノードの色を分けています。
			</p>
		</div>
	);
}
