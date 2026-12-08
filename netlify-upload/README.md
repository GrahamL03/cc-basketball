# Current deployment: Netlify

For three-phone internet sync, follow [NETLIFY_SETUP.md](NETLIFY_SETUP.md). This is now the default hosted backend. It uses three private role keys configured in Netlify, not Firebase accounts. `npm run build` prepares `dist/`; `netlify.toml` deploys the server function separately. The Firebase instructions below are retained for the optional legacy integration.

# CC Basketball

A small, mobile-friendly courtside scorebook for Detroit Catholic Central boys varsity basketball. Plain HTML/CSS/JavaScript, no runtime packages. A generated, checked-in `browser.js` lets all three role views run both by opening `index.html` directly and on GitHub Pages. Firebase Realtime Database + email/password Authentication provide cross-device data and enforced account roles. The dashboard polls once per second while open; backgrounded phones may update less often.

## Try it locally

Open `index.html`, complete the required Game setup on Home, then choose Shot Tracker, Possessions, or Live Dashboard. The game code starts as `cc-demo-12/7`. Direct-file storage is browser-specific; use the HTTP preview for reliable sharing between tabs, and Firebase for separate phones.

Node.js 20+ is needed only for the optional preview server, source bundling, and tests. From this folder:

```sh
npm start
```

Open http://127.0.0.1:4173. Game setup is visible only on Home and must be submitted before using any role, including after a reload or when opening a role URL directly. The default game code is `cc-demo-12/7`; use the same code on every phone. With blank `config.js`, records stay in browser storage and do not sync between phones. With Firebase configured, Home also asks for the assigned account credentials. The website omits demo banners; this does not change its storage or sync behavior.

## Firebase setup for separate phones

