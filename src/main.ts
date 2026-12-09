import { debounce, Notice, Plugin, TFile } from 'obsidian';
import { LinkReportModal } from './report';
import { flaggedLinks, Resolver, ScanOptions } from './scan';
import { DEFAULT_SETTINGS, excludedFolders, isInFolders, LinkTextCheckerSettings, LinkTextCheckerSettingTab, vagueWordSet } from './settings';

/** Wait this long after typing stops before counting the current note's links again. */
const STATUS_BAR_DELAY_MS = 500;

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;

export default class LinkTextCheckerPlugin extends Plugin {
	settings: LinkTextCheckerSettings = DEFAULT_SETTINGS;
	private statusBarEl: HTMLElement | null = null;

	/** The vault path of a note (with any #heading), or a web address, so links to one place group together. */
	readonly resolve: Resolver = (link, sourcePath) => {
		if (link.remote) return { key: link.target, file: null };
		const [path = '', subpath] = link.target.split('#', 2);
		const heading = subpath === undefined ? '' : `#${subpath.trim().toLowerCase()}`;
		if (path.trim() === '') return { key: `${sourcePath}${heading}`, file: null };
		const file = this.app.metadataCache.getFirstLinkpathDest(path.trim(), sourcePath);
		return file === null ? { key: `${path.trim().toLowerCase()}${heading}`, file: null } : { key: `${file.path}${heading}`, file };
	};

	async onload(): Promise<void> {
		await this.loadSettings();

		this.addCommand({
			id: 'check-vault',
			name: 'Check link text in all notes',
			callback: () => this.checkVault(),
		});

		this.addCommand({
			id: 'check-current-note',
			name: 'Check link text in the current note',
			checkCallback: (checking) => {
				const file = this.app.workspace.getActiveFile();
				if (file === null || file.extension !== 'md') return false;
				if (!checking) this.openReport([file], `"${file.basename}"`);
				return true;
			},
		});

		this.addRibbonIcon('link-2', 'Check link text in all notes', () => this.checkVault());
		this.addSettingTab(new LinkTextCheckerSettingTab(this.app, this));

		this.statusBarEl = this.addStatusBarItem();
		this.statusBarEl.addClass('link-text-checker-status-bar');
		this.registerDomEvent(this.statusBarEl, 'click', () => {
			const file = this.app.workspace.getActiveFile();
			if (file !== null && file.extension === 'md') this.openReport([file], `"${file.basename}"`);
		});

		const refresh = debounce(() => this.refreshStatusBar(), STATUS_BAR_DELAY_MS, true);
		this.registerEvent(this.app.workspace.on('file-open', () => this.refreshStatusBar()));
		this.registerEvent(
			this.app.metadataCache.on('changed', (file) => {
				if (file.path === this.app.workspace.getActiveFile()?.path) refresh();
			}),
		);
		this.app.workspace.onLayoutReady(() => this.refreshStatusBar());
	}

	async loadSettings(): Promise<void> {
		const saved = (await this.loadData()) as Partial<LinkTextCheckerSettings> | null;
		this.settings = { ...DEFAULT_SETTINGS, ...saved, ignored: [...(saved?.ignored ?? [])] };
	}

	async saveSettings(): Promise<void> {
		await this.saveData(this.settings);
	}

	scanOptions(): ScanOptions {
		const { flagVague, flagUrls, flagAmbiguous, includeInternal, ignored } = this.settings;
		return { flagVague, vagueWords: vagueWordSet(this.settings), flagUrls, flagAmbiguous, includeInternal, ignored: new Set(ignored) };
	}

	async markFine(id: string): Promise<void> {
		if (!this.settings.ignored.includes(id)) this.settings.ignored = [...this.settings.ignored, id];
		await this.saveSettings();
		this.refreshStatusBar();
	}

	/** Count the links in the current note that need clearer text and show it in the status bar. */
	refreshStatusBar(): void {
		void this.updateStatusBar();
	}

	private async updateStatusBar(): Promise<void> {
		const el = this.statusBarEl;
		if (el === null) return;
		const file = this.app.workspace.getActiveFile();
		const skipped = file !== null && isInFolders(file.path, excludedFolders(this.settings));
		if (!this.settings.showStatusBar || file === null || file.extension !== 'md' || skipped) {
			el.empty();
			el.hide();
			return;
		}
		const text = await this.app.vault.cachedRead(file);
		const flagged = flaggedLinks(text, file.path, this.scanOptions(), this.resolve).length;
		if (this.app.workspace.getActiveFile()?.path !== file.path) return;
		if (flagged === 0) {
			el.empty();
			el.hide();
			return;
		}
		el.setText(flagged === 1 ? '1 link needs clearer text' : `${plural(flagged, 'link')} need clearer text`);
		el.setAttr('aria-label', 'Open the link text report for this note');
		el.show();
	}

	private checkVault(): void {
		const skip = excludedFolders(this.settings);
		const files = this.app.vault.getMarkdownFiles().filter((file) => !isInFolders(file.path, skip));
		if (files.length === 0) {
			new Notice('Link Text Checker: no notes to check.');
			return;
		}
		this.openReport(files, 'all notes');
	}

	private openReport(files: readonly TFile[], label: string): void {
		new LinkReportModal(this.app, this, files, label).open();
	}
}
