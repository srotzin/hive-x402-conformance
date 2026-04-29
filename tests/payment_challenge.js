// payment_challenge.js — tests 13-22: 402 payment challenge behavior
import { request } from 'undici';

export const tests = [
  { id: 'PC-01', name: '402 status returned on unpaid request', category: 'payment_challenge', severity: 'critical' },
  { id: 'PC-02', name: 'x402Version field present in 402 body', category: 'payment_challenge', severity: 'critical' },
  { id: 'PC-03', name: 'x402Version equals 1', category: 'payment_challenge', severity: 'high' },
  { id: 'PC-04', name: 'accepts field is array in 402 body', category: 'payment_challenge', severity: 'critical' },
  { id: 'PC-05', name: 'accepts array is non-empty', category: 'payment_challenge', severity: 'critical' },
  { id: 'PC-06', name: 'error field is structured', category: 'payment_challenge', severity: 'medium' },
  { id: 'PC-07', name: 'retry-after header if present is integer', category: 'payment_challenge', severity: 'low' },
  { id: 'PC-08', name: 'content-type is application/json', category: 'payment_challenge', severity: 'high' },
  { id: 'PC-09', name: '402 body is parseable JSON', category: 'payment_challenge', severity: 'critical' },
  { id: 'PC-10', name: 'no spurious Set-Cookie on 402', category: 'payment_challenge', severity: 'medium' },
];

export async function runTests(targetUrl, timeout = 8000) {
  const results = [];

  // Send a bare request to the target root — should trigger 402
  let status = null;
  let body = null;
  let headers = {};
  let parseError = null;

  try {
    const res = await request(targetUrl, { method: 'GET', headersTimeout: timeout, bodyTimeout: timeout });
    status = res.statusCode;
    headers = res.headers;
    const raw = await res.body.text();
    try {
      body = JSON.parse(raw);
    } catch (e) {
      parseError = e.message;
      body = null;
    }
  } catch (e) {
    // network error
    for (const t of tests) results.push({ id: t.id, passed: false, detail: `network error: ${e.message}` });
    return results;
  }

  // PC-01
  results.push({ id: 'PC-01', passed: status === 402, detail: `HTTP ${status}` });

  // PC-09 (must parse before rest)
  results.push({ id: 'PC-09', passed: body !== null, detail: body !== null ? 'JSON parseable' : `parse error: ${parseError}` });

  // PC-02
  results.push({ id: 'PC-02', passed: body !== null && 'x402Version' in body, detail: body?.x402Version !== undefined ? `x402Version present` : 'missing x402Version' });

  // PC-03
  results.push({ id: 'PC-03', passed: body?.x402Version === 1, detail: `x402Version = ${body?.x402Version}` });

  // PC-04
  results.push({ id: 'PC-04', passed: Array.isArray(body?.accepts), detail: Array.isArray(body?.accepts) ? 'accepts is array' : `accepts type: ${typeof body?.accepts}` });

  // PC-05
  const acceptsNonEmpty = Array.isArray(body?.accepts) && body.accepts.length > 0;
  results.push({ id: 'PC-05', passed: acceptsNonEmpty, detail: acceptsNonEmpty ? `${body.accepts.length} payment option(s)` : 'empty accepts' });

  // PC-06
  const errorOk = body?.error !== undefined && (typeof body.error === 'string' || typeof body.error === 'object');
  results.push({ id: 'PC-06', passed: errorOk, detail: errorOk ? `error: ${JSON.stringify(body.error).slice(0, 60)}` : 'error field absent or malformed' });

  // PC-07
  const retryAfter = headers['retry-after'];
  const retryOk = retryAfter === undefined || /^\d+$/.test(retryAfter);
  results.push({ id: 'PC-07', passed: retryOk, detail: retryAfter ? `retry-after: ${retryAfter}` : 'retry-after not present (optional, ok)' });

  // PC-08
  const ct = headers['content-type'] || '';
  results.push({ id: 'PC-08', passed: ct.includes('application/json'), detail: `content-type: ${ct}` });

  // PC-10
  const cookie = headers['set-cookie'];
  results.push({ id: 'PC-10', passed: !cookie, detail: cookie ? `unexpected Set-Cookie: ${cookie}` : 'no Set-Cookie on 402' });

  return results;
}
