// -----------------------------------------------------------------------------
// The NETGEAR hub: the modem read on a timer of the container (the interval
// chosen in the configuration), one model.json per reading (the session
// cookie is kept, a login only when the modem forgot it), its states
// published to Gladys when they change, its scene events fired on
// transitions, and the SMS sending of the scene action.
//
// Gladys never polls this device (should_poll: false): Gladys 5.2 does not
// reliably poll external devices (GladysAssistant/Gladys#3198), and the scene
// events must fire even when the device was not added.
// (Adapted from guim31/gladys-zte-router.)
// -----------------------------------------------------------------------------

import { DEVICE_TRANSPORTS, createLogger } from '@gladysassistant/integration-sdk';
import {
  CAPABILITY_FLAGS,
  FEATURE_KEYS,
  buildModemDevice,
  modemIds,
  modemName,
  names,
  parseModemId,
  slugify,
} from './devices.js';
import { NetgearClient } from './netgear/client.js';
import { ERROR_KINDS, NetgearError } from './netgear/errors.js';
import { firmwareOf, identityOf, modelOf, parseMessages, parseReading } from './netgear/model.js';
import { ActionFailure, CONNECTION_TEXT, REPORT_TEXT, SMS_TEXT, errorMessage } from './texts.js';

const logger = createLogger({ name: 'netgear-hub' });

export const WIDGET_KEYS = Object.freeze({
  MODEM: 'modem',
});

// Scene trigger keys (manifest `scene_triggers`): permanent once published.
export const TRIGGERS = Object.freeze({
  SMS: 'sms_received',
  LOST: 'connection_lost',
  RESTORED: 'connection_restored',
});

export const HUB_TIMINGS = {
  // A refused password is tried again this late, not at every reading: each
  // try is a failed login in the modem's log. A new configuration or "Test
  // the connection" tries at once.
  authRetryMs: 30 * 60_000,
  // The SMS sending is watched this long in sms.sendMsg (attempts × delay).
  smsAttempts: 5,
  smsDelayMs: 2000,
  // An unchanged value is published again this often, so Gladys never shows
  // it as "no recent value".
  heartbeatMs: 6 * 60 * 60_000,
};

// Readings without identity before the address becomes the id.
const ANONYMOUS_READINGS = 3;
// Scene events fired per reading at most.
const MAX_SMS_EVENTS = 10;
// Five parts of UCS-2 text: a modem that splits a long message sends it.
export const MAX_SMS_LENGTH = 335;
// The core refuses a scene-event string longer than this.
const MAX_EVENT_TEXT = 1000;

const sessionSignature = (config) =>
  JSON.stringify([config.host, config.port, config.secure, config.password]);

const round = (value, digits) => {
  const factor = 10 ** digits;
  return Math.round(value * factor) / factor;
};

export class NetgearHub {
  /**
   * @param {object} options
   * @param {object} options.gladys GladysIntegration (or the SDK's fake Gladys)
   * @param {object} [options.seams] { request, timeoutMs, sleep } network seams (tests)
   * @param {boolean} [options.timers] periodic timer (off in tests)
   * @param {object} [options.timings] HUB_TIMINGS overrides
   * @param {() => number} [options.now]
   */
  constructor({ gladys, seams = {}, timers = true, timings, now }) {
    this.gladys = gladys;
    this.seams = seams;
    this.timersEnabled = timers;
    this.timings = { ...HUB_TIMINGS, ...timings };
    this.now = now ?? (() => Date.now());
    this.config = null;
    this.client = null;
    this.signature = null;
    this.modem = null;
    this.resetReading();
    /** Last value published per feature external id: { key, at }. */
    this.published = new Map();
    this.transports = new Map();
    this.connection = null;
    this.discoveryKey = null;
    this.pollTimer = null;
    this.polling = null;
    /** One conversation with the modem at a time (readings, SMS sending). */
    this.lock = Promise.resolve();
    this.stopped = false;
    /** Problems already logged, by key: repeats go to debug. */
    this.warned = new Set();
  }

