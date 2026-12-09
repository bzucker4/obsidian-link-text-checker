/** Finding links that need clearer text across notes, and saving new text into them. */
import type { App, TFile } from 'obsidian';
import { Audited, AuditOptions, auditNote, ProblemKind, textKey } from './audit';
import { extractLinks, NoteLink, withText } from './extract';

/** The line around a link, cut short, so the report can show the link in its sentence. */
export interface Context {
	before: string;
	shown: string;
	after: string;
}

export interface Place {
	path: string;
	/** 1-based line number. */
	line: number;
	context: Context;
}

/** Where a link goes: one key per place, so links to the same place group together. */
export interface ResolvedTarget {
	/** The vault path of a note (with any #heading), or the address of a web link. */
	key: string;
	/** The note linked to, when it is in the vault. */
	file: TFile | null;
}

export type Resolver = (link: Pick<NoteLink, 'target' | 'remote'>, sourcePath: string) => ResolvedTarget;

export interface Finding {
	/** Identifies the finding, for marking it as fine. */
	id: string;
	problem: ProblemKind;
	key: string;
	/** Where the link goes as first written, for display. */
	target: string;
	remote: boolean;
	file: TFile | null;
	/** The link text as first written, for display. */
	text: string | null;
	/** The text the link is compared by. */
	textKey: string;
	/** For ambiguous links, the other places that links with the same text go to. */
	others: string[];
	places: Place[];
}

export interface ScanOptions extends AuditOptions {
	/** Findings the user marked as fine, by id. */
	ignored: ReadonlySet<string>;
}

/** How much of the line to show on each side of a link. */
const CONTEXT_CHARS = 60;
/** How much of a long link text or address to show. */
const SHOWN_CHARS = 80;

const ellipsis = '…';

function shorten(text: string, max: number): string {
	return text.length <= max ? text : `${text.slice(0, max - 1)}${ellipsis}`;
}

/** The text before and after a link on its line, cut to a readable length. */
export function contextOf(text: string, link: Pick<NoteLink, 'start' | 'end' | 'text' | 'target'>): Context {
	const lineStart = text.lastIndexOf('\n', link.start - 1) + 1;
	const nextBreak = text.indexOf('\n', link.end);
	const lineEnd = nextBreak === -1 ? text.length : nextBreak;
	const beforeAll = text.slice(lineStart, link.start).trimStart();
	const afterAll = text.slice(link.end, lineEnd).trimEnd();
	const before = beforeAll.length > CONTEXT_CHARS ? `${ellipsis}${beforeAll.slice(-CONTEXT_CHARS)}` : beforeAll;
	const after = afterAll.length > CONTEXT_CHARS ? `${afterAll.slice(0, CONTEXT_CHARS)}${ellipsis}` : afterAll;
	return { before, shown: shorten(link.text ?? link.target, SHOWN_CHARS), after };
}

/**
 * The id of a finding: the problem, where the link goes and its text. Ambiguous links depend on the other links in
 * their note, so their id also names the note.
 */
export const findingId = (problem: ProblemKind, key: string, text: string, path: string) =>
	[problem, key, text, problem === 'ambiguous' ? path : ''].join('\u0000');

export interface Flagged extends Audited {
	target: ResolvedTarget;
	id: string;
}

/** The links in one note's text that need clearer text, without the ones marked as fine. */
export function flaggedLinks(text: string, sourcePath: string, options: ScanOptions, resolve: Resolver): Flagged[] {
	const links = extractLinks(text);
	const targets = new Map(links.map((link) => [link, resolve(link, sourcePath)]));
	const targetOf = (link: NoteLink) => targets.get(link) ?? resolve(link, sourcePath);
	return auditNote(links, options, (link) => targetOf(link).key).flatMap((audited) => {
		const id = findingId(audited.problem, audited.key, textKey(audited.link), sourcePath);
		return options.ignored.has(id) ? [] : [{ ...audited, target: targetOf(audited.link), id }];
	});
}

/** Every link in the files that needs clearer text, one finding per problem, place and text, with each place it is used. */
export async function collectFindings(app: App, files: readonly TFile[], options: ScanOptions, resolve: Resolver): Promise<Finding[]> {
	const perFile = await Promise.all(
		files.map(async (file) => {
			const text = await app.vault.cachedRead(file);
			return flaggedLinks(text, file.path, options, resolve).map((flagged) => ({
				flagged,
				place: { path: file.path, line: flagged.link.line, context: contextOf(text, flagged.link) },
			}));
		}),
	);
	const byId = perFile.flat().reduce((found, { flagged, place }) => {
		const known = found.get(flagged.id);
		const finding: Finding = known
			? { ...known, places: [...known.places, place] }
			: {
					id: flagged.id,
					problem: flagged.problem,
					key: flagged.key,
					target: flagged.link.target,
					remote: flagged.link.remote,
					file: flagged.target.file,
					text: flagged.link.text,
					textKey: textKey(flagged.link),
					others: flagged.others,
					places: [place],
				};
		return new Map(found).set(flagged.id, finding);
	}, new Map<string, Finding>());
	return Array.from(byId.values()).sort((a, b) => b.places.length - a.places.length || a.target.localeCompare(b.target));
}

export interface SaveResult {
	/** Notes that were changed. */
	files: number;
	/** Links that got the new text. */
	links: number;
}

/**
 * Give new text to every link of the finding in the given notes that still has the same problem, place and text.
 * Each note is read again first, so links that were fixed or moved since the check are handled correctly.
 * Rewrites from the end of the note so earlier offsets stay valid.
 */
export async function saveText(app: App, paths: readonly string[], finding: Pick<Finding, 'id'>, newText: string, options: ScanOptions, resolve: Resolver): Promise<SaveResult> {
	const uniquePaths = Array.from(new Set(paths));
	const everything: ScanOptions = { ...options, ignored: new Set() };
	const counts = await Promise.all(
		uniquePaths.map(async (path) => {
			const file = app.vault.getFileByPath(path);
			if (file === null) return 0;
			const changed = { count: 0 };
			await app.vault.process(file, (text) => {
				const hits = flaggedLinks(text, path, everything, resolve).filter((flagged) => flagged.id === finding.id);
				changed.count = hits.length;
				return hits.reduceRight((current, { link }) => current.slice(0, link.start) + withText(link, newText) + current.slice(link.end), text);
			});
			return changed.count;
		}),
	);
	return { files: counts.filter((n) => n > 0).length, links: counts.reduce((sum, n) => sum + n, 0) };
}
