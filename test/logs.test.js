// -----------------------------------------------------------------------------
// What the integration writes at the default level (info): the lifecycle
// only. A normal reading writes nothing, a failure that repeats is logged
// once, and its end once. Never the password, the token, the session cookie,
// a phone number nor an SMS text, even at debug.
// -----------------------------------------------------------------------------

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PASSWORD, baseConfig, createAll, createWorld, later } from './helpers/world.js';

/** Capture the lines of the SDK logger at the given LOG_LEVEL. */
function captureLogs(t, level = 'info') {
  const previous = process.env.LOG_LEVEL;
  process.env.LOG_LEVEL = level;
  t.after(() => {
    process.env.LOG_LEVEL = previous;
  });
  const lines = [];
  const record =
    (stream) =>
    (...args) =>
      lines.push({
        stream,
        text: args.map((arg) => (arg instanceof Error ? arg.stack : String(arg))).join(' '),
      });
  t.mock.method(console, 'log', record('out'));
  t.mock.method(console, 'error', record('err'));
  return { lines, clear: () => lines.splice(0), texts: () => lines.map((line) => line.text) };
}

async function world(t, options = {}) {
  const w = await createWorld(options);
  t.after(() => w.app.stop());
  return w;
}

test('a normal reading cycle writes nothing at info, an SMS received neither', async (t) => {
  const logs = captureLogs(t);
  const w = await world(t);
  assert.ok(
    logs.texts().some((text) => text.includes('connected (firmware NTG9X07C_20.06.09.00)')),
    'the start is logged',
  );
  await createAll(w);
  logs.clear();
  for (let i = 0; i < 5; i += 1) {
    w.modem.set('wwan.signalStrength.rsrp', -90 - i);
    if (i === 2) {
      w.modem.receive('+33600000009', 'Code 1234');
    }
    if (i === 3) {
      w.modem.expireSessions();
    }
    await later(w, 1);
  }
  assert.deepEqual(logs.texts(), []);
});

test('a modem that stays down is logged once, and once when it is back', async (t) => {
  const logs = captureLogs(t);
  const w = await world(t);
  logs.clear();
  w.modem.goOffline();
  for (let i = 0; i < 6; i += 1) {
    await later(w, 1);
  }
  assert.equal(logs.lines.length, 1, logs.texts().join('\n'));
  assert.equal(logs.lines[0].stream, 'err');
  logs.clear();
  w.modem.goOnline();
  await later(w, 1);
  await later(w, 1);
  assert.equal(logs.lines.length, 1, logs.texts().join('\n'));
  assert.match(logs.lines[0].text, /connection restored/);
});

test('a refused password is logged once and never written', async (t) => {
  const logs = captureLogs(t);
  await world(t, { config: baseConfig({ password: 'wrong-password-123' }) });
  const warnings = logs.lines.filter((line) => line.stream === 'err');
  assert.equal(warnings.length, 1, logs.texts().join('\n'));
  assert.ok(!logs.texts().join('\n').includes('wrong-password-123'));
});

test('one line per transition of the mobile data, one per SMS sent', async (t) => {
  const logs = captureLogs(t);
  const w = await world(t, { config: baseConfig({ allow_sms: true }) });
  logs.clear();
  w.modem.set('wwan.connection', 'Disconnected');
  await later(w, 1);
  await later(w, 1);
  assert.equal(logs.lines.length, 1, logs.texts().join('\n'));
  assert.match(logs.texts()[0], /mobile data disconnected/);
  logs.clear();
  await w.fake.sceneAction('send_sms', { number: '+33600000001', message: 'Secret message' });
  assert.equal(logs.lines.length, 1, logs.texts().join('\n'));
  assert.match(logs.texts()[0], /SMS sent/);
});

test('LOG_LEVEL=debug: no password, token, cookie, phone number nor SMS text, ever', async (t) => {
  const logs = captureLogs(t, 'debug');
  const forms = [];
  const w = await world(t, { config: baseConfig({ allow_sms: true }) });
  const handle = w.modem.handle.bind(w.modem);
  const cookies = [];
  w.modem.handle = (url, options) => {
    if (options.body) {
      forms.push(new URLSearchParams(options.body));
    }
    const response = handle(url, options);
    cookies.push(...(response.headers?.['set-cookie'] ?? []));
    return response;
  };
  await createAll(w);
  w.modem.receive('+33600000009', 'Texte privé 4242');
  await later(w, 1);
  w.modem.expireSessions();
  w.modem.goOffline();
  await later(w, 1);
  w.modem.goOnline();
  await later(w, 1);
  await w.fake.action('test_connection', {});
  await w.fake.sceneAction('send_sms', { number: '+33600000001', message: 'Autre secret' });
  const text = logs.texts().join('\n');
  assert.match(text, /\[DEBUG\]/);
  for (const secret of [
    PASSWORD,
    w.modem.token,
    ...cookies.map((cookie) => cookie.split(';')[0].split('=')[1]),
    '+33600000009',
    '+33600000001',
    'Texte privé',
    'Autre secret',
  ]) {
    assert.ok(!text.includes(secret), `never "${secret}"`);
  }
  assert.ok(forms.length >= 2, 'a login and an SMS');
  assert.ok(cookies.length >= 1);
  for (const form of forms) {
    for (const key of ['session.password', 'token']) {
      if (form.get(key)) {
        assert.ok(!text.includes(form.get(key)), `never the ${key} field`);
      }
    }
  }
});
