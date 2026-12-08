# Netlify setup

No app passwords, role keys, or custom environment variables are required. The earlier CC_SHOTS_KEY, CC_POSSESSIONS_KEY, and CC_VIEWER_KEY variables are unused and may be removed if previously added.

1. Import the GitHub repository into Netlify. The repository-root netlify.toml sets the base directory to netlify-upload for the current repository layout. Build command: npm run build; publish directory: dist; functions directory: netlify/functions.
2. Wait for the production deploy to show Live.
3. Open https://cc-basketball.netlify.app/ on each phone. Each operator enters the same game code (default cc-demo-12/7), chooses Shot Tracker, Possessions, or Dashboard, and taps Open game.
4. Pick the matching view. Shot Tracker records and grades. Possessions controls type and reversals. Dashboard reads only.

Roles are self-selected, not authenticated identities. Anyone with access to the site can choose an editing role and access a known game code. The game code is a grouping label, not a password. The API validates records and rejects writes by the selected viewer role, but people can switch roles.

Netlify team protection is a separate hosting setting. If the site says it is private, phones cannot access it without an invited Netlify account until that hosting setting is changed by the owner. Removing app access keys does not change Netlify protection.

Use one editing phone per role. A successful connection says Live · syncing every 2 seconds. Saved on this device means a local preview that does not sync between phones.

Before the game: on the possession phone start a Half Court possession and add 2 reversals. On the shot phone record Paint → Make → Gold. On the dashboard phone confirm the same shot ID, Gold 1, and qualifying FG 1/1 (100%). Test a quick putback, free-throw separation, Review, and undo. Use another game code for the real game and export its CSV afterward.

Five automated tests pass using a substitute for Netlify storage, including the passwordless three-client workflow, concurrent writes, retry safety, and selected-role restrictions. Actual phone-to-phone sync still needs testing on the deployed site.