  /** Forget what was read from the modem (a new modem, a new password). */
  resetReading() {
    this.snapshot = { reachable: null, error: null, reading: null };
    this.downSince = null;
    /** SMS ids of the last inbox read: null until the first one (no event for old messages). */
    this.smsSeen = null;
    this.retryAfter = 0;
    /** Readings without serial number nor IMEI before falling back to the address. */
    this.anonymousReadings = 0;
  }

  // --- Logs ------------------------------------------------------------------
  // Info keeps the lifecycle only (modem connected, lost, back, mobile data
  // lost and back, an SMS sent by a scene). A problem that repeats every
  // reading is logged once, then at debug until it clears. Never the password,
  // the token, the session cookie, a phone number nor an SMS text.

  problem(key, message, level = 'warn') {
    if (this.warned.has(key)) {
      logger.debug(message);
      return;
    }
    this.warned.add(key);
    logger[level](message);
  }

  resolved(key, message) {
    if (this.warned.delete(key) && message) {
      logger.info(message);
    }
  }

  // --- Lifecycle -------------------------------------------------------------

  start(config) {
    return this.reconfigure(config);
  }

  /** Gladys reconnected (it restarted): send everything again. */
  async resync(config) {
    this.published.clear();
    this.transports.clear();
    this.connection = null;
    this.discoveryKey = null;
    await this.reconfigure(config);
  }

  async reconfigure(config) {
    const previous = this.config;
    this.config = config;
    const signature = sessionSignature(config);
    if (signature !== this.signature) {
      this.signature = signature;
      await this.polling?.catch(() => {});
      this.client = null;
      if (previous?.host !== config.host) {
        this.modem = null;
      }
      this.resetReading();
      this.warned.clear();
    }
    // Saving the configuration tries at once, even after a refused password.
    this.retryAfter = 0;
    // The names may have changed.
    this.discoveryKey = null;
    await this.pollAll();
    this.schedulePoll();
  }

  async stop() {
    this.stopped = true;
    clearTimeout(this.pollTimer);
    await this.polling?.catch(() => {});
    await this.lock.catch(() => {});
  }

  ready() {
    return Boolean(this.config?.host && this.config.password);
  }

  clientFor() {
    this.client ??= new NetgearClient({
      host: this.config.host,
      port: this.config.port,
      secure: this.config.secure,
      password: this.config.password,
      request: this.seams.request,
      timeoutMs: this.seams.timeoutMs,
      sleep: this.seams.sleep,
    });
    return this.client;
  }

  /** Run `fn` alone with the modem. */
  exclusive(fn) {
    const run = this.lock.then(fn, fn);
    this.lock = run.catch(() => {});
    return run;
  }

  schedulePoll() {
    clearTimeout(this.pollTimer);
    if (!this.timersEnabled || this.stopped || !this.ready()) {
      return;
    }
    this.pollTimer = setTimeout(async () => {
      try {
        await this.pollAll();
        this.resolved('poll');
      } catch (err) {
        this.problem('poll', `Reading failed: ${err.message}`, 'error');
      }
      this.schedulePoll();
    }, this.config.pollIntervalMs);
  }

  // --- Reading the modem -------------------------------------------------------

  /** One reading; concurrent calls share it. */
  pollAll() {
    this.polling ??= this.exclusive(() => this.poll()).finally(() => {
      this.polling = null;
    });
    return this.polling;
  }

  /** Gladys asks for a refresh (onPoll): only when the timer does not run. */
  async pollDevice() {
    if (!this.timersEnabled || !this.pollTimer) {
      await this.pollAll();
    }
  }

  async poll() {
    if (!this.ready()) {
      await this.publishConnectionStatus();
      return;
    }
    if (this.now() < this.retryAfter) {
      return;
    }
    let data;
    try {
      data = await this.clientFor().read();
    } catch (err) {
      if (!(err instanceof NetgearError)) {
        throw err;
      }
      await this.applyFailure(err);
      return;
    }
    await this.applyReading(data);
  }

  label() {
    return this.modem ? modemName(this.modem) : 'Modem';
  }

