# Faunus

Map a web app, replay a user journey, and compare what changed between builds.

Faunus opens your app in Chromium and saves a screenshot and a path to each view it reaches. A reviewer can go from a change in a pull request to the clicks that expose it, then share the evidence with a teammate or a coding agent.

[Website](https://faunus.0xvaibhav.com/) · [Recorded GitHub example](https://faunus.0xvaibhav.com/#sample) · [User guide](docs/guide.md)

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
```

The tests use local fixtures and Chromium. The browser engine lives in [src/](src/), the React workspace in [web/](web/), the local fixture in [example/](example/), and the public website and recorded GitHub walkthrough in [faunus/](faunus/).
