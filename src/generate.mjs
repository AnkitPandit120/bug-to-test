const quote = JSON.stringify;

const fallback = `async function targetFor(candidates: Locator[]): Promise<Locator> {
  const deadline = Date.now() + actionTimeout;
  do {
    for (const candidate of candidates) {
      if (await candidate.count() === 1 && await candidate.isVisible()) return candidate;
    }
    await new Promise((resolve) => setTimeout(resolve, 100));
  } while (Date.now() < deadline);
  throw new Error('No recorded selector identified one visible action target.');
}`;

function locator(root, { kind, value, role, name }) {
  switch (kind) {
    case 'role': return root + '.getByRole(' + quote(role) + ', { name: ' + quote(name) + ', exact: true })';
    case 'text': return root + '.getByText(' + quote(value) + ', { exact: true })';
    case 'testId': return root + '.getByTestId(' + quote(value) + ')';
    case 'css': return root + '.locator(' + quote('css=' + value) + ')';
    case 'xpath': return root + '.locator(' + quote('xpath=' + value) + ')';
    default: throw new Error('Unrecognized normalized locator.');
  }
}

function renderStep(step, index) {
  const label = quote('Recorded step ' + (index + 1) + ' (' + step.type + ')');
  const lines = ['  await test.step(' + label + ', async () => {'];
  const add = (line) => lines.push('    ' + line);
  if (step.selectors) {
    const alternatives = step.selectors.map((chain) => chain.reduce(locator, 'page'));
    // Also use the resolver for a single target to produce the same useful action error.
    add('const target = await targetFor([' + alternatives.join(', ') + ']);');
  }
  switch (step.type) {
    case 'navigate':
      add('await navigate(page, origin + ' + quote(step.path) + ');');
      break;
    case 'keyDown':
    case 'keyUp':
      add('await page.keyboard.' + (step.type === 'keyDown' ? 'down' : 'up') + '(' + quote(step.key) + ');');
      break;
    case 'change':
      add("if (await target.evaluate((element) => element.tagName === 'SELECT', undefined, { timeout: actionTimeout })) {");
      add('  await target.selectOption(' + quote(step.value) + ', { timeout: actionTimeout });');
      add('} else {');
      add('  await target.fill(' + quote(step.value) + ', { timeout: actionTimeout });');
      add('}');
      break;
    case 'scroll': {
      const location = '{ left: ' + step.x + ', top: ' + step.y + ", behavior: 'instant' as const }";
      if (step.selectors) {
        add('await target.evaluate((element, position) => element.scrollTo(position), ' + location + ', { timeout: actionTimeout });');
      } else {
        add('await page.evaluate((position) => window.scrollTo(position), ' + location + ');');
      }
      break;
    }
    case 'hover':
      add('await target.hover({ timeout: actionTimeout });');
      break;
    case 'click':
    case 'doubleClick': {
      const method = step.type === 'click' ? 'click' : 'dblclick';
      const options = ['timeout: actionTimeout', 'button: ' + quote(step.button)];
      if (step.position) options.push('position: ' + quote(step.position));
      if (step.delay !== undefined) options.push('delay: ' + step.delay);
      add('await target.' + method + '({ ' + options.join(', ') + ' });');
      break;
    }
    default:
      throw new Error('Unrecognized normalized action.');
  }
  if (step.arrivesAt) {
    add('await page.waitForURL((url) => url.href === origin + ' + quote(step.arrivesAt) + ', { timeout: actionTimeout });');
    add("await page.waitForLoadState('domcontentloaded', { timeout: actionTimeout });");
  }
  add("if (new URL(page.url()).origin !== origin) throw new Error('Replay left the selected app origin.');");
  lines.push('    checkNavigation();', '  });');
  return lines.join('\n');
}

export function render(template, { title, origin, viewport, steps, expected }) {
  const { locator: outcomeLocator, ...outcome } = expected;
  const snippets = {
    TARGET_HELPER: steps.some((step) => step.selectors) ? fallback + '\n\n' : '',
    TITLE: quote(title),
    ORIGIN: quote(origin),
    VIEWPORT: viewport ? '  await page.setViewportSize(' + quote(viewport) + ');\n' : '',
    REPLAY: steps.map(renderStep).join('\n\n'),
    EXPECTED: quote(outcome),
    EXPECT_LOCATOR: locator('page', outcomeLocator),
  };
  return template.replace(/__([A-Z_]+)__/gu, (match, key) => snippets[key] ?? match);
}
