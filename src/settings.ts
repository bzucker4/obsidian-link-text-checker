import { App, PluginSettingTab, Setting } from 'obsidian';
import { DEFAULT_VAGUE_WORDS, normalizeText } from './audit';
import { splitList } from './extract';
import type LinkTextCheckerPlugin from './main';

export interface LinkTextCheckerSettings {
	/** Flag link text from the vague words list. */
	flagVague: boolean;
	/** Comma- or line-separated vague words and phrases. */
	vagueWords: string;
	/** Flag web addresses shown as link text. */
	flagUrls: boolean;
	/** Flag links in one note that share their text but go to different places. */
	flagAmbiguous: boolean;
	/** Check links to notes in the vault too. */
	includeInternal: boolean;
	/** Show how many links in the current note need clearer text, in the status bar. */
	showStatusBar: boolean;
	/** Comma- or line-separated folders whose notes are not scanned. */
	excludedFolders: string;
	/** Findings the user marked as fine, by id. */
	ignored: string[];
}

export const DEFAULT_VAGUE_WORDS_TEXT = DEFAULT_VAGUE_WORDS.join(', ');

export const DEFAULT_SETTINGS: LinkTextCheckerSettings = {
	flagVague: true,
	vagueWords: DEFAULT_VAGUE_WORDS_TEXT,
	flagUrls: true,
	flagAmbiguous: true,
	includeInternal: true,
	showStatusBar: true,
	excludedFolders: '',
	ignored: [],
};

// Slashes at the start or end of a folder path: matches both "/" in "/Templates/", rejects the "/" in "a/b".
// https://regex101.com/?regex=%5E%5C%2F%2B%7C%5C%2F%2B%24&flags=g&testString=%2FTemplates%2F
const EDGE_SLASHES = /^\/+|\/+$/g;

/** The vague words setting as a set of normalized phrases. */
export const vagueWordSet = (settings: LinkTextCheckerSettings) => new Set(splitList(settings.vagueWords).map(normalizeText).filter((word) => word !== ''));

/** Folders to skip, lowercase, without leading or trailing slashes. */
export const excludedFolders = (settings: LinkTextCheckerSettings) =>
	splitList(settings.excludedFolders).map((folder) => folder.toLowerCase().replace(EDGE_SLASHES, ''));

/** Whether a note's path is inside one of the folders. Folder names compare without case. */
export function isInFolders(path: string, folders: readonly string[]): boolean {
	const lower = path.toLowerCase();
	return folders.some((folder) => folder !== '' && lower.startsWith(`${folder}/`));
}

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;

export class LinkTextCheckerSettingTab extends PluginSettingTab {
	constructor(
		app: App,
		private readonly plugin: LinkTextCheckerPlugin,
	) {
		super(app, plugin);
	}

	display(): void {
		const { containerEl } = this;
		containerEl.empty();
		const settings = this.plugin.settings;
		const save = async () => {
			await this.plugin.saveSettings();
			this.plugin.refreshStatusBar();
		};

		new Setting(containerEl).setName('What to flag').setHeading();

		new Setting(containerEl)
			.setName('Flag vague link text')
			.setDesc('List links whose text is a phrase from the list below, like "click here" or "read more". Links with no text are always listed.')
			.addToggle((toggle) =>
				toggle.setValue(settings.flagVague).onChange(async (value) => {
					settings.flagVague = value;
					await save();
				}),
			);

		new Setting(containerEl)
			.setName('Vague words and phrases')
			.setDesc('Comma-separated or one per line. Case, punctuation and formatting are ignored, so "Read more…" matches "read more". Add words in your own language here.')
			.addTextArea((text) => {
				text.inputEl.rows = 5;
				text.setValue(settings.vagueWords).onChange(async (value) => {
					settings.vagueWords = value;
					await save();
				});
			})
			.addExtraButton((button) =>
				button
					.setIcon('rotate-ccw')
					.setTooltip('Reset to the default list')
					.onClick(async () => {
						settings.vagueWords = DEFAULT_VAGUE_WORDS_TEXT;
						await save();
						this.display();
					}),
			);

		new Setting(containerEl)
			.setName('Flag web addresses as link text')
			.setDesc('List web addresses typed straight into a note, and links whose text is a web address. A screen reader reads them out letter by letter.')
			.addToggle((toggle) =>
				toggle.setValue(settings.flagUrls).onChange(async (value) => {
					settings.flagUrls = value;
					await save();
				}),
			);

		new Setting(containerEl)
			.setName('Flag the same text going to different places')
			.setDesc('List links in one note that share their text, like two links that both say "Docs", but go to different places.')
			.addToggle((toggle) =>
				toggle.setValue(settings.flagAmbiguous).onChange(async (value) => {
					settings.flagAmbiguous = value;
					await save();
				}),
			);

		new Setting(containerEl)
			.setName('Check links to notes')
			.setDesc('Check links to notes in your vault, like [[Project plan|here]], as well as links to the web.')
			.addToggle((toggle) =>
				toggle.setValue(settings.includeInternal).onChange(async (value) => {
					settings.includeInternal = value;
					await save();
				}),
			);

		new Setting(containerEl)
			.setName('Folders to skip')
			.setDesc('Comma-separated or one per line, such as "Templates". Notes in these folders and their subfolders are not checked.')
			.addTextArea((text) =>
				text.setValue(settings.excludedFolders).onChange(async (value) => {
					settings.excludedFolders = value;
					await save();
				}),
			);

		new Setting(containerEl).setName('Display').setHeading();

		new Setting(containerEl)
			.setName('Show count in the status bar')
			.setDesc('Show how many links in the current note need clearer text. Click it to open the report for that note. Desktop only.')
			.addToggle((toggle) =>
				toggle.setValue(settings.showStatusBar).onChange(async (value) => {
					settings.showStatusBar = value;
					await save();
				}),
			);

		new Setting(containerEl).setName('Marked as fine').setHeading();

		new Setting(containerEl)
			.setName('Links marked as fine')
			.setDesc(
				settings.ignored.length === 0
					? 'None. Links you mark as fine in the report are not listed again.'
					: `${plural(settings.ignored.length, 'link')} marked. They are not listed in the report.`,
			)
			.addButton((button) =>
				button
					.setButtonText('Forget all')
					.setDisabled(settings.ignored.length === 0)
					.onClick(async () => {
						settings.ignored = [];
						await save();
						this.display();
					}),
			);
	}
}
