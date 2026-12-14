// -----------------------------------------------------------------------------
// Conformity with the Gladys core, on every device discovered from realistic
// fixtures (test/fixtures/netgear/): the LM1200 of Home Assistant's tests
// (Ethernet failover, RSSI not measured), an MR1100 in 4G+ (no failover), and
// the LM1200 without service, in every feature-name language, after the
// device is added and read twice.
//
// The table (test/fixtures/gladys-feature-table.json) is extracted from the
// core code: a category/type couple missing there shows as "undefined" or
// without icon in Gladys, a poll frequency outside its list is a 400 on
// discovery, a feature without min/max is a 422 on "Add to Gladys".
// Do not loosen this test to make it pass: fix the integration.
// (Adapted from guim31/gladys-wled and guim31/gladys-zte-router.)
// -----------------------------------------------------------------------------

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import {
  FakeNetgear,
  PASSWORD,
  baseConfig,
  createAll,
  createWorld,
  later,
} from './helpers/world.js';

const table = JSON.parse(
  await readFile(new URL('./fixtures/gladys-feature-table.json', import.meta.url), 'utf8'),
);

const scenarios = [
  {
    label: 'LM1200, 4G, English names',
    fixture: 'lm1200',
    config: baseConfig(),
    features: [
      'signal_bars',
      'rsrp',
      'rsrq',
      'radio_quality',
      'network_type',
      'operator',
      'connected',
      'roaming',
      'wan_connected',
      'cycle_data',
      'unread_sms',
      'temperature',
    ],
  },
  {
    label: 'MR1100, 4G+, French names',
    fixture: 'mr1100',
    config: baseConfig({ language: 'fr' }),
    features: [
      'signal_bars',
      'rsrp',
      'rsrq',
      'rssi',
      'radio_quality',
      'network_type',
      'operator',
      'connected',
      'roaming',
      'cycle_data',
      'unread_sms',
      'temperature',
    ],
  },
  {
    label: 'MR1100, German names',
    fixture: 'mr1100',
    config: baseConfig({ language: 'de' }),
    features: [
      'signal_bars',
      'rsrp',
      'rsrq',
      'rssi',
      'radio_quality',
      'network_type',
      'operator',
      'connected',
      'roaming',
      'cycle_data',
      'unread_sms',
      'temperature',
    ],
  },
  {
    label: 'LM1200 without service, Spanish names',
    fixture: 'lm1200',
    prepare: (modem) => {
      modem.set('wwan.connectionText', '');
      modem.set('wwan.currentPSserviceType', 'NoService');
      modem.set('wwan.registerNetworkDisplay', '');
      modem.set('wwan.connection', 'Disconnected');
      modem.set('wwan.signalStrength', { rssi: 0, rsrp: 0, rsrq: 0, bars: 0, sinr: 0 });
    },
    config: baseConfig({ language: 'es' }),
    features: [
      'signal_bars',
      'radio_quality',
      'network_type',
      'connected',
      'roaming',
      'wan_connected',
      'cycle_data',
      'unread_sms',
      'temperature',
    ],
  },
];

for (const scenario of scenarios) {
  test(`every discovered device follows the Gladys rules (${scenario.label})`, async () => {
    const modem = new FakeNetgear({ fixture: scenario.fixture, password: PASSWORD });
    scenario.prepare?.(modem);
    const w = await createWorld({ device: modem, config: scenario.config });
    try {
      await createAll(w);
      await later(w, 1);
      const devices = w.fake.discoveredDevices;
      assert.equal(devices.length, 1);
      const featureIds = new Set();

      for (const device of devices) {
        const where = device.name;
        assert.ok(device.name.length > 0 && device.name.length <= 60, `${where}: name`);
        // should_poll: true if and only if poll_frequency is provided, in ms.
        if (device.poll_frequency === undefined) {
          assert.notEqual(device.should_poll, true, `${where}: should_poll without poll_frequency`);
        } else {
          assert.equal(device.should_poll, true, `${where}: poll_frequency without should_poll`);
          assert.ok(table.poll_frequencies_ms.includes(device.poll_frequency), where);
        }
        assert.ok(device.features.length > 0, `${where}: no feature`);
        const names = new Set();
        for (const feature of device.features) {
          const at = `${where} / ${feature.name}`;
          const pair = table.pairs[`${feature.category}/${feature.type}`];
          assert.ok(
            pair,
            `${at}: ${feature.category}/${feature.type} is not a couple Gladys knows`,
          );
          assert.ok(pair.label_en && pair.label_fr && pair.icon, `${at}: couple without label`);
          assert.equal(typeof feature.min, 'number', `${at}: min must be a number`);
          assert.equal(typeof feature.max, 'number', `${at}: max must be a number`);
          assert.ok(Number.isFinite(feature.min) && Number.isFinite(feature.max), at);
          assert.ok(feature.min <= feature.max, `${at}: min > max`);
          assert.equal(typeof feature.read_only, 'boolean', `${at}: read_only must be a boolean`);
          assert.equal(typeof feature.has_feedback, 'boolean', `${at}: has_feedback boolean`);
          assert.equal(feature.read_only, true, `${at}: nothing is a controllable feature`);
          if (feature.unit !== undefined) {
            assert.ok(table.units.includes(feature.unit), `${at}: unknown unit ${feature.unit}`);
          }
          assert.ok(!featureIds.has(feature.external_id), `${at}: duplicate external_id`);
          featureIds.add(feature.external_id);
          assert.ok(!names.has(feature.name), `${at}: duplicate feature name on the device`);
          names.add(feature.name);
          assert.ok(feature.name.length <= 40, `${at}: name too long`);

          // The value read from the fixtures fits the declared bounds.
          const value = w.fake.lastState(feature.external_id);
          assert.notEqual(value, undefined, `${at}: no value received`);
          if (feature.category === 'text') {
            assert.equal(typeof value, 'string', `${at}: a text feature receives { text }`);
            assert.ok(value.length > 0, `${at}: empty text`);
            continue;
          }
          assert.equal(typeof value, 'number', `${at}: ${value} is not a number`);
          assert.ok(value >= feature.min && value <= feature.max, `${at}: ${value} out of bounds`);
          if (feature.type === 'integer' || feature.type === 'binary') {
            assert.ok(Number.isInteger(value), `${at}: ${value} is not an integer`);
          }
        }
        assert.deepEqual(
          device.features.map((f) => f.external_id.split(':').pop()),
          scenario.features,
        );
      }
    } finally {
      await w.app.stop();
    }
  });
}
