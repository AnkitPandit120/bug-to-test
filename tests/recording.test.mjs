import assert from 'node:assert/strict';
import { test } from 'node:test';
import { normalize, parseEndpoint } from '../src/recording.mjs';

const nav = { type: 'navigate', url: 'http://localhost:4173/settings?source=profile#name' };
const expected = { kind: 'value', locator: { kind: 'testId', value: 'display-name' }, value: '' };

test('preserves route, field text and recorder selector alternatives', () => {
  const flow = normalize({
    title: 'Settings',
    steps: [
      { type: 'setViewport', height: 700, width: 1024, deviceScaleFactor: 1 },
      nav,
      { type: 'change', selectors: [['aria/Name[role="textbox"]'], ['#name']], value: '$&' },
      { type: 'click', selectors: ['#save'], assertedEvents: [{ type: 'navigation', url: 'http://localhost:4173/saved' }] }
    ],
  }, expected);
  assert.equal(flow.origin, 'http://localhost:4173');
  assert.deepEqual(flow.viewport, { width: 1024, height: 700 });
  assert.equal(flow.steps[0].path, '/settings?source=profile#name');
  assert.equal(flow.steps[1].value, '$&');
  assert.deepEqual(flow.steps[1].selectors, [
    [{ kind: 'role', name: 'Name', role: 'textbox' }], [{ kind: 'css', value: '#name' }]
  ]);
  assert.equal(flow.steps[2].arrivesAt, '/saved');
  assert.equal(flow.expected.value, '');
});

test('rejects ambiguous or unsupported recording steps with their original position', () => {
  for (const [step, pattern] of [
    [{ type: 'customStep' }, /step 2.*Unsupported action/],
    [{ type: 'click', target: 'another-tab', selectors: ['a'] }, /step 2.*main tab/],
    [{ type: 'click', frame: [1], selectors: ['a'] }, /step 2.*main tab/],
    [{ type: 'click', selectors: ['aria/Button without a role'] }, /step 2.*support/],
    [{ type: 'navigate', url: 'https://example.test/' }, /step 2.*more than one origin/],
    [{ type: 'click', selectors: ['a'], assertedEvents: [{ type: 'navigation' }] }, /step 2.*with a URL/],
  ]) {
    assert.throws(() => normalize({ steps: [nav, step] }, expected), pattern);
  }
});

test('rejects malformed expectations and unsupported app URLs', () => {
  assert.throws(() => normalize({ steps: [nav] }, { ...expected, value: 42 }), /Expected value/);
  assert.throws(() => normalize({ steps: [nav] }, { ...expected, kind: 'text', locator: null }), /Locator/);
  for (const value of ['about:blank', 'file:///tmp/demo', 'https://user:pass@example.test/', 'example.test']) {
    assert.throws(() => parseEndpoint(value), /HTTP/);
  }
});
