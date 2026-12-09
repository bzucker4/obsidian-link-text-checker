/** Finding the links in one note's text and rewriting their text. Pure functions with no Obsidian APIs. */

/**
 * - markdown: `[text](destination)`
 * - reference: `[text][label]` or `[text][]`, with a `[label]: destination` line somewhere in the note
 * - wikilink: `[[Note|text]]`. Without the `|text` part Obsidian shows the note name, which is fine.
 * - autolink: `<https://example.com>`
 * - bare: a web address typed straight into the text
 * - html: `<a href="...">text</a>`
 */
export type LinkKind = 'markdown' | 'reference' | 'wikilink' | 'autolink' | 'bare' | 'html';

export interface NoteLink {
	kind: LinkKind;
	/** The link exactly as written in the note. */
	raw: string;
	/** Offset of the first character of the link in the note text. */
	start: number;
	/** Offset just past the last character of the link. */
	end: number;
	/** 1-based line number. */
	line: number;
	/**
	 * The text a reader sees, without markdown escapes. For autolinks and bare links this is the address itself.
	 * Null for a wikilink with no `|text`, which shows the note name.
	 */
	text: string | null;
	/** Where the link goes: a web address, or a vault link path with any `#heading`, decoded. */
	target: string;
	/** Whether the link leaves the vault (web, mail and other app addresses). */
	remote: boolean;
}

