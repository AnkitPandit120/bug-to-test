const locatorKinds = new Set(['css', 'xpath', 'text', 'testId', 'role']);
const checks = new Set(['visible', 'hidden', 'text', 'containsText', 'value', 'checked', 'css']);
const actions = new Set(['click', 'doubleClick', 'change', 'hover']);
const buttons = { primary: 'left', auxiliary: 'middle', secondary: 'right' };
const modifiers = new Set(['Alt', 'Control', 'Meta', 'Shift']);

function string(value, name, allowEmpty = false) {
  if (typeof value !== 'string' || (!allowEmpty && !value.trim())) {
    throw new Error(name + ' must be a string' + (allowEmpty ? '.' : ' with content.'));
  }
  return value;
}

function object(value, name) {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) {
    throw new Error(name + ' must be an object.');
  }
  return value;
}

function locator(value) {
  object(value, 'Locator');
  if (!locatorKinds.has(value.kind)) throw new Error('Unsupported locator kind: ' + value.kind);
  const kind = value.kind;
  if (kind === 'role') {
    return { kind, role: string(value.role, 'Role'), name: string(value.name, 'Accessible name') };
  }
  return { kind, value: string(value.value, 'Locator value') };
}

function recordedLocator(segment) {
  string(segment, 'Recorded selector');
  if (segment.startsWith('aria/')) {
    const match = /^(.*)\[role="([a-z]+)"\]$/u.exec(segment.slice(5));
    return match?.[1] ? { kind: 'role', name: match[1], role: match[2] } : null;
  }
  for (const kind of ['text', 'xpath', 'pierce', 'css']) {
    if (segment.startsWith(kind + '/')) {
      return locator({ kind: kind === 'pierce' ? 'css' : kind, value: segment.slice(kind.length + 1) });
    }
  }
  return { kind: 'css', value: segment };
}

function recordedSelectors(selectors) {
  if (!Array.isArray(selectors) || !selectors.length) throw new Error('Missing recorded selectors.');
  const attempts = selectors.map((item) => (Array.isArray(item) ? item : [item]).map(recordedLocator))
    .filter((chain) => chain.length && chain.every(Boolean));
  if (!attempts.length) throw new Error('No supported selectors. Add a CSS, named ARIA role, or text selector.');
  return attempts;
}

export function parseEndpoint(value) {
  let endpoint;
  try {
    endpoint = new URL(value);
  } catch {
    throw new Error('Expected an absolute HTTP(S) app URL.');
  }
  if (!['http:', 'https:'].includes(endpoint.protocol) || endpoint.username || endpoint.password) {
    throw new Error('Expected an HTTP(S) app URL without credentials.');
  }
  return endpoint;
}

