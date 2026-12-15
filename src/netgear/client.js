// -----------------------------------------------------------------------------
// The NETGEAR LTE client: the JSON API the modem's own web pages use, as the
// `eternalegypt` library (Home Assistant's `netgear_lte`) drives it.
//
//   GET  /model.json           everything at once: general, wwan, wwanadv,
//                              sms (inbox and sent list), failover, session
//                              (userRole, secToken);
//   POST /Forms/config         session.password + token: the login, answered
//                              by a redirect and a session cookie;
//   POST /Forms/smsSendMsg     sms.sendMsg.receiver / text / clientId,
//                              action=send, token.
//
// The session cookie is kept from one reading to the next (the modem accepts
// several sessions, and a login per reading would only add load): the client
// logs in again when model.json shows a guest (`session.userRole` "Guest"), a
// first start or an expired session. After a login, a guest role means the
// password was refused. The security token (secToken) of the last model.json
// signs every form; it is never logged.
// -----------------------------------------------------------------------------

import { ERROR_KINDS, NetgearError, networkError } from './errors.js';
import { httpRequest } from './http.js';
import { sentMessages } from './model.js';

// Written in sms.sendMsg[].clientId: lets the integration find its own SMS.
export const SMS_CLIENT_ID = 'gladys-netgear-lte';

const MODEL_PATH = '/model.json';
const CONFIG_PATH = '/Forms/config';
const SMS_PATH = '/Forms/smsSendMsg';

/** The base URL of the web interface: http(s)://host[:port]. */
export function baseUrlOf({ host, port, secure }) {
  const name = host.includes(':') ? `[${host}]` : host;
  return `${secure ? 'https' : 'http'}://${name}${port ? `:${port}` : ''}`;
}

const isObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
const textOf = (value) => (typeof value === 'string' ? value.trim() : '');

/** The role model.json reports, "" when absent. */
export const roleOf = (data) => textOf(isObject(data?.session) ? data.session.userRole : '');

const isGuestRole = (data) => /^guest$/i.test(roleOf(data));
const isAdminRole = (data) => roleOf(data) !== '' && !isGuestRole(data);

// What only an administrator sees, for a firmware that writes no role: the
// SMS inbox or the serial number, absent from the guest's model.json.
const adminHints = (data) =>
  Number(Array.isArray(data?.sms?.msgs)) + Number(Boolean(textOf(data?.general?.FSN)));

/** A model.json answered by a redirect or a refusal: the session is dead. */
class SessionLost extends NetgearError {}

export class NetgearClient {
  /**
   * @param {object} options { host, port, secure, password, request, timeoutMs, sleep }
   */
  constructor(options) {
    this.options = options;
    this.base = baseUrlOf(options);
    this.request = options.request ?? httpRequest;
    this.timeoutMs = options.timeoutMs ?? 10_000;
    this.sleep = options.sleep ?? ((ms) => new Promise((resolve) => setTimeout(resolve, ms)));
    /** name → value of the cookies the modem set (its session id). */
    this.cookies = new Map();
    /** session.secToken of the last model.json. */
    this.token = null;
    /** A login succeeded for the current cookie (firmwares without a role). */
    this.loggedIn = false;
  }

  /** Forget the session: the next model.json starts a new one. */
  forget() {
    this.cookies.clear();
    this.token = null;
    this.loggedIn = false;
  }

  headers() {
    const headers = {};
    if (this.cookies.size > 0) {
      headers.cookie = [...this.cookies].map(([name, value]) => `${name}=${value}`).join('; ');
    }
    return headers;
  }

  keepCookies(response) {
    const raw = response.headers?.['set-cookie'];
    for (const line of Array.isArray(raw) ? raw : raw ? [raw] : []) {
      const match = /^\s*([^=;\s]+)=([^;]*)/.exec(line);
      if (match) {
        this.cookies.set(match[1], match[2]);
      }
    }
  }

  async send(method, path, { body = '', timeoutMs = this.timeoutMs } = {}) {
    const where = `${method} ${path}`;
    let response;
    try {
      response = await this.request(`${this.base}${path}`, {
        method,
        body,
        headers: this.headers(),
        timeoutMs,
      });
    } catch (err) {
      throw networkError(err, where);
    }
    this.keepCookies(response);
    return { response, where };
  }

  /** GET /model.json, parsed, its token kept. */
  async model({ timeoutMs } = {}) {
    const { response, where } = await this.send('GET', MODEL_PATH, timeoutMs ? { timeoutMs } : {});
    if (response.status === 404) {
      throw new NetgearError(ERROR_KINDS.NOT_NETGEAR, `${where}: HTTP 404`);
    }
    if ([301, 302, 303, 307, 401, 403].includes(response.status)) {
      throw new SessionLost(ERROR_KINDS.PROTOCOL, `${where}: HTTP ${response.status}`);
    }
    if (response.status < 200 || response.status >= 300) {
      throw new NetgearError(ERROR_KINDS.PROTOCOL, `${where}: HTTP ${response.status}`);
    }
    let parsed;
    try {
      // Some firmwares write raw control characters in an SMS text.
      // eslint-disable-next-line no-control-regex
      parsed = JSON.parse(response.body.replace(/[\u0000-\u001f]/g, ' '));
    } catch {
      throw new NetgearError(ERROR_KINDS.NOT_NETGEAR, `${where}: not a JSON answer`);
    }
    if (!isObject(parsed) || !isObject(parsed.session)) {
      throw new NetgearError(ERROR_KINDS.NOT_NETGEAR, `${where}: no session block`);
    }
    const token = textOf(parsed.session.secToken);
    this.token = token || this.token;
    return parsed;
  }

