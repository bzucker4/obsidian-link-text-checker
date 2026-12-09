/** Offering better link text without going online: a note's name, a heading, or the words in a web address. */

// A file extension at the end of a web page's name: matches ".html" and ".php", rejects ".com/x".
// https://regex101.com/?regex=%5C.(%3F%3Ahtml%3F%7Cphp%7Caspx%3F%7Cjsp%7Cmd)%24&flags=i&testString=getting-started.html
const PAGE_EXTENSION = /\.(?:html?|php|aspx?|jsp|md)$/i;
// Characters a web address uses between words: matches "-", "_" and "+", rejects "a".
// https://regex101.com/?regex=%5B-_%2B%5D%2B&flags=g&testString=getting-started_guide%2Bv2
const WORD_SEPARATORS = /[-_+]+/g;
// Runs of whitespace: matches "  ", rejects "a".
// https://regex101.com/?regex=%5Cs%2B&flags=g&testString=a%20%20b
const WHITESPACE = /\s+/g;
// Three letters in a row, so the words are words and not an id: matches "start", rejects "a1b2c3" and "12345".
// https://regex101.com/?regex=%5Cp%7BL%7D%7B3%7D&flags=u&testString=a1b2c3%20getting-started
const HAS_WORD = /\p{L}{3}/u;
// A path segment that is an id or a hash, not words: matches "9f8e7d6c5b4a" and "a1b2c3d4e5", rejects "getting-started".
// https://regex101.com/?regex=%5E(%3F%3D%5B%5E-_%5D*%5Cd)%5Ba-z0-9%5D%7B8%2C%7D%24&flags=i&testString=9f8e7d6c5b4a
const LOOKS_LIKE_ID = /^(?=[^-_]*\d)[a-z0-9]{8,}$/i;

// The "www." at the start of a host name: matches "www." in "www.a.com", rejects "wwwa.com".
// https://regex101.com/?regex=%5Ewww%5C.&flags=i&testString=www.a.com
const WWW = /^www\./i;

/** Longest suggestion offered. A longer one reads as a sentence, not link text. */
const MAX_SUGGESTION_LENGTH = 60;

const sentenceCase = (text: string) => (text === '' ? text : text.charAt(0).toUpperCase() + text.slice(1));

function safeDecodeComponent(part: string): string {
	try {
		return decodeURIComponent(part);
	} catch {
		return part;
	}
}

function fromUrl(target: string): string | null {
	const parsed = (() => {
		try {
			return new URL(target);
		} catch {
			return null;
		}
	})();
	if (parsed === null) return null;
	if (parsed.protocol === 'mailto:') return parsed.pathname === '' ? null : `Email ${parsed.pathname}`;
	const host = parsed.hostname.replace(WWW, '');
	const segments = parsed.pathname.split('/').filter((segment) => segment !== '');
	const last = segments.length === 0 ? '' : safeDecodeComponent(segments[segments.length - 1] ?? '');
	const words = last.replace(PAGE_EXTENSION, '').replace(WORD_SEPARATORS, ' ').replace(WHITESPACE, ' ').trim();
	const usable = words !== '' && HAS_WORD.test(words) && !LOOKS_LIKE_ID.test(last) && words.length <= MAX_SUGGESTION_LENGTH;
	if (usable) return sentenceCase(words);
	return host === '' ? null : host;
}

function fromVaultLink(target: string, noteName: string | null): string | null {
	const [path, subpath] = target.split('#', 2);
	const heading = subpath === undefined || subpath.startsWith('^') ? '' : subpath.trim();
	if (heading !== '') return heading;
	if (noteName !== null) return noteName;
	const name = (path ?? '').split('/').pop() ?? '';
	const withoutExtension = name.replace(PAGE_EXTENSION, '').trim();
	return withoutExtension === '' ? null : withoutExtension;
}

/**
 * Link text to offer for a link, or null when there is nothing better to offer. For a note it is the heading linked
 * to, else the note's name. For a web page it is the last part of the address in words, else the site's name.
 */
export function suggestText(target: string, remote: boolean, noteName: string | null): string | null {
	return remote ? fromUrl(target) : fromVaultLink(target, noteName);
}
