---
name: bug-to-test
description: Turn a Chrome DevTools Recorder JSON flow for a functional web UI bug into a standalone TypeScript Playwright regression test. Use when asked to convert a browser recording into a rerunnable test, reproduce a recorded UI bug against a development build, or show the same recorded behavior failing before and passing after a fix.
license: MIT
---

# Bug to Test

1. Identify the recording, the expected user-visible outcome, and the project's Playwright test directory. Use the reported requirement or existing behavior contract for the expected outcome. If the intended result is unclear, ask for it. A sequence of clicks alone cannot establish what success means.
2. Review the recording for real data before generating a shareable test. Use the authorized development or test builds and safe fixture values. Recorded inputs and rendered data can appear in the generated test, logs, and screenshots.
3. Create an expectation JSON with an explicit outcome and a stable locator. See [commands and supported inputs](references/commands.md) for examples, setup, and the CLI contract.
4. Use `bug-to-test generate` to create a spec in the project's test directory. Review the result in the context of that suite. Prefer meaningful locators, explicit fixture setup, and an assertion on the behavior being fixed. Require a clear failure if an unsupported recording step is needed for reproduction.
5. When both builds are available, use `bug-to-test verify` with distinct origins and a fresh evidence directory. Preserve the same spec for both runs. Only report a verified regression when the intended outcome mismatched before and matched after. Review `report.json` and the screenshots. A blocked navigation, unavailable app, missing replay target, timeout, or missing evidence means the comparison is inconclusive. If possible, correct the environment or recording and retry in a fresh evidence directory.
6. Run the generated test in its intended Playwright project when available. Report the spec path, each observed outcome, the report path, and any incomplete checks. An origin and a supplied revision label are separate facts. Only claim that an origin served a particular revision if the build was established independently.
