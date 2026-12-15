import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_CONFIG, normalizeConfig, parseAddress } from '../src/config.js';

test('addresses: bare, with port, copied from the browser, refused', () => {
  assert.deepEqual(parseAddress('192.0.2.1'), { host: '192.0.2.1', port: null, secure: false });
  assert.deepEqual(parseAddress(' 192.0.2.1:8080 '), {
    host: '192.0.2.1',
    port: 8080,
    secure: false,
  });
  assert.deepEqual(parseAddress('https://192.0.2.1/index.html#login'), {
    host: '192.0.2.1',
    port: null,
    secure: true,
  });
  assert.equal(parseAddress('ftp://192.0.2.1'), null);
  assert.equal(parseAddress('http://admin:pw@192.0.2.1'), null);
  assert.equal(parseAddress(''), null);
  assert.equal(parseAddress(42), null);
});

test('normalization: defaults, intervals, booleans, language', () => {
  const config = normalizeConfig({});
  assert.equal(config.host, null);
  assert.equal(config.invalidHost, false);
  assert.equal(config.pollIntervalMs, 30_000);
  assert.equal(config.allowSms, false);
  assert.equal(config.language, DEFAULT_CONFIG.language);
  const set = normalizeConfig({
    host: 'x y',
    password: ' p ',
    poll_interval: 300,
    allow_sms: 'true',
    language: 'es',
  });
  assert.equal(set.invalidHost, true);
  assert.equal(set.password, ' p ', 'kept as typed');
  assert.equal(set.pollIntervalMs, 300_000);
  assert.equal(set.allowSms, true);
  assert.equal(set.language, 'es');
  assert.equal(normalizeConfig({ poll_interval: '7' }).pollIntervalMs, 30_000);
  assert.equal(normalizeConfig(null).language, 'fr');
});
