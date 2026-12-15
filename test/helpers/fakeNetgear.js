// -----------------------------------------------------------------------------
// An in-memory NETGEAR LTE modem for the tests, faithful to what the
// `eternalegypt` library (Home Assistant's `netgear_lte`) relies on, with the
// model.json of its test fixture (test/fixtures/netgear/):
//
//   - GET /model.json: a session cookie set on the first visit; as a guest,
//     only `session` (userRole "Guest", secToken) and `general`; logged in,
//     the whole fixture with userRole "Admin";
//   - POST /Forms/config: `session.password` with the token logs the cookie's
//     session in, answered by a 302 whatever the outcome (the modem's own
//     page learns the result from the next model.json);
//   - POST /Forms/smsSendMsg: an administrator with the token; the message
//     appears in sms.sendMsg with its clientId, "Sending", then the outcome
//     chosen by the test at the next model.json.
//
// `createNetwork({ host: modem })` gives the `request` seam of
// src/netgear/http.js, with the socket errors a real network raises.
// -----------------------------------------------------------------------------

import { readFileSync } from 'node:fs';
import { randomBytes } from 'node:crypto';

export const fixture = (name) =>
  JSON.parse(readFileSync(new URL(`../fixtures/netgear/${name}.json`, import.meta.url), 'utf8'));

const redirect = (location, headers = {}) => ({
  status: 302,
  headers: { location, ...headers },
  body: '',
});

export class FakeNetgear {
  /**
   * @param {object} [options]
   * @param {string} [options.fixture] a file of test/fixtures/netgear/
   * @param {string} [options.password]
   */
  constructor({ fixture: name = 'lm1200', password = 'secret' } = {}) {
    this.data = structuredClone(fixture(name));
    this.password = password;
    this.token = randomBytes(8).toString('hex');
    this.offline = false;
    this.html = false;
    /** session id → { admin } */
    this.sessions = new Map();
    this.logins = { ok: 0, failed: 0 };
    this.sent = [];
    /** What a sent SMS becomes at the next model.json: Succeeded, Failed, Sending. */
    this.sendOutcome = 'Succeeded';
    /** Every request: { method, path, admin }. */
    this.calls = [];
  }

  // --- Test controls ------------------------------------------------------------

  goOffline() {
    this.offline = true;
  }

  goOnline() {
    this.offline = false;
  }

  /** Change a value of model.json by its path, e.g. set('wwan.signalStrength.rsrp', -100). */
  set(path, value) {
    const keys = path.split('.');
    let node = this.data;
    for (const key of keys.slice(0, -1)) {
      node[key] ??= {};
      node = node[key];
    }
    node[keys.at(-1)] = value;
  }

  /** The modem forgets every session (a reboot, an expiry). */
  expireSessions() {
    this.sessions.clear();
  }

  /** A new received message, unread. */
  receive(sender, text, rxTime = '01/12/26 10:30:00 AM') {
    const msgs = this.data.sms.msgs.filter((m) => m && m.text !== undefined);
    const id = Math.max(0, ...msgs.map((m) => Number(m.id))) + 1;
    msgs.push({ id: String(id), rxTime, text, sender, read: false });
    this.data.sms.msgs = [...msgs, {}];
    this.data.sms.unreadMsgs = msgs.filter((m) => m.read === false).length;
    return id;
  }

  // --- The web API -------------------------------------------------------------------

  sessionOf(headers) {
    const match = /(?:^|;\s*)sessionId=([^;]+)/.exec(headers.cookie ?? '');
    return match && this.sessions.has(match[1]) ? match[1] : null;
  }

  handle(url, { method = 'GET', body = '', headers = {} } = {}) {
    if (this.offline) {
      const error = new Error('connect ECONNREFUSED');
      error.code = 'ECONNREFUSED';
      throw error;
    }
    const target = new URL(url);
    if (this.html) {
      return { status: 200, headers: { 'content-type': 'text/html' }, body: '<html></html>' };
    }
    let id = this.sessionOf(headers);
    const cookie = {};
    if (!id) {
      id = randomBytes(8).toString('hex');
      this.sessions.set(id, { admin: false });
      cookie['set-cookie'] = [`sessionId=${id}; path=/; HttpOnly`];
    }
    const session = this.sessions.get(id);
    this.calls.push({ method, path: target.pathname, admin: session.admin });

    if (target.pathname === '/model.json' && method === 'GET') {
      return {
        status: 200,
        headers: { 'content-type': 'application/json', ...cookie },
        body: JSON.stringify(this.model(session.admin)),
      };
    }
    const form = new URLSearchParams(body);
    if (target.pathname === '/Forms/config' && method === 'POST') {
      if (form.get('token') !== this.token) {
        return redirect('/error.json', cookie);
      }
      if (form.has('session.password')) {
        if (form.get('session.password') === this.password) {
          session.admin = true;
          this.logins.ok += 1;
        } else {
          this.logins.failed += 1;
        }
        return redirect('/index.html', cookie);
      }
      return redirect('/error.json', cookie);
    }
    if (target.pathname === '/Forms/smsSendMsg' && method === 'POST') {
      if (!session.admin || form.get('token') !== this.token) {
        return redirect('/error.json', cookie);
      }
      const list = (this.data.sms.sendMsg ?? []).filter((m) => m && m.msgId !== undefined);
      const msgId = Math.max(0, ...list.map((m) => m.msgId)) + 1;
      this.sent.push({
        receiver: form.get('sms.sendMsg.receiver'),
        text: form.get('sms.sendMsg.text'),
        clientId: form.get('sms.sendMsg.clientId'),
      });
      list.push({
        clientId: form.get('sms.sendMsg.clientId'),
        enc: 'Gsm7Bit',
        errorCode: 0,
        msgId,
        receiver: form.get('sms.sendMsg.receiver'),
        status: 'Sending',
        text: form.get('sms.sendMsg.text'),
        txTime: '1367252824',
      });
      this.data.sms.sendMsg = [...list, {}];
      return redirect('/index.html', cookie);
    }
    return { status: 404, headers: {}, body: 'Not Found' };
  }

  model(admin) {
    // A message "Sending" turns into the outcome at the next reading.
    for (const row of this.data.sms?.sendMsg ?? []) {
      if (row?.status === 'Sending' && this.sendOutcome !== 'Sending') {
        row.status = this.sendOutcome;
      }
    }
    if (!admin) {
      return {
        session: { userRole: 'Guest', lang: 'en', secToken: this.token },
        general: {
          manufacturer: this.data.general.manufacturer,
          model: this.data.general.model,
        },
      };
    }
    return {
      ...structuredClone(this.data),
      session: { userRole: 'Admin', lang: 'en', secToken: this.token },
    };
  }
}

export function createNetwork(modems) {
  return {
    modems,
    async request(url, options) {
      const target = new URL(url);
      const modem = modems[target.hostname];
      if (!modem) {
        const error = new Error('connect EHOSTUNREACH');
        error.code = 'EHOSTUNREACH';
        throw error;
      }
      return modem.handle(url, options);
    },
  };
}
