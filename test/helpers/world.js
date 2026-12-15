// -----------------------------------------------------------------------------
// A complete test world: the SDK's fake Gladys, a fake NETGEAR modem on a
// fake network and a manual clock, with the integration wired on top through
// registerHandlers. No timer runs unless `timers: true` (with node:test mock
// timers): the tests read the modem with `world.hub.pollAll()`.
// (Adapted from guim31/gladys-zte-router.)
// -----------------------------------------------------------------------------

import { createFakeGladys } from '@gladysassistant/integration-sdk/testing';
import { registerHandlers } from '../../src/app.js';
import { FakeNetgear, createNetwork } from './fakeNetgear.js';

// The integration logs every change; keep the test output readable.
process.env.LOG_LEVEL ??= 'silent';

export const HOST = '192.0.2.1';
export const PASSWORD = 'secret-NETGEAR-pw';

/** A manual clock, shared by the hub and the tests. */
export function createClock(start = Date.UTC(2026, 11, 1, 10, 0, 0)) {
  const clock = {
    time: start,
    now: () => clock.time,
    advance(ms) {
      clock.time += ms;
    },
  };
  return clock;
}

export const baseConfig = (extra = {}) => ({
  host: HOST,
  password: PASSWORD,
  language: 'en',
  ...extra,
});

/**
 * @param {object} [options]
 * @param {FakeNetgear} [options.device] the modem at HOST
 * @param {object} [options.deviceOptions] options of the default modem
 * @param {object} [options.config] raw integration config
 * @param {Array} [options.devices] devices already created in Gladys
 */
export async function createWorld({
  clock = createClock(),
  device,
  deviceOptions = {},
  config = baseConfig(),
  devices = [],
  connect = true,
  timings = {},
  timers = false,
} = {}) {
  const modem = device ?? new FakeNetgear({ password: PASSWORD, ...deviceOptions });
  const network = createNetwork({ [HOST]: modem });
  const gladys = createFakeGladys({ config, devices });
  const app = registerHandlers(gladys, {
    seams: { request: network.request, sleep: async () => {} },
    timers,
    timings,
    now: clock.now,
  });
  if (connect) {
    await gladys.connect();
    await app.ready;
  }
  return { gladys, fake: gladys.fake, network, modem, app, hub: app.hub, clock };
}

/** Add the discovered devices in Gladys, as the user would. */
export async function createAll(world) {
  for (const device of world.fake.discoveredDevices) {
    await world.fake.deviceCreated(device);
  }
}

/** The external ids of the modem of the default fixture (its FSN). */
export const ids = (gladys, id = 'FFFFFFFFFFFFF') => gladys.externalIds('modem', id);

/** One reading `minutes` later. */
export async function later(world, minutes = 1) {
  world.clock.advance(minutes * 60_000);
  await world.hub.pollAll();
}

export { FakeNetgear, createNetwork };
