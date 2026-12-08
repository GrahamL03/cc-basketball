# CC Basketball

Static courtside basketball tracking with a Netlify Functions + Blobs backend. See [NETLIFY_SETUP.md](NETLIFY_SETUP.md) for deployment.

Home requires a game code (initially cc-demo-12/7) and a self-selected role. No app access keys or account passwords are needed with Netlify. Each phone uses the same game code and selects its role. Anyone who can access the site can select an editing role; game codes are not authentication. Netlify hosting protection is separate.

Shot Tracker records location and Make/Miss, then grades Gold/Silver/Bronze/Review. Possessions handles New possession, Half Court/Transition, and reversal counting. Shot context freezes at location selection. Dashboard provides Summary, Court & zones, and Recent shots, with period filters, unresolved counts, and a full-game CSV. Free throws remain separate from field-goal percentages.

## Development

Use npm ci to install the locked storage dependency, npm run build to regenerate browser.js and dist/, and npm test for the seven automated tests. npm start serves a browser-local preview on http://127.0.0.1:4173. Downloaded HTML files and that local preview do not share data across phones. On a Netlify host the app uses the shared API.

## Deployment

Current GitHub layout places the application in netlify-upload/. The repository-root netlify.toml points Netlify at that directory. The application build produces dist/ and deploys netlify/functions/game.mjs separately. No custom access-key environment variables are required. Data persists in a site-wide Netlify Blobs store across deploys. Polling is every two seconds. Internet is required; there is no offline entry queue. Keep one active editor for shots and one for possessions.

## Verification

The automated tests cover context snapshots, stable attempt IDs, field-goal/free-throw totals, undo, game isolation, safe duplicate retries, concurrent-write conflicts, and three independent clients using the API handler without access keys. Storage is mocked in these tests. Physical-phone sync and real Netlify storage require the deployed-site workflow check described in NETLIFY_SETUP.md.

Current roles: Shot Tracker enters and grades attempts; Possessions manages possession type and reversals; Coach has every tool, including undo of either editor’s latest attempt; Media Stats can read its media-focused dashboard. Every role can view the Coaching Dashboard. Roles remain self-selected with no passwords. Media points are calculated only from logged made attempts, not an official game score, and do not include opponent/player stats.
