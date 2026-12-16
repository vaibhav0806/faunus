# Faunus design

Faunus helps engineers answer a concrete question after a change. What did the browser actually show, and how did it get there? Give the captured app the most space. Make it easy to trace each claim back to a screen and a path.

## Identity

Use the two-cut F and the **Faunus** wordmark. Keep the mark square and inherit the foreground color. The master outline lives in [the favicon](faunus/public/favicon.svg). The wordmark uses Funnel Display, weight 610, tracking −0.055em.

The landscape belongs on the public site and sign-in screen. The stag stands on a ridge and the terrain continues to the edge. Keep antlers and hooves visible. The lake at the bottom responds to touch and pointer movement. Keep the footer quiet enough to read its links. No oversized brand text or floating animal.

In the workspace, use cobalt brackets, a continuous selected path and real browser captures as the signature. Reserve the illustration for entry points. Keep screenshots in their original colors in both themes.

## Type and color

Use the bundled variable [Funnel Display](faunus/media/funnel.woff2) throughout. Use the [OFL license](faunus/public/Funnel-OFL.txt) when redistributing it. Use system monospace for commands, literal values and code. Use tabular numerals for changing counters. Prefer sentence case and short verbs.

| Role | Size | Weight | Tracking |
| --- | --- | --- | --- |
| Landing headline | Fluid, up to 83px | 490 | −0.035em |
| Workspace heading | 32–44px | 540 | −0.05em |
| Dialog and inspector headings | 23–24px | 580 | −0.042em |
| State name | 14.5px | 610 | Inherit |
| Workspace body | 14px at 1.45 line height | 450 | −0.015em |
| Control label | 13px | 560 | −0.01em |
| Supporting text | 12–13px at 1.4–1.5 line height | 450 | Inherit |

The workspace variables live in [web/style.css](web/style.css). Use a variable for each role so dark mode follows the same hierarchy.

| Role | Variable | Light | Dark |
| --- | --- | --- | --- |
| Page and inspector | `--bg` | #FFFFFF | #000000 |
| Primary type | `--ink` | #121316 | #F5F5F8 |
| Secondary type | `--muted` | #626672 | #AAAEB9 |
| Fine dividers | `--border` | #E5E6EB | #292B33 |
| Input boundaries | `--edge` | #D8DAE2 | #393C47 |
| Graph background | `--canvas` | #F7F8FB | #0A0B0E |
| Selected path and focus | `--accent` | #153DFF | #90A9FF |
| Primary action with white text | `--solid` | #153DFF | #153DFF |
| Selected row | `--wash` | #EDF1FF | #131E41 |
| Incomplete evidence | `--amber` | #984506 | #FFC18C |
| Confirmed match | `--green` | #007544 | #5DE2A6 |
| Errors | `--error` | #B33226 | #FF9385 |

White and black anchor both surfaces. Avoid beige washes, decorative gradients and heavy shadows. The public page uses a brighter print blue for the landscape and primary action. Use the system appearance until the user chooses a theme. Both surfaces share the `faunus-theme` preference.

## Page structure

- **Landing.** Keep the masthead compact. Use a left-aligned headline, one primary action and a scroll cue. The product overview uses three actual workspace screenshots. Keep the small interactions, story illustrations, FAQ and lake. Sign-in opens the real product. Never put a recorded workspace behind an action labeled “Start mapping”.
- **Sign-in.** A single narrow column, the ridge, one sentence, “Continue with GitHub” and an explanation of access. A failed or cancelled login must leave a clear way to retry.
- **Workspace home.** Offer “New project” and “Import run”. Show the newest run per project with its address, device, state count, version and time. Keep the local scanner discoverable for private apps. Empty workspaces explain the first useful action.
- **Mapping.** Keep progress, stop and eligible pause actions visible. Distinguish automatic and guided choices. Show the scope and capture notice before launch. Import needs a separate, explicit upload action after a file is chosen.
- **Review.** One top bar, a collapsible searchable index, a flexible map, a contextual inspector and a path strip. Keep the selected step visible as the reviewer moves through the strip. Retain the previous route, viewport and comparison baseline when switching tabs.
- **Comparison.** Lead with the state-specific difference. Keep baseline selection, run IDs, coverage and both screen captures within reach. Use the same scale on both sides. Distinguish content comparisons from pixel differences.
- **Mobile.** Open on the States list at 670px and below. Collapse the index at 1040px and below. Preserve the path while moving between the list, map and full-screen inspector. Keep an obvious way back.

The public page uses a centered 1200px stage with fluid gutters. The library is at most 1100px wide. The map uses the full viewport. Its top bar is 58px high, the index spans 222–272px, and the desktop inspector spans 342–410px. Use 4px increments for spacing, 8–12px between related controls and 16–24px within a panel. Prefer one-pixel seams and 4–8px radii.

## Components and motion

- Give one action visual priority. Pair a verb with a small directional glyph when the action opens a destination. Use a compact trailing key on prominent calls to action. Secondary controls use an outline and inherited text. Destructive actions require a named target and confirmation.
- Use Lucide at 16px with a 1.8 stroke for workspace controls. Provide accessible names for icon-only buttons. Selection must remain visible with color removed. Keep an explicit two-pixel keyboard focus outline.
- Keep control feedback around 150–200ms. A single pixel of press travel is enough. Limit motion to the target. Keep the lake canvas fixed while a ripple spreads. No page scaling on pointer down.
- Tie the overview to scroll position and let chapter controls move directly between screens. Honor reduced motion. The page, links and captions must work without animation. Keep gestures optional and avoid extra playback controls over the artwork.
- Never resize the subject inside a screenshot to make a result look better. Preserve aspect ratio, use a high-density source, and provide full-size inspection. A changed field gets a precise outline only when its location is known.

## Evidence and language

| Situation | What to say |
| --- | --- |
| A path was observed | Name the action and what became visible. |
| Replay reaches a different view | Identify the first differing step and offer both captures. |
| Two mapped views agree | Describe the content match. A pixel comparison is a separate check. |
| A state is absent on a later run | Say “Not seen” and show any coverage limits. |
| A scan pauses, hits HTTP 429 or skips repeated controls | Give the reason, what remains and the next available action. |
| A request is blocked by Faunus | Say who blocked it and how that might affect the capture. |
| A run was imported | Mark it “Imported”. Allow inspection and comparison. Keep live actions unavailable. |
| Qwen offers a suggestion | Show the suggestion and its scope. The reviewer chooses the action. |

## Review before release

Check 390px and 1366px in both themes, then reduced motion and keyboard navigation. Walk through sign-in, an empty workspace, a long project name, a dense map, a partial run, an imported run, a comparison and sign-out. Confirm that a private screenshot stays private after logout. Read the interface without the illustrations and make sure the next action is still clear.

[Public styles](faunus/style.css) · [Landing motion](faunus/main.js) · [Lake](faunus/lake.js) · [Hosted entry](site/app/hosted.css) · [Map and comparison](web/workspace.css) · [Inspector and path](web/detail.css)
