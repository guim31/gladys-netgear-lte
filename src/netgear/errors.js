// -----------------------------------------------------------------------------
// The errors of the NETGEAR web API, sorted into a few kinds the rest of the
// code (and the user) can act on. A message never carries the password, the
// security token (secToken) nor the session cookie: the client builds it from
// an HTTP status, a role or a socket code.
// -----------------------------------------------------------------------------

export const ERROR_KINDS = Object.freeze({
  // Nothing answers at this address and port (refused, timeout, no route).
  UNREACHABLE: 'unreachable',
  // Something answers, but not the model.json API of a NETGEAR modem.
  NOT_NETGEAR: 'not_netgear',
  // The modem refused the password (still a guest after the login).
  AUTH: 'auth',
  // The modem refused a command (SMS sending).
  REFUSED: 'refused',
  // Any other unexpected answer.
  PROTOCOL: 'protocol',
});

export class NetgearError extends Error {
  /**
   * @param {string} kind one of ERROR_KINDS
   * @param {string} message safe to log: never a password, a token nor a cookie
   * @param {string|null} [code] the socket code (ECONNRESET…), when the network failed
   */
  constructor(kind, message, code = null) {
    super(message);
    this.name = 'NetgearError';
    this.kind = kind;
    this.code = code;
  }
}

// Node error codes of a peer that does not answer (or no longer does).
const UNREACHABLE_CODES = new Set([
  'ECONNREFUSED',
  'ECONNRESET',
  'EHOSTUNREACH',
  'ENETUNREACH',
  'EHOSTDOWN',
  'ETIMEDOUT',
  'ENOTFOUND',
  'EAI_AGAIN',
  'EPIPE',
  'ECONNABORTED',
]);

/**
 * Turn a socket error into a NetgearError.
 * @param {Error & { code?: string }} err
 * @param {string} where e.g. "GET /model.json"
 */
export function networkError(err, where) {
  if (err instanceof NetgearError) {
    return err;
  }
  const code = err?.code ?? '';
  if (UNREACHABLE_CODES.has(code)) {
    return new NetgearError(ERROR_KINDS.UNREACHABLE, `${where}: no answer (${code})`, code);
  }
  if (code === 'ETOOLARGE') {
    return new NetgearError(ERROR_KINDS.PROTOCOL, `${where}: answer too large`, code);
  }
  if (/^HPE_/.test(code) || /^ERR_SSL|^EPROTO$/.test(code)) {
    // Not HTTP at all on this port, or HTTP spoken to an HTTPS port.
    return new NetgearError(
      ERROR_KINDS.NOT_NETGEAR,
      `${where}: not an HTTP answer (${code})`,
      code,
    );
  }
  return new NetgearError(
    ERROR_KINDS.UNREACHABLE,
    `${where}: ${code || err?.message || 'connection failed'}`,
    code || null,
  );
}
