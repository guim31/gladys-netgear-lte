// -----------------------------------------------------------------------------
// The `modem` widget: content in the core vocabulary and budget, every
// optional block hidden by its setting, the unreachable and unconfigured
// states, in every language.
// -----------------------------------------------------------------------------

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { validateWidgetContent } from '@gladysassistant/integration-sdk';
import { baseConfig, createWorld, later } from './helpers/world.js';

async function world(t, options) {
  const w = await createWorld(options);
  t.after(() => w.app.stop());
  return w;
}

async function content(w, settings = {}, language = 'en') {
  const ack = await w.fake.widgetGet('modem', { settings, language });
  assert.equal(ack.success, true, JSON.stringify(ack.error));
  const widget = ack.data.content;
  validateWidgetContent(widget);
  assert.ok(widget.components.length <= 8);
  assert.ok(widget.components.filter((c) => c.type === 'text').length <= 2);
  return widget;
}

test('the full widget: signal, data, SMS, then the status list', async (t) => {
  const w = await world(t);
  const widget = await content(w);
  const values = widget.components.filter((c) => c.type === 'value');
  assert.deepEqual(
    values.map((v) => [v.label, v.value]),
    [
      ['Signal', 2],
      ['This cycle', '0.0'],
      ['Unread SMS', 1],
    ],
  );
  const status = widget.components.find((c) => c.type === 'status');
  assert.deepEqual(
    status.items.map((item) => [item.label, item.value]),
    [
      ['Mobile data', 'Connected'],
      ['Ethernet WAN', 'Disconnected'],
      ['Network', '4G · T-Mobile'],
      ['RSRP · RSRQ', '-113 dBm · -20 dB'],
    ],
  );
  assert.equal(widget.ttl_seconds, 30);
});

test('every optional block has a setting that hides it', async (t) => {
  const w = await world(t);
  const widget = await content(w, {
    show_signal: false,
    show_data: false,
    show_sms: false,
    show_network: false,
  });
  assert.deepEqual(
    widget.components.map((c) => c.type),
    ['status'],
  );
  assert.deepEqual(
    widget.components[0].items.map((item) => item.label),
    ['Mobile data', 'Ethernet WAN'],
  );
});

test('the widget in French, German and Spanish', async (t) => {
  const w = await world(t);
  for (const [language, label] of [
    ['fr', 'Données mobiles'],
    ['de', 'Mobile Daten'],
    ['es', 'Datos móviles'],
  ]) {
    const widget = await content(w, {}, language);
    assert.equal(widget.components.find((c) => c.type === 'status').items[0].label, label);
  }
});

test('an unreachable modem, a missing configuration', async (t) => {
  const w = await world(t);
  w.modem.goOffline();
  await later(w, 1);
  const widget = await content(w, {}, 'fr');
  assert.equal(widget.components[0].text, 'le modem ne répond pas à cette adresse');
  assert.equal(widget.components[1].items[0].value, 'Injoignable');
  assert.equal(widget.components[1].items[0].label, 'NETGEAR LM1200');
  await w.fake.deviceCreated({ ...w.fake.discoveredDevices[0], name: 'Box 4G du garage' });
  const renamed = await content(w, {}, 'fr');
  assert.equal(
    renamed.components[1].items[0].label,
    'Box 4G du garage',
    'the name given in Gladys',
  );

  const empty = await world(t, { config: { host: '', password: '' } });
  const missing = await content(empty, {}, 'en');
  assert.match(missing.components[0].text, /address of your NETGEAR modem/);
});

test('a modem without Ethernet WAN shows only what it has', async (t) => {
  const w = await world(t, {
    deviceOptions: { fixture: 'mr1100' },
    config: baseConfig({ language: 'en' }),
  });
  w.modem.set('wwan.connection', 'Disconnected');
  await later(w, 1);
  const widget = await content(w);
  assert.deepEqual(
    widget.components.filter((c) => c.type === 'value').map((v) => v.value),
    [4, '12.3', 0],
  );
  const status = widget.components.find((c) => c.type === 'status');
  assert.deepEqual(
    status.items.map((item) => item.value),
    ['Disconnected', '4G+ · Orange F', '-95 dBm · -9 dB'],
  );
});
