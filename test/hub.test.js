// -----------------------------------------------------------------------------
// The hub against the fake modem and the SDK's fake Gladys: states,
// republication on device creation, triggers (SMS, mobile data), the SMS
// sending and its guards, the wait after a refused password, the connection
// status, the session kept between readings.
// -----------------------------------------------------------------------------

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { MAX_SMS_LENGTH, TRIGGERS } from '../src/hub.js';
import {
  FakeNetgear,
  PASSWORD,
  baseConfig,
  createAll,
  createWorld,
  ids,
  later,
} from './helpers/world.js';

async function world(t, options) {
  const w = await createWorld(options);
  t.after(() => w.app.stop());
  return w;
}

const events = (w, key) => w.fake.sceneEvents.filter((event) => event.key === key);

test('the states of the modem, published once added, then only the changes', async (t) => {
  const w = await world(t);
  const id = ids(w.gladys);
  assert.equal(w.fake.lastState(id.feature('rsrp')), undefined, 'nothing before the add');
  await createAll(w);
  assert.equal(w.fake.lastState(id.feature('signal_bars')), 2);
  assert.equal(w.fake.lastState(id.feature('rsrp')), -113);
  assert.equal(w.fake.lastState(id.feature('rsrq')), -20);
  assert.equal(w.fake.lastState(id.feature('radio_quality')), 52);
  assert.equal(w.fake.lastState(id.feature('network_type')), '4G');
  assert.equal(w.fake.lastState(id.feature('operator')), 'T-Mobile');
  assert.equal(w.fake.lastState(id.feature('connected')), 1);
  assert.equal(w.fake.lastState(id.feature('roaming')), 0);
  assert.equal(w.fake.lastState(id.feature('wan_connected')), 0);
  assert.equal(w.fake.lastState(id.feature('cycle_data')), 0.04);
  assert.equal(w.fake.lastState(id.feature('unread_sms')), 1);
  assert.equal(w.fake.lastState(id.feature('temperature')), 30);
  const count = w.fake.states.length;
  await later(w, 1);
  assert.equal(w.fake.states.length, count, 'nothing changed, nothing published');
  w.modem.set('wwan.signalStrength.rsrp', -101);
  await later(w, 1);
  assert.equal(w.fake.states.length, count + 1);
  assert.equal(w.fake.lastState(id.feature('rsrp')), -101);
  // The heartbeat publishes everything again after 6 hours.
  await later(w, 6 * 60);
  assert.ok(w.fake.states.length > count + 5);
});

test('an RSSI of 0 (not measured on LTE) is no feature, a real one is', async (t) => {
  const w = await world(t);
  const keys = () =>
    w.fake.discoveredDevices[0].features.map((f) => f.external_id.split(':').pop());
  assert.ok(!keys().includes('rssi'));
  w.modem.set('wwan.signalStrength.rssi', -71);
  await later(w, 1);
  assert.ok(keys().includes('rssi'));
  w.modem.set('wwan.signalStrength.rssi', 0);
  await later(w, 1);
  assert.ok(keys().includes('rssi'), 'a feature never disappears again');
});

test('a modem without Ethernet failover has no WAN feature', async (t) => {
  const w = await world(t, { deviceOptions: { fixture: 'mr1100' } });
  const device = w.fake.discoveredDevices[0];
  assert.equal(device.name, 'NETGEAR MR1100');
  assert.equal(device.external_id, w.gladys.externalIds('modem', '4GR1100000001').device);
  const keys = device.features.map((f) => f.external_id.split(':').pop());
  assert.ok(!keys.includes('wan_connected'));
  assert.ok(keys.includes('rssi'));
});

test('no service: the network type says so, in the language of the names', async (t) => {
  const w = await world(t, { config: baseConfig({ language: 'fr' }) });
  await createAll(w);
  w.modem.set('wwan.connectionText', '');
  w.modem.set('wwan.currentPSserviceType', 'NoService');
  await later(w, 1);
  assert.equal(w.fake.lastState(ids(w.gladys).feature('network_type')), 'Pas de service');
});

