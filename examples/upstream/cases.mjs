const css = (value) => ({ kind: 'css', value });
const click = (selector) => ({ type: 'click', selectors: [[selector]] });
const fill = (selector, value) => ({ type: 'change', selectors: [[selector]], value });

export const cases = [
  {
    id: 'clock-change',
    title: 'California clock change falls on March 8',
    file: 'california-clock-change.html',
    pr: 251,
    before: '92feecd50241700199cb28f2862edcd346a4dea8',
    after: '181166fe79f697569e96f05e44f71d9a652146ff',
    fixedDate: '2026-03-01T20:00:00.000Z',
    expect: { kind: 'containsText', locator: css('#future-change'), value: 'Sunday, March 8, 2026' },
  },
  {
    id: 'json-array-diff',
    title: 'JSON diff reports the changed array element',
    file: 'json-diff.html',
    pr: 169,
    before: '38ba0fd169541c92f6edbfe15a1f2b89bf9e54e5',
    after: 'f98c630bbb2b7e1004a0a184274d88c3f9ab86df',
    actions: [fill('#json1', '{"items":[1,2]}'), fill('#json2', '{"items":[1,3]}'), click('.compare-btn')],
    expect: { kind: 'text', locator: css('.diff-path'), value: 'items[1]' },
  },
  {
    id: 'percentage-layout',
    title: 'Percentage form rows wrap on narrow screens',
    file: 'percentage-recalculator.html',
    pr: 252,
    before: '87708c1ceb923c4866f22ee94f70552570507c84',
    after: '417e7ad6970acf77842caa52d1eb00c4761f1c5f',
    width: 390,
    expect: { kind: 'css', locator: css('.percentage-row:first-of-type'), property: 'flex-wrap', value: 'wrap' },
  },
  {
    id: 'tab-contrast',
    title: 'Selected HTML playground tab has the corrected background',
    file: 'justhtml.html',
    pr: 158,
    before: 'eacae420f71e0703ba8454e069e43bdbc160b55f',
    after: '59638ddd762fcac41b66c54c3c2e82d8ba480a42',
    expect: { kind: 'css', locator: css('.tab-btn.active'), property: 'background-color', value: 'rgb(44, 62, 80)' },
  },
  {
    id: 'unicode-search-layout',
    title: 'Unicode search controls stack on narrow screens',
    file: 'unicode-binary-search.html',
    pr: 240,
    before: '97c576424cd1c4106ef11a28c3d0febbdf8e994a',
    after: '8c53eb9de2281f32b12910889dd979ff8cc9c270',
    width: 390,
    expect: { kind: 'css', locator: css('.search-row'), property: 'flex-direction', value: 'column' },
  },
];