  /**
   * POST a form signed with the token: a 2xx or a redirect is an acceptance,
   * a redirect to an error page (err_redirect) a refusal.
   */
  async post(path, fields) {
    const form = new URLSearchParams([...fields, ['token', this.token ?? '']]);
    const { response, where } = await this.send('POST', path, { body: form.toString() });
    if (response.status === 404) {
      throw new NetgearError(ERROR_KINDS.NOT_NETGEAR, `${where}: HTTP 404`);
    }
    if (response.status === 401 || response.status === 403) {
      throw new NetgearError(ERROR_KINDS.REFUSED, `${where}: HTTP ${response.status}`);
    }
    if (response.status < 200 || response.status >= 400) {
      throw new NetgearError(ERROR_KINDS.PROTOCOL, `${where}: HTTP ${response.status}`);
    }
    const location = String(response.headers?.location ?? '');
    if (response.status >= 300 && /error/i.test(location)) {
      throw new NetgearError(ERROR_KINDS.REFUSED, `${where}: redirected to an error page`);
    }
    return response;
  }

  /**
   * Log in as eternalegypt does: a new session (cookies forgotten), the token
   * of its model.json, the password form, then model.json again, which tells
   * whether the password was taken. Returns that model.json.
   */
  async login() {
    this.forget();
    const guest = await this.model();
    if (!this.token) {
      throw new NetgearError(ERROR_KINDS.NOT_NETGEAR, `GET ${MODEL_PATH}: no security token`);
    }
    // The login form answers with a redirect whatever the outcome.
    await this.post(CONFIG_PATH, [['session.password', this.options.password]]).catch((err) => {
      if (err.kind !== ERROR_KINDS.REFUSED) {
        throw err;
      }
    });
    const data = await this.model();
    const accepted =
      isAdminRole(data) || (roleOf(data) === '' && adminHints(data) > adminHints(guest));
    if (!accepted) {
      // A new cookie is taken at the next login.
      this.forget();
      throw new NetgearError(ERROR_KINDS.AUTH, 'password refused (still a guest after login)');
    }
    this.loggedIn = true;
    return data;
  }

  /**
   * One reading: model.json as an administrator, logging in first when the
   * session is missing or expired. Throws a NetgearError (AUTH when the
   * modem still sees a guest after the login).
   */
  async read() {
    if (this.cookies.size > 0) {
      let data = null;
      try {
        data = await this.model();
      } catch (err) {
        if (!(err instanceof SessionLost)) {
          throw err;
        }
      }
      // A firmware without role: the session of a successful login is trusted
      // until the modem drops it (guest role, redirect or refusal).
      if (data && (isAdminRole(data) || (roleOf(data) === '' && this.loggedIn))) {
        return data;
      }
    }
    return this.login();
  }

  /**
   * Send an SMS; `data` is a model.json read just before (the token and the
   * sent list as they were). Watches sms.sendMsg for the outcome.
   * @returns {Promise<'sent'|'pending'>}
   */
  async sendSms(
    number,
    message,
    data,
    { attempts = 5, delayMs = 2000, checkTimeoutMs = 4000 } = {},
  ) {
    const before = Math.max(-1, ...sentMessages(data, SMS_CLIENT_ID).map((row) => row.msgId));
    await this.post(SMS_PATH, [
      ['sms.sendMsg.receiver', number],
      ['sms.sendMsg.text', message],
      ['sms.sendMsg.clientId', SMS_CLIENT_ID],
      ['action', 'send'],
    ]);
    let seen = false;
    for (let i = 0; i < attempts; i += 1) {
      await this.sleep(delayMs);
      const after = await this.model({ timeoutMs: checkTimeoutMs }).catch(() => null);
      const mine = sentMessages(after, SMS_CLIENT_ID)
        .filter((row) => row.msgId > before)
        .sort((a, b) => b.msgId - a.msgId)[0];
      if (!mine) {
        continue;
      }
      seen = true;
      if (/^succe/i.test(mine.status)) {
        return 'sent';
      }
      if (/fail|error/i.test(mine.status)) {
        throw new NetgearError(ERROR_KINDS.REFUSED, `the modem could not send the SMS`);
      }
    }
    // Pending only when the modem listed the message without an outcome yet;
    // never listed, it did not take it.
    if (!seen) {
      throw new NetgearError(ERROR_KINDS.REFUSED, 'the SMS never appeared in the sent list');
    }
    return 'pending';
  }
}
