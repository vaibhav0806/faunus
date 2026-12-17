# Faunus

Map a web app, replay a user journey, and compare what changed between builds.

Faunus opens your app in Chromium and saves a screenshot and a path to each view it reaches. A reviewer can go from a change in a pull request to the clicks that expose it, then share the evidence with a teammate or a coding agent.

[Open workspace](https://faunus.0xvaibhav.com/workspace) · [User guide](docs/guide.md) · [Design](design.md) · [Hosting](docs/hosting.md)

[![The Faunus workspace showing the captured path from this repository through Code to GitHub CLI](docs/workspace.png)](https://faunus.0xvaibhav.com/workspace)

**Hosted workspace.** Sign in with GitHub, choose **New project** and enter a public URL you have permission to test. Full scans continue in the background when you close the tab. Faunus saves the map and screenshots in your personal workspace and retries temporary rate limits automatically. Replay a path or refresh the map to compare versions across devices. Sign-in requests your profile and email only. Every hosted scan starts in a separate, signed-out browser.

**Local workspace.** Run without an account for localhost, private apps, signed-in test sessions, source routes and form fixtures. Your maps stay on your machine until you choose to upload or share them. If your app loads data over POST, you can [approve specific paths](docs/guide.md#apps-that-load-data-with-post) locally. Only approve endpoints that are safe to call repeatedly with any request body.

## Run locally

Use Node.js 22.18 or newer and npm.

```sh
git clone https://github.com/vaibhav0806/faunus.git
cd faunus
npm ci
npm start
```

Open [127.0.0.1:4317](http://127.0.0.1:4317). The first start installs Chromium through Playwright and builds the workspace. No account or model key is required.

**Try it with disposable data.** The browser clicks real controls. Even a link or a client-side action can change data. Only scan sites you have permission to test.

## Review your first change

1. Enter a running app URL, or try the included local example. Pick **Guided** to choose which controls Faunus can click.
2. Select a state on the map. Step through its screenshots and choose **Replay** to run the path in a fresh browser.
3. Change your app, then choose **Refresh map**. Compare the two versions and inspect the first step where they differ.
4. Use **Share path** or **Share comparison** to export a self-contained HTML review. Inspect the screenshots and URLs for sensitive content before sharing.

To bring a local run into your personal workspace, choose **Export map → Download with screenshots**. Inspect the file, then choose **Import run → Upload and save run** on the web. Uploaded runs are read-only. Import two versions of a project to compare them.

A map describes what the browser observed. An unseen state may still exist. A matching path alone cannot establish that a feature works as intended. The [guide](docs/guide.md) explains coverage limits, sign-in, route discovery, form fixtures, and how to resume a scan.

## CLI

After `npm ci` and `npm run setup`, point the CLI at your development server. Replace the example IDs with those from `list` and the map.

```sh
npm run faunus -- map http://localhost:3000 --name "Preview"
npm run faunus -- list
npm run faunus -- replay MAP_ID s3
npm run faunus -- refresh MAP_ID
npm run faunus -- diff MAP_ID NEW_MAP_ID
```

The CLI and workspace share a local library. Use `FAUNUS_HOME` to choose a different directory. Existing Statewalk libraries work in place. Keep maps, browser session files, and test data out of Git.

## Development

```sh
npm run check
npm test
npm run build
npm run build:site
(cd api && go test -race ./... && go vet ./...)
npm run test:hosted
```

The [Playwright engine](src/) and [React workspace](web/) power both editions. The local build writes to `dist/`. The site build creates the [public landing page](faunus/) in `faunus/dist/` and the [Next.js workspace](site/) in `site/.next/`. The [Go API](api/) manages ownership, hosted runs and private images.

The local suite uses Chromium and fixtures. The hosted integration test requires the site build, Go 1.25+, Chromium and Docker. It creates a temporary PostgreSQL 17 database, uses a test double for GitHub’s responses and checks the real Better Auth, Next.js, Go and worker processes. See [hosting](docs/hosting.md) for configuration and release checks.
