# Link Text Checker

Link text is the part of a link you read and click. "Click here", "read more" and a raw `https://...` address all make sense next to their sentence, but not when someone skims a page, when a screen reader lists the links on it, or when your notes end up on Obsidian Publish, a digital garden or a blog. Good link text says where the link goes.

This plugin finds the links in your notes whose text says nothing about where they go, and lets you write better text once and save it into every place that link is used.

## Features

- **Finds every kind of link:** `[text](url)`, reference links like `[text][label]` and `[text][]`, `[[Note|text]]`, `<https://...>`, web addresses typed straight into a note, and HTML `<a href>` links. Links in properties, code blocks, inline code, `%% comments %%` and `<!-- HTML comments -->` are left out, and so are images, which are a job for alt text.
- **Sorts the problems:**
  - No link text, or only a symbol like 🔗 or →.
  - Vague link text, like "here", "click here", "read more" or "this page". The list is yours to edit, and case, punctuation and bold or italic markup are ignored, so `**Read more…**` counts.
  - A web address as link text, typed bare or inside a link.
  - The same text going to different places in one note, like two links that both say "Docs".
- **Shows each link in its sentence**, so you can tell what it is for without opening the note.
- **One link, one fix:** "here" pointing to the same page from five notes is listed once. Write new text, press Enter or **Save in all 5 uses**, and it is written into each of them.
- **Suggestions without going online:** for a link to a note it offers the heading or note name, and for a web page the words in its address, like "Getting started" for `.../getting-started.html`, or the site's name.
- **Keeps your links working:** the address, titles and other HTML attributes stay, wikilinks in tables keep their `\|` escapes, and a bare address becomes `[your text](address)`. A collapsed reference link `[here][]` becomes `[your text][here]` so it still finds its definition. Characters that would break a link, such as `[`, `]` or `|`, are cleaned out or escaped.
- **Safe saving:** each note is read again just before saving. A link you fixed by hand since the check is left alone, and the report tells you so.
- **Mark as fine:** keep a link as it is and it is not listed again.
- **Status bar count:** shows how many links in the current note need clearer text. Click it to open the report for that note. You can turn it off.

## Usage

- **Link Text Checker: Check link text in all notes**, from the command palette or the ribbon icon.
- **Link Text Checker: Check link text in the current note**, or click the count in the status bar.

For each link you can open the notes that use it, type new text and save it, use the suggestion, or mark it as fine.

### Writing good link text

Say what the reader gets: "the setup guide", "March sales report", "Ada's email about the launch". It should still make sense read on its own, out of its sentence.

## Settings

- **Flag vague link text:** on by default.
- **Vague words and phrases:** the list of phrases to flag. Add words in your own language, or reset it to the default list.
- **Flag web addresses as link text:** on by default.
- **Flag the same text going to different places:** on by default.
- **Check links to notes:** on by default. Turn it off to check only links to the web.
- **Folders to skip:** such as your templates folder.
- **Show count in the status bar:** on by default. Desktop only.
- **Links marked as fine:** see how many you have marked, and forget them.

## Privacy and network use

This plugin makes no network requests. It never opens the links it checks, and suggestions come only from the link's own address or the note it points to. There is no telemetry. Notes are changed only when you click **Save**.

## Installation

### Manual

Copy `main.js`, `manifest.json` and `styles.css` into `<your vault>/.obsidian/plugins/link-text-checker/`, then enable the plugin in Settings → Community plugins.

### Development

```bash
npm install
npm test        # unit tests for finding links, judging their text, suggestions, grouping and saving
npm run lint    # ESLint with eslint-plugin-obsidianmd
npm run build   # type-check and build main.js
```

## Releases

Publishing a GitHub release tagged with the version in `manifest.json` (for example `1.0.0`) runs the Release workflow. It lints, tests and builds the plugin, attests build provenance for `main.js`, and attaches `main.js`, `manifest.json` and `styles.css` to the release. A draft release gets no files until it is published.

## Support

If this plugin saves you time, you can [sponsor me on GitHub](https://github.com/sponsors/bzucker4). Obsidian also shows a support link to the same page on the plugin's listing.

## License

0BSD
