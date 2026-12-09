import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_VAGUE_WORDS, normalizeText } from '../src/audit';
import { collectFindings, saveText, ScanOptions } from '../src/scan';
import { fakeVault } from './setup/fake-vault';

const options: ScanOptions = {
	flagVague: true,
	vagueWords: new Set(DEFAULT_VAGUE_WORDS.map(normalizeText)),
	flagUrls: true,
	flagAmbiguous: true,
	includeInternal: true,
	ignored: new Set(),
};

test('groups links with the same problem, place and text across notes, with their context', async () => {
	const { app, notes, resolve } = fakeVault({
		'a.md': 'Install it first, see [here](https://a.com/setup) for steps.\n[Here!](https://a.com/setup)',
		'b.md': 'Intro\nFor details go [here](https://a.com/setup).\n[[Plan|here]] https://b.com',
		'Plan.md': '',
	});
	const findings = await collectFindings(app, notes, options, resolve);
	assert.deepEqual(
		findings.map((finding) => [finding.problem, finding.key, finding.places.map((place) => `${place.path}:${place.line}`).join(' ')]),
		[
			['vague', 'https://a.com/setup', 'a.md:1 a.md:2 b.md:2'],
			['url', 'https://b.com', 'b.md:3'],
			['vague', 'Plan.md', 'b.md:3'],
		],
	);
	assert.deepEqual(findings[0]?.places[0]?.context, { before: 'Install it first, see ', shown: 'here', after: ' for steps.' });
});

test('leaves out links marked as fine', async () => {
	const { app, notes, resolve } = fakeVault({ 'a.md': '[here](https://a.com) [here](https://b.com)' });
	const [first] = await collectFindings(app, notes, options, resolve);
	assert.ok(first);
	const rest = await collectFindings(app, notes, { ...options, ignored: new Set([first.id]) }, resolve);
	assert.equal(rest.length, 1);
	assert.notEqual(rest[0]?.id, first.id);
});

test('saves new text into every flagged use and skips links fixed since the check', async () => {
	const { app, contents, notes, resolve } = fakeVault({
		'a.md': 'See [here](https://a.com/setup), [the setup](https://a.com/setup) and [Here][s].\n\n[s]: https://a.com/setup',
		'b.md': '[here](https://a.com/setup)',
	});
	const [finding] = await collectFindings(app, notes, options, resolve);
	assert.ok(finding);
	contents['b.md'] = '[Setup steps](https://a.com/setup)';
	const result = await saveText(app, finding.places.map((place) => place.path), finding, 'Setup guide', options, resolve);
	assert.deepEqual(result, { files: 1, links: 2 });
	assert.equal(contents['a.md'], 'See [Setup guide](https://a.com/setup), [the setup](https://a.com/setup) and [Setup guide][s].\n\n[s]: https://a.com/setup');
	assert.equal(contents['b.md'], '[Setup steps](https://a.com/setup)');
});

test('turns bare addresses into named links', async () => {
	const { app, contents, notes, resolve } = fakeVault({ 'a.md': 'Docs: https://a.com/docs.\n- <https://a.com/docs>' });
	const [finding] = await collectFindings(app, notes, options, resolve);
	assert.ok(finding);
	await saveText(app, ['a.md'], finding, 'The docs', options, resolve);
	assert.equal(contents['a.md'], 'Docs: [The docs](https://a.com/docs).\n- [The docs](https://a.com/docs)');
});

test('fixes one of two links that share text but go to different places', async () => {
	const { app, contents, notes, resolve } = fakeVault({ 'a.md': '[Docs](https://a.com) and [Docs](https://b.com)' });
	const findings = await collectFindings(app, notes, options, resolve);
	assert.equal(findings.length, 2);
	const toB = findings.find((finding) => finding.key === 'https://b.com');
	assert.ok(toB);
	await saveText(app, ['a.md'], toB, 'B docs', options, resolve);
	assert.equal(contents['a.md'], '[Docs](https://a.com) and [B docs](https://b.com)');
	assert.equal((await collectFindings(app, notes, options, resolve)).length, 0);
});
