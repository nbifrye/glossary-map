import type { Block, Criterion, Definition, Glossary } from "../data/types.ts";
import type { SiteGlossary } from "./data.ts";
import { computeNeighborhood, type GraphData } from "./graph.ts";

/** 用語集の一覧の各項目 */
export interface GlossarySummary {
	id: string;
	title: string;
	source: Glossary["source"];
	criteria: Criterion[];
	termCount: number;
	referenceCount: number;
}

/** 用語のデータにおける参照。term は、参照先の一覧では参照先、参照元の一覧では参照元のスラッグ */
export interface TermReference {
	term: string;
	definition: number;
	start: number;
	end: number;
	text: string;
	criterion: string;
}

/** 用語ごとに出力し、その用語を選択したときに読み込むデータ */
export interface TermData {
	slug: string;
	heading: string;
	translation: string;
	definitions: {
		location: Definition["location"];
		source: Block[];
		translation: Block[];
	}[];
	/** この用語の定義が参照している用語。原文に現れる順に並べる */
	outgoing: TermReference[];
	/** この用語を定義中で参照している用語。参照元の見出しの順に並べる */
	incoming: TermReference[];
	neighborhood: GraphData;
}

export function glossarySummaries(site: SiteGlossary[]): GlossarySummary[] {
	return site
		.map(({ glossary, terms }) => ({
			id: glossary.id,
			title: glossary.title,
			source: glossary.source,
			criteria: glossary.criteria,
			termCount: terms.length,
			referenceCount: terms.reduce(
				(sum, { term }) => sum + term.references.length,
				0,
			),
		}))
		.toSorted((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
}

export function termData(
	entry: SiteGlossary,
	graph: GraphData,
	slug: string,
): TermData {
	const item = entry.bySlug.get(slug);
	if (item === undefined) {
		throw new Error(`${entry.glossary.id}: 用語 ${slug} がありません`);
	}
	const { term } = item;
	return {
		slug,
		heading: term.heading,
		translation: term.headingTranslation.text,
		definitions: term.definitions.map((definition) => ({
			location: definition.location,
			source: definition.source,
			translation: definition.translation.content,
		})),
		outgoing: term.references.map((reference) => ({
			term: reference.target.term,
			definition: reference.definition,
			start: reference.start,
			end: reference.end,
			text: reference.text,
			criterion: reference.criterion,
		})),
		incoming: (entry.incoming.get(slug) ?? []).map(({ source, reference }) => ({
			term: source.slug,
			definition: reference.definition,
			start: reference.start,
			end: reference.end,
			text: reference.text,
			criterion: reference.criterion,
		})),
		neighborhood: computeNeighborhood(graph, slug),
	};
}