  /** The name the user gave the modem in Gladys, else its model name. */
  displayName() {
    const id = this.modem ? modemIds(this.gladys, this.modem.id).device : null;
    const device = (this.gladys.devices ?? []).find((d) => d.external_id === id);
    return device?.name || modemName(this.modem);
  }

  async applyFailure(err) {
    const wasError = this.snapshot.error?.kind;
    const wasReachable = this.snapshot.reachable;
    this.snapshot.error = { kind: err.kind, message: err.message };
    this.snapshot.reachable = false;
    // One warning when the problem starts (or changes), not one per reading.
    if (wasError !== err.kind) {
      logger.warn(`${this.label()}: ${err.message}`);
    } else {
      logger.debug(`${this.label()}: ${err.message} (again)`);
    }
    if (err.kind === ERROR_KINDS.AUTH) {
      this.retryAfter = this.now() + this.timings.authRetryMs;
    }
    await this.publishTransports();
    await this.publishConnectionStatus();
    if (wasReachable !== false) {
      this.refreshWidgets();
    }
  }

  identify(data) {
    // A serial id is never replaced by an address id (a firmware hiding it
    // for one reading must not create a second device).
    const id =
      identityOf(data) ??
      (this.modem && !this.modem.id.startsWith('host-')
        ? this.modem.id
        : `host-${slugify(this.config.host)}`);
    const same = this.modem?.id === id;
    if (this.modem && !same) {
      // Another modem at the same address: start over.
      this.resetReading();
    }
    const flags = Object.fromEntries(
      CAPABILITY_FLAGS.map((flag) => [flag, same ? this.modem[flag] : false]),
    );
    this.modem = {
      ...flags,
      id,
      host: this.config.host,
      model: modelOf(data),
      firmware: firmwareOf(data),
    };
  }

  async applyReading(data) {
    if (!this.modem && identityOf(data) === null && this.anonymousReadings < ANONYMOUS_READINGS) {
      // No serial number nor IMEI yet (a modem still starting): an address id
      // now would become a second device once the serial number shows.
      this.anonymousReadings += 1;
      this.problem('identity', 'Modem identity not readable yet');
      return;
    }
    this.resolved('identity');
    const reading = parseReading(data);
    const now = this.now();
    const wasError = this.snapshot.error;
    const wasReachable = this.snapshot.reachable;
    this.identify(data);
    if (wasError) {
      logger.info(`${this.label()}: connection restored`);
    } else if (wasReachable !== true) {
      logger.info(`${this.label()}: connected (firmware ${this.modem.firmware ?? '?'})`);
    }
    const before = this.snapshot.reading;
    // A transition (Connecting, Disconnecting) keeps the last known connection.
    if (reading.connected === null && before) {
      reading.connected = before.connected;
    }
    this.snapshot = { reachable: true, error: null, reading };
    this.retryAfter = 0;

    const modem = this.modem;
    const seen = (flag, value) => {
      if (value !== null && value !== undefined) {
        modem[flag] = true;
      }
    };
    seen('hasBars', reading.bars);
    seen('hasRsrp', reading.rsrp);
    seen('hasRsrq', reading.rsrq);
    seen('hasRssi', reading.rssi);
    seen('hasQuality', reading.radioQuality);
    seen('hasOperator', reading.operator);
    seen('hasConnection', reading.connected);
    seen('hasRoaming', reading.roaming);
    seen('hasWan', reading.wanConnected);
    seen('hasData', reading.usageBytes);
    seen('hasSms', reading.unreadSms);
    seen('hasTemperature', reading.temperature);

    const widgetChanged =
      !before ||
      before.connected !== reading.connected ||
      before.unreadSms !== reading.unreadSms ||
      before.generation !== reading.generation ||
      before.bars !== reading.bars ||
      before.wanConnected !== reading.wanConnected;

    await this.applyConnection(before, reading, now);
    await this.applyMessages(parseMessages(data));

    await this.publishDevices();
    await this.publishStates();
    await this.publishTransports();
    await this.publishConnectionStatus();
    if (widgetChanged) {
      this.gladys.requestWidgetRefresh(WIDGET_KEYS.MODEM);
    }
  }

