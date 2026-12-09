import { test } from 'node:test';
import assert from 'node:assert/strict';
import { suggestText } from '../src/suggest';

test('suggests words from a web address, or the site name', () => {
	assert.equal(suggestText('https://help.obsidian.md/getting-started.html', true, null), 'Getting started');
	assert.equal(suggestText('https://www.example.com/', true, null), 'example.com');
	assert.equal(suggestText('https://a.com/p/9f8e7d6c5b4a', true, null), 'a.com');
	assert.equal(suggestText('mailto:me@a.com', true, null), 'Email me@a.com');
	assert.equal(suggestText('not a url', true, null), null);
});

test('suggests the heading or the note name for vault links', () => {
	assert.equal(suggestText('Project plan#Next steps', false, 'Project plan'), 'Next steps');
	assert.equal(suggestText('Project plan#^abc123', false, 'Project plan'), 'Project plan');
	assert.equal(suggestText('folder/Meeting notes.md', false, null), 'Meeting notes');
});