1. Create a Firebase project in the [Firebase console](https://console.firebase.google.com/). Create a **Realtime Database** in locked mode. Copy its exact HTTPS URL, including the region if present. Do not choose Cloud Firestore.
2. In Authentication → Sign-in method, enable Email/Password. In Users, create three accounts using your club's chosen addresses: one shot tracker, one possession/reversal tracker, and one dashboard viewer. Copy each account's UID. Do not put passwords in the repository.
3. In Realtime Database → Rules, paste `database.rules.json` and publish. These deny public access, prevent clients from changing memberships, restrict shot creation/undo to the shot account, allow the possession account to change context and the shot account to grade, and give the viewer no write permission. Use the console (an administrator) to set memberships for each game.
4. Under Realtime Database → Data, create this structure. Replace the placeholder UID keys with the actual Authentication UIDs. Set string values exactly as shown. The game code is lowercased and must match every phone. Slashes in the displayed code are stored as `~` in Firebase keys: `cc-demo-12/7` uses `/games/cc-demo-12~7`. Use that key when adding memberships in the console. Code input accepts letters, numbers, hyphens, and slashes (3–48 characters); `~` cannot be entered, so the mapping is unambiguous. Example for another game:

```json
{
  "games": {
    "cc-vs-opponent-2026-12-07": {
      "members": {
        "SHOT_ACCOUNT_UID": "shots",
        "QUALITY_ACCOUNT_UID": "quality",
        "DASHBOARD_ACCOUNT_UID": "viewer"
      }
    }
  }
}
```

Add each new game under `games`; do not replace the root and erase previous games. Membership creation is manual so a visitor cannot grant themselves access.

5. In Firebase Project settings → General, register a Web app if needed and find its public Web API key. Edit `config.js`:

```js
window.CC_CONFIG = {
  apiKey: 'YOUR_FIREBASE_WEB_API_KEY',
  databaseURL: 'https://YOUR_DATABASE.REGION.firebasedatabase.app'
};
```

These two project settings are public client configuration. Never add a Firebase database secret, admin SDK/service-account key, or account password. Access is protected by Authentication and the database rules. Both settings are required; leaving either blank enables the labeled local demo.

6. Publish the static files below. On Home, complete **Game setup** to sign each phone in to its own assigned account and enter the same game code. The quality tracker taps **New possession** to begin. Keep only one active session for each editing role; this bare-bones app is designed for one shot writer and one possession/reversal writer.

Firebase reference: [REST reads/writes](https://firebase.google.com/docs/reference/rest/database), [database security rules](https://firebase.google.com/docs/database/security), [password sign-in](https://firebase.google.com/docs/reference/rest/auth#section-sign-in-email-password). The app uses HTTPS REST calls with in-memory ID tokens and refreshes tokens before expiration. Reloading or leaving requires signing in again. No authentication SDK or CDN script is needed.

## GitHub Pages

Create a GitHub repository and put these files at its root:

```text
index.html
styles.css
config.js
app.js
model.js
store.js
browser.js
```

The README, tests, scripts, and rules can also be committed. After editing the source modules (`app.js`, `model.js`, or `store.js`), run `npm run build` to update the checked-in `browser.js`; no build is needed just to open or host the supplied files. In repository Settings → Pages, choose **Deploy from a branch**, select your branch, and choose `/ (root)`. All asset paths are relative, so a project URL such as `https://YOUR_USER.github.io/cc-basketball/` works. No Node.js server runs on Pages; Firebase is the separate backend. HTTPS is needed for browser UUID support on deployed phones.

If you upload the entire `cc-basketball` folder inside another repository, the URL will include `/cc-basketball/`, or move its contents to the Pages root. This project has not been pushed or published from this workspace.

## Courtside operation

- **Shot Tracker:** select the period, tap a half-court zone (including Center midrange) or Free throw, then Make or Miss. This phone never starts, resets, or counts possessions; it captures the quality phone's shared context automatically. If no possession has been started, shots can still be saved with `type=Unassigned`, an empty possession ID, and zero reversals. They count toward overall field goals but not the half-court/2+ metric. After Make/Miss saves a field goal, a grade panel opens on this phone with Gold/Silver/Bronze/Review. Choose a grade to return to the court, or Later for a quick putback; Pending/Review entries stay available in the recent list for later grading. Free throws start Gold automatically. Each selection gets a UUID. One selected attempt stays locked until recorded or canceled. Repeated Make/Miss taps during saving cannot create another shot. An uncertain save retains its ID and original result for retry and checks for server acceptance before retrying. If already saved, a repeated whole-record write is denied by rules and recovered by reading that ID, preserving any grade already entered.
- **Possessions + Reversals:** this phone only starts possessions, selects Half Court / Transition, and counts swings with +1/−1. New possession resets to Half Court and 0 reversals. It has no shot list or grading controls, so the operator stays on the possession controls.
- **Dashboard:** Summary leads with half-court field-goal percentage after 2+ reversals, its makes/attempts and sample size, followed by overall field goals, separate free throws, and Gold/Silver/Bronze counts. Court & zones contains the chart and zone M/A/share table with share bars. Recent shots shows the latest 20 or all Pending/Review entries. Pending and Review counts remain visible across the three dashboard tabs and open the unresolved list with one tap. The period filter applies to every dashboard metric, chart, count, and list; Full game restores all periods. CSV export always includes the full game. No attempts displays an em dash, not a fabricated percentage. Markers are grouped within zones, with up to 4 in compact zones and 12 elsewhere; M/A totals always include every attempt. The dashboard remains read only.
- **Undo last:** removes the latest active attempt made by the shot account, across all views. It sets `deleted: true` for an audit trail. Repeated undo goes backward through that account's attempts. Administrative recovery is possible by changing the record in the Firebase console.
- **CSV export:** all game attempts, including undone records with `deleted=true`. Filter those out when calculating active totals. Includes full shot UUID, period, zone, result, grade, possession UUID/type/reversals, timestamps, and creator UID. Timestamps are device milliseconds since epoch; use automatic phone clock settings. No player names or personal player data are collected.

The zone tap initiates a fresh read of shared possession context, then freezes that response into the attempt **before** Make/Miss. The context can change afterward without changing that attempt. Wait for the selection details to appear before recording the result. With simultaneous taps across devices, the database read order determines which context version is captured; no distributed app can infer the exact physical order of taps on two phones. The quality tracker should finish the reversal/type update before the shot tracker selects the zone.

## Connection behavior and limits

Live games require a network connection. The app does not queue shots offline. Zone selection and possession changes require a successful read; failed saves show an error and retain the selected attempt in memory. Keep that page open until the save is confirmed. A reload discards an unsaved selection. A successful write with a failed follow-up refresh is still acknowledged; subsequent polling catches up. If sync is unavailable, displayed totals may be stale. The status bar reports that state.

Use one active editing session per role on the three phones. Possession controls and IDs appear only in Possessions + Reversals. Grading belongs to the Shot Tracker account; the possession account cannot grade. Possession updates read then write the shared context; multiple quality editors are not supported. Shared possession state does not include the period; the shot tracker owns period selection. Shot type/grade are human judgments and overlapping coaching rules are intentionally not auto-resolved. Shot records and grading are keyed by UUID rather than by “most recent shot.”

On phones, role navigation stays at the bottom with safe-area padding. The shot screen uses a compact header and full court above Make/Miss, followed by an immediate grade panel with a spacious two-column layout. Existing Firebase installations must republish the updated `database.rules.json` to accept the `center-mid` zone, Unassigned context, and the reassigned shot-account grading permission. This update does not enable cross-device sync without the Firebase setup above.

Center-mid update verification: selected and saved Center midrange at a 390 × 844 viewport, graded the same ID Silver, and verified the dashboard showed Center midrange 1/1 with the correct field-goal share. Inspected the blue selection, Make/Miss controls, bottom navigation, and two-column grade buttons at that width; the page had no horizontal overflow. Automated checks cover a center-mid attempt before possession setup (Unassigned, excluded from half-court/2+) and the three-client mocked REST workflow with center-mid shots. Physical-phone/Firebase verification remains outstanding.

## Verification

Run:

```sh
npm test
```

Automated checks cover frozen possession context, distinct putback IDs, grade counts, half-court/2+ filtering, free-throw separation, soft undo, CSV IDs, and three independent REST clients passing a shot and grade through a mocked database. The REST test mocks HTTP responses; it does **not** validate Firebase's service or execute database rules.

Browser verification performed on December 7, 2026:

1. Joined `workflow-test` in three separate tabs (shot entry, quality, dashboard) using local demo storage.
2. Started a Half Court possession, added two reversals, and selected Left wing 3. The attempt received ID prefix `27825eaa` and froze 2 reversals.
3. Changed the current possession to 3 reversals before Make. The saved attempt retained 2.
4. Saw that same ID arrive Pending in the other tab, selected Gold there, and saw the dashboard update without reload to Gold 1, Pending 0, and half-court/2+ field goals 1/1 (100.0%).
5. Logged a separate Paint miss (`c8c228dc`), marked it Review, and verified it stayed in Needs attention while the original shot stayed Gold.
6. Logged a made free throw, verified field goals remained 1/2 while FT changed to 1/1, then used Undo and verified FT returned to 0/0 in the dashboard.
7. Visually inspected the responsive dashboard at 390 × 844 and the desktop shot controls.

**Separate physical devices were not tested. Real Firebase authentication, rules enforcement, and network sync were not tested because no Firebase project credentials were supplied.** The local demo and mocked REST test are not evidence of real cross-device synchronization. A phone-sized desktop viewport is not a physical-phone test.

After adding the classic `browser.js` bundle, repeated the complete role-navigation workflow over the local HTTP preview: New possession → 2 reversals → Left wing 3 Make → Gold → Live Dashboard. Verified the same shot ID (`70f580ea` prefix), Gold 1, and half-court/2+ field goals 1/1 (100.0%). Browser automation could not open `file://` URLs under its URL policy, so the direct-file path was not browser-tested; its module-loading dependency has been removed and the generated bundle passed JavaScript syntax checks.

Before the first game, repeat steps 1–4 on the two actual entry phones and dashboard device after Firebase setup. Verify the viewer account cannot enter or grade, free throws do not change FG totals, undo reaches every device, and disconnect/reconnect displays the expected status. Use a dedicated test game code, then enter the real game code.

Latest courtside layout verification: at 390 × 700, the full shot court ended at approximately y=367 and Make/Miss ended at y=507, above the bottom navigation without scrolling. Saved a center-mid Make (`ff68c71a` prefix), graded it Gold in the immediate shot-phone panel, and verified Gold and field-goal totals on the dashboard. Visually checked the possession screen with no shot list or grading controls. Automated mocked-REST checks now verify the shot account grades while the possession account is denied the grading operation. Firebase rules were updated locally but have not been deployed or tested against Firebase.

Dashboard redesign verification: visually checked 390 × 844, 320 × 700 (no horizontal overflow), and 1280 × 850. Logged a Q1 Gold paint make after 2 reversals, a Q2 Pending center-mid miss, and a Q2 Gold free throw. Full game showed 1/2 FG (50.0%), 1/2 half-court FG after 2+ reversals, 1/1 FT (100.0%), Gold 2, Pending 1. Q1 filtering showed 1/1 qualifying FG with no FT or unresolved shots; Q2 showed 0/1 FG, 1/1 FT, and Pending 1. Verified the Pending shortcut opens the exact unresolved Q2 shot, and the zone table excludes FT and shows Center midrange at 100% of Q2 field-goal attempts. Tests used local browser storage; physical devices and Firebase remain untested.
