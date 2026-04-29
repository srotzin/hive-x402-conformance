// security.js — tests 38-43: security checks
import { request } from 'undici';
import tls from 'tls';

export const tests = [
  { id: 'SC-01', name: 'TLS certificate valid (not expired/self-signed)', category: 'security', severity: 'critical' },
  { id: 'SC-02', name: 'no CORS wildcard on payment endpoints', category: 'security', severity: 'high' },
  { id: 'SC-03', name: 'no PII echoed back in responses', category: 'security', severity: 'high' },
  { id: 'SC-04', name: 'rate-limiting present (429 on burst)', category: 'security', severity: 'medium' },
  { id: 'SC-05', name: 'strict-transport-security header present', category: 'security', severity: 'high' },
  { id: 'SC-06', name: 'content-security-policy header present', category: 'security', severity: 'medium' },
];

async function probe(url, headers = {}, timeout = 8000) {
  try {
    const res = await request(url, { method: 'GET', headers, headersTimeout: timeout, bodyTimeout: timeout });
    const body = await res.body.text();
    return { status: res.statusCode, headers: res.headers, body };
  } catch (e) {
    return { status: null, headers: {}, body: '', error: e.message };
  }
}

function checkTls(targetUrl) {
  return new Promise((resolve) => {
    try {
      const u = new URL(targetUrl);
      if (u.protocol !== 'https:') return resolve({ ok: false, detail: 'not HTTPS' });
      const port = parseInt(u.port) || 443;
      const socket = tls.connect({ host: u.hostname, port, servername: u.hostname }, () => {
        const cert = socket.getPeerCertificate();
        const valid = socket.authorized;
        const expiry = cert?.valid_to ? new Date(cert.valid_to) : null;
        const expired = expiry ? expiry < new Date() : false;
        socket.destroy();
        resolve({ ok: valid && !expired, detail: valid ? (expired ? 'cert expired' : `valid until ${expiry?.toISOString()}`) : 'unauthorized cert' });
      });
      socket.on('error', (e) => resolve({ ok: false, detail: e.message }));
      socket.setTimeout(8000, () => { socket.destroy(); resolve({ ok: false, detail: 'TLS timeout' }); });
    } catch (e) {
      resolve({ ok: false, detail: e.message });
    }
  });
}

export async function runTests(targetUrl, timeout = 8000) {
  const results = [];

  // SC-01: TLS valid
  const tlsResult = await checkTls(targetUrl);
  results.push({ id: 'SC-01', passed: tlsResult.ok, detail: tlsResult.detail });

  // SC-02: CORS — check OPTIONS on payment endpoint
  const paymentUrl = new URL('/v1/x402-cert/run', targetUrl).toString();
  let corsRes = null;
  try {
    corsRes = await request(paymentUrl, {
      method: 'OPTIONS',
      headers: { 'Origin': 'https://evil.example.com', 'Access-Control-Request-Method': 'POST' },
      headersTimeout: timeout, bodyTimeout: timeout,
    });
    await corsRes.body.dump();
  } catch {}
  const acao = corsRes?.headers?.['access-control-allow-origin'];
  results.push({
    id: 'SC-02',
    passed: acao !== '*',
    detail: acao ? `CORS origin: ${acao}` : 'no CORS wildcard detected',
  });

  // SC-03: no PII echo — send a request with a fake email in query string
  const piiProbe = await probe(`${targetUrl}?email=victim@example.com&phone=5551234567`, {}, timeout);
  const piiEchoed = piiProbe.body.includes('victim@example.com') || piiProbe.body.includes('5551234567');
  results.push({ id: 'SC-03', passed: !piiEchoed, detail: piiEchoed ? 'PII echoed in response' : 'no PII echo detected' });

  // SC-04: rate limiting — fire 12 rapid requests
  const burst = await Promise.all(Array.from({ length: 12 }, () => probe(targetUrl, {}, 5000)));
  const has429 = burst.some(r => r.status === 429);
  results.push({ id: 'SC-04', passed: has429, detail: has429 ? '429 received on burst' : 'no 429 on burst (rate limiting may not be active)' });

  // SC-05: HSTS
  const r = await probe(targetUrl, {}, timeout);
  const hsts = r.headers['strict-transport-security'];
  results.push({ id: 'SC-05', passed: !!hsts, detail: hsts ? `HSTS: ${hsts}` : 'strict-transport-security header absent' });

  // SC-06: CSP
  const csp = r.headers['content-security-policy'];
  results.push({ id: 'SC-06', passed: !!csp, detail: csp ? `CSP: ${csp.slice(0, 60)}…` : 'content-security-policy header absent' });

  return results;
}
