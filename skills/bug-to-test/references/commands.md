# Commands and supported inputs

Use Node.js 22 or newer and the Bug to Test CLI. In an npm project, use `npx --no-install bug-to-test --version` to check for a local installation and `npx bug-to-test install-browser` to install the matching Chromium browser. See the [release page](https://github.com/AnkitPandit120/bug-to-test/releases) for the versioned npm tarball. From a source checkout, run `npm ci` and then `node bin/bug-to-test.mjs install-browser`. The receiving test project needs Playwright Test 1.48 or later.

Generate a self-contained spec using Chrome DevTools Recorder's JSON export and an expected result. The examples below assume `bug-to-test` is on your PATH.

```json
{
  "title": "Display name survives reload",
  "kind": "value",
  "locator": { "kind": "role", "role": "textbox", "name": "Display name" },
  "value": "Ada Lovelace"
}
```

```sh
bug-to-test generate --recording flow.json --expect expected.json --out tests/recorded-bug.spec.ts
bug-to-test verify --test tests/recorded-bug.spec.ts --before http://localhost:3000 --after http://localhost:3001 --out-dir proof
```

- Locator kinds include `role` with `role` and `name`, or `css`, `testId`, `text`, or `xpath` with `value`.
- Outcome kinds include `value`, `text`, `containsText`, `visible`, `hidden`, `checked`, and `css`. Use a string `value` for the first three. For `css`, supply the CSS `property` and its computed string `value`. For `hidden`, absence also qualifies. Value, text, and CSS comparisons require an observed element.
- Start the two app builds yourself. Use two authorized test origins serving the same routes and compatible test data. The recorder's origin is replaced during verification. Supply optional `--before-rev` and `--after-rev` labels when known. The CLI records them as supplied.
- Verification creates `report.md` and `report.json`, with screenshots for measured outcomes. Exit status 0 means verified, 1 means the observed outcomes did not establish a regression, and 2 means the verification was inconclusive or input was invalid. Exit 2 with a report is useful evidence, so open the report even when the CLI exits unsuccessfully.
- The supported Recorder steps cover same-origin main-frame navigation, mouse clicks, double-clicks, hover, field changes, scroll, supported key events, and one initial desktop viewport. Inspect the exported flow when it depends on raw character key events, multiple frames, a new tab, custom scripts, or external calls. A self-contained spec can be customized for the project and verified again if it preserves the measured-outcome annotations and screenshot.
- Verification starts Chromium with a fresh profile. Same-origin network requests are permitted, service workers are blocked, and the runner uses a dedicated Playwright config. Use the project's ordinary test runner as an additional check when the suite depends on its own fixtures or startup configuration.
