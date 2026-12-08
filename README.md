# GazSafe PC
Web app for completing gas safety certificates, on a phone or computer. Beta test version with optional sync between a user's own devices (`server/` holds the Cloudflare Worker; its secrets are never stored here).

Address: https://danlewis1967.github.io/gazsafe-pc/

This repository holds only the app and blank forms. **Never** add customer data, certificates, backup files or passwords.

To release a new version, change the number in `version.js`.

## Files
- `js/` the app. `rules.js` holds every warning limit; `sync.js` and `beta.js` the sync and sign-up.
- `forms/` the blank forms and where each box sits. Raise `FORM_REV` in `js/core.js` if a blank form changes.
- `files.json` everything saved for offline use. Add new files here.
- `server/` the sync service (deployed separately, not by GitHub Pages).
