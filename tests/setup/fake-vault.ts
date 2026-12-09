import type { App, TFile as ObsidianFile } from 'obsidian';
import type { Resolver } from '../../src/scan';
import { TFile } from './obsidian-stub';

/** A tiny in-memory vault with just the parts of the API the checker uses. */
export function fakeVault(initial: Record<string, string>) {
	const contents: Record<string, string> = { ...initial };
	const files = new Map(Object.keys(contents).map((path) => [path, new TFile(path)]));

	const app = {
		vault: {
			getMarkdownFiles: () => Array.from(files.values()).filter((file) => file.extension === 'md'),
			getFileByPath: (path: string) => files.get(path) ?? null,
			cachedRead: async (file: TFile) => contents[file.path] ?? '',
			process: async (file: TFile, change: (text: string) => string) => {
				const next = change(contents[file.path] ?? '');
				contents[file.path] = next;
				return next;
			},
		},
	};

	/** Resolves a note link by name anywhere in the vault, like Obsidian's shortest-path links. */
	const resolve: Resolver = (link, sourcePath) => {
		if (link.remote) return { key: link.target, file: null };
		const [path = '', subpath] = link.target.split('#', 2);
		const heading = subpath === undefined ? '' : `#${subpath.toLowerCase()}`;
		if (path === '') return { key: `${sourcePath}${heading}`, file: null };
		const name = (path.split('/').pop() ?? path).replace(/\.md$/, '');
		const file = Array.from(files.values()).find((candidate) => candidate.basename === name) ?? null;
		return file === null ? { key: `${path.toLowerCase()}${heading}`, file: null } : { key: `${file.path}${heading}`, file: file as unknown as ObsidianFile };
	};

	return { app: app as unknown as App, contents, resolve, notes: Array.from(files.values()).filter((file) => file.extension === 'md') as unknown as ObsidianFile[] };
}
