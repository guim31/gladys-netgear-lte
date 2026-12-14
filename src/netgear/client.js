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

// A firmware that writes no role at all is treated as a guest before the
// login (so the login happens), and trusted after it if it gives the radio.
const isGuest = (data) => /^guest$/i.test(roleOf(data)) || roleOf(data) === '';
const refused = (data) =>
  /^guest$/i.test(roleOf(data)) || (roleOf(data) === '' && !isObject(data?.wwan));

export class NetgearClient {
  /**
   * @param {object} options { host, port, secure, password, request, timeoutMs, sleep }
   */
  constructor(options) {
    this.options = options;
    this.base = baseUrlOf(options);
    this.request = options.request ?? httpRequest;
    this.timeoutMs = options.timeoutMs ?? 15_000;
    this.sleep = options.sleep ?? ((ms) => new Promise((resolve) => setTimeout(resolve, ms)));
    /** name → value of the cookies the modem set (its session id). */
    this.cookies = new Map();
    /** session.secToken of the last model.json. */
    this.token = null;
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
  async model() {
    const { response, where } = await this.send('GET', MODEL_PATH);
    if (response.status === 404) {
      throw new NetgearError(ERROR_KINDS.NOT_NETGEAR, `${where}: HTTP 404`);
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

  /** POST a form signed with the token; any 2xx or 3xx is an acceptance. */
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
    return response;
  }

  /** Log in with the token of the last model.json (read as a guest). */
  async login() {
    if (!this.token) {
      throw new NetgearError(ERROR_KINDS.NOT_NETGEAR, `GET ${MODEL_PATH}: no security token`);
    }
    await this.post(CONFIG_PATH, [['session.password', this.options.password]]);
  }

  /**
   * One reading: model.json as an administrator, logging in first when the
   * session is missing or expired. Throws a NetgearError (AUTH when the
   * modem still sees a guest after the login).
   */
  async read() {
    const first = await this.model();
    if (!isGuest(first)) {
      return first;
    }
    await this.login();
    const data = await this.model();
    if (refused(data)) {
      // A new cookie is taken at the next login.
      this.cookies.clear();
      throw new NetgearError(ERROR_KINDS.AUTH, 'password refused (still a guest after login)');
    }
    return data;
  }

  /**
   * Send an SMS; `data` is a model.json read just before (the token and the
   * sent list as they were). Watches sms.sendMsg for the outcome.
   * @returns {Promise<'sent'|'pending'>}
   */
  async sendSms(number, message, data, { attempts = 5, delayMs = 2000 } = {}) {
    const before = Math.max(-1, ...sentMessages(data, SMS_CLIENT_ID).map((row) => row.msgId));
    await this.post(SMS_PATH, [
      ['sms.sendMsg.receiver', number],
      ['sms.sendMsg.text', message],
      ['sms.sendMsg.clientId', SMS_CLIENT_ID],
      ['action', 'send'],
    ]);
    for (let i = 0; i < attempts; i += 1) {
      await this.sleep(delayMs);
      const after = await this.model().catch(() => null);
      const mine = sentMessages(after, SMS_CLIENT_ID)
        .filter((row) => row.msgId > before)
        .sort((a, b) => b.msgId - a.msgId)[0];
      if (!mine) {
        continue;
      }
      if (/^succe/i.test(mine.status)) {
        return 'sent';
      }
      if (/fail|error/i.test(mine.status)) {
        throw new NetgearError(ERROR_KINDS.REFUSED, `the modem could not send the SMS`);
      }
    }
    return 'pending';
  }
}
