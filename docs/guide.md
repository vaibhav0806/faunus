# Faunus guide

[Back to the README](../README.md)

**Use a test app you control with disposable data.** The browser really clicks controls. A GET request or a client-side action can still have side effects.

## Try the web workspace

1. [Open Faunus](https://faunus.0xvaibhav.com/workspace) and choose **Continue with GitHub**. Faunus asks for your profile and email only. This signs you into Faunus. The browser visiting your app starts signed out.
2. Choose **New project**. Enter a name and a public HTTP or HTTPS address. Choose **Public** for automatic exploration or **Guided** to decide what to click. Select **Start mapping**.
3. Open a state in **Flow map** or **States**. Inspect the path, use **Replay** to check it again and read **Coverage** for skipped, grouped and unvisited controls.
4. Use **Refresh map** to capture a new version and **Compare** to review it against an earlier one. Sign in on another device with the same GitHub account to see your projects there. A workspace link only works for its owner.
5. Open the version list to delete an unwanted run and its screenshots. Use your initial in the top bar to sign out.

**Hosted full scans run in the background.** You can close the tab or switch devices. Return to the same workspace to check progress. Faunus saves a checkpoint after the first capture and then about every ten attempts. A worker restart continues from the latest saved checkpoint. A few recent actions may run again.

- **Scope.** Faunus follows eligible same-origin controls, samples repeated interactions and stops when there’s no work left within the selected scope. The default limits are 500 total states, ten clicks deep, 200 controls per state and two hours of active scanning. Choose **Change limits** to set a smaller total. A scan that reaches its state or time budget saves a partial map. **Coverage** shows what’s still unexplored.
- **Waiting.** One browser serves the workspaces in turn. A queued scan starts automatically. After HTTP 429, Faunus respects the site’s retry time or waits at least a minute if no usable time was given. The displayed time is the earliest retry. Waiting for a browser or a retry doesn’t count toward the two hours. If repeated retries fail, review the saved map before continuing. If the very first page never loads, there may be no map to save.
- **Pause** saves your place after the current step. Choose **Coverage → Resume scan** to continue. Maps paused under the old per-run limits also need one manual resume to use background scanning. **Stop** ends the scan and keeps the captured states. **Refresh map** starts a separate version. If saved views have changed, Faunus stops to avoid merging versions.
- **Quick, All controls, Guided and Replay** still use individual browser sessions with a 20-minute ceiling. Only automatic public full scans recover after a worker restart.

Allow at least three seconds between path starts. Hosts must resolve to public IPv4 addresses on the default web ports. For private networks, signing into the app under test, local form fixtures, custom POST paths or source discovery, use the local scanner below.

**Bring in local evidence.** Choose **Export map → Download with screenshots** locally. Check the file for sensitive content, including labels, URLs, source paths and screenshots. On the web, choose **Import run**, select the file (up to 32 MiB) and confirm **Upload and save run**. This stores it privately on the server. Imported runs support inspection, export and comparison only. Import two versions of the same project to compare. Use the original local library to replay or refresh those runs.

**Optional suggestions.** Hosted journey search and guided recommendations use Qwen2.5 1.5B through private Ollama on the same VPS. Search sends the query. Guided recommendations also send a limited list of eligible controls and view labels. The reviewer chooses the next click. Mapping, replay and comparison work without the model.

## Run it locally

Use Node.js 22.18 or newer and npm. From the project folder, run

```sh
npm ci
npm start
```

The first start installs Playwright’s Chromium browser for sign-in and its headless shell for mapping. After upgrading from an older build, run `npm run setup` once. Open [Faunus](http://127.0.0.1:4317). Stop the server with Ctrl+C. If the port is busy, run `npm run serve -- --port 4318`.

The workspace builds each time you run `npm start`. After editing the viewer, run `npm run build` and refresh the browser.

### Try the included app

1. Click **Run local example** on the home screen. Faunus visits a local project tracker. The first map has 9 states and 24 transitions.
2. Press `/`, search for **Swell identity brief** and press Enter. The blue line and bottom strip show the steps to the dialog. Choose **Replay**. Switch between **Saved** and **Replay** at any step to compare screenshots.
3. Close the replay. Choose **Swell identity** in the strip, then **People** under **Where you can go**. Replay now takes the route through Swell. **Use first path** restores the original direct route.
4. Choose **Refresh map**, **With Schedule**, then **Refresh map**. The new version has 10 states. In **Compare**, open **Swell identity · Overview**. Look at the navigation and approval status.

Click the Faunus logo to return home. **Saved maps** lists the latest version of each project. Search by name, URL or device. Choose **All versions** or click the project name above the map to open an earlier snapshot. Deleting a snapshot also removes its screenshots and any CLI replay files in that snapshot’s folder.

### Review a journey

Use **Find a journey** in the state index or States view. Try “read the brief for Swell”. Faunus matches words across a recorded path and its destination. It can show multiple matches, including separate results for repeated button labels. Selecting a match opens the saved evidence. Replay starts only when you request it.

Press `/` or `Cmd/Ctrl+K` to search in the current view. Select a state to inspect it. The bottom strip keeps the full route as you move between steps with a click or the arrow keys. Replay and sharing use the steps up to the selected frame. **Other ways here** lists recorded alternatives. The browser address can reopen a state and its path on this computer.

**Compare** compares the selected snapshot with an earlier version. Use **Compare with** to switch the baseline. Choose **Side by side** to pan the two captures together or **Overlay** to slide between them. Blue outlines indicate approximate pixel differences between equal-size captures. Click an outline to zoom in. Animation and image compression can produce outlines too. The outlines do not affect state matching or replay. Include **content matches** to inspect visual details even when mapped content and controls match.

**Share path** and **Share comparison** let you add a note, copy text or download a self-contained HTML review. A teammate can open the file offline. A comparison includes both snapshot IDs, recorded reasons and the available captures with their steps. A state absent from one scan has only one capture. No file is sent automatically.

## Map your app

The settings below describe the local scanner. Hosted limits and access modes are listed [above](#try-the-web-workspace).

Enter a running test URL such as `http://localhost:3000`. Choose desktop (1280 × 800) or mobile (390 × 844 with touch). No source repository or API key is needed.

- A **state** is a visible view. Two tabs, an expanded panel and an open dialog can all share one URL.
- A **transition** is a click that reached another recorded state. The graph starts with the first path to each state. **Show all paths** adds alternate connections as dashed lines. **States** searches by screen, URL or control.
- **View reasons** shows where Faunus stopped. One repeated link can interrupt several paths. For example, if Faunus cannot choose between two Pricing links, it also cannot try a later click on Dark mode on that path. Expand a group to see those steps. **Reached on another path** opens the saved destination when the map has evidence of a separate route. Opening the report never starts a scan.
- **Map details** separates stopped attempts, ambiguous clicks, grouped controls, scan limits and deliberate skips. A stopped path leaves its result unknown. Controls are counted per state. The report also shows start page visits, steps continued in the same browser, requests to the site, reused files and blocked requests.
- **Replay** runs an ordered path in a fresh browser context and captures each step. It can follow up to 20 recorded clicks, including returns to earlier screens. A match compares observed data. Screenshots are for human inspection.
- **Refresh map** creates a new snapshot using the version you’re inspecting as its baseline. Change the URL if your preview moved. **Not seen** means the new exploration did not reach that state. It may still exist.

New public maps start with **Full scan**. One pass can add up to 200 states, follow paths ten clicks deep and try up to 200 controls per state. **Options** adjusts these limits and the minimum wait after each step (220 ms by default). Faunus waits up to two extra seconds for busy views, opening dialogs and background data. A pending request for the destination or an allowed app POST can extend that wait by up to ten more seconds.

Each pass stops scheduling work after 15 minutes or ten attempts per allowed state, capped at 500 attempts. Older maps keep their settings on refresh. To upgrade one, choose **Refresh map → Options → Full scan**.

### Choose who controls the clicks

**Public** runs automatically in a fresh browser. **Guided** pauses at each newly captured view with eligible actions. Review the screenshot and control destinations, select up to your per-state limit and click **Explore**. Each choice starts a separate path. Earlier approved clicks can repeat as the browser returns to the view. **Skip this view** moves on to the next pending view. **Finish map** saves what you captured. Stopping discards the run. Each review has a 15-minute timeout. Review time is excluded from the scan budget.

**Sign in first** adds an isolated login window before guided exploration. Try it with a fictional account first.

1. Choose **Sign in first → Try with Orbit**. In the separate window, click **Continue as a test member**. This example uses local browser storage and needs no password.
2. Leave the window open and return to Faunus. Keep **Projects** as the confirmation text and choose **Start mapping**.
3. Choose **Swell identity**, explore that path, then choose **Read brief** and explore again. Select **Finish map**. Inspect the dialog and choose **Sign in & replay** to repeat the path.

For your own app, enter a stable authenticated **start URL** and click **Open sign-in**. Use a dedicated, limited test account. Complete sign-in and any verification in the separate browser within ten minutes. Return to your original app origin. Enter a short non-sensitive heading unique to the signed-in start view. Faunus checks it in the login window and every time it opens your original start URL. A redirect to a recognized login screen, a visible password or one-time-code field, a missing start marker or a same-origin HTTP 401 on a page or app request can stop the run. The session check cannot establish a user’s identity or role.

Faunus closes the login window and uses the app’s cookies, local storage, IndexedDB and tab storage in memory for one run. Refresh and replay require a new login. The viewer never asks for your password or writes the browser session to a map. **Captured URLs, labels and screenshots can still contain private data.** Review them before sharing. Some identity providers reject automation browsers. Device-bound sessions, changing accounts, redirects across app origins and apps that need POST or WebSocket access may prevent exploration. Map details counts blocked same-origin POST data requests separately.

### Apps that load data with POST

In **Options → Allowed app POST paths**, enter only endpoints you know are safe to call repeatedly, such as `/api/search`. Separate paths with commas. In the CLI, repeat `--app-post` for each path.

```sh
npm run faunus -- map http://localhost:3000 --app-post /api/search --app-post /api/list
```

**A POST can change data.** Your approval covers every request body at that path. Avoid endpoints that mix reads and writes. Faunus only allows direct fetch or XHR requests from the main page to the same origin. It rejects query strings, wildcards and redirects. Native form tests have a separate opt-in below. Resume and replay reuse approved paths. Enter them again on refresh.

Signed-out scans of `https://github.com` automatically allow five recognized POST operations with matching payloads for file trees, branch metadata, commit badges, check statuses and file diffs. The diff operation also checks GitHub’s two specific query parameters. Changing a saved clone preference is outside those reads.

**Coverage → App POST requests** shows request counts, response codes and blocked categories. A successful response alone cannot prove the view rendered correctly. Faunus saves approved paths and these counts. It omits unapproved endpoint names, request bodies and response bodies from this report. Screenshots and page URLs can still contain private data.

### Optional local suggestions

Mapping, search, replay and comparison work without AI. For suggestions, install [Ollama](https://ollama.com/download), start it locally and run `ollama pull qwen2.5:1.5b`. To choose another installed local chat model, start with `FAUNUS_MODEL=your-model:tag npm run serve`. Set `FAUNUS_MODEL=off` to hide suggestions.

- In a guided review, **Suggest with local AI** sends your goal, current screen name, previous click labels and eligible control names to the local model. It can recommend one existing choice and predict what might appear. It cannot select controls or change the map. Check the destination and choose for yourself.
- In **Find a journey**, **Add related terms with AI** sends just your search text. Faunus matches the returned terms against saved paths locally. Suggestions can be irrelevant or incomplete.

Faunus contacts the [local Ollama API](https://docs.ollama.com/capabilities/structured-outputs) at `127.0.0.1:11434` only on request. Use a trusted local installation. Goal text and app labels can include private information. No browser session, screenshots, source files or form values are attached. The map stores observed states and transitions. It omits model replies and goals.

### Choose how to explore

**Full scan** alternates between links and interactions such as opening menus and selecting tabs. It favors new sections and newly revealed actions. A file tree already open when a page loads counts as part of that page. When Faunus finds a directory of profiles, it can recognize a shared set of tabs even if each person has different repository counts. Open **Coverage → Pages with shared navigation** to inspect the actual captures. A shared menu alone never proves two pages behave alike.

If a feed entry disappears, Faunus gives other links priority. When a saved click disappears or becomes ambiguous, it sets aside paths that depend on that step for the rest of the pass. The original capture stays in the map. When a navigation menu opens, a plain link behind it can be grouped with an identical link already followed from that page.

Faunus compares the rendered layout, controls, fields, link targets, status and content before sampling repeated actions. An extra permission, a different price or an overdue notice can justify exploring another branch. When an action produces matching results on two similar pages, Faunus can set aside further copies. If two addresses from one page differ only in filter order, Faunus opens both and can reuse one example for a follow-up action when the rendered pages match. Repeated parameter names stay order-sensitive.

Grouped controls show which examples informed the decision. They have no recorded transition. Use **All controls** to try each copy within your limits. Identical pages can still hide different behavior.

**Coverage → What Faunus explored** shows completed link clicks, other interactions, the longest path and the kinds of views captured. Open **Views discovered through controls** to inspect a specific interaction. A click with no visible change counts once. Stopped, grouped and untried controls are excluded.

**Map details** separately counts distinct paths from captured views and eligible links, and lists the sources of unvisited paths. **Differences within a section** opens pages that differ from the most common layout. Similar leaf pages fold together on the graph. Expand the group to see each capture. Faunus records up to 200 controls per view. Visiting every known path still leaves room for omitted links, unlinked pages, other accounts and hidden behavior behind identical controls.

**Pause** saves a public full scan after the current work finishes. **Resume scan** continues the same map with another pass. Faunus checks the start page and each saved view it retraces before clicking. If one has changed, it keeps the earlier map and asks you to refresh. Faunus also saves periodic checkpoints in case the viewer server stops. To change depth or control limits, or capture a changed site, use **Refresh map**. Guided scans, saved sessions and form files require a new run.

**Quick scan** (`--exploration focused`) samples large option lists and repeated navigation. **All controls** (`--exploration all`) tries individual options and repeated actions in page order. Both start at 20 states, four clicks deep and ten controls per state, with a five-minute budget. Raise **Controls per state** if a specific choice appears under **Control limit**. Every mode respects the same action policy.

### If a site limits requests

A new branch normally reopens the start page and repeats earlier clicks. Quick and public full scans can continue a straight path in the current browser. A single visit can send many requests. Remote scans run one path at a time, with at least three seconds between starts. Localhost and loopback addresses can run three paths at once by default. During a paced scan without a saved session, Faunus can reuse same-origin scripts, stylesheets, fonts and images marked public and immutable. Page documents and API responses stay live.

If the site responds with HTTP 429, Faunus stops scheduling paths and saves what it has mapped. If the first visit fails, there is no map to save. The viewer and CLI sharing a library respect the site's `Retry-After` time, or pause for one minute if no usable time is given. Nothing restarts automatically.

After the cooldown, resume a public full scan or choose **View reasons → Review scan settings**. The next pass uses a longer interval by default, from 6 to 60 seconds. Raise **Seconds between paths** to reduce traffic further, or lower **Controls per state** to try fewer paths. **Settle time** controls when Faunus reads a view. Longer gaps leave room for fewer paths within the time budget. For a large map, use a local copy or staging environment you control.

## Command line

For CLI-only use, run `npm ci` and `npm run setup` once. Replace `MAP_ID`, `STATE_ID` (for example `s3`) and `NEW_MAP_ID` with the IDs printed by the commands.

```sh
node src/cli.ts map http://localhost:3000 --name "My app"
node src/cli.ts resume MAP_ID
node src/cli.ts map http://localhost:3000 --exploration focused --states 20 --depth 4
node src/cli.ts list
node src/cli.ts replay MAP_ID STATE_ID
node src/cli.ts refresh MAP_ID --url http://localhost:3001
node src/cli.ts refresh MAP_ID --interval 8
node src/cli.ts diff MAP_ID NEW_MAP_ID
```

Press Ctrl+C once to pause a public full scan. Use `resume` with its saved ID or `refresh MAP_ID --exploration full` to start a new version with full scan limits. Use `--json` for machine-readable output. Run `node src/cli.ts --help` for the other options. Replay writes a trace and JPEGs beside the map. A stopped replay exits with an error. An observed difference is reported in the trace and does not fail the command.

For CLI use, pass an existing [Playwright storage state](https://playwright.dev/docs/auth) file with `--storage-state /private/path/session.json` to map, replay and refresh. Use a dedicated, limited test account. Keep the file outside the project. The CLI uses automated exploration and does not prompt for login or control approval. Replaying or refreshing CLI session maps requires the CLI and the session file again.

## Compare visited URLs with your frontend

Start the viewer with the root of a local frontend project, then select **Options → Read routes from the folder selected at startup**. Alternatively, pass the folder directly to a scan.

```sh
npm run serve -- --source ../my-frontend
node src/cli.ts map http://localhost:3000 --source ../my-frontend
node src/cli.ts refresh MAP_ID --source ../my-frontend
```

Faunus reads common Next.js and SvelteKit page filenames, Vue page paths and literal JSX or object route declarations in JavaScript and TypeScript. It does not run project code. The scan skips symlinks and common build folders. It reads at most 3,000 matching files, about 24 MB of scripts and 500 route patterns. Large files, computed routes, custom routers and path prefixes can lead to gaps.

**Map details** links visited URL paths to their most specific source pattern. For example, `/projects/new` takes precedence over `/projects/:id`. Tied matches stay unresolved. A matched URL alone cannot establish which component rendered. Source hints can prioritize links already on the page. Unlinked routes are never probed automatically. Select an unseen fixed route to prepare a new map and check the address before starting it. Dynamic routes need a real example URL.

Snapshots keep route patterns and relative filenames, including line numbers when available. Refresh without a fresh source scan reuses the previous list and marks it as such.

## Try a local form

Use **Options → Local form tests** on a loopback app or pass `--forms` in the CLI. The viewer accepts GET cases only. Start with a disposable search form. For a page at `http://localhost:3000/` with a Search button, a field named `q` and a selector named `area`, save the following as `search.json`.

```json
{
  "origin": "http://localhost:3000",
  "forms": [{
    "name": "Find Swell",
    "path": "/",
    "submit": "Search",
    "method": "GET",
    "action": "/search",
    "fields": { "q": "Swell", "area": "west" }
  }]
}
```

```sh
node src/cli.ts map http://localhost:3000 --forms search.json
node src/cli.ts replay MAP_ID STATE_ID --forms search.json
node src/cli.ts refresh MAP_ID --forms search.json
```

Match the exact origin including port, page path including any query or fragment, submit label, method and form action path. Use one case per path and label, up to 20 cases. Name every field by its HTML `name`. Values are strings. Native text, search, email, telephone, URL, number, textarea and single-select fields are supported. Use the option value for a select. Hidden fields, passwords, files, multiple selects, named submit buttons that add data and unsupported encodings stop the case.

**A local POST is a real write.** For a disposable local app only, specify `"method": "POST"` in the file and add `--allow-local-posts` to the CLI command. Only a matching native form navigation can send the configured URL-encoded fields to the specified loopback endpoint. Exploration ends on the result of the write. Each case can send at most one POST per run. Replay and refresh require explicit permission again and can repeat the write. Reset test data yourself between runs.

Keep the JSON file for replay. A snapshot stores case names, methods and a digest of the plan. URLs, labels, results and screenshots can still contain the values you entered. Never use real credentials or personal data.

## What it observes

Faunus isolates sibling paths in fresh browser contexts. Different choices can lead to identical review screens and diverge only after **Continue**. Faunus keeps those paths separate while it explores the remaining actions. It locates each control by its role, label, target and context. It distinguishes copies inside navigation from copies elsewhere. If several copies still match after a page change, it stops that path. A changed account or project ID can prevent a click. A rotating campaign parameter or an unrelated footer may still let a unique control be matched. Each result is compared with the live view just before the click.

On mobile, links inside closed drawers or collapsed containers can still have a size in the DOM. Faunus checks for clipping and fixed panels outside the viewport. Controls below the fold or inside scrollable lists remain eligible.

Discovery considers the URL, heading, active controls, visible text, image references, status messages, alerts and dialog background. A link like `#history` can open an interactive tab. Faunus tries those controls and skips ordinary links that only scroll to a section. It can ignore known attribution parameters and variations in simple visitor counters. Replay and comparison retain stricter evidence, so even a successful path can report changed links.

A destination that returns HTTP 400 or higher is recorded as a stopped attempt. A redirect from HTTPS to HTTP also stops that path. If Faunus recognizes a browser verification page, it stops the scan and excludes that page from coverage. Unrecognized prompts can still look like ordinary pages, so inspect the captures.

If you own the frontend, use `data-faunus-state="pending"` on a visible element to identify a meaningful application phase. Change the value as the phase changes. Use `data-faunus-volatile` sparingly on a unique, noninteractive text leaf such as a rotating tip. This excludes the text from discovery while keeping it in the saved observation. Keep important content such as totals and approval status out of volatile elements.

A snapshot contains a graph, action outcomes, hashes and screenshot references. `s1`, `s2` and similar IDs are local to one snapshot. Comparisons pair unambiguous views using their fingerprints, routes, headings, active controls and discovery paths. Matches are heuristic. A redesign can appear as a new view plus one that was not seen.

### Boundaries

- The explorer targets same-origin pages and recognizable DOM controls. By default it skips text entry, form submission, file downloads, external links and many likely write actions. It permits GET and HEAD, the [app POST requests](#apps-that-load-data-with-post) described above and explicitly authorized local form tests. It blocks service workers and WebSockets. External assets such as fonts, images and scripts can load.
- Apps that depend on POST queries, hidden data, unseeded accounts, cross-origin embeds, canvas interactions, dragging or keyboard-only flows can produce incomplete maps. Navigation guards and label matching are best effort.
- For visible read-only text and URL inputs outside forms, Faunus compares a combined digest of the first 4,096 characters per output. A changed clone command can surface even when the selected tab stays the same. This check excludes editable inputs, passwords, autofill fields and recognizable credential labels. Older maps lack this signal. Screenshots can still show the displayed text.
- The inspector considers up to 200 controls, 16,000 characters of visible text and 80 images per view. Pure styling changes and some visual changes can be missed. Viewport screenshots may omit content below the fold.
- Replay recreates observable browser steps. It cannot restore a database, prove correctness or establish complete journey coverage. The optional source scan only reads route declarations. Pull request verification and MCP or API journeys remain outside this version.

### Local data

The server listens on `127.0.0.1`. Maps live in `.faunus/<map-id>/` under the working directory. Existing Statewalk installations keep using their `.statewalk/` library. Set `FAUNUS_HOME` to share a storage folder across CLI and viewer launches. A `.retry-<origin hash>` file stores a retry timestamp after a 429 and is removed on the next visit after it expires.

**JSON only** contains full metadata and actions. **Download with screenshots** also includes every captured image. HTML reviews include the selected screenshots. Review text and HTML omit query strings and fragments from step addresses except for Orbit’s local version and test-member switches. Check URL paths, labels, notes and screenshots for private content before sharing. Local links require the original library and server. Reviews are static files.