export function normalize(recording, expectation) {
  object(recording, 'Recording');
  object(expectation, 'Expectation');
  const title = string(expectation.title ?? recording.title ?? 'Recorded regression', 'Test title');
  if (!checks.has(expectation.kind)) throw new Error('Unsupported expectation kind: ' + expectation.kind);
  const expected = { kind: expectation.kind, locator: locator(expectation.locator) };
  if (['text', 'containsText', 'value', 'css'].includes(expected.kind)) {
    expected.value = string(expectation.value, 'Expected value', expected.kind !== 'containsText');
  }
  if (expected.kind === 'css') {
    expected.property = string(expectation.property, 'CSS property');
    if (!/^(?:--)?[a-z][a-z0-9-]*$/iu.test(expected.property)) throw new Error('Invalid CSS property name.');
  }
  if (!Array.isArray(recording.steps) || !recording.steps.length || recording.steps.length > 100) {
    throw new Error('Provide a Recorder flow with 1 to 100 steps.');
  }

  let origin;
  let viewport;
  const held = new Set();
  const steps = [];
  function pathFor(url) {
    const parsed = parseEndpoint(url);
    origin ??= parsed.origin;
    if (origin !== parsed.origin) throw new Error('Recording navigates to more than one origin.');
    return parsed.pathname + parsed.search + parsed.hash;
  }

  for (const [index, step] of recording.steps.entries()) {
    try {
      object(step, 'Step');
      if ((step.target && step.target !== 'main') || (step.frame && (!Array.isArray(step.frame) || step.frame.length))) {
        throw new Error('Only the main tab and frame are supported.');
      }
      const { type } = step;
      if (type === 'setViewport') {
        if (steps.length || viewport) throw new Error('Set the viewport once at the beginning.');
        if (![step.width, step.height].every((n) => Number.isInteger(n) && n > 0 && n <= 4096)
          || step.isMobile || step.hasTouch || (step.deviceScaleFactor && step.deviceScaleFactor !== 1)) {
          throw new Error('Only a desktop viewport with device scale 1 is supported.');
        }
        viewport = { width: step.width, height: step.height };
        continue;
      }
      if (!steps.length && type !== 'navigate') throw new Error('The first browser action must navigate.');
      const action = { type };
      if (type === 'navigate') {
        action.path = pathFor(step.url);
      } else if (actions.has(type)) {
        action.selectors = recordedSelectors(step.selectors);
        if (type === 'change') action.value = string(step.value, 'Recorded input', true);
        if (type === 'click' || type === 'doubleClick') {
          if (step.deviceType && step.deviceType !== 'mouse') throw new Error('Only mouse clicks are supported.');
          const button = step.button ?? 'primary';
          if (!Object.hasOwn(buttons, button)) throw new Error('Unsupported mouse button.');
          action.button = buttons[button];
          if (step.duration !== undefined) {
            if (!Number.isFinite(step.duration) || step.duration < 0 || step.duration > 1000) {
              throw new Error('Click duration must be between 0 and 1000 milliseconds.');
            }
            action.delay = step.duration;
          }
          if (Number.isFinite(step.offsetX) && Number.isFinite(step.offsetY)) {
            action.position = { x: step.offsetX, y: step.offsetY };
          }
        }
      } else if (type === 'scroll') {
        action.x = step.x ?? 0;
        action.y = step.y ?? 0;
        if (![action.x, action.y].every(Number.isFinite)) throw new Error('Scroll offsets must be finite numbers.');
        if (step.selectors) action.selectors = recordedSelectors(step.selectors);
      } else if (type === 'keyDown' || type === 'keyUp') {
        action.key = string(step.key, 'Recorded key');
        if (type === 'keyDown') {
          // Recorder emits printable key pairs as well as the resulting change.
          // Keep a single source of typed field text and retain shortcut keys.
          const nextAction = recording.steps.slice(index + 1).find((next) => !['keyDown', 'keyUp'].includes(next?.type));
          action.skip = nextAction?.type === 'change' && [...action.key].length === 1
            && !['Control', 'Meta', 'Alt'].some((key) => held.has(key));
          if (!action.skip) held.add(action.key);
        } else if (held.has(action.key)) {
          held.delete(action.key);
        } else {
          action.skip = true;
        }
      } else {
        throw new Error('Unsupported action "' + type + '". Export a flow with supported steps or simplify the recording.');
      }
      if (step.assertedEvents !== undefined && !Array.isArray(step.assertedEvents)) {
        throw new Error('Expected recorded navigation events to be an array.');
      }
      const events = step.assertedEvents ?? [];
      if (events.length > 1 || events.some((event) => event?.type !== 'navigation' || !event.url)) {
        throw new Error('Only one asserted navigation with a URL is supported per step.');
      }
      if (events.length) action.arrivesAt = pathFor(events[0].url);
      if (action.skip) {
        if (action.arrivesAt) throw new Error('A skipped printable key asserted a navigation.');
        continue;
      }
      steps.push(action);
    } catch (error) {
      throw new Error('Recording step ' + (index + 1) + ': ' + error.message, { cause: error });
    }
  }
  if (!origin) throw new Error('The recording has no page navigation.');
  if ([...held].some((key) => modifiers.has(key))) throw new Error('Recording ends with a held modifier key.');
  return { title, origin, viewport, steps, expected };
}
