// interop.js — tests 44-47: interoperability checks
import { request } from 'undici';

export const tests = [
  { id: 'IO-01', name: 'MCP tools/list endpoint optional but checked', category: 'interop', severity: 'low' },
  { id: 'IO-02', name: 'agent.json contains DID', category: 'interop', severity: 'medium' },
  { id: 'IO-03', name: 'payment treasury matches between agent.json and 402 challenge', category: 'interop', severity: 'high' },
  { id: 'IO-04', name: 'supports base or base-sepolia clearly', category: 'interop', severity: 'high' },
];

async function fetchJson(url, method = 'GET', body = null, timeout = 8000) {
  try {
    const opts = { method, headersTimeout: timeout, bodyTimeout: timeout, headers: {} };
    if (body) {
      opts.headers['content-type'] = 'application/json';
      opts.body = JSON.stringify(body);
    }
    const res = await request(url, opts);
    const text = await res.body.text();
    return { status: res.statusCode, data: JSON.parse(text) };
  } catch (e) {
    return { status: null, data: null, error: e.message };
  }
}

export async function runTests(targetUrl, timeout = 8000) {
  const results = [];

  // Fetch agent.json
  const agentRes = await fetchJson(new URL('/.well-known/agent.json', targetUrl).toString(), 'GET', null, timeout);
  const agentJson = agentRes.data;

  // Fetch 402 challenge
  let challengeBody = null;
  try {
    const res = await request(targetUrl, { method: 'GET', headersTimeout: timeout, bodyTimeout: timeout });
    if (res.statusCode === 402) {
      const text = await res.body.text();
      challengeBody = JSON.parse(text);
    } else {
      await res.body.dump();
    }
  } catch {}

  // IO-01: MCP tools/list
  const mcpUrl = new URL('/mcp', targetUrl).toString();
  const mcpRes = await fetchJson(mcpUrl, 'POST', { jsonrpc: '2.0', id: 1, method: 'tools/list' }, timeout);
  const mcpOk = mcpRes.data?.result?.tools !== undefined || mcpRes.status === 404;
  results.push({
    id: 'IO-01',
    passed: true, // optional — presence check
    detail: mcpRes.status === 404 ? 'MCP endpoint not present (optional)' : mcpRes.data?.result?.tools ? `${mcpRes.data.result.tools.length} tool(s) listed` : `MCP status: ${mcpRes.status}`,
  });

  // IO-02: agent.json has DID
  const did = agentJson?.id || agentJson?.did;
  const hasDid = typeof did === 'string' && (did.startsWith('did:') || did.startsWith('0x'));
  results.push({
    id: 'IO-02',
    passed: hasDid,
    detail: hasDid ? `DID: ${did}` : `no DID found in agent.json (got: ${JSON.stringify(agentJson)?.slice(0, 80)})`,
  });

  // IO-03: payTo in agent.json matches payTo in 402 challenge
  const agentPayTo = (agentJson?.accepts?.[0]?.payTo || '').toLowerCase();
  const challengePayTo = (challengeBody?.accepts?.[0]?.payTo || '').toLowerCase();
  const treasuryMatch = agentPayTo && challengePayTo && agentPayTo === challengePayTo;
  results.push({
    id: 'IO-03',
    passed: treasuryMatch,
    detail: treasuryMatch
      ? `payTo matches: ${agentPayTo}`
      : `agent.json payTo: ${agentPayTo || 'n/a'} — challenge payTo: ${challengePayTo || 'n/a'}`,
  });

  // IO-04: supports base or base-sepolia
  const agentNetworks = (agentJson?.accepts || []).map(a => a.network);
  const challengeNetworks = (challengeBody?.accepts || []).map(a => a.network);
  const allNetworks = [...new Set([...agentNetworks, ...challengeNetworks])];
  const supportsBase = allNetworks.some(n => n === 'base' || n === 'base-sepolia');
  results.push({
    id: 'IO-04',
    passed: supportsBase,
    detail: supportsBase ? `supported networks: ${allNetworks.join(', ')}` : `no base/base-sepolia found — got: ${allNetworks.join(', ') || 'none'}`,
  });

  return results;
}
