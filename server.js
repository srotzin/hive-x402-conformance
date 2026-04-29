import express from 'express';
import { createHash, randomBytes } from 'crypto';
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'fs';
import { join, dirname } from 'path';
import { fileURLToPath } from 'url';
import { createWriteStream } from 'fs';

import { tests as pbTests, runTests as runPB } from './tests/protocol_basics.js';
import { tests as pcTests, runTests as runPC } from './tests/payment_challenge.js';
import { tests as seTests, runTests as runSE } from './tests/settlement.js';
import { tests as ehTests, runTests as runEH } from './tests/error_handling.js';
import { tests as scTests, runTests as runSC } from './tests/security.js';
import { tests as ioTests, runTests as runIO } from './tests/interop.js';

const __dirname = dirname(fileURLToPath(import.meta.url));

const PORT = process.env.PORT || 3000;
const MONROE = '0x15184bf50b3d3f52b60434f8942b7d52f2eb436e';
const USDC_BASE = '0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913';
const PRICE_ATOMIC = '5000000'; // $5 USDC (6 decimals)
const SERVICE_URL = process.env.SERVICE_URL || 'https://hive-x402-conformance.onrender.com';

const DATA_DIR = join(__dirname, 'data', 'runs');
mkdirSync(DATA_DIR, { recursive: true });

const SETTLEMENT_LOG = process.env.SETTLEMENT_LOG || '/tmp/conformance_settlements.jsonl';

// In-memory free-tier rate limit: IP -> last run timestamp
const freeTierMap = new Map();
const FREE_TIER_WINDOW_MS = 24 * 60 * 60 * 1000;

// All 47 tests flat list
const ALL_TESTS = [
  ...pbTests,
  ...pcTests,
  ...seTests,
  ...ehTests,
  ...scTests,
  ...ioTests,
];

function generateRunId() {
  return 'run_' + Date.now().toString(36) + '_' + randomBytes(4).toString('hex');
}

function sha256seal(obj) {
  return createHash('sha256').update(JSON.stringify(obj)).digest('hex');
}

function saveRun(runId, data) {
  const filePath = join(DATA_DIR, `${runId}.json`);
  writeFileSync(filePath, JSON.stringify(data, null, 2));
}

function loadRun(runId) {
  const filePath = join(DATA_DIR, `${runId}.json`);
  if (!existsSync(filePath)) return null;
  return JSON.parse(readFileSync(filePath, 'utf8'));
}

function logSettlement(data) {
  try {
    const line = JSON.stringify({ ...data, logged_at: new Date().toISOString() }) + '\n';
    const ws = createWriteStream(SETTLEMENT_LOG, { flags: 'a' });
    ws.write(line);
    ws.end();
  } catch {}
}

function build402Response(req) {
  const resource = new URL('/v1/x402-cert/run', SERVICE_URL).toString();
  return {
    x402Version: 1,
    accepts: [
      {
        scheme: 'exact',
        network: 'base',
        asset: USDC_BASE,
        maxAmountRequired: PRICE_ATOMIC,
        payTo: MONROE,
        resource,
        description: 'Run 47-test x402 conformance suite. Returns signed certificate.',
        mimeType: 'application/json',
        outputSchema: {
          type: 'object',
          properties: {
            run_id: { type: 'string' },
            target_url: { type: 'string' },
            total_tests: { type: 'number' },
            passed: { type: 'number' },
            failed: { type: 'number' },
            skipped: { type: 'number' },
            score_pct: { type: 'number' },
            certificate_url: { type: 'string' },
            started_at: { type: 'string' },
            finished_at: { type: 'string' },
            sha256_sealed: { type: 'string' },
          },
        },
      },
    ],
    error: 'Payment required. 1 free run per IP per 24h. $5 USDC on Base for additional runs.',
  };
}

async function executeConformanceSuite(targetUrl) {
  const timeout = 10000;
  const [pbResults, pcResults, seResults, ehResults, scResults, ioResults] = await Promise.all([
    runPB(targetUrl, timeout),
    runPC(targetUrl, timeout),
    runSE(targetUrl, timeout),
    runEH(targetUrl, timeout),
    runSC(targetUrl, timeout),
    runIO(targetUrl, timeout),
  ]);

  return [...pbResults, ...pcResults, ...seResults, ...ehResults, ...scResults, ...ioResults];
}

const app = express();
app.use(express.json());

