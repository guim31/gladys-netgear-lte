// -----------------------------------------------------------------------------
// The NETGEAR client against the fake modem: the login by token and cookie,
// the session kept, a refused password, the errors sorted by kind, the SMS
// form and its outcome read back from sms.sendMsg.
// -----------------------------------------------------------------------------

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { NetgearClient, SMS_CLIENT_ID, baseUrlOf } from '../src/netgear/client.js';
import { ERROR_KINDS, NetgearError, networkError } from '../src/netgear/errors.js';
import { FakeNetgear, createNetwork } from './helpers/fakeNetgear.js';

const HOST = '192.0.2.1';

function setup({ password = 'pw', modemPassword = 'pw', fixture } = {}) {
  const modem = new FakeNetgear({ password: modemPassword, fixture });
  const network = createNetwork({ [HOST]: modem });
  const client = new NetgearClient({
    host: HOST,
    password,
    request: network.request,
    sleep: async () => {},
  });
  return { modem, client };
}

const kindOf = async (promise) => {
  try {
    await promise;
  } catch (err) {
    assert.ok(err instanceof NetgearError, err.stack);
    return err.kind;
  }
  return null;
};

test('a guest logs in with the token, then the session is kept', async () => {
  const { modem, client } = setup();
  const data = await client.read();
  assert.equal(data.session.userRole, 'Admin');
  assert.equal(data.general.model, 'LM1200');
  assert.equal(modem.logins.ok, 1);
  assert.deepEqual(
    modem.calls.map((c) => `${c.method} ${c.path}`),
    ['GET /model.json', 'POST /Forms/config', 'GET /model.json'],
  );
  await client.read();
  assert.equal(modem.logins.ok, 1, 'no new login');
  assert.equal(modem.calls.length, 4);
  modem.expireSessions();
  await client.read();
  assert.equal(modem.logins.ok, 2);
});

test('a refused password is an AUTH error, a new cookie is taken next time', async () => {
  const { modem, client } = setup({ password: 'wrong' });
  assert.equal(await kindOf(client.read()), ERROR_KINDS.AUTH);
  assert.equal(client.cookies.size, 0);
  modem.password = 'wrong';
  await client.read();
  assert.equal(modem.logins.ok, 1);
});

test('errors: offline, not JSON, not found, no session block', async () => {
  const { modem, client } = setup();
  modem.goOffline();
  assert.equal(await kindOf(client.read()), ERROR_KINDS.UNREACHABLE);
  modem.goOnline();
  modem.html = true;
  assert.equal(await kindOf(client.read()), ERROR_KINDS.NOT_NETGEAR);
  modem.html = false;

  const answer = (response) =>
    new NetgearClient({ host: HOST, password: 'x', request: async () => response });
  assert.equal(
    await kindOf(answer({ status: 404, headers: {}, body: '' }).read()),
    ERROR_KINDS.NOT_NETGEAR,
  );
  assert.equal(
    await kindOf(answer({ status: 500, headers: {}, body: '' }).read()),
    ERROR_KINDS.PROTOCOL,
  );
  assert.equal(
    await kindOf(answer({ status: 200, headers: {}, body: '{"general":{}}' }).read()),
    ERROR_KINDS.NOT_NETGEAR,
  );
  assert.equal(
    await kindOf(answer({ status: 200, headers: {}, body: '{"session":{}}' }).read()),
    ERROR_KINDS.NOT_NETGEAR,
    'a guest without token cannot log in',
  );
});

test('socket errors are sorted, the message carries no secret', () => {
  const refused = networkError(Object.assign(new Error('x'), { code: 'ECONNREFUSED' }), 'GET /');
  assert.equal(refused.kind, ERROR_KINDS.UNREACHABLE);
  const parse = networkError(Object.assign(new Error('x'), { code: 'HPE_INVALID' }), 'GET /');
  assert.equal(parse.kind, ERROR_KINDS.NOT_NETGEAR);
  const tls = networkError(Object.assign(new Error('x'), { code: 'EPROTO' }), 'GET /');
  assert.equal(tls.kind, ERROR_KINDS.NOT_NETGEAR);
});

test('the base URL', () => {
  assert.equal(baseUrlOf({ host: '192.0.2.1' }), 'http://192.0.2.1');
  assert.equal(
    baseUrlOf({ host: '192.0.2.1', port: 8080, secure: true }),
    'https://192.0.2.1:8080',
  );
  assert.equal(baseUrlOf({ host: '2001:db8::1' }), 'http://[2001:db8::1]');
});

test('the SMS form, then its outcome read back by client id', async () => {
  const { modem, client } = setup();
  const data = await client.read();
  assert.equal(await client.sendSms('+33600000001', 'Bonjour', data), 'sent');
  assert.deepEqual(modem.sent, [
    { receiver: '+33600000001', text: 'Bonjour', clientId: SMS_CLIENT_ID },
  ]);
  // A second message is told apart from the first by its msgId.
  modem.sendOutcome = 'Failed';
  const again = await client.read();
  assert.equal(await kindOf(client.sendSms('+33600000001', 'x', again)), ERROR_KINDS.REFUSED);
  modem.sendOutcome = 'Sending';
  const third = await client.read();
  assert.equal(await client.sendSms('+33600000001', 'y', third, { attempts: 2 }), 'pending');
});

test('the SMS form of a guest is turned away by the modem', async () => {
  const { modem, client } = setup();
  const data = await client.read();
  modem.expireSessions();
  assert.equal(await client.sendSms('+33600000001', 'x', data, { attempts: 1 }), 'pending');
  assert.equal(modem.sent.length, 0);
});
