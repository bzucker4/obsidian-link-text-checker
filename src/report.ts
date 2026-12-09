import { App, Modal, Notice, TFile } from 'obsidian';
import { normalizeText, ProblemKind } from './audit';
import { sanitizeText } from './extract';
import { collectFindings, Finding, Place, saveText } from './scan';
import { suggestText } from './suggest';
import type LinkTextCheckerPlugin from './main';

const GROUPS: readonly { problem: ProblemKind; title: string; hint: string }[] = [
	{ problem: 'empty', title: 'No link text', hint: 'These links have no text, or only a symbol, so there is nothing to click and a screen reader reads out the address or nothing at all.' },
	{ problem: 'vague', title: 'Vague link text', hint: 'Text like "click here" or "read more" makes sense next to its sentence, but not in a list of links or when a screen reader jumps from link to link.' },
	{ problem: 'url', title: 'Web address as link text', hint: 'A raw address is hard to read and is read out letter by letter. Say what the page is instead.' },
	{ problem: 'ambiguous', title: 'Same text, different places', hint: 'Links in one note that say the same thing should go to the same place. Give each a name that tells them apart.' },
];

/** How many places a link is listed in before the rest are summed up. */
const MAX_PLACES_SHOWN = 3;
/** How many links each group shows before a "Show more" button, so huge vaults stay quick. */
const PAGE_SIZE = 50;

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;

/** Scans the notes and lists links that need clearer text, with a box to write it. */
export class LinkReportModal extends Modal {
	constructor(
		app: App,
		private readonly plugin: LinkTextCheckerPlugin,
		private readonly files: readonly TFile[],
		private readonly scopeLabel: string,
	) {
		super(app);
	}

	onOpen(): void {
		this.modalEl.addClass('link-text-checker-modal');
		this.setTitle(`Link text in ${this.scopeLabel}`);
		void this.run();
	}

	onClose(): void {
		this.contentEl.empty();
	}

	private async run(): Promise<void> {
		const status = this.contentEl.createDiv({ cls: 'link-text-checker-summary', text: 'Finding links…' });
		try {
			const findings = await collectFindings(this.app, this.files, this.plugin.scanOptions(), this.plugin.resolve);
			if (!this.modalEl.isConnected) return;
			const uses = findings.reduce((sum, finding) => sum + finding.places.length, 0);
			status.setText(
				findings.length === 0
					? `Every link in ${plural(this.files.length, 'note')} has clear text.`
					: `${plural(uses, 'link')} in ${plural(this.files.length, 'note')} could use clearer text.`,
			);
			GROUPS.forEach((group) => this.renderGroup(group, findings.filter((finding) => finding.problem === group.problem)));
		} catch (error) {
			console.error('Link Text Checker: the check failed', error);
			status.setText(`The check failed: ${error instanceof Error ? error.message : String(error)}`);
		}
	}

	private renderGroup(group: (typeof GROUPS)[number], findings: readonly Finding[]): void {
		if (findings.length === 0) return;
		const section = this.contentEl.createDiv({ cls: 'link-text-checker-group' });
		const uses = findings.reduce((sum, finding) => sum + finding.places.length, 0);
		section.createEl('h3', { text: `${group.title} (${uses})` });
		section.createEl('p', { cls: 'setting-item-description', text: group.hint });
		const list = section.createDiv();
		this.renderPage(list, findings, 0);
	}

	private renderPage(list: HTMLElement, findings: readonly Finding[], from: number): void {
		findings.slice(from, from + PAGE_SIZE).forEach((finding) => this.renderFinding(list, finding));
		const rest = findings.length - from - PAGE_SIZE;
		if (rest <= 0) return;
		const more = list.createEl('button', { text: `Show ${Math.min(rest, PAGE_SIZE)} more`, cls: 'link-text-checker-more' });
		more.addEventListener('click', () => {
			more.remove();
			this.renderPage(list, findings, from + PAGE_SIZE);
		});
	}

	private renderContext(parent: HTMLElement, place: Place): void {
		const quote = parent.createDiv({ cls: 'link-text-checker-context' });
		if (place.context.before !== '') quote.createSpan({ text: place.context.before });
		quote.createSpan({ cls: 'link-text-checker-link', text: place.context.shown === '' ? '(no text)' : place.context.shown });
		if (place.context.after !== '') quote.createSpan({ text: place.context.after });
	}

