import type { RichBlock, RichInline } from "../../site/rich-text.ts";

function Inlines({ inlines }: { inlines: RichInline[] }) {
	return (
		<>
			{inlines.map((node) => {
				switch (node.type) {
					case "text":
						return node.value;
					case "emphasis":
						return (
							<em>
								<Inlines inlines={node.children} />
							</em>
						);
					case "reference":
						return (
							<a class="reference" href={node.href}>
								<Inlines inlines={node.children} />
							</a>
						);
					case "link": {
						const href = safeHref(node.href);
						return href === undefined ? (
							<Inlines inlines={node.children} />
						) : (
							<a href={href} rel="noreferrer">
								<Inlines inlines={node.children} />
							</a>
						);
					}
					default:
						return null;
				}
			})}
		</>
	);
}

/** 中間形式の検証で http と https 以外は拒否しているが、念のため描画時にも確かめる */
function safeHref(href: string): string | undefined {
	try {
		const { protocol } = new URL(href);
		return protocol === "http:" || protocol === "https:" ? href : undefined;
	} catch {
		return undefined;
	}
}

/** 中間形式の木構造を、HTML の文字列を介さずに要素として描画する */
export function RichText({ blocks }: { blocks: RichBlock[] }) {
	return (
		<>
			{blocks.map((block) => {
				if (block.type === "paragraph") {
					return (
						<p>
							<Inlines inlines={block.children} />
						</p>
					);
				}
				const items = block.items.map((item) => (
					<li>
						<RichText blocks={item} />
					</li>
				));
				return block.ordered ? <ol>{items}</ol> : <ul>{items}</ul>;
			})}
		</>
	);
}