test('the device id is the serial number, else the IMEI, else the address', async (t) => {
  const w = await world(t);
  assert.equal(w.fake.discoveredDevices[0].external_id, ids(w.gladys).device);
  assert.equal(w.fake.discoveredDevices[0].name, 'NETGEAR LM1200');
  assert.equal(w.fake.discoveredDevices[0].should_poll, false);

  const imei = new FakeNetgear({ password: PASSWORD });
  imei.set('general.FSN', '');
  const byImei = await world(t, { device: imei });
  assert.equal(
    byImei.fake.discoveredDevices[0].external_id,
    byImei.gladys.externalIds('modem', '123456789012345').device,
  );

  const bare = new FakeNetgear({ password: PASSWORD });
  bare.set('general.FSN', '');
  bare.set('general.IMEI', '');
  const byHost = await world(t, { device: bare });
  assert.deepEqual(byHost.fake.discoveredDevices, [], 'no address id at once');
  for (let i = 0; i < 3; i += 1) {
    await later(byHost, 1);
  }
  assert.equal(
    byHost.fake.discoveredDevices[0].external_id,
    byHost.gladys.externalIds('modem', 'host-192-0-2-1').device,
  );
});

test('a serial number hidden for one reading keeps the identity', async (t) => {
  const w = await world(t);
  w.modem.set('general.FSN', '');
  w.modem.set('general.IMEI', '');
  await later(w, 1);
  assert.equal(w.hub.modem.id, 'FFFFFFFFFFFFF');
  assert.deepEqual(
    w.fake.discoveredDevices.map((d) => d.external_id),
    [ids(w.gladys).device],
  );
});

test('SMS received: one event per new message, never for the old ones', async (t) => {
  const w = await world(t);
  assert.deepEqual(events(w, TRIGGERS.SMS), [], 'the messages present at start are no news');
  w.modem.receive('+33600000009', 'Alarme : porte du garage');
  await later(w, 1);
  w.modem.receive('+33600000008', 'Deuxième', '01/12/26 08:05:00 PM');
  w.modem.receive('+33600000007', 'Troisième');
  await later(w, 1);
  assert.deepEqual(
    events(w, TRIGGERS.SMS).map((event) => event.data),
    [
      { sender: '+33600000009', text: 'Alarme : porte du garage', date: '2026-12-01 10:30:00' },
      { sender: '+33600000008', text: 'Deuxième', date: '2026-12-01 20:05:00' },
      { sender: '+33600000007', text: 'Troisième', date: '2026-12-01 10:30:00' },
    ],
  );
  await later(w, 1);
  assert.equal(events(w, TRIGGERS.SMS).length, 3, 'nothing new, nothing fired');
});

test('an id reused after the inbox was emptied is a new message', async (t) => {
  const w = await world(t);
  w.modem.set('sms.msgs', [{}]);
  await later(w, 1);
  w.modem.receive('+33600000009', 'Nouveau');
  await later(w, 1);
  assert.equal(events(w, TRIGGERS.SMS).length, 1);
  assert.equal(events(w, TRIGGERS.SMS)[0].data.text, 'Nouveau');
});

test('an inbox not ready yet fires nothing, even when it fills again', async (t) => {
  const w = await world(t);
  const msgs = w.modem.data.sms.msgs;
  w.modem.set('sms.ready', false);
  w.modem.set('sms.msgs', [{}]);
  await later(w, 1);
  w.modem.set('sms.ready', true);
  w.modem.set('sms.msgs', msgs);
  await later(w, 1);
  assert.equal(events(w, TRIGGERS.SMS).length, 0);
});

test('mobile data lost and restored, with the length of the outage', async (t) => {
  const w = await world(t);
  w.modem.set('wwan.connection', 'Disconnected');
  await later(w, 1);
  w.modem.set('wwan.connection', 'Connected');
  await later(w, 7);
  assert.deepEqual(events(w, TRIGGERS.LOST)[0].data, { network_type: '4G' });
  assert.deepEqual(events(w, TRIGGERS.RESTORED)[0].data, {
    network_type: '4G',
    down_minutes: 7,
  });
  assert.equal(events(w, TRIGGERS.LOST).length, 1);
});

test('a transitional connection state fires nothing, a real drop does', async (t) => {
  const w = await world(t);
  w.modem.set('wwan.connection', 'Connecting');
  await later(w, 1);
  w.modem.set('wwan.connection', 'Connected');
  await later(w, 1);
  assert.equal(events(w, TRIGGERS.LOST).length, 0);
  w.modem.set('wwan.connection', 'Disconnecting');
  await later(w, 1);
  w.modem.set('wwan.connection', 'Disconnected');
  await later(w, 1);
  assert.equal(events(w, TRIGGERS.LOST).length, 1);
});

