// protocol_basics.js — tests 1-12: x402 protocol basics
import { request } from 'undici';
import { isAddress } from '../lib/utils.js';

export const tests = [
  { id: 'PB-01', name: 'Target uses HTTPS', category: 'protocol_basics', severity: 'critical' },
  { id: 'PB-02', name: '/.well-known/agent.json exists', category: 'protocol_basics', severity: 'critical' },
  { id: 'PB-03', name: 'agent.json has `accepts` array', category: 'protocol_basics', severity: 'critical' },
  { id: 'PB-04', name: 'accepts[].scheme is "exact"', category: 'protocol_basics', severity: 'high' },
  { id: 'PB-05', name: 'accepts[].network is valid', category: 'protocol_basics', severity: 'high' },
  { id: 'PB-06', name: 'accepts[].asset is named', category: 'protocol_basics', severity: 'high' },
  { id: 'PB-07', name: 'accepts[].maxAmountRequired is string of digits', category: 'protocol_basics', severity: 'high' },
  { id: 'PB-08', name: 'accepts[].payTo is valid address', category: 'protocol_basics', severity: 'critical' },
  { id: 'PB-09', name: 'accepts[].resource is URL', category: 'protocol_basics', severity: 'medium' },
  { id: 'PB-10', name: 'accepts[].description present', category: 'protocol_basics', severity: 'medium' },
  { id: 'PB-11', name: 'accepts[].mimeType present', category: 'protocol_basics', severity: 'medium' },
  { id: 'PB-12', name: 'accepts[].outputSchema present', category: 'protocol_basics', severity: 'low' },
];

const VALID_NETWORKS = new Set(['base', 'base-sepolia', 'ethereum', 'solana']);

function isSolanaAddress(s) {
  return typeof s === 'string' && /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(s);
}

function isValidAddress(s) {
  if (!s) return false;
  // EVM checksummed or lowercase
  if (/^0x[0-9a-fA-F]{40}$/.test(s)) return true;
  // Solana
  if (isSolanaAddress(s)) return true;
  return false;
}

function isValidUrl(s) {
  try { new URL(s); return true; } catch { return false; }
}

export async function runTests(targetUrl, timeout = 8000) {
  const results = [];

  // PB-01: HTTPS
  results.push({
    id: 'PB-01',
    passed: targetUrl.startsWith('https://'),
    detail: targetUrl.startsWith('https://') ? 'HTTPS confirmed' : 'Target not HTTPS',
  });

  // Fetch agent.json
  let agentJson = null;
  let agentFetchError = null;
  try {
    const agentUrl = new URL('/.well-known/agent.json', targetUrl).toString();
    const res = await request(agentUrl, { method: 'GET', headersTimeout: timeout, bodyTimeout: timeout });
    if (res.statusCode === 200) {
      const body = await res.body.text();
      agentJson = JSON.parse(body);
    } else {
      agentFetchError = `HTTP ${res.statusCode}`;
      await res.body.dump();
    }
  } catch (e) {
    agentFetchError = e.message;
  }

  // PB-02
  results.push({ id: 'PB-02', passed: agentJson !== null, detail: agentJson ? 'agent.json fetched' : agentFetchError });

  const accepts = agentJson?.accepts;
  const hasAccepts = Array.isArray(accepts) && accepts.length > 0;

  // PB-03
  results.push({ id: 'PB-03', passed: hasAccepts, detail: hasAccepts ? `accepts has ${accepts.length} entries` : 'missing or empty accepts array' });

  // For PB-04 through PB-12, check across all accepts entries
  const firstAccept = hasAccepts ? accepts[0] : {};

  // PB-04: scheme = "exact"
  const schemeOk = hasAccepts && accepts.every(a => a.scheme === 'exact');
  results.push({ id: 'PB-04', passed: schemeOk, detail: schemeOk ? 'all accepts[].scheme = "exact"' : `scheme: ${firstAccept.scheme}` });

  // PB-05: network valid
  const networkOk = hasAccepts && accepts.every(a => VALID_NETWORKS.has(a.network));
  results.push({ id: 'PB-05', passed: networkOk, detail: networkOk ? `network: ${firstAccept.network}` : `invalid network: ${firstAccept.network}` });

  // PB-06: asset named
  const assetOk = hasAccepts && accepts.every(a => typeof a.asset === 'string' && a.asset.length > 0);
  results.push({ id: 'PB-06', passed: assetOk, detail: assetOk ? `asset: ${firstAccept.asset}` : 'missing asset name' });

  // PB-07: maxAmountRequired string of digits
  const amountOk = hasAccepts && accepts.every(a => typeof a.maxAmountRequired === 'string' && /^\d+$/.test(a.maxAmountRequired));
  results.push({ id: 'PB-07', passed: amountOk, detail: amountOk ? `maxAmountRequired: ${firstAccept.maxAmountRequired}` : `invalid: ${firstAccept.maxAmountRequired}` });

  // PB-08: payTo valid address
  const payToOk = hasAccepts && accepts.every(a => isValidAddress(a.payTo));
  results.push({ id: 'PB-08', passed: payToOk, detail: payToOk ? `payTo: ${firstAccept.payTo}` : `invalid payTo: ${firstAccept.payTo}` });

  // PB-09: resource is URL
  const resourceOk = hasAccepts && accepts.every(a => isValidUrl(a.resource));
  results.push({ id: 'PB-09', passed: resourceOk, detail: resourceOk ? `resource: ${firstAccept.resource}` : `invalid resource: ${firstAccept.resource}` });

  // PB-10: description present
  const descOk = hasAccepts && accepts.every(a => typeof a.description === 'string' && a.description.length > 0);
  results.push({ id: 'PB-10', passed: descOk, detail: descOk ? 'description present' : 'missing description' });

  // PB-11: mimeType present
  const mimeOk = hasAccepts && accepts.every(a => typeof a.mimeType === 'string' && a.mimeType.length > 0);
  results.push({ id: 'PB-11', passed: mimeOk, detail: mimeOk ? `mimeType: ${firstAccept.mimeType}` : 'missing mimeType' });

  // PB-12: outputSchema present
  const schemaOk = hasAccepts && accepts.every(a => a.outputSchema !== undefined);
  results.push({ id: 'PB-12', passed: schemaOk, detail: schemaOk ? 'outputSchema present' : 'missing outputSchema' });

  return results;
}
