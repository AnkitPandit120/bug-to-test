# Bug to Test

[![Tests](https://github.com/AnkitPandit120/bug-to-test/actions/workflows/test.yml/badge.svg)](https://github.com/AnkitPandit120/bug-to-test/actions/workflows/test.yml) [![MIT](https://img.shields.io/badge/license-MIT-blue)](LICENSE)

Record a browser bug once. Get a Playwright test that fails before the fix and passes after it.

Bug to Test converts a Chrome DevTools recording and an explicit expected outcome into a standalone TypeScript test. Its verifier runs the same test bytes in fresh browsers against two app builds. It captures the measured result, a screenshot for each measured outcome, and a Markdown report for the pull request.

![The same Playwright test observes an empty field before the fix and the saved name after it](media/demo.png)

## Try it

Run these from a Node.js 22+ project:

```sh
npm install -D https://github.com/AnkitPandit120/bug-to-test/releases/download/v0.1.1/bug-to-test-cli-0.1.1.tgz
npx bug-to-test install-browser
npx bug-to-test demo
```

The demo starts two profile settings apps. Both display **Saved**. After reloading the buggy app, the name disappears. The fixed app keeps the name. You get the generated test and a report showing both results.

On Linux systems that need browser libraries, use `npx bug-to-test install-browser --with-deps`. To try from a source checkout, run `npm ci`, then `node bin/bug-to-test.mjs install-browser` and `npm run demo`. The [release page](https://github.com/AnkitPandit120/bug-to-test/releases/tag/v0.1.1) has the 30-second walkthrough and individual downloads.

## Use it on a bug

1. Open the app in Chrome DevTools **Recorder**, capture the shortest flow that reproduces the behavior, and export it as JSON. Use fixture accounts and inputs you can share.
2. Describe one expected outcome in an expectation file. Choose a locator for what the user should see after the flow.
3. Generate the specification and run the comparison with both builds running. Use a fresh evidence directory per run.

```json
{
  "title": "The display name survives reload",
  "kind": "value",
  "locator": { "kind": "role", "role": "textbox", "name": "Display name" },
  "value": "Ada Lovelace"
}
```

```sh
npx bug-to-test generate \
  --recording flow.json --expect expected.json --out tests/profile.spec.ts

npx bug-to-test verify \
  --test tests/profile.spec.ts \
  --before http://127.0.0.1:3000 --after http://127.0.0.1:3001 \
  --out-dir proof
```

Run the generated test in your usual suite with Playwright Test 1.48 or newer. To use the CLI directly from a source checkout, replace `npx bug-to-test` with `node bin/bug-to-test.mjs`.

### Browser recordings and test data

Use two authorized app origins. The recording provides the path, query, and fragment. The verifier uses a fresh Chromium profile, disables service workers, and restricts browser routes to the app origin. Design test builds and fixtures with those conditions in mind. The verifier executes the TypeScript spec you pass to it, so review changes to that file before running it.

The first release covers a desktop Chromium tab, the main frame, and same-origin flows. Supported actions include navigation, click, double-click, hover, field changes, scroll, and keyboard events. For the first replay, check any keyboard shortcuts or frame and tab transitions. The generator reports unsupported actions by their recording step. The spec can be adapted to the receiving project's fixtures before merge.

See the [command reference](skills/bug-to-test/references/commands.md) for expectation formats. Run the final spec under the receiving project's usual Playwright config if it depends on project-specific setup or imports. The standalone verifier expects a self-contained spec.

### Read the evidence

| Exit | Report | Meaning |
| --- | --- | --- |
| 0 | Regression verified | The intended assertion measured a mismatch before and a match after. |
| 1 | Regression not verified | Both runs measured an outcome, but the pair did not establish a fix. |
| 2 | Unable to verify | A setup or replay failure prevented comparison, or the CLI input was invalid. |

The output directory contains `report.md`, machine-readable `report.json`, and any screenshots of measured outcomes. Keep the screenshots with the Markdown file for relative image links to work. The report records the test hash. Optional revision flags record supplied Git labels. Establish which build is served at each origin before attributing the observations to those commits.

## Install the agent skill

Set up the CLI and Chromium using the commands above. From your project, add the skill for the agents you use:

```sh
npx skills add AnkitPandit120/bug-to-test --skill bug-to-test --agent antigravity codex claude-code
```

Find it in the [Skills.sh catalog](https://skills.sh/ankitpandit120/bug-to-test/bug-to-test). Choose one agent, or add others such as `cursor`, `gemini-cli`, `github-copilot`, and `opencode`. Omit `--agent` to choose from your installed agents interactively.

| Agent | Project location for manual installation |
| --- | --- |
| Antigravity | `.agents/skills/bug-to-test/` |
| Codex | `.agents/skills/bug-to-test/` |
| Claude Code | `.claude/skills/bug-to-test/` |
| Cursor | `.cursor/skills/bug-to-test/` |
| Other compatible agents | Your agent's documented skills directory |

For manual installation, copy the entire [skill folder](skills/bug-to-test), including its references. The skill uses the [Agent Skills format](https://agentskills.io/specification). The agent environment needs shell access and must be able to reach the two app builds and run Chromium. A hosted agent can use this workflow when its sandbox meets those requirements.

Try this prompt with the recording attached:

> Use bug-to-test with this Recorder export. After saving and reloading, the display name should still be Ada Lovelace. Run the same test against http://localhost:3000 and http://localhost:3001. Give me the spec and the evidence for the pull request.

## Tests and historical examples

```sh
npm test
npm run examples:upstream
```

The test suite uses local fixtures. The [historical examples](examples/upstream/README.md) fetch pinned public source and serve it locally. They exercise a date calculation, JSON output, and three layout and style changes.
