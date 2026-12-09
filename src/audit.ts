/** Deciding which links need clearer text. Pure functions with no Obsidian APIs. */
import type { NoteLink } from './extract';

export type ProblemKind = 'empty' | 'vague' | 'url' | 'ambiguous';

export interface AuditOptions {
	/** Flag link text from the vague words list, like "click here". */
	flagVague: boolean;
	/** The vague words and phrases, already normalized with `normalizeText`. */
	vagueWords: ReadonlySet<string>;
	/** Flag web addresses shown as link text, typed bare or wrapped in a link. */
	flagUrls: boolean;
	/** Flag links in one note that share their text but go to different places. */
	flagAmbiguous: boolean;
	/** Check links to notes in the vault, not only links that leave it. */
	includeInternal: boolean;
}

/** Link text that says where a link is but not where it goes. Compared after `normalizeText`. */
export const DEFAULT_VAGUE_WORDS: readonly string[] = [
	'here',
	'click here',
	'click',
	'tap here',
	'this',
	'this link',
	'link',
	'link here',
	'the link',
	'read more',
	'more',
	'learn more',
	'see more',
	'more info',
	'more information',
	'info',
	'details',
	'see here',
	'go',
	'go here',
	'continue',
	'continue reading',
	'website',
	'this website',
	'site',
	'this site',
	'page',
	'this page',
	'article',
	'this article',
	'post',
	'this post',
	'this video',
	'source',
	'url',
	'download',
	'download here',
	'open',
	'view',
	'check this out',
	'check it out',
];

// Markdown formatting around link text: matches "**", "__", "~~", "==" and "`", rejects "a".
// https://regex101.com/?regex=%5B*_~%3D%60%5D%2B&flags=g&testString=**here**
const FORMATTING = /[*_~=`]+/g;
// Punctuation, symbols and runs of spaces, to compare link text loosely: matches "…", "→" and "  ", rejects "a" and "1".
// https://regex101.com/?regex=%5B%5Cs%5Cp%7BP%7D%5Cp%7BS%7D%5D%2B&flags=gu&testString=Read%20more%E2%80%A6%20%E2%86%92%20%20ok
const LOOSE = /[\s\p{P}\p{S}]+/gu;
// Text that is itself an address: matches "https://a.com/x", "www.a.com" and "mailto:me@a.com", rejects "a.com docs"
// and "Read https://a.com".
// https://regex101.com/?regex=%5E(%3F%3A%5Ba-z%5D%5Ba-z0-9%2B.-%5D*%3A%5C%2F%5C%2F%5CS%2B%7Cwww%5C.%5CS%2B%7Cmailto%3A%5CS%2B)%24&flags=i&testString=https%3A%2F%2Fa.com%2Fx%0ARead%20https%3A%2F%2Fa.com
const ADDRESS = /^(?:[a-z][a-z0-9+.-]*:\/\/\S+|www\.\S+|mailto:\S+)$/i;

/** Lowercase, without markdown formatting, punctuation or symbols, with single spaces. "**Read more…** →" becomes "read more". */
export const normalizeText = (text: string) => text.replace(FORMATTING, ' ').toLowerCase().replace(LOOSE, ' ').trim();

/** Whether the link text is a web or mail address. */
export const isAddress = (text: string) => ADDRESS.test(text.trim());

/** The text a link is compared by: its visible text, or its address for bare links and autolinks. */
export const textKey = (link: Pick<NoteLink, 'text'>) => normalizeText(link.text ?? '');

const isAddressLink = (link: Pick<NoteLink, 'kind'>) => link.kind === 'bare' || link.kind === 'autolink';

/** What is wrong with one link's text on its own, or null when it is fine. Ambiguity needs the whole note, see `auditNote`. */
export function problemOf(link: Pick<NoteLink, 'kind' | 'text' | 'remote'>, options: AuditOptions): ProblemKind | null {
	if (!options.includeInternal && !link.remote) return null;
	if (isAddressLink(link)) return options.flagUrls ? 'url' : null;
	if (link.text === null) return null;
	if (normalizeText(link.text) === '') return 'empty';
	if (options.flagUrls && isAddress(link.text)) return 'url';
	if (options.flagVague && options.vagueWords.has(normalizeText(link.text))) return 'vague';
	return null;
}

export interface Audited<L extends NoteLink = NoteLink> {
	link: L;
	problem: ProblemKind;
	/** Where the link goes, resolved, so links to the same place compare equal. */
	key: string;
	/** For ambiguous links, the other places that links with the same text go to. */
	others: string[];
}

/**
 * Every link in a note that needs clearer text, in order. A link is ambiguous when another link in the same note
 * has the same text but goes somewhere else, like two links that both say "Docs".
 */
export function auditNote<L extends NoteLink>(links: readonly L[], options: AuditOptions, keyOf: (link: L) => string): Audited<L>[] {
	const judged = links.map((link) => ({ link, problem: problemOf(link, options), key: keyOf(link) }));
	const candidates = options.flagAmbiguous
		? judged.filter(({ link, problem }) => problem === null && link.text !== null && !isAddressLink(link) && (options.includeInternal || link.remote))
		: [];
	const targetsByText = candidates.reduce((found, { link, key }) => {
		const text = textKey(link);
		const known = found.get(text) ?? new Map<string, string>();
		return new Map(found).set(text, known.has(key) ? known : new Map(known).set(key, link.target));
	}, new Map<string, Map<string, string>>());
	return judged.flatMap(({ link, problem, key }): Audited<L>[] => {
		if (problem !== null) return [{ link, problem, key, others: [] }];
		const targets = link.text === null || isAddressLink(link) ? undefined : targetsByText.get(textKey(link));
		if (targets === undefined || targets.size < 2 || !targets.has(key)) return [];
		const others = Array.from(targets.entries())
			.filter(([otherKey]) => otherKey !== key)
			.map(([, target]) => target);
		return [{ link, problem: 'ambiguous' as const, key, others }];
	});
}
