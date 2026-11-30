# Historical browser fixes

Run the examples from the repository root with `npm run examples:upstream`. Each example fetches the two pinned versions of a single HTML page from [Simon Willison's Tools repository](https://github.com/simonw/tools), serves them on loopback, and generates the same test and evidence as the normal CLI flow. The upstream pages remain available under their [Apache 2.0 license](https://github.com/simonw/tools/blob/main/LICENSE).

| Example | Expected browser outcome | Upstream change |
| --- | --- | --- |
| Clock change | The next change is Sunday, March 8, 2026, with the browser clock frozen on March 1. | [#251](https://github.com/simonw/tools/pull/251) |
| JSON array diff | Changing only the second item displays `items[1]`. | [#169](https://github.com/simonw/tools/pull/169) |
| Percentage calculator | Form fields wrap at a 390 px viewport. | [#252](https://github.com/simonw/tools/pull/252) |
| Selected HTML playground tab | The active tab has the corrected dark-blue background. | [#158](https://github.com/simonw/tools/pull/158) |
| Unicode search | Search input and button stack at a 390 px viewport. | [#240](https://github.com/simonw/tools/pull/240) |

Select an example with `npm run examples:upstream -- demo-output clock-change`. The scripts print the proof directories.