  /** Mobile data lost / restored: one event each, never on the first reading. */
  async applyConnection(before, reading, now) {
    if (reading.connected === null) {
      return;
    }
    if (!before || before.connected === null) {
      if (!reading.connected) {
        this.downSince = now;
      }
      return;
    }
    if (before.connected && !reading.connected) {
      this.downSince = now;
      logger.info(`${this.label()}: mobile data disconnected`);
      await this.fire(TRIGGERS.LOST, { network_type: before.generation ?? '' });
    } else if (!before.connected && reading.connected) {
      const minutes = Math.round((now - (this.downSince ?? now)) / 60_000);
      this.downSince = null;
      logger.info(`${this.label()}: mobile data back after ${minutes} min`);
      await this.fire(TRIGGERS.RESTORED, {
        network_type: reading.generation ?? '',
        down_minutes: minutes,
      });
    }
  }

  /**
   * "SMS received" for the messages whose id was not in the previous inbox
   * (the modem may reuse an id once the inbox is emptied). An unreadable
   * inbox (the modem starting) changes nothing.
   */
  async applyMessages(messages) {
    if (messages === null) {
      return;
    }
    const ids = new Set(messages.map((message) => message.id));
    const known = this.smsSeen;
    this.smsSeen = ids;
    if (known === null) {
      // The first reading: what is already there is no news.
      return;
    }
    const fresh = messages.filter((message) => !known.has(message.id));
    for (const message of fresh.slice(-MAX_SMS_EVENTS)) {
      // Neither the number nor the text is logged.
      logger.debug(`SMS received (id ${message.id})`);
      await this.fire(TRIGGERS.SMS, {
        sender: message.sender,
        text: message.text.slice(0, MAX_EVENT_TEXT),
        date: message.date,
      });
    }
  }

  async fire(key, data) {
    try {
      await this.gladys.publishSceneEvent(key, data);
      this.resolved('scene-event');
    } catch (err) {
      this.problem('scene-event', `Scene event ${key} refused: ${err.message}`);
    }
  }

  // --- Devices -------------------------------------------------------------------

  /** The modem devices the user added to Gladys. */
  createdDevices() {
    return (this.gladys.devices ?? []).filter(
      (device) => parseModemId(this.gladys, device.external_id) !== null,
    );
  }

  async publishDevices({ force = false } = {}) {
    if (!this.modem) {
      return;
    }
    const devices = [buildModemDevice(this.gladys, this.modem, this.config.language)];
    const key = JSON.stringify(devices);
    if (!force && key === this.discoveryKey) {
      return;
    }
    try {
      await this.gladys.publishDiscoveredDevices(devices);
      this.discoveryKey = key;
      this.resolved('discovery');
    } catch (err) {
      this.problem('discovery', `Discovered devices refused: ${err.message}`);
    }
  }

  /** "Search" in the Discovery tab: read the modem, publish again. */
  async rediscover() {
    await this.pollAll();
    await this.publishDevices({ force: true });
  }

  /** The user added a device: its states sent before were dropped by Gladys. */
  async onDeviceCreated(device) {
    for (const feature of device.features ?? []) {
      this.published.delete(feature.external_id);
    }
    await this.publishStates();
    this.refreshWidgets();
  }

  // --- Publishing to Gladys ------------------------------------------------------------

