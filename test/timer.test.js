// -----------------------------------------------------------------------------
// The reading timer of the container. Gladys never polls a device published
// with should_poll: false (and does not reliably poll external devices,
// GladysAssistant/Gladys#3198): the modem must be read by the hub's own
// timer, with no onPoll at all.
// -----------------------------------------------------------------------------

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { baseConfig, createAll, createClock, createWorld, ids } from './helpers/world.js';

const settle = async () => {
  for (let i = 0; i < 50; i += 1) {
    await new Promise((resolve) => setImmediate(resolve));
  }
};

const readings = (modem) => modem.calls.filter((c) => c.path === '/model.json').length;

test('the internal timer reads the modem without any onPoll from Gladys', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const clock = createClock();
  const w = await createWorld({
    clock,
    timers: true,
    config: baseConfig({ poll_interval: '300' }),
  });
  t.after(() => w.app.stop());
  const polled = t.mock.method(w.hub, 'pollDevice');
  await createAll(w);
  assert.equal(w.fake.discoveredDevices[0].should_poll, false, 'Gladys is not asked to poll');
  const before = readings(w.modem);
  const rsrp = ids(w.gladys).feature('rsrp');
  for (const value of [-100, -101, -102]) {
    w.modem.set('wwan.signalStrength.rsrp', value);
    clock.advance(300_000);
    t.mock.timers.tick(300_000);
    await settle();
    assert.equal(w.fake.lastState(rsrp), value);
  }
  assert.equal(readings(w.modem) - before, 3, 'one reading per interval');
  assert.equal(polled.mock.callCount(), 0, 'no onPoll involved');
});

test('onPoll stays a harmless fallback: one shared reading', async (t) => {
  const w = await createWorld();
  t.after(() => w.app.stop());
  const before = readings(w.modem);
  const [modem] = w.fake.discoveredDevices;
  const acks = await Promise.all([w.fake.poll(modem), w.fake.poll(modem)]);
  assert.ok(acks.every((ack) => ack.success));
  assert.equal(readings(w.modem) - before, 1);
});

test('the timer stops with the integration', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const w = await createWorld({ timers: true });
  await w.app.stop();
  const before = w.modem.calls.length;
  t.mock.timers.tick(10 * 60_000);
  await settle();
  assert.equal(w.modem.calls.length, before);
});
