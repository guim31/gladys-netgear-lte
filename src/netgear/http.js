// -----------------------------------------------------------------------------
// The one function the NETGEAR client uses to reach the network: a GET or a
// POST of a form body, on node:http or node:https. The web interface of these
// modems is plain HTTP on the local network (as their own pages use it); an
// https:// address typed by the user is accepted without certificate check,
// since a local modem can only have a self-signed one.
//
// Redirects are not followed: the login form answers with one, and only its
// cookie matters. The client takes this function as a parameter: the tests
// replace it with an in-memory modem (test/helpers/fakeNetgear.js).
// -----------------------------------------------------------------------------

import http from 'node:http';
import https from 'node:https';

// A model.json with a full SMS inbox stays well below this.
const MAX_BODY_BYTES = 2 * 1024 * 1024;

/**
 * @param {string} url absolute http:// or https:// URL
 * @param {object} [options]
 * @param {'GET'|'POST'} [options.method]
 * @param {string} [options.body] form-encoded body (POST)
 * @param {Record<string, string>} [options.headers]
 * @param {number} [options.timeoutMs]
 * @returns {Promise<{ status: number, headers: Record<string, string|string[]>, body: string }>}
 */
export function httpRequest(
  url,
  { method = 'GET', body = '', headers = {}, timeoutMs = 15_000 } = {},
) {
  const target = new URL(url);
  const payload = Buffer.from(body);
  const secure = target.protocol === 'https:';
  const transport = secure ? https : http;

  return new Promise((resolve, reject) => {
    const request = transport.request(
      target,
      {
        method,
        headers: {
          accept: 'application/json, text/javascript, */*; q=0.01',
          ...headers,
          ...(method === 'POST'
            ? {
                'content-type': 'application/x-www-form-urlencoded; charset=UTF-8',
                'content-length': payload.length,
              }
            : {}),
        },
        timeout: timeoutMs,
        // Never reuse a socket across modems or sessions.
        agent: false,
        ...(secure ? { rejectUnauthorized: false } : {}),
      },
      (response) => {
        const chunks = [];
        let size = 0;
        response.on('data', (chunk) => {
          size += chunk.length;
          if (size > MAX_BODY_BYTES) {
            request.destroy(Object.assign(new Error('Response too large'), { code: 'ETOOLARGE' }));
            return;
          }
          chunks.push(chunk);
        });
        response.on('end', () =>
          resolve({
            status: response.statusCode ?? 0,
            headers: response.headers,
            // Some firmwares send bytes that are not UTF-8: replaced, not fatal.
            body: Buffer.concat(chunks).toString('utf8'),
          }),
        );
        response.on('error', reject);
      },
    );
    request.on('timeout', () => {
      const error = new Error(`Timed out after ${timeoutMs} ms`);
      error.code = 'ETIMEDOUT';
      request.destroy(error);
    });
    request.on('error', reject);
    request.end(method === 'POST' ? payload : undefined);
  });
}