  /** Every value to publish: { externalId, value }. */
  stateEntries() {
    const entries = [];
    if (!this.modem || !this.snapshot.reachable || !this.snapshot.reading) {
      return entries;
    }
    const ids = modemIds(this.gladys, this.modem.id);
    const add = (key, value) => {
      if (value !== null && value !== undefined) {
        entries.push({ externalId: ids.feature(key), value });
      }
    };
    const bit = (value) => (value === null ? null : value ? 1 : 0);
    const r = this.snapshot.reading;
    add(FEATURE_KEYS.BARS, r.bars);
    add(FEATURE_KEYS.RSRP, r.rsrp);
    add(FEATURE_KEYS.RSRQ, r.rsrq);
    add(FEATURE_KEYS.RSSI, r.rssi);
    add(FEATURE_KEYS.QUALITY, r.radioQuality);
    add(FEATURE_KEYS.NETWORK, { text: r.generation ?? names(this.config.language).noService });
    add(FEATURE_KEYS.OPERATOR, r.operator ? { text: r.operator } : null);
    add(FEATURE_KEYS.CONNECTED, bit(r.connected));
    add(FEATURE_KEYS.ROAMING, bit(r.roaming));
    add(FEATURE_KEYS.WAN, bit(r.wanConnected));
    add(FEATURE_KEYS.DATA, r.usageBytes === null ? null : round(r.usageBytes / 1e9, 2));
    add(FEATURE_KEYS.SMS, r.unreadSms);
    add(FEATURE_KEYS.TEMPERATURE, r.temperature);
    return entries;
  }

  /** Publish the values that changed (or whose heartbeat is due), for the added devices only. */
  async publishStates() {
    const created = new Set(
      (this.gladys.devices ?? []).flatMap((device) =>
        (device.features ?? []).map((feature) => feature.external_id),
      ),
    );
    const now = this.now();
    const keyOf = (value) => (typeof value === 'object' ? `text:${value.text}` : value);
    const due = this.stateEntries().filter(({ externalId, value }) => {
      if (!created.has(externalId)) {
        return false; // Gladys would drop it, and count it in its quota
      }
      const last = this.published.get(externalId);
      return !last || last.key !== keyOf(value) || now - last.at >= this.timings.heartbeatMs;
    });
    if (due.length === 0) {
      return;
    }
    try {
      await this.gladys.publishStates(
        due.map(({ externalId, value }) =>
          typeof value === 'object'
            ? { device_feature_external_id: externalId, text: value.text }
            : { device_feature_external_id: externalId, state: value },
        ),
      );
      for (const { externalId, value } of due) {
        this.published.set(externalId, { key: keyOf(value), at: now });
      }
      this.resolved('states');
    } catch (err) {
      this.problem('states', `States refused by Gladys: ${err.message}`);
    }
  }

  async publishTransports() {
    if (this.snapshot.reachable === null || !this.modem) {
      return;
    }
    const transport = this.snapshot.reachable
      ? DEVICE_TRANSPORTS.LOCAL
      : DEVICE_TRANSPORTS.UNREACHABLE;
    const id = modemIds(this.gladys, this.modem.id).device;
    if (this.transports.get(id) === transport) {
      return;
    }
    try {
      await this.gladys.publishTransports([{ external_id: id, transport }]);
      this.transports.set(id, transport);
      this.resolved('transports');
    } catch (err) {
      this.problem('transports', `Transports refused: ${err.message}`);
    }
  }

  /** The text of a configuration that cannot work yet, or null. */
  missingConfig() {
    if (!this.config.host) {
      return this.config.invalidHost ? CONNECTION_TEXT.invalidHost : CONNECTION_TEXT.noHost;
    }
    if (!this.config.password) {
      return CONNECTION_TEXT.noPassword;
    }
    return null;
  }

  /** The status under the integration name. */
  connectionStatus() {
    const missing = this.missingConfig();
    if (missing) {
      return { connected: false, message: missing };
    }
    if (this.snapshot.error) {
      return { connected: false, message: errorMessage(this.snapshot.error.kind) };
    }
    if (this.snapshot.reachable) {
      return { connected: true };
    }
    return { connected: false, message: CONNECTION_TEXT.connecting };
  }

  async publishConnectionStatus() {
    const status = this.connectionStatus();
    const key = JSON.stringify(status);
    if (key === this.connection) {
      return;
    }
    try {
      await this.gladys.setConnectionStatus(status.connected, status.message);
      this.connection = key;
      this.resolved('connection-status');
    } catch (err) {
      this.problem('connection-status', `Connection status refused: ${err.message}`);
    }
  }