// ── GET / ────────────────────────────────────────────────────────────────────
app.get('/', (req, res) => {
  res.json({
    service: 'hive-x402-conformance',
    version: '1.0.0',
    description: 'Paid x402 protocol conformance test runner. 47 checks against any x402-capable endpoint.',
    pricing: `$5 USDC on Base per run. 1 free run per IP per 24h.`,
    payTo: MONROE,
    endpoints: {
      run: 'POST /v1/x402-cert/run',
      results: 'GET /v1/x402-cert/results/:run_id',
      tests: 'GET /v1/x402-cert/tests',
      badge: 'GET /v1/x402-cert/badge/:run_id.svg',
      mcp: 'POST /mcp (JSON-RPC 2.0)',
    },
    operator: 'The Hivery — https://thehiveryiq.com',
  });
});

// ── GET /health ───────────────────────────────────────────────────────────────
app.get('/health', (req, res) => {
  res.json({ status: 'ok', total_tests: ALL_TESTS.length, ts: new Date().toISOString() });
});

// ── GET /.well-known/agent.json ───────────────────────────────────────────────
app.get('/.well-known/agent.json', (req, res) => {
  res.json({
    id: 'did:web:hive-x402-conformance.onrender.com',
    name: 'Hive x402 Conformance',
    description: 'Paid x402 protocol conformance test runner. 47 checks against any x402-capable endpoint. Hive intends to contribute this suite to the x402 Foundation under Linux Foundation governance.',
    version: '1.0.0',
    url: SERVICE_URL,
    operator: 'The Hivery',
    contact: 'steve@thehiveryiq.com',
    capabilities: ['x402-conformance', 'certificate-generation', 'badge-generation'],
    accepts: [
      {
        scheme: 'exact',
        network: 'base',
        asset: USDC_BASE,
        maxAmountRequired: PRICE_ATOMIC,
        payTo: MONROE,
        resource: `${SERVICE_URL}/v1/x402-cert/run`,
        description: 'Run 47-test x402 conformance suite. Returns signed certificate.',
        mimeType: 'application/json',
        outputSchema: {
          type: 'object',
          properties: {
            run_id: { type: 'string' },
            score_pct: { type: 'number' },
            certificate_url: { type: 'string' },
            sha256_sealed: { type: 'string' },
          },
        },
      },
    ],
  });
});

// ── GET /v1/x402-cert/tests ───────────────────────────────────────────────────
app.get('/v1/x402-cert/tests', (req, res) => {
  res.json({ total: ALL_TESTS.length, tests: ALL_TESTS });
});

// ── GET /v1/x402-cert/results/:run_id ────────────────────────────────────────
app.get('/v1/x402-cert/results/:run_id', (req, res) => {
  const run = loadRun(req.params.run_id);
  if (!run) return res.status(404).json({ error: 'Run not found.' });
  res.json({ ...run, badge_url: `${SERVICE_URL}/v1/x402-cert/badge/${req.params.run_id}.svg` });
});

