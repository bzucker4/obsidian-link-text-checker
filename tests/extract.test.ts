import { test } from 'node:test';
import assert from 'node:assert/strict';
import { extractLinks, sanitizeText, splitList, trimBareUrl, withText } from '../src/extract';

const found = (text: string) => extractLinks(text).map((link) => `${link.line}:${link.kind}:${link.text ?? '<name>'}:${link.target}:${link.remote ? 'web' : 'vault'}`);

test('finds markdown, reference, wikilink, HTML, autolink and bare links', () => {
	const note = [
		'See [here](https://a.com/docs) and [the plan](<Project plan.md#Next steps> "Title") and [x](a_(1).md).',
		'Read [the docs][docs], [Docs][] and [[Project plan|this]] or [[Project plan]].',
		'<a href="https://b.com?x=1&amp;y=2">click &amp; go</a> <https://c.com/x> and https://d.com/page).',
		'',
		'[docs]: https://a.com/docs "The docs"',
	].join('\n');
	assert.deepEqual(found(note), [
		'1:markdown:here:https://a.com/docs:web',
		'1:markdown:the plan:Project plan.md#Next steps:vault',
		'1:markdown:x:a_(1).md:vault',
		'2:reference:the docs:https://a.com/docs:web',
		'2:reference:Docs:https://a.com/docs:web',
		'2:wikilink:this:Project plan:vault',
		'2:wikilink:<name>:Project plan:vault',
		'3:html:click & go:https://b.com?x=1&y=2:web',
		'3:autolink:https://c.com/x:https://c.com/x:web',
		'3:bare:https://d.com/page:https://d.com/page:web',
	]);
});

test('leaves out images, embeds, linked images, properties, code and comments', () => {
	const note = [
		'---',
		'source: https://props.com',
		'---',
		'![here](a.png) ![[Note]] [![logo](logo.png)](https://site.com) \\[here](x.md)',
		'```',
		'[here](https://code.com)',
		'```',
		'`[here](https://inline.com)` %% [here](https://comment.com) %% <!-- https://html-comment.com -->',
		'<iframe src="https://frame.com"></iframe> [ok](https://ok.com)',
	].join('\n');
	assert.deepEqual(found(note), ['9:markdown:ok:https://ok.com:web']);
});

test('reads mail links and empty text, and only counts references that are defined', () => {
	const note = '[](https://a.com) [ ](https://b.com) [mail me](mailto:me@a.com) [no def][missing] [x][Docs]\n\n[DOCS]: <https://docs.com>';
	assert.deepEqual(found(note), [
		'1:markdown::https://a.com:web',
		'1:markdown::https://b.com:web',
		'1:markdown:mail me:mailto:me@a.com:web',
		'1:reference:x:https://docs.com:web',
	]);
});

test('trims sentence punctuation from bare addresses but keeps parentheses that belong to them', () => {
	assert.equal(trimBareUrl('https://a.com/x.'), 'https://a.com/x');
	assert.equal(trimBareUrl('https://a.com/x),'), 'https://a.com/x');
	assert.equal(trimBareUrl('https://en.wikipedia.org/wiki/Link_(web))'), 'https://en.wikipedia.org/wiki/Link_(web)');
});

test('rewrites link text and keeps where each link goes', () => {
	const one = (raw: string, text: string) => {
		const link = extractLinks(raw)[0];
		assert.ok(link, raw);
		return withText(link, text);
	};
	assert.equal(one('[here](https://a.com "T")', 'Setup guide'), '[Setup guide](https://a.com "T")');
	assert.equal(one('[**here**](a.md)', 'The [beta] plan'), '[The \\[beta\\] plan](a.md)');
	assert.equal(one('[[Plan|here]]', 'Project plan'), '[[Plan|Project plan]]');
	assert.equal(one('| [[Plan\\|here]] |', 'Project plan'), '[[Plan\\|Project plan]]');
	assert.equal(one('[here][docs]\n[docs]: https://a.com', 'The docs'), '[The docs][docs]');
	assert.equal(one('[Here][]\n[here]: https://a.com', 'The docs'), '[The docs][Here]');
	assert.equal(one('<a class="x" href="https://a.com">here</a>', 'Tom & Jerry'), '<a class="x" href="https://a.com">Tom &amp; Jerry</a>');
	assert.equal(one('<https://a.com/x>', 'Example'), '[Example](https://a.com/x)');
	assert.equal(one('see https://en.wikipedia.org/wiki/Link_(web)', 'Links on Wikipedia'), '[Links on Wikipedia](<https://en.wikipedia.org/wiki/Link_(web)>)');
});

test('cleans link text so it cannot break the link', () => {
	assert.equal(sanitizeText('wikilink', ' The [beta]\n|plan '), 'The beta plan');
	assert.equal(sanitizeText('markdown', 'A [b] | c'), 'A \\[b\\] - c');
	assert.equal(sanitizeText('html', 'Tom & <Jerry>'), 'Tom &amp; &lt;Jerry&gt;');
});

test('splits list settings', () => {
	assert.deepEqual(splitList('click here,\n read more , '), ['click here', 'read more']);
});