  refreshWidgets() {
    for (const key of Object.values(WIDGET_KEYS)) {
      this.gladys.requestWidgetRefresh(key);
    }
  }

  // --- Commands --------------------------------------------------------------------------

  /**
   * Send an SMS (scene action). Throws an ActionFailure.
   * @returns {Promise<'sent'|'pending'>}
   */
  async sendSms(rawNumber, rawMessage) {
    if (!this.config?.allowSms) {
      throw new ActionFailure(SMS_TEXT.disabled);
    }
    const missing = this.missingConfig();
    if (missing) {
      throw new ActionFailure(missing);
    }
    const number = String(rawNumber ?? '').replace(/[\s.()-]/g, '');
    if (!/^\+?\d{3,20}$/.test(number)) {
      throw new ActionFailure(SMS_TEXT.badNumber);
    }
    const message = String(rawMessage ?? '').trim();
    if (!message) {
      throw new ActionFailure(SMS_TEXT.noMessage);
    }
    if (message.length > MAX_SMS_LENGTH) {
      throw new ActionFailure(SMS_TEXT.tooLong);
    }
    // The wait after a refused password holds for the sending too: no login
    // try with a password the modem already refused.
    if (this.snapshot.error?.kind === ERROR_KINDS.AUTH && this.now() < this.retryAfter) {
      throw new ActionFailure(errorMessage(ERROR_KINDS.AUTH));
    }
    try {
      const client = this.clientFor();
      const status = await this.exclusive(async () => {
        try {
          // A fresh model.json: the session, the token and the sent list.
          const data = await client.read();
          if (data?.sms?.sendSupported === false || data?.sms?.sendEnabled === false) {
            throw new ActionFailure(SMS_TEXT.unsupported);
          }
          return await client.sendSms(number, message, data, {
            attempts: this.timings.smsAttempts,
            delayMs: this.timings.smsDelayMs,
          });
        } catch (err) {
          // Inside the lock: no reading talks to the modem meanwhile.
          if (err instanceof NetgearError && err.kind === ERROR_KINDS.AUTH) {
            await this.applyFailure(err);
          }
          throw err;
        }
      });
      // One line per user action; neither the number nor the text.
      logger.info(`${this.label()}: SMS ${status === 'sent' ? 'sent' : 'handed to the modem'}`);
      return status;
    } catch (err) {
      if (err instanceof ActionFailure) {
        throw err;
      }
      logger.warn(`SMS sending failed: ${err.message}`);
      throw new ActionFailure(
        errorMessage(err instanceof NetgearError ? err.kind : ERROR_KINDS.PROTOCOL),
      );
    }
  }

  // --- Reports ---------------------------------------------------------------------------

  /** "Test the connection": read the modem now, whatever the wait after an error. */
  async testConnection() {
    this.retryAfter = 0;
    await this.pollAll();
    if (!this.ready() || !this.snapshot.reachable) {
      throw new ActionFailure(
        this.connectionStatus().message ?? errorMessage(ERROR_KINDS.UNREACHABLE),
      );
    }
    const message = {};
    for (const language of Object.keys(REPORT_TEXT)) {
      message[language] = this.report(language);
    }
    return message;
  }

  report(language) {
    const text = REPORT_TEXT[language];
    const r = this.snapshot.reading;
    const dash = (value) => (value === null || value === undefined ? '–' : value);
    const lines = [
      text.connected(modemName(this.modem), this.modem.firmware ?? '?'),
      text.network(r.generation ?? names(language).noService, r.operator),
      text.signal(dash(r.bars), dash(r.rsrp), dash(r.rsrq)),
    ];
    if (r.connected !== null) {
      lines.push(r.connected ? text.dataOn : text.dataOff);
    }
    if (r.wanConnected !== null) {
      lines.push(r.wanConnected ? text.wanOn : text.wanOff);
    }
    if (r.unreadSms !== null) {
      lines.push(text.sms(r.unreadSms));
    }
    lines.push(this.config.allowSms ? text.smsOn : text.smsOff);
    return lines.join('\n').slice(0, 2000);
  }
}