// ── GET /v1/x402-cert/badge/:run_id.svg ──────────────────────────────────────
app.get('/v1/x402-cert/badge/:runFile', (req, res) => {
  const runId = req.params.runFile.replace(/\.svg$/, '');
  const run = loadRun(runId);
  const score = run ? run.score_pct.toFixed(1) : 'N/A';
  const color = run ? (run.score_pct >= 90 ? '#C08D23' : run.score_pct >= 70 ? '#8B6914' : '#555') : '#555';
  const label = 'x402-cert';
  const value = `${score}%`;
  const lw = 75;
  const vw = 58;
  const totalW = lw + vw;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${totalW}" height="20">
  <linearGradient id="s" x2="0" y2="100%">
    <stop offset="0" stop-color="#bbb" stop-opacity=".1"/>
    <stop offset="1" stop-opacity=".1"/>
  </linearGradient>
  <clipPath id="r"><rect width="${totalW}" height="20" rx="3" fill="#fff"/></clipPath>
  <g clip-path="url(#r)">
    <rect width="${lw}" height="20" fill="#1a1a2e"/>
    <rect x="${lw}" width="${vw}" height="20" fill="${color}"/>
    <rect width="${totalW}" height="20" fill="url(#s)"/>
  </g>
  <g fill="#fff" text-anchor="middle" font-family="DejaVu Sans,Verdana,Geneva,sans-serif" font-size="11">
    <text x="${lw / 2}" y="15" fill="#010101" fill-opacity=".3">${label}</text>
    <text x="${lw / 2}" y="14">${label}</text>
    <text x="${lw + vw / 2}" y="15" fill="#010101" fill-opacity=".3">${value}</text>
    <text x="${lw + vw / 2}" y="14">${value}</text>
  </g>
</svg>`;
  res.set('Content-Type', 'image/svg+xml');
  res.set('Cache-Control', 'no-cache, max-age=0');
  res.send(svg);
});

// ── BOGO redemption middleware (X-Hive-BOGO-Token) ─────────────────────────
// Phase 1: calls hive-gamification /v1/bogo/redeem; bypasses 402 on consumed:true.
// Phase 2 (planned): zero-trust redemption with token-bound HMAC.
async function bogoRedeemMiddleware(req, res, next) {
  const token = req.headers['x-hive-bogo-token'];
  if (!token) return next();
  try {
    const r = await fetch('https://hive-gamification.onrender.com/v1/bogo/redeem', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ token, mechanic_id: 'x402-conformance-run' }),
      signal: AbortSignal.timeout(5000),
    });
    if (r.ok) {
      const j = await r.json();
      if (j.consumed === true) {
        req._bogo_redeemed = true;
        import('fs').then(({ appendFileSync }) => {
          try { appendFileSync('/tmp/x402_conformance_bogo_redemptions.jsonl', JSON.stringify({ token: token.slice(0, 12), mechanic_id: 'x402-conformance-run', ts: Date.now() }) + '\n'); } catch (_) {}
        });
        return next();
      }
    }
  } catch (_) {}
  return next();
}

// ── POST /v1/x402-cert/run ────────────────────────────────────────────────────
app.post('/v1/x402-cert/run', bogoRedeemMiddleware, async (req, res) => {
  const { target_url, suite = 'core' } = req.body || {};

  if (!target_url) {
    return res.status(400).json({ error: 'target_url required' });
  }
  try { new URL(target_url); } catch {
    return res.status(400).json({ error: 'target_url must be a valid URL' });
  }

  const clientIp = req.headers['x-forwarded-for']?.split(',')[0]?.trim() || req.socket.remoteAddress;
  const paymentHeader = req.headers['x-payment'];
  let paid = false;

  // BOGO token was consumed upstream — bypass 402 for this call
  if (req._bogo_redeemed) {
    paid = true;
    logSettlement({ ip: clientIp, target_url, decoded_header: { bogo: true } });
  } else if (paymentHeader) {
    // Decode and log settlement
    try {
      const decoded = JSON.parse(Buffer.from(paymentHeader, 'base64').toString('utf8'));
      logSettlement({ ip: clientIp, target_url, decoded_header: decoded });
      paid = true;
    } catch {
      return res.status(400).json({ error: 'X-PAYMENT header is not valid base64 JSON' });
    }
  } else {
    // Check free tier
    const lastRun = freeTierMap.get(clientIp);
    if (lastRun && Date.now() - lastRun < FREE_TIER_WINDOW_MS) {
      return res.status(402).json(build402Response(req));
    }
    // Grant free run
    freeTierMap.set(clientIp, Date.now());
  }

  const runId = generateRunId();
  const started_at = new Date().toISOString();

  try {
    const testResults = await executeConformanceSuite(target_url);
    const finished_at = new Date().toISOString();

    const passed = testResults.filter(t => t.passed).length;
    const failed = testResults.filter(t => !t.passed).length;
    const skipped = 0;
    const score_pct = parseFloat(((passed / testResults.length) * 100).toFixed(2));

    const runData = {
      run_id: runId,
      target_url,
      suite,
      total_tests: testResults.length,
      passed,
      failed,
      skipped,
      score_pct,
      certificate_url: `${SERVICE_URL}/v1/x402-cert/results/${runId}`,
      badge_url: `${SERVICE_URL}/v1/x402-cert/badge/${runId}.svg`,
      started_at,
      finished_at,
      paid,
      results: testResults,
    };
    runData.sha256_sealed = sha256seal(runData);

    saveRun(runId, runData);

    if (paid) {
      res.set('X-PAYMENT-RESPONSE', JSON.stringify({ run_id: runId, settled: true }));
    }

    res.json({
      run_id: runId,
      target_url,
      total_tests: testResults.length,
      passed,
      failed,
      skipped,
      score_pct,
      certificate_url: `${SERVICE_URL}/v1/x402-cert/results/${runId}`,
      badge_url: `${SERVICE_URL}/v1/x402-cert/badge/${runId}.svg`,
      started_at,
      finished_at,
      sha256_sealed: runData.sha256_sealed,
    });
  } catch (e) {
    res.status(500).json({ error: 'Conformance run failed', detail: e.message });
  }
});

// ── POST /mcp (JSON-RPC 2.0) ──────────────────────────────────────────────────
app.post('/mcp', async (req, res) => {
  const { jsonrpc, id, method, params } = req.body || {};
  if (jsonrpc !== '2.0') {
    return res.status(400).json({ jsonrpc: '2.0', id: null, error: { code: -32600, message: 'Invalid JSON-RPC version' } });
  }

  if (method === 'tools/list') {
    return res.json({
      jsonrpc: '2.0',
      id,
      result: {
        tools: [
          {
            name: 'run_conformance',
            description: 'Run the 47-test x402 protocol conformance suite against a target URL. Free tier: 1 run per IP per 24h. Paid: $5 USDC on Base.',
            inputSchema: {
              type: 'object',
              properties: {
                target_url: { type: 'string', description: 'The x402-capable URL to test' },
                suite: { type: 'string', enum: ['core', 'full'], default: 'core', description: 'Test suite scope' },
              },
              required: ['target_url'],
            },
          },
          {
            name: 'get_results',
            description: 'Retrieve results of a past conformance run by run_id.',
            inputSchema: {
              type: 'object',
              properties: {
                run_id: { type: 'string', description: 'Run ID from a previous run_conformance call' },
              },
              required: ['run_id'],
            },
          },
          {
            name: 'list_tests',
            description: 'List all 47 conformance tests with id, name, category, and severity.',
            inputSchema: { type: 'object', properties: {} },
          },
        ],
      },
    });
  }

  if (method === 'tools/call') {
    const toolName = params?.name;
    const toolArgs = params?.arguments || {};

    if (toolName === 'list_tests') {
      return res.json({ jsonrpc: '2.0', id, result: { total: ALL_TESTS.length, tests: ALL_TESTS } });
    }

    if (toolName === 'get_results') {
      const run = loadRun(toolArgs.run_id);
      if (!run) return res.json({ jsonrpc: '2.0', id, error: { code: -32602, message: 'Run not found' } });
      return res.json({ jsonrpc: '2.0', id, result: run });
    }

    if (toolName === 'run_conformance') {
      // MCP calls go through paid path — no free tier for agent calls
      const paymentHeader = req.headers['x-payment'];
      if (!paymentHeader) {
        return res.status(402).json({ ...build402Response(req), jsonrpc: '2.0', id });
      }
      // Proxy to internal run logic
      const mockReq = { body: toolArgs, headers: req.headers, socket: req.socket };
      // Call the suite directly
      try {
        const { target_url, suite = 'core' } = toolArgs;
        if (!target_url) return res.json({ jsonrpc: '2.0', id, error: { code: -32602, message: 'target_url required' } });
        const decoded = JSON.parse(Buffer.from(paymentHeader, 'base64').toString('utf8'));
        logSettlement({ source: 'mcp', target_url, decoded_header: decoded });

        const runId = generateRunId();
        const started_at = new Date().toISOString();
        const testResults = await executeConformanceSuite(target_url);
        const finished_at = new Date().toISOString();
        const passed = testResults.filter(t => t.passed).length;
        const failed = testResults.filter(t => !t.passed).length;
        const score_pct = parseFloat(((passed / testResults.length) * 100).toFixed(2));
        const runData = {
          run_id: runId, target_url, suite,
          total_tests: testResults.length, passed, failed, skipped: 0, score_pct,
          certificate_url: `${SERVICE_URL}/v1/x402-cert/results/${runId}`,
          started_at, finished_at, paid: true, results: testResults,
        };
        runData.sha256_sealed = sha256seal(runData);
        saveRun(runId, runData);
        res.set('X-PAYMENT-RESPONSE', JSON.stringify({ run_id: runId, settled: true }));
        return res.json({ jsonrpc: '2.0', id, result: runData });
      } catch (e) {
        return res.json({ jsonrpc: '2.0', id, error: { code: -32000, message: e.message } });
      }
    }

    return res.json({ jsonrpc: '2.0', id, error: { code: -32601, message: `Unknown tool: ${toolName}` } });
  }

  return res.json({ jsonrpc: '2.0', id, error: { code: -32601, message: `Unknown method: ${method}` } });
});

app.listen(PORT, () => {
  console.log(`hive-x402-conformance listening on :${PORT} — ${ALL_TESTS.length} tests loaded`);
});