test('the session is kept: one login, then a new one once the modem forgot it', async (t) => {
  const w = await world(t);
  await later(w, 1);
  await later(w, 1);
  assert.equal(w.modem.logins.ok, 1);
  w.modem.expireSessions();
  await later(w, 1);
  assert.equal(w.modem.logins.ok, 2);
  assert.equal(w.fake.connectionStatus.connected, true);
});

test('send_sms: refused while not allowed, sent when allowed', async (t) => {
  const off = await world(t);
  const refused = await off.fake.sceneAction('send_sms', { number: '+33600000001', message: 'x' });
  assert.equal(refused.success, false);
  assert.match(refused.error.fr, /Autoriser l'envoi de SMS/);
  assert.equal(off.modem.sent.length, 0);

  const on = await world(t, { config: baseConfig({ allow_sms: true }) });
  const ack = await on.fake.sceneAction('send_sms', {
    number: '+33 6 00 00 00 01',
    message: 'Fuite détectée',
  });
  assert.equal(ack.success, true, JSON.stringify(ack.error));
  assert.deepEqual(ack.data.outputs, { status: 'sent' });
  assert.deepEqual(on.modem.sent[0], {
    receiver: '+33600000001',
    text: 'Fuite détectée',
    clientId: 'gladys-netgear-lte',
  });
});

test('send_sms: pending while the modem says nothing, red when it fails', async (t) => {
  const w = await world(t, { config: baseConfig({ allow_sms: true }) });
  w.modem.sendOutcome = 'Sending';
  const pending = await w.fake.sceneAction('send_sms', { number: '+33600000001', message: 'x' });
  assert.equal(pending.success, true);
  assert.deepEqual(pending.data.outputs, { status: 'pending' });
  w.modem.sendOutcome = 'Failed';
  const failed = await w.fake.sceneAction('send_sms', { number: '+33600000001', message: 'y' });
  assert.equal(failed.success, false);
  assert.equal(failed.error.fr, 'Le modem a refusé la commande.');
});

test('send_sms: a bad number, an empty or too long message, sending turned off', async (t) => {
  const w = await world(t, { config: baseConfig({ allow_sms: true }) });
  const cases = [
    [{ number: 'abc', message: 'x' }, /Numéro invalide/],
    [{ number: '+33600000001', message: '  ' }, /vide/],
    [{ number: '+33600000001', message: 'x'.repeat(MAX_SMS_LENGTH + 1) }, /trop long/],
  ];
  for (const [fields, expected] of cases) {
    const ack = await w.fake.sceneAction('send_sms', fields);
    assert.equal(ack.success, false);
    assert.match(ack.error.fr, expected);
  }
  w.modem.set('sms.sendEnabled', false);
  const ack = await w.fake.sceneAction('send_sms', { number: '+33600000001', message: 'x' });
  assert.equal(ack.success, false);
  assert.match(ack.error.fr, /n'autorise pas l'envoi/);
  assert.equal(w.modem.sent.length, 0);
});

test('a wrong password: status in four languages, one try per half hour', async (t) => {
  const w = await world(t, { config: baseConfig({ password: 'wrong-password' }) });
  const status = w.fake.connectionStatus;
  assert.equal(status.connected, false);
  assert.deepEqual(Object.keys(status.message).sort(), ['de', 'en', 'es', 'fr']);
  assert.equal(status.message.fr, 'Mot de passe refusé par le modem.');
  for (let i = 0; i < 5; i += 1) {
    await later(w, 5);
  }
  assert.equal(w.modem.logins.failed, 1, 'no new try within the half hour');
  await later(w, 6);
  assert.equal(w.modem.logins.failed, 2);
  // Saving the configuration tries at once.
  await w.fake.configUpdated(baseConfig({ password: PASSWORD }));
  assert.equal(w.fake.connectionStatus.connected, true);
});

test('send_sms keeps the wait after a refused password', async (t) => {
  const w = await world(t, { config: baseConfig({ allow_sms: true, password: 'wrong' }) });
  for (let i = 0; i < 5; i += 1) {
    const ack = await w.fake.sceneAction('send_sms', { number: '+33600000001', message: 'x' });
    assert.equal(ack.success, false);
    assert.equal(ack.error.fr, 'Mot de passe refusé par le modem.');
  }
  assert.equal(w.modem.logins.failed, 1, 'only the first reading tried');
});

test('a refused password met by send_sms starts the same wait', async (t) => {
  const w = await world(t, { config: baseConfig({ allow_sms: true }) });
  w.modem.password = 'changed';
  w.modem.expireSessions();
  await w.fake.sceneAction('send_sms', { number: '+33600000001', message: 'x' });
  await w.fake.sceneAction('send_sms', { number: '+33600000001', message: 'x' });
  await later(w, 5);
  assert.equal(w.modem.logins.failed, 1);
  assert.equal(w.fake.connectionStatus.connected, false);
});

test('not a NETGEAR modem, or a modem that stops answering', async (t) => {
  const w = await world(t);
  await createAll(w);
  w.modem.html = true;
  await later(w, 1);
  assert.match(w.fake.connectionStatus.message.en, /No NETGEAR LTE web interface/);
  w.modem.html = false;
  w.modem.goOffline();
  await later(w, 1);
  assert.equal(w.fake.connectionStatus.message.fr, 'Le modem ne répond pas à cette adresse.');
  assert.equal(w.fake.transports.at(-1).transport, 'unreachable');
  w.modem.goOnline();
  await later(w, 1);
  assert.equal(w.fake.connectionStatus.connected, true);
  assert.equal(w.fake.transports.at(-1).transport, 'local');
});

test('missing address or password: a clear status, no request', async (t) => {
  const w = await world(t, { config: { host: '', password: '' } });
  assert.match(w.fake.connectionStatus.message.en, /address of your NETGEAR modem/);
  const bad = await world(t, { config: { host: 'ftp://x', password: 'x' } });
  assert.match(bad.fake.connectionStatus.message.en, /Address not understood/);
  const noPw = await world(t, { config: { host: '192.0.2.1', password: '' } });
  assert.match(noPw.fake.connectionStatus.message.en, /password/);
  assert.equal(w.modem.calls.length + bad.modem.calls.length + noPw.modem.calls.length, 0);
});

test('test_connection: a report in four languages, red when it fails', async (t) => {
  const w = await world(t);
  const ack = await w.fake.action('test_connection', {});
  assert.equal(ack.success, true);
  assert.match(
    ack.data.message.fr,
    /Connecté à NETGEAR LM1200 \(firmware NTG9X07C_20\.06\.09\.00\)/,
  );
  assert.match(ack.data.message.en, /Network: 4G, T-Mobile/);
  assert.match(ack.data.message.en, /Ethernet WAN: not connected/);
  w.modem.goOffline();
  const failed = await w.fake.action('test_connection', {});
  assert.equal(failed.success, false);
  assert.equal(failed.error.fr, 'Le modem ne répond pas à cette adresse.');
});

test('onDeviceCreated publishes the states again and refreshes the widget', async (t) => {
  const w = await world(t);
  await createAll(w);
  const refreshes = w.fake.widgetRefreshes?.length ?? 0;
  const count = w.fake.states.length;
  await w.fake.deviceCreated(w.fake.discoveredDevices[0]);
  assert.ok(w.fake.states.length >= count + 10);
  if (w.fake.widgetRefreshes) {
    assert.ok(w.fake.widgetRefreshes.length > refreshes);
  }
});

test('another modem at the same address, after an outage, is a new device', async (t) => {
  const w = await world(t);
  w.modem.goOffline();
  await later(w, 1);
  w.network.modems['192.0.2.1'] = new FakeNetgear({ fixture: 'mr1100', password: PASSWORD });
  await later(w, 1);
  assert.equal(w.hub.modem.model, 'MR1100');
  assert.equal(
    w.fake.discoveredDevices[0].external_id,
    w.gladys.externalIds('modem', '4GR1100000001').device,
  );
});

test('a long SMS fires with its text cut to what the core accepts', async (t) => {
  const w = await world(t);
  w.modem.receive('+33600000009', 'a'.repeat(1200));
  await later(w, 1);
  assert.equal(events(w, TRIGGERS.SMS)[0].data.text.length, 1000);
});
