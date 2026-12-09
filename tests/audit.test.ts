import { test } from 'node:test';
import assert from 'node:assert/strict';
import { AuditOptions, auditNote, DEFAULT_VAGUE_WORDS, normalizeText, problemOf } from '../src/audit';
import { extractLinks } from '../src/extract';

const options: AuditOptions = {
	flagVague: true,
	vagueWords: new Set(DEFAULT_VAGUE_WORDS.map(normalizeText)),
	flagUrls: true,
	flagAmbiguous: true,
	includeInternal: true,
};

const problems = (text: string, opts: AuditOptions = options) =>
	auditNote(extractLinks(text), opts, (link) => link.target.toLowerCase()).map(({ link, problem }) => `${link.text ?? '<name>'}:${problem}`);

test('compares link text loosely', () => {
	assert.equal(normalizeText('**Read more…** →'), 'read more');
	assert.equal(normalizeText('Click   HERE!'), 'click here');
});

test('flags empty, vague and address link text', () => {
	const note = '[](https://a.com) [🔗](https://b.com) [**Click here**](https://c.com) [Read more…](https://d.com) [https://e.com](https://e.com) https://f.com [The setup guide](https://g.com) [[Plan|here]] [[Plan]]';
	assert.deepEqual(problems(note), [
		':empty',
		'🔗:empty',
		'**Click here**:vague',
		'Read more…:vague',
		'https://e.com:url',
		'https://f.com:url',
		'here:vague',
	]);
});

test('settings turn checks off', () => {
	const note = '[here](https://a.com) https://b.com [here](note.md)';
	// With the vague check off, two "here" links to different places still read the same.
	assert.deepEqual(problems(note, { ...options, flagVague: false, flagUrls: false }), ['here:ambiguous', 'here:ambiguous']);
	assert.deepEqual(problems(note, { ...options, flagVague: false, flagUrls: false, flagAmbiguous: false }), []);
	assert.deepEqual(problems(note, { ...options, includeInternal: false }), ['here:vague', 'https://b.com:url']);
});

test('flags the same text going to different places in one note', () => {
	const note = '[Docs](https://a.com) [docs](https://b.com) [Docs](https://a.com) [Pricing](https://p.com) [Pricing](https://p.com)';
	const audited = auditNote(extractLinks(note), options, (link) => link.target);
	assert.deepEqual(
		audited.map(({ link, problem, others }) => `${link.text}:${problem}:${others.join(' ')}`),
		['Docs:ambiguous:https://b.com', 'docs:ambiguous:https://a.com', 'Docs:ambiguous:https://b.com'],
	);
	assert.deepEqual(problems(note, { ...options, flagAmbiguous: false }), []);
});

test('a wikilink without its own text is fine', () => {
	assert.equal(problemOf({ kind: 'wikilink', text: null, remote: false }, options), null);
});