// Code fence opener: matches "```js" and "  ~~~~", rejects "``x" and "text ```".
// https://regex101.com/?regex=%5E%5Cs*(%60%7B3%2C%7D%7C~%7B3%2C%7D)&testString=%60%60%60js
const FENCE = /^\s*(`{3,}|~{3,})/;
// Inline code on one line: matches "`[here](a.md)`", rejects a lone "`".
// https://regex101.com/?regex=%60%5B%5E%60%5Cn%5D*%60&flags=g&testString=see%20%60%5Bhere%5D(a.md)%60%20now
const INLINE_CODE = /`[^`\n]*`/g;
// Obsidian comment, on one line or several: matches "%%[here](a.md)%%", rejects a lone "%%".
// https://regex101.com/?regex=%25%25%5B%5Cs%5CS%5D*%3F%25%25&flags=g&testString=a%20%25%25%5Bhere%5D(a.md)%25%25%20b
const COMMENT = /%%[\s\S]*?%%/g;
// HTML comment: matches "<!-- <a href=x>here</a> -->", rejects "<!- x ->".
// https://regex101.com/?regex=%3C!--%5B%5Cs%5CS%5D*%3F--%3E&flags=g&testString=%3C!--%20%3Ca%20href%3Dx%3Ehere%3C%2Fa%3E%20--%3E
const HTML_COMMENT = /<!--[\s\S]*?-->/g;
// Properties at the very top of a note: matches "---\ntitle: x\n---", rejects "text\n---\nx\n---".
// https://regex101.com/?regex=%5E---%5Cr%3F%5Cn%5B%5Cs%5CS%5D*%3F%5Cr%3F%5Cn(%3F%3A---%7C%5C.%5C.%5C.)%5B%20%5Ct%5D*(%3F%3A%5Cr%3F%5Cn%7C%24)&testString=---%0Aurl%3A%20https%3A%2F%2Fa.com%0A---%0ABody
const FRONTMATTER = /^---\r?\n[\s\S]*?\r?\n(?:---|\.\.\.)[ \t]*(?:\r?\n|$)/;
// Any character but a line break, for blanking text out while keeping offsets and line breaks: matches "a", rejects "\n".
// https://regex101.com/?regex=%5B%5E%5Cn%5D&flags=g&testString=ab
const NOT_NEWLINE = /[^\n]/g;

// Wikilink embed: matches "![[cat.png]]" and "![[Note#Part]]", rejects "[[Note]]".
// https://regex101.com/?regex=!%5C%5B%5C%5B%5B%5E%5C%5D%5Cn%5D%2B%3F%5C%5D%5C%5D&flags=g&testString=!%5B%5Bcat.png%5D%5D%20%5B%5BNote%5D%5D
const WIKILINK_EMBED = /!\[\[[^\]\n]+?\]\]/g;
// Wikilink: matches "[[Note]]" and "[[Note#Part|the plan]]", rejects "[[Note". Embeds are blanked out before this search.
// https://regex101.com/?regex=%5C%5B%5C%5B(%5B%5E%5C%5D%5Cn%5D%2B%3F)%5C%5D%5C%5D&flags=g&testString=%5B%5BNote%23Part%7Cthe%20plan%5D%5D%20%5B%5BNote
const WIKILINK = /\[\[([^\]\n]+?)\]\]/g;
// Markdown link or image. The text may hold escaped brackets and one level of nested brackets, so a linked image
// "[![a](a.png)](https://a.com)" is one link. The destination is in <...> or has no spaces (balanced parentheses
// allowed), then an optional title. Matches "[here](https://a.com)", "[](<my note.md> "T")" and "[x](a_(1).md)",
// rejects "[x] (a.md)". Group 1 is "!" for an image. A match right after a backslash is escaped and skipped.
// https://regex101.com/?regex=(!%3F)%5C%5B((%3F%3A%5C%5C.%7C%5B%5E%5B%5C%5D%5C%5C%5Cn%5D%7C%5C%5B(%3F%3A%5C%5C.%7C%5B%5E%5B%5C%5D%5C%5C%5Cn%5D)*%5C%5D)*)%5C%5D%5C(%5B%20%5Ct%5D*(%3C%5B%5E%3E%5Cn%5D*%3E%7C(%3F%3A%5B%5E%5Cs()%5D%7C%5C(%5B%5E%5Cs()%5D*%5C))*)(%3F%3A%5B%20%5Ct%5D%2B(%3F%3A%22%5B%5E%22%5Cn%5D*%22%7C'%5B%5E'%5Cn%5D*'%7C%5C(%5B%5E)%5Cn%5D*%5C)))%3F%5B%20%5Ct%5D*%5C)&flags=g&testString=%5Bhere%5D(https%3A%2F%2Fa.com)%20%5B%5D(%3Cmy%20note.md%3E%20%22T%22)%20%5Bx%5D(a_(1).md)%20!%5Ba%5D(a.png)%20%5Bx%5D%20(a.md)
const MARKDOWN_LINK = /(!?)\[((?:\\.|[^[\]\\\n]|\[(?:\\.|[^[\]\\\n])*\])*)\]\([ \t]*(<[^>\n]*>|(?:[^\s()]|\([^\s()]*\))*)(?:[ \t]+(?:"[^"\n]*"|'[^'\n]*'|\([^)\n]*\)))?[ \t]*\)/g;
// A reference definition line: matches "[docs]: https://a.com" and "  [Docs]: <a b.md> 'T'", rejects "[docs] : x" and the footnote "[^1]: text".
// https://regex101.com/?regex=%5E%20%7B0%2C3%7D%5C%5B(%3F!%5C%5E)((%3F%3A%5C%5C.%7C%5B%5E%5B%5C%5D%5C%5C%5Cn%5D)%2B)%5C%5D%3A%5B%20%5Ct%5D*(%3C%5B%5E%3E%5Cn%5D*%3E%7C%5CS%2B)%5B%5E%5Cn%5D*%24&flags=gm&testString=%5Bdocs%5D%3A%20https%3A%2F%2Fa.com%20%22Title%22%0A%5B%5E1%5D%3A%20A%20footnote%20https%3A%2F%2Fb.com
const DEFINITION = /^ {0,3}\[(?!\^)((?:\\.|[^[\]\\\n])+)\]:[ \t]*(<[^>\n]*>|\S+)[^\n]*$/gm;
// Full or collapsed reference link: matches "[the docs][docs]" and "[docs][]", rejects "[docs]". Group 1 is "!" for an image.
// https://regex101.com/?regex=(!%3F)%5C%5B((%3F%3A%5C%5C.%7C%5B%5E%5B%5C%5D%5C%5C%5Cn%5D%7C%5C%5B(%3F%3A%5C%5C.%7C%5B%5E%5B%5C%5D%5C%5C%5Cn%5D)*%5C%5D)*)%5C%5D%5C%5B((%3F%3A%5C%5C.%7C%5B%5E%5B%5C%5D%5C%5C%5Cn%5D)*)%5C%5D&flags=g&testString=%5Bthe%20docs%5D%5Bdocs%5D%20and%20%5Bdocs%5D%5B%5D%20and%20%5Bdocs%5D
const REFERENCE_LINK = /(!?)\[((?:\\.|[^[\]\\\n]|\[(?:\\.|[^[\]\\\n])*\])*)\]\[((?:\\.|[^[\]\\\n])*)\]/g;
// HTML link with plain text inside: matches "<a href="https://a.com">here</a>", rejects "<abbr>x</abbr>" and
// links with other tags inside.
// https://regex101.com/?regex=%3Ca%5Cb(%5B%5E%3E%5D*)%3E(%5B%5E%3C%5D*)%3C%5C%2Fa%5Cs*%3E&flags=gi&testString=%3Ca%20href%3D%22https%3A%2F%2Fa.com%22%3Ehere%3C%2Fa%3E%20%3Cabbr%3Ex%3C%2Fabbr%3E
const HTML_LINK = /<a\b([^>]*)>([^<]*)<\/a\s*>/gi;
// Autolink: matches "<https://a.com/x>" and "<mailto:me@a.com>", rejects "<a href=x>" and "<https://a b>".
// https://regex101.com/?regex=%3C((%3F%3Ahttps%3F%7Cmailto%7Cftp)%3A%5B%5E%5Cs%3C%3E%5D%2B)%3E&flags=gi&testString=%3Chttps%3A%2F%2Fa.com%2Fx%3E%20%3Ca%20href%3Dx%3E
const AUTOLINK = /<((?:https?|mailto|ftp):[^\s<>]+)>/gi;
// Any other HTML tag, so addresses in attributes are not read as bare links: matches "<iframe src=https://a.com>",
// rejects "a < b".
// https://regex101.com/?regex=%3C%5C%2F%3F%5Ba-z%5D%5B%5E%3E%5Cn%5D*%3E&flags=gi&testString=%3Ciframe%20src%3Dhttps%3A%2F%2Fa.com%3E%20a%20%3C%20b
const HTML_TAG = /<\/?[a-z][^>\n]*>/gi;
// A web address typed into the text: matches "https://a.com/x?y=1" and "http://a.com", rejects "a.com" and
// "ftp://a.com". Trailing punctuation is trimmed separately.
// https://regex101.com/?regex=%5Cbhttps%3F%3A%5C%2F%5C%2F%5B%5E%5Cs%3C%3E%5B%5C%5D%22'%60%7C%5D%2B&flags=gi&testString=see%20https%3A%2F%2Fa.com%2Fx%3Fy%3D1.%20and%20http%3A%2F%2Fa.com
const BARE_URL = /\bhttps?:\/\/[^\s<>[\]"'`|]+/gi;
// Punctuation at the end of a bare address that belongs to the sentence: matches "." and ")," in "a.com).",
// rejects "/".
// https://regex101.com/?regex=%5B.%2C%3B%3A!%3F*_~'%22)%5D%2B%24&testString=https%3A%2F%2Fa.com).
const TRAILING_PUNCTUATION = /[.,;:!?*_~'")]+$/;
// The address of a link that leaves the vault: matches "https://a.com", "mailto:me@a.com" and "obsidian://open",
// rejects "notes/a.md" and "C:".
// https://regex101.com/?regex=%5E%5Ba-z%5D%5Ba-z0-9%2B.-%5D%2B%3A&flags=i&testString=mailto%3Ame%40a.com
const REMOTE = /^[a-z][a-z0-9+.-]+:/i;
// One HTML attribute and its value in double, single or no quotes: matches ' href="a.md"' and " href=a.md".
// https://regex101.com/?regex=%5Cs(%5Ba-z%5D%5B%5Cw-%5D*)(%3F%3A%5Cs*%3D%5Cs*(%3F%3A%22(%5B%5E%22%5D*)%22%7C'(%5B%5E'%5D*)'%7C(%5B%5E%5Cs%22'%3E%5D%2B)))%3F&flags=gi&testString=%3Ca%20href%3D%22a.md%22%20class%3Dx%3E
const HTML_ATTRIBUTE = /\s([a-z][\w-]*)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+)))?/gi;
// An HTML character reference this plugin reads or writes: matches "&quot;" and "&amp;", rejects "&nbsp;".
// https://regex101.com/?regex=%26(%3F%3Aquot%7C%2339%7Clt%7Cgt%7Camp)%3B&flags=g&testString=A%20%26quot%3Bb%26quot%3B%20%26nbsp%3B
const ENTITY = /&(?:quot|#39|lt|gt|amp);/g;
// A character that must be written as a reference in HTML text: matches "&", "<" and ">", rejects "a".
// https://regex101.com/?regex=%5B%26%3C%3E%22%5D&flags=g&testString=Tom%20%26%20%3CJerry%3E
const HTML_SPECIAL = /[&<>"]/g;
// A pipe in a wikilink, escaped or not (inside tables Obsidian writes "\|"): matches "|" and "\|".
// https://regex101.com/?regex=%5C%5C%3F%5C%7C&testString=Note%5C%7Ctext
const PIPE = /\\?\|/;
// A backslash escape in markdown text: matches "\[" and "\*", rejects "[".
// https://regex101.com/?regex=%5C%5C(.)&flags=g&testString=a%20%5C%5Bb%5C%5D
const ESCAPE = /\\(.)/g;
// Runs of whitespace, line breaks included: matches "  " and "\n", rejects "a".
// https://regex101.com/?regex=%5Cs%2B&flags=g&testString=a%20%20b
const WHITESPACE = /\s+/g;
// Characters that would end a wikilink or start a new part in it: matches "|", "[" and "]", rejects "a".
// https://regex101.com/?regex=%5B%7C%5B%5C%5D%5D&flags=g&testString=a%20%5Bb%5D%7Cc
const WIKILINK_UNSAFE = /[|[\]]/g;
// Brackets that would end markdown link text: matches "[" and "]", rejects "a".
// https://regex101.com/?regex=%5B%5B%5C%5D%5D&flags=g&testString=a%20%5Bb%5D
const MARKDOWN_UNSAFE = /[[\]]/g;
// A pipe, which would split a table cell: matches "|", rejects "a".
// https://regex101.com/?regex=%5C%7C&flags=g&testString=a%7Cb
const ANY_PIPE = /\|/g;
// Characters that stop an address from being written bare inside "(...)": matches "(", ")" and " ", rejects "a".
// https://regex101.com/?regex=%5B%5Cs()%5D&testString=a_(b).md
const NEEDS_ANGLE_BRACKETS = /[\s()]/;

const blank = (text: string) => text.replace(NOT_NEWLINE, ' ');

/** Blank out fenced code blocks, keeping the text the same length so offsets still match. */
function blankFences(text: string): string {
	const lines = text.split('\n');
	const result = lines.reduce<{ out: string[]; fence: string | null }>(
		(state, line) => {
			const marker = FENCE.exec(line)?.[1] ?? null;
			if (state.fence === null) {
				return marker === null ? { out: [...state.out, line], fence: null } : { out: [...state.out, blank(line)], fence: marker };
			}
			const closes = marker !== null && marker[0] === state.fence[0] && marker.length >= state.fence.length;
			return { out: [...state.out, blank(line)], fence: closes ? null : state.fence };
		},
		{ out: [], fence: null },
	);
	return result.out.join('\n');
}

/** The note text with properties, code, inline code and comments blanked out, so links inside them are not found. */
export function maskIgnored(text: string): string {
	return blankFences(text.replace(FRONTMATTER, blank)).replace(COMMENT, blank).replace(HTML_COMMENT, blank).replace(INLINE_CODE, blank);
}

/** Blank out the given ranges so later searches skip them. */
const blankRanges = (text: string, ranges: readonly { start: number; end: number }[]) =>
	ranges.reduce((current, range) => current.slice(0, range.start) + blank(current.slice(range.start, range.end)) + current.slice(range.end), text);

const count = (text: string, char: string) => text.split(char).length - 1;

const lineAt = (text: string, offset: number) => count(text.slice(0, offset), '\n') + 1;

function safeDecode(path: string): string {
	try {
		return decodeURI(path);
	} catch {
		return path;
	}
}

const unwrapAngles = (destination: string) => (destination.startsWith('<') && destination.endsWith('>') ? destination.slice(1, -1) : destination);

function targetOf(destination: string): { target: string; remote: boolean } {
	const unwrapped = unwrapAngles(destination.trim());
	const remote = REMOTE.test(unwrapped);
	return { target: remote ? unwrapped : safeDecode(unwrapped), remote };
}

const unescapeMarkdown = (text: string) => text.replace(ESCAPE, '$1');

/** Reference labels match without case and with runs of spaces treated as one. */
const normalizeLabel = (label: string) => unescapeMarkdown(label).replace(WHITESPACE, ' ').trim().toLowerCase();

const ENTITY_TEXT: Readonly<Record<string, string>> = { '&quot;': '"', '&#39;': "'", '&lt;': '<', '&gt;': '>', '&amp;': '&' };
const TEXT_ENTITY: Readonly<Record<string, string>> = { '"': '&quot;', '<': '&lt;', '>': '&gt;', '&': '&amp;' };

const decodeEntities = (value: string) => value.replace(ENTITY, (entity) => ENTITY_TEXT[entity] ?? entity);

/** The attributes of an HTML tag, names lowercase. */
function htmlAttributes(tag: string): Map<string, string> {
	return Array.from(tag.matchAll(HTML_ATTRIBUTE)).reduce((attributes, match) => {
		const name = (match[1] ?? '').toLowerCase();
		return attributes.has(name) ? attributes : new Map(attributes).set(name, match[2] ?? match[3] ?? match[4] ?? '');
	}, new Map<string, string>());
}

/** Trim sentence punctuation from the end of a bare address, keeping a ")" that closes a "(" in the address. */
export function trimBareUrl(url: string): string {
	const punctuation = TRAILING_PUNCTUATION.exec(url)?.[0] ?? '';
	const kept = url.slice(0, url.length - punctuation.length);
	const opens = count(kept, '(') - count(kept, ')');
	const closers = Array.from(punctuation).reduce<{ text: string; open: number; done: boolean }>(
		(state, char) => {
			if (state.done || char !== ')' || state.open <= 0) return { ...state, done: true };
			return { text: state.text + char, open: state.open - 1, done: false };
		},
		{ text: '', open: opens, done: false },
	);
	return kept + closers.text;
}

interface Pass {
	links: NoteLink[];
	masked: string;
}

const located = (text: string, start: number, raw: string) => ({ raw, start, end: start + raw.length, line: lineAt(text, start) });

/** Run one search over the still-unclaimed text, keep the links it finds and blank out everything it matched. */
function pass(text: string, state: Pass, pattern: RegExp, read: (match: RegExpMatchArray, raw: string) => Omit<NoteLink, 'raw' | 'start' | 'end' | 'line'> | null): Pass {
	const matches = Array.from(state.masked.matchAll(pattern));
	const links = matches.flatMap((match) => {
		const raw = text.slice(match.index, match.index + match[0].length);
		const link = read(match, raw);
		return link === null ? [] : [{ ...link, ...located(text, match.index ?? 0, raw) }];
	});
	const ranges = matches.map((match) => ({ start: match.index ?? 0, end: (match.index ?? 0) + match[0].length }));
	return { links: [...state.links, ...links], masked: blankRanges(state.masked, ranges) };
}

function readWikilink(match: RegExpMatchArray): Omit<NoteLink, 'raw' | 'start' | 'end' | 'line'> {
	const parts = (match[1] ?? '').split(PIPE);
	const target = (parts[0] ?? '').trim();
	const text = parts.length > 1 ? parts.slice(1).join('|').trim() : null;
	return { kind: 'wikilink', text, target, remote: false };
}

/** Whether the match starts right after a backslash, which makes its "[" plain text. */
const isEscaped = (match: RegExpMatchArray) => (match.index ?? 0) > 0 && match.input?.charAt((match.index ?? 0) - 1) === '\\';

function readMarkdown(match: RegExpMatchArray): Omit<NoteLink, 'raw' | 'start' | 'end' | 'line'> | null {
	const isImage = match[1] === '!';
	if (isEscaped(match)) return null;
	const written = match[2] ?? '';
	// Images and linked images belong to alt text, not link text.
	if (isImage || written.includes('![')) return null;
	return { kind: 'markdown', text: unescapeMarkdown(written).trim(), ...targetOf(match[3] ?? '') };
}

function readHtml(match: RegExpMatchArray): Omit<NoteLink, 'raw' | 'start' | 'end' | 'line'> | null {
	const href = htmlAttributes(match[1] ?? '').get('href');
	if (href === undefined) return null;
	return { kind: 'html', text: decodeEntities(match[2] ?? '').replace(WHITESPACE, ' ').trim(), ...targetOf(decodeEntities(href)) };
}

/** The `[label]: destination` lines of a note, keyed by normalized label. The first definition of a label wins. */
function definitions(masked: string): { byLabel: Map<string, string>; ranges: { start: number; end: number }[] } {
	const matches = Array.from(masked.matchAll(DEFINITION));
	const byLabel = matches.reduce((found, match) => {
		const label = normalizeLabel(match[1] ?? '');
		return found.has(label) ? found : new Map(found).set(label, match[2] ?? '');
	}, new Map<string, string>());
	return { byLabel, ranges: matches.map((match) => ({ start: match.index ?? 0, end: (match.index ?? 0) + match[0].length })) };
}

/** Every link in a note, in order. Links in properties, code and comments, and images, are left out. */
export function extractLinks(text: string): NoteLink[] {
	const start: Pass = { links: [], masked: maskIgnored(text) };
	const noEmbeds = pass(text, start, WIKILINK_EMBED, () => null);
	const wikilinks = pass(text, noEmbeds, WIKILINK, readWikilink);
	const markdown = pass(text, wikilinks, MARKDOWN_LINK, readMarkdown);
	const defs = definitions(markdown.masked);
	const withoutDefinitions: Pass = { ...markdown, masked: blankRanges(markdown.masked, defs.ranges) };
	const references = pass(text, withoutDefinitions, REFERENCE_LINK, (match) => {
		const written = match[2] ?? '';
		const label = (match[3] ?? '').trim() === '' ? written : (match[3] ?? '');
		const destination = defs.byLabel.get(normalizeLabel(label));
		if (match[1] === '!' || isEscaped(match) || destination === undefined || written.includes('![')) return null;
		return { kind: 'reference', text: unescapeMarkdown(written).trim(), ...targetOf(destination) };
	});
	const html = pass(text, references, HTML_LINK, readHtml);
	const autolinks = pass(text, html, AUTOLINK, (match) => ({ kind: 'autolink', text: match[1] ?? '', target: match[1] ?? '', remote: true }));
	const noTags = pass(text, autolinks, HTML_TAG, () => null);
	const bareMatches = Array.from(noTags.masked.matchAll(BARE_URL)).map((match) => ({ index: match.index ?? 0, url: trimBareUrl(match[0]) }));
	const bare = bareMatches.map(
		({ index, url }): NoteLink => ({ kind: 'bare', text: url, target: url, remote: true, ...located(text, index, text.slice(index, index + url.length)) }),
	);
	return [...noTags.links, ...bare].sort((a, b) => a.start - b.start);
}

/** Link text cleaned so it can't break the link it goes into: one line, no characters that end the link. */
export function sanitizeText(kind: LinkKind, text: string): string {
	const oneLine = text.replace(WHITESPACE, ' ').trim();
	if (kind === 'wikilink') return oneLine.replace(WIKILINK_UNSAFE, ' ').replace(WHITESPACE, ' ').trim();
	if (kind === 'html') return oneLine.replace(HTML_SPECIAL, (char) => TEXT_ENTITY[char] ?? char);
	return oneLine.replace(ANY_PIPE, '-').replace(MARKDOWN_UNSAFE, (bracket) => `\\${bracket}`);
}

/** Where the written text of a markdown or reference link ends: the "]" that closes the opening "[". */
function closingBracket(raw: string): number {
	const chars = Array.from(raw);
	const result = chars.reduce<{ depth: number; at: number; escaped: boolean; offset: number }>(
		(state, char) => {
			const offset = state.offset + char.length;
			if (state.at !== -1) return { ...state, offset };
			if (state.escaped) return { ...state, escaped: false, offset };
			if (char === '\\') return { ...state, escaped: true, offset };
			if (char === '[') return { ...state, depth: state.depth + 1, offset };
			if (char === ']') return state.depth === 1 ? { ...state, depth: 0, at: state.offset, offset } : { ...state, depth: state.depth - 1, offset };
			return { ...state, offset };
		},
		{ depth: 0, at: -1, escaped: false, offset: 0 },
	);
	return result.at;
}

function wikilinkWithText(raw: string, text: string): string {
	const inner = raw.slice('[['.length, -']]'.length);
	const separator = inner.includes('\\|') ? '\\|' : '|';
	const target = inner.split(PIPE)[0] ?? '';
	return `[[${target}${separator}${text}]]`;
}

function referenceWithText(raw: string, text: string): string {
	const close = closingBracket(raw);
	const written = raw.slice(1, close);
	const rest = raw.slice(close + 1);
	// A collapsed "[docs][]" uses its text as the label, so the old text moves into the label to keep the link working.
	return rest === '[]' ? `[${text}][${written}]` : `[${text}]${rest}`;
}

function htmlWithText(raw: string, text: string): string {
	const open = raw.indexOf('>') + 1;
	const close = raw.toLowerCase().lastIndexOf('</a');
	return `${raw.slice(0, open)}${text}${raw.slice(close)}`;
}

const destinationFor = (url: string) => (NEEDS_ANGLE_BRACKETS.test(url) ? `<${url}>` : url);

/** The link rewritten with new text, keeping where it goes, its title and other attributes. */
export function withText(link: Pick<NoteLink, 'kind' | 'raw' | 'target'>, text: string): string {
	const clean = sanitizeText(link.kind, text);
	if (link.kind === 'wikilink') return wikilinkWithText(link.raw, clean);
	if (link.kind === 'html') return htmlWithText(link.raw, clean);
	if (link.kind === 'reference') return referenceWithText(link.raw, clean);
	if (link.kind === 'autolink' || link.kind === 'bare') return `[${clean}](${destinationFor(link.target)})`;
	return `[${clean}]${link.raw.slice(closingBracket(link.raw) + 1)}`;
}

// Separators in a list setting: matches "," and a line break, rejects ";" and " ".
// https://regex101.com/?regex=%5B%2C%5Cn%5D&testString=a%2C%20b
const LIST_SEPARATOR = /[,\n]/;

/** Split a comma- or line-separated setting into trimmed, non-empty entries. */
export function splitList(value: string): string[] {
	return value
		.split(LIST_SEPARATOR)
		.map((entry) => entry.trim())
		.filter((entry) => entry !== '');
}
