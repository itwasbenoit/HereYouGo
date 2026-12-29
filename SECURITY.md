# Security Policy

HereYouGo's promise is that your files never leave your device. A bug that breaks that promise is the most serious kind we can have, and we treat it that way.

## What counts as a vulnerability

- Anything that makes the site send a user's file, or data derived from it, to any server.
- Any third-party request, tracker or script on a page (the CSP is `connect-src 'self'`; if you can get around it, tell us).
- XSS or other script injection, for example through a crafted file name, EXIF field, PDF, archive entry or media tag.
- Malicious files that crash, hang or exhaust memory in a way that could be abused (decompression bombs, path tricks in archives).
- Tampering with the AI models or other downloaded assets (they are pinned by SHA-256; a bypass is a vulnerability).

Out of scope: a slow conversion on a huge file, features a browser does not support, and issues that need a modified or already-compromised browser.

## Reporting

Please **do not open a public issue** for a vulnerability.

Use GitHub's private reporting: **Security > Report a vulnerability** on <https://github.com/itwasbenoit/HereYouGo/security/advisories/new>.

Include the page URL, the browser and version, and a file or steps that reproduce it. A minimal sample file helps a lot.

## What to expect

This is a one-person project, so these are goals, not contracts:

- A first reply within **7 days**.
- A fix or a clear plan within **30 days** for confirmed issues, faster for anything touching privacy.
- Credit in the release notes if you want it.

## Supported versions

Only the live site (the latest `main`) is supported. There are no old versions to patch.
