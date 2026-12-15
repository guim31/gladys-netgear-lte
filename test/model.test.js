// -----------------------------------------------------------------------------
// What model.json means, on the fixtures: Home Assistant's LM1200 and an
// MR1100 derived from it. Missing or implausible values become null, never 0.
// -----------------------------------------------------------------------------

import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  firmwareOf,
  generationOf,
  identityOf,
  modelOf,
  parseMessages,
  parseReading,
  sentMessages,
  smsDate,
} from '../src/netgear/model.js';
import { fixture } from './helpers/fakeNetgear.js';

test('the LM1200 of Home Assistant', () => {
  const data = fixture('lm1200');
  assert.equal(modelOf(data), 'LM1200');
  assert.equal(firmwareOf(data), 'NTG9X07C_20.06.09.00');
  assert.equal(identityOf(data), 'FFFFFFFFFFFFF');
  assert.deepEqual(parseReading(data), {
    bars: 2,
    rsrp: -113,
    rsrq: -20,
    rssi: null,
    radioQuality: 52,
    generation: '4G',
    operator: 'T-Mobile',
    band: 'LTE B4',
    connected: true,
    roaming: false,
    wanConnected: false,
    backhaul: 'LTE',
    usageBytes: 42484315,
    temperature: 30,
    unreadSms: 1,
  });
});

test('the MR1100: no failover block, 4G+, a real RSSI', () => {
  const reading = parseReading(fixture('mr1100'));
  assert.equal(reading.wanConnected, null);
  assert.equal(reading.backhaul, null);
  assert.equal(reading.generation, '4G+');
  assert.equal(reading.rssi, -67);
  assert.equal(reading.usageBytes, 12_345_678_901);
});

test('an empty or partial model.json gives nulls, not zeros', () => {
  const reading = parseReading({ session: {} });
  for (const [key, value] of Object.entries(reading)) {
    assert.equal(value, null, key);
  }
  assert.equal(parseReading({ wwan: { signalStrength: { rsrp: 0, rsrq: -10 } } }).rsrq, null);
  assert.equal(
    parseReading({ failover: { supported: false, wanConnected: false } }).wanConnected,
    null,
  );
  assert.equal(identityOf({ general: { FSN: '', IMEI: '000000000000000' } }), null);
  assert.equal(identityOf({ general: { FSN: ' ', IMEI: '35-9000 00/1' } }), '35-9000001');
});

test('the network generation', () => {
  const cases = [
    [{ connectionText: '4G' }, '4G'],
    [{ connectionText: '4G+' }, '4G+'],
    [{ connectionText: 'LTE-A' }, '4G+'],
    [{ connectionText: '', currentPSserviceType: 'LTE' }, '4G'],
    [{ connectionText: '', currentPSserviceType: 'HSPA+' }, '3G'],
    [{ connectionText: '', currentPSserviceType: 'UMTS' }, '3G'],
    [{ connectionText: '', currentPSserviceType: 'EDGE' }, '2G'],
    [{ connectionText: '', currentPSserviceType: 'NR5G' }, '5G'],
    [{ connectionText: '5G' }, '5G'],
    [{ connectionText: 'Disconnected', currentPSserviceType: 'NoService' }, null],
    [{}, null],
  ];
  for (const [wwan, expected] of cases) {
    assert.equal(generationOf(wwan), expected, JSON.stringify(wwan));
  }
});

test('the SMS time, day first, month first on the MR1100', () => {
  assert.equal(smsDate('20/01/23 03:39:35 PM'), '2023-01-20 15:39:35');
  assert.equal(smsDate('20/01/23 12:05:00 AM'), '2023-01-20 00:05:00');
  assert.equal(smsDate('20/01/23 12:05:00 PM'), '2023-01-20 12:05:00');
  assert.equal(smsDate('12/01/26 09:30:15 AM', 'MR1100'), '2026-12-01 09:30:15');
  assert.equal(smsDate('01/12/26 21:30:15'), '2026-12-01 21:30:15');
  for (const bad of ['', 'yesterday', '32/01/23 03:39:35 PM', '20/01/23 13:00:00 PM', null]) {
    assert.equal(smsDate(bad), '', String(bad));
  }
});

test('the received messages skip the padding, sorted by id', () => {
  const data = fixture('lm1200');
  data.sms.msgs.unshift({ id: '7', rxTime: '', text: 'Later', sender: '+33600000009', read: true });
  assert.deepEqual(parseMessages(data), [
    { id: 1, sender: '889', text: 'text', date: '2023-01-20 15:39:35', unread: true },
    { id: 7, sender: '+33600000009', text: 'Later', date: '', unread: false },
  ]);
  assert.deepEqual(
    parseMessages(fixture('mr1100')).map((m) => m.date),
    ['2026-12-01 09:30:15', '2026-12-02 20:05:00'],
  );
  assert.equal(parseMessages({ sms: { ready: false, msgs: [] } }), null);
  assert.equal(parseMessages({}), null);
});

test('the SMS sent by a client id', () => {
  const data = fixture('lm1200');
  assert.deepEqual(sentMessages(data, 'eternalegypt.eternalegypt'), [
    { msgId: 1, status: 'Succeeded' },
  ]);
  assert.deepEqual(sentMessages(data, 'gladys-netgear-lte'), []);
  assert.deepEqual(sentMessages({}, 'x'), []);
});
