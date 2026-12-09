# Link Text Checker: release notes and Obsidian submission

## Release notes for 1.0.0 (paste into the release's description)

First release.

- Finds links whose text says nothing about where they go: no text, vague text like "click here" or "read more", web addresses used as link text, and the same text going to different places in one note.
- Covers `[text](url)`, reference links, `[[Note|text]]`, `<https://...>`, bare web addresses and HTML `<a>` links. Links in properties, code and comments, and images, are left out.
- Shows each link in its sentence and lists each one once, however many notes use it. Write new text, press Enter, and it is saved into every use.
- Offers suggestions with no network use: the heading or note name for vault links, the words in the address for web links.
- Keeps addresses, titles, HTML attributes and table escapes as they were. Bare addresses become named links.
- Vague words list you can edit, "Mark as fine" for links you want to keep, and a count in the status bar for the current note.
- No network use at all.

Requires Obsidian 1.5.7 or later. Works on desktop and mobile.

## Obsidian community submission (community.obsidian.md)

- Repository: bzucker4/obsidian-link-text-checker
- Plugin ID: link-text-checker (not in the community list as of Dec 9, 11,427 plugins)
- Name: Link Text Checker
- Author: Brian Zucker
- Funding URL: https://github.com/sponsors/bzucker4 (set in manifest.json; GitHub also reads .github/FUNDING.yml for the repo's Sponsor button)
- Description (from manifest.json, 136 characters, ends with a period):
  Find links whose text says nothing about where they go, like "click here", empty links and raw web addresses, and rewrite them in place.
- Release 1.0.0 needs main.js, manifest.json and styles.css attached (the Release workflow does this when the release is published).
- README says there is no network use.