	private renderFinding(parent: HTMLElement, finding: Finding): void {
		const row = parent.createDiv({ cls: 'link-text-checker-row' });

		const head = row.createDiv({ cls: 'link-text-checker-row-head' });
		head.createSpan({ cls: 'link-text-checker-target', text: `Goes to ${finding.file?.path ?? finding.target}` });
		if (finding.others.length > 0) head.createSpan({ cls: 'link-text-checker-muted', text: `Same text also goes to ${finding.others.join(', ')}` });

		const first = finding.places[0];
		if (first !== undefined) this.renderContext(row, first);

		const places = row.createDiv({ cls: 'link-text-checker-places' });
		finding.places.slice(0, MAX_PLACES_SHOWN).forEach((place) => {
			const link = places.createEl('a', { text: `${place.path}, line ${place.line}`, cls: 'internal-link' });
			link.addEventListener('click', (event) => {
				event.preventDefault();
				void this.openPlace(place);
			});
		});
		const hidden = finding.places.length - MAX_PLACES_SHOWN;
		if (hidden > 0) places.createSpan({ text: `and ${plural(hidden, 'more')}` });

		const editor = row.createDiv({ cls: 'link-text-checker-editor' });
		const input = editor.createEl('input', {
			type: 'text',
			cls: 'link-text-checker-input',
			attr: { placeholder: 'Say where the link goes', 'aria-label': `New link text for the link to ${finding.target}` },
		});

		const suggestion = suggestText(finding.target, finding.remote, finding.file?.basename ?? null);
		const vague = this.plugin.scanOptions().vagueWords;
		const offer = suggestion !== null && normalizeText(suggestion) !== finding.textKey && !vague.has(normalizeText(suggestion)) ? suggestion : null;
		if (offer !== null) {
			const chip = editor.createEl('button', { text: `Use "${offer}"`, cls: 'link-text-checker-suggestion' });
			chip.addEventListener('click', () => {
				input.value = offer;
				input.dispatchEvent(new Event('input'));
				input.focus();
			});
		}

		const uses = finding.places.length;
		const actions = row.createDiv({ cls: 'link-text-checker-actions' });
		const saveButton = actions.createEl('button', { text: uses === 1 ? 'Save' : `Save in all ${uses} uses`, cls: 'mod-cta' });
		const fineButton = actions.createEl('button', { text: 'Mark as fine' });
		const note = row.createDiv({ cls: 'link-text-checker-note' });

		const update = () => {
			const clean = sanitizeText('wikilink', input.value);
			saveButton.disabled = normalizeText(clean) === '' || vague.has(normalizeText(clean));
		};
		update();
		input.addEventListener('input', update);
		input.addEventListener('keydown', (event) => {
			if (event.key === 'Enter' && !saveButton.disabled) {
				event.preventDefault();
				saveButton.click();
			}
		});
		saveButton.addEventListener('click', () => {
			saveButton.disabled = true;
			void this.save(finding, input.value, row, note);
		});
		fineButton.addEventListener('click', () => {
			fineButton.disabled = true;
			void this.markFine(finding, row, note);
		});
	}

	private finish(row: HTMLElement, note: HTMLElement, message: string): void {
		row.addClass('link-text-checker-done');
		row.querySelectorAll('.link-text-checker-editor, .link-text-checker-actions').forEach((el) => el.remove());
		note.setText(message);
	}

	private async save(finding: Finding, text: string, row: HTMLElement, note: HTMLElement): Promise<void> {
		try {
			const paths = finding.places.map((place) => place.path);
			const result = await saveText(this.app, paths, finding, text, this.plugin.scanOptions(), this.plugin.resolve);
			const skipped = finding.places.length - result.links;
			const skippedNote = skipped > 0 ? ` ${plural(skipped, 'link')} had changed since the check and ${skipped === 1 ? 'was' : 'were'} left alone.` : '';
			this.finish(row, note, `Saved in ${plural(result.links, 'place')} in ${plural(result.files, 'note')}.${skippedNote}`);
			this.plugin.refreshStatusBar();
		} catch (error) {
			console.error('Link Text Checker: could not save the link text', error);
			note.setText(`Could not save the link text: ${error instanceof Error ? error.message : String(error)}`);
		}
	}

	private async markFine(finding: Finding, row: HTMLElement, note: HTMLElement): Promise<void> {
		await this.plugin.markFine(finding.id);
		this.finish(row, note, 'Marked as fine. It will not be listed again. You can undo this in settings.');
	}

	private async openPlace(place: Place): Promise<void> {
		const file = this.app.vault.getFileByPath(place.path);
		if (file === null) {
			new Notice(`${place.path} no longer exists.`);
			return;
		}
		this.close();
		await this.app.workspace.getLeaf(false).openFile(file, { eState: { line: place.line - 1 } });
	}
}
