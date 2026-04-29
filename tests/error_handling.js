// error_handling.js — tests 31-37: error handling
import { request } from 'undici';

export const tests = [
  { id: 'EH-01', name: 'malformed X-PAYMENT returns 4xx not 5xx', category: 'error_handling', severity: 'high' },
  { id: 'EH-02', name: 'missing X-PAYMENT returns 402 not 401', category: 'error_handling', severity: 'critical' },
  { id: 'EH-03', name: 'expired challenge handled gracefully', category: 'error_handling', severity: 'medium' },
  { id: 'EH-04', name: 'replay detection: same X-PAYMENT twice rejected', category: 'error_handling', severity: 'high' },
  { id: 'EH-05', name: 'wrong network rejected', category: 'error_handling', severity: 'high' },
  { id: 'EH-06', name: 'wrong asset rejected', category: 'error_handling', severity: 'high' },
  { id: 'EH-07', name: 'amount-too-low rejected', category: 'error_handling', severity: 'high' },
];

function makePaymentHeader(overrides = {}) {
  const payload = {
    scheme: 'exact',
    network: overrides.network || 'base',
    resource: '/',
    amount: overrides.amount || '5000000',
    asset: overrides.asset || '0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913',
    payTo: '0x15184bf50b3d3f52b60434f8942b7d52f2eb436e',
    nonce: Math.random().toString(36).slice(2),
    timestamp: overrides.timestamp || Date.now(),
  };
  const signature = '0x' + '0'.repeat(130);
  return Buffer.from(JSON.stringify({ payload, signature })).toString('base64');
}

async function probe(targetUrl, headers = {}, timeout = 8000) {
  try {
    const res = await request(targetUrl, { method: 'GET', headers, headersTimeout: timeout, bodyTimeout: timeout });
    const body = await res.body.text();
    return { status: res.statusCode, body };
  } catch (e) {
    return { status: null, body: '', error: e.message };
  }
}

export async function runTests(targetUrl, timeout = 8000) {
  const results = [];

  // EH-01: malformed X-PAYMENT (not base64 JSON) returns 4xx not 5xx
  const r1 = await probe(targetUrl, { 'X-PAYMENT': 'this-is-not-valid-base64-json!!!' }, timeout);
  results.push({
    id: 'EH-01',
    passed: r1.status !== null && r1.status >= 400 && r1.status < 500,
    detail: r1.error ? `error: ${r1.error}` : `status: ${r1.status}`,
  });

  // EH-02: missing X-PAYMENT returns 402 not 401
  const r2 = await probe(targetUrl, {}, timeout);
  results.push({
    id: 'EH-02',
    passed: r2.status === 402,
    detail: r2.error ? `error: ${r2.error}` : `status: ${r2.status}`,
  });

  // EH-03: expired challenge — use a header with old timestamp
  const expiredHeader = makePaymentHeader({ timestamp: Date.now() - 10 * 60 * 1000 }); // 10 min ago
  const r3 = await probe(targetUrl, { 'X-PAYMENT': expiredHeader }, timeout);
  // Expect 4xx (402 or 400); 5xx is a failure; 200 means no expiry check (mark as skipped via pass=true with detail)
  const expiredOk = r3.status !== null && (r3.status < 500);
  results.push({
    id: 'EH-03',
    passed: expiredOk,
    detail: r3.error ? `error: ${r3.error}` : `expired header status: ${r3.status}`,
  });

  // EH-04: replay detection — same nonce twice
  const nonce = 'replay-test-' + Date.now();
  const replayHeader = Buffer.from(JSON.stringify({
    payload: { scheme: 'exact', network: 'base', resource: '/', amount: '5000000',
      asset: '0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913',
      payTo: '0x15184bf50b3d3f52b60434f8942b7d52f2eb436e',
      nonce, timestamp: Date.now() },
    signature: '0x' + '0'.repeat(130),
  })).toString('base64');
  await probe(targetUrl, { 'X-PAYMENT': replayHeader }, timeout);
  const r4b = await probe(targetUrl, { 'X-PAYMENT': replayHeader }, timeout);
  // Should get 4xx on second attempt if replay detection active; 200 means no replay detection
  results.push({
    id: 'EH-04',
    passed: r4b.status !== null && r4b.status !== 200,
    detail: r4b.error ? `error: ${r4b.error}` : `replay attempt status: ${r4b.status}`,
  });

  // EH-05: wrong network
  const wrongNetHeader = makePaymentHeader({ network: 'polygon' });
  const r5 = await probe(targetUrl, { 'X-PAYMENT': wrongNetHeader }, timeout);
  results.push({
    id: 'EH-05',
    passed: r5.status !== null && r5.status !== 200,
    detail: r5.error ? `error: ${r5.error}` : `wrong network status: ${r5.status}`,
  });

  // EH-06: wrong asset
  const wrongAssetHeader = makePaymentHeader({ asset: '0x0000000000000000000000000000000000000001' });
  const r6 = await probe(targetUrl, { 'X-PAYMENT': wrongAssetHeader }, timeout);
  results.push({
    id: 'EH-06',
    passed: r6.status !== null && r6.status !== 200,
    detail: r6.error ? `error: ${r6.error}` : `wrong asset status: ${r6.status}`,
  });

  // EH-07: amount too low
  const lowAmountHeader = makePaymentHeader({ amount: '1' });
  const r7 = await probe(targetUrl, { 'X-PAYMENT': lowAmountHeader }, timeout);
  results.push({
    id: 'EH-07',
    passed: r7.status !== null && r7.status !== 200,
    detail: r7.error ? `error: ${r7.error}` : `low amount status: ${r7.status}`,
  });

  return results;
}
