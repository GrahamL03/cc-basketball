# Deploy CC Basketball to Netlify

The Netlify backend is prepared. It is not deployed yet. No Firebase project is needed for this deployment.

## 1. Put the prepared files on GitHub

Use the clean `netlify-upload` folder next to this project. It contains the files needed to deploy, without `node_modules`, private environment files, or test data.

1. Sign in at https://github.com and create a new repository named `cc-basketball`. A private repository is fine. Create it with a README so the upload option is available.
2. Choose **Add file → Upload files**.
3. Open the prepared `netlify-upload` folder on your computer. Upload **the contents** of the folder, so `package.json`, `netlify.toml`, `index.html`, `scripts`, `server`, and `netlify` are at the repository root. Do not upload a ZIP file or put another `netlify-upload` folder inside the repository.
4. Commit the files.

Do not upload `node_modules`, `.env`, or any private role keys. The public `config.js` is safe to upload.

## 2. Connect Netlify

1. Create/sign in to a Netlify account at https://app.netlify.com/signup using GitHub. Choose the Free plan for this small project; monitor its usage limits.
2. Select **Add new project → Import an existing project** and choose GitHub.
3. Grant access to the `cc-basketball` repository and select it.
4. Use these settings (the included `netlify.toml` should supply them):

| Setting | Value |
| --- | --- |
| Base directory | Leave blank |
| Build command | `npm run build` |
| Publish directory | `dist` |
| Functions directory | `netlify/functions` |

Use repository import, rather than dragging the static website to Netlify Drop: this project also needs a built server function and its dependency.

## 3. Set the private role keys

Create three **different, private** access keys of 16–128 characters each. Random passwords from a password generator are suitable. Save them privately; they are not game codes.

In Netlify's environment-variable settings, add:

| Variable name | Who enters its value in the website |
| --- | --- |
| `CC_SHOTS_KEY` | Shot tracker, who also grades shots |
| `CC_POSSESSIONS_KEY` | Possession/reversal tracker |
| `CC_VIEWER_KEY` | Read-only dashboard viewer |

Give the variables the **Functions** scope and **Production** context if those choices are shown. On a plan without scope selection, use the available setting that includes functions. If Netlify offers a secret-value option, enable it. Set variables on the Netlify site, never in `config.js`, `netlify.toml`, or GitHub.

You can add them during initial setup if the import screen offers environment variables. Otherwise deploy once, open **Project configuration → Environment variables**, add them, then trigger another production deploy from the Deploys page. A redeploy is required after changing function environment variables.

You do not need to send these private values to the assistant. Each tracker should receive only its own role key. A role key grants access to this club's game data; keep the three keys distinct.

## 4. Deploy and open the live site

Deploy the project and wait for the production deploy to succeed. In the deploy details, confirm the function named `game` was deployed. Open the production `https://...netlify.app` address.

On **each phone**:

1. Open that exact production site URL. Do not open a downloaded `index.html` file or the GitHub Pages URL.
2. On Home, enter the **same game code**, choose the phone's account role, and enter that role's private access key.
3. Tap **Open game** and select the appropriate view.

The connection label must say **Live · syncing every 2 seconds**. If it says **Saved on this device**, you opened a local preview rather than the live backend.

The game code starts as `cc-demo-12/7`. Use a separate code, such as `cc-vs-opponent-12-8`, for the real game. The next game gets a different code. Records persist in site-wide Netlify Blobs across deploys and browser reloads. A reload requires entering the role key again; private keys remain in browser memory only.

## 5. Verify on the actual phones

Use a dedicated test game code before entering the real game:

1. Possession phone: **New possession → Half Court → +1 Reversal twice**.
2. Shot phone: **Paint → Make → Gold**.
3. Dashboard phone: confirm the same attempt appears, Gold is 1, and half-court FG after 2+ reversals is **1/1, 100.0%**.
4. Shot phone: record a separate center-mid Miss and flag Review. Confirm both shot IDs stay distinct and Review appears on the dashboard.
5. Record a free throw. Confirm FT totals change while FG totals do not.
6. Undo the latest attempt. Confirm it disappears from all three views.
7. Confirm the possession account cannot grade or log shots, and the viewer cannot write anything.
8. Refresh the dashboard, enter its key again, and confirm saved records return. Export a CSV after testing and after the real game.

Keep one active editing phone per role. Phones can use independent Wi-Fi/cellular connections, but all need internet. Failed saves retain the selected attempt for retry; do not close an unconfirmed attempt. The app does not queue offline entries. Monitor the Netlify usage dashboard: free plans have limits, and polling consumes requests/bandwidth.

## Troubleshooting

- **Incorrect role or access key:** check the selected account role and its matching key. Keys are case-sensitive.
- **Set three different access keys:** ensure all three Netlify variables exist, differ, have at least 16 characters, are available to functions in Production, and were followed by a redeploy.
- **Shared backend not found:** check that `game` appears in the deployment's Functions list and that you opened the production Netlify URL. Confirm publish directory `dist` and functions directory `netlify/functions`.
- **Build cannot find package.json:** the project files are nested. Put their contents at the repository root or set Netlify's base directory to the actual project folder.
- **Storage unavailable:** inspect Netlify function logs and usage limits. Do not repeatedly re-enter the same attempt under a new ID; retry the retained attempt.

## What has been tested

Five automated tests pass. The new backend tests exercise the actual API handler and three client instances against an in-memory substitute for Netlify storage. They cover server-side access restrictions, frozen context, concurrent writes, safe duplicate retries, grade preservation, game isolation, undo, and free-throw separation. The production bundle is generated and syntax checked; the official storage dependency is installed and locked.

The app has **not** been deployed to your Netlify account, exercised against real Netlify Blobs, or tested on three physical phones. Those checks are mandatory before calling the game workflow ready. Local/mock tests do not establish hosted or separate-device synchronization.

Official references: [repository import](https://docs.netlify.com/manage/projects/add-new-project/), [functions configuration](https://docs.netlify.com/build/functions/configuration/), [environment variables](https://docs.netlify.com/build/environment-variables/overview/), [Blobs storage](https://docs.netlify.com/build/data-and-storage/netlify-blobs/).
