import preact from "@preact/preset-vite";
import { defineConfig, type Plugin } from "vite";

/**
 * Content Security Policy。GitHub Pages では HTTP ヘッダーを設定できないため、<meta> 要素で指定する。
 * スクリプトとスタイルはすべて外部ファイルとして出力するので、インラインのものは許可しない
 */
const CONTENT_SECURITY_POLICY = [
	"default-src 'self'",
	"script-src 'self'",
	"style-src 'self'",
	"img-src 'self' data: blob:",
	"object-src 'none'",
	"base-uri 'self'",
	"form-action 'self'",
].join("; ");

/** ビルドした HTML にだけ Content Security Policy を加える。開発サーバーはインラインのスクリプトを使うため除く */
function contentSecurityPolicy(): Plugin {
	return {
		name: "content-security-policy",
		apply: "build",
		transformIndexHtml: () => [
			{
				tag: "meta",
				attrs: {
					"http-equiv": "content-security-policy",
					content: CONTENT_SECURITY_POLICY,
				},
				injectTo: "head-prepend",
			},
		],
	};
}

export default defineConfig({
	base: "/glossary-map/",
	plugins: [preact(), contentSecurityPolicy()],
	build: {
		// インラインのスクリプトを出力しないように、modulepreload の polyfill を使わない
		modulePreload: { polyfill: false },
		// 小さな画像などを data URL としてインラインにしない
		assetsInlineLimit: 0,
	},
});
