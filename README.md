# hive-x402-conformance

Paid x402 protocol conformance test runner. The Linux Foundation x402 Foundation has no conformance suite. This is the test bench.

Runs **47 checks** against any x402-capable endpoint across six categories: protocol basics, payment challenge, settlement, error handling, security, and interoperability. Returns a signed certificate, per-test results, and an embeddable SVG badge.

Hive intends to contribute this suite to the x402 Foundation under Linux Foundation governance, in collaboration with Coinbase, Cloudflare, and Stripe.

---

## Pricing

| Tier | Cost |
|------|------|
| Free | 1 run per IP per 24h |
| Paid | $5 USDC on Base per run |

Payment address (Monroe): `0x15184bf50b3d3f52b60434f8942b7d52f2eb436e`  
Asset: USDC `0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913` — Chain: Base (8453)

---

## Endpoints

| Method | Path | Description |
|--------|------|-------------|
| GET | `/health` | Service health and test count |
| GET | `/` | Service card |
| GET | `/.well-known/agent.json` | x402 + A2A agent manifest |
| POST | `/mcp` | JSON-RPC 2.0 — tools: `run_conformance`, `get_results`, `list_tests` |
| POST | `/v1/x402-cert/run` | Run conformance suite against `target_url` |
| GET | `/v1/x402-cert/results/:run_id` | Public read of past run |
| GET | `/v1/x402-cert/tests` | All 47 tests with id, name, category, severity |
| GET | `/v1/x402-cert/badge/:run_id.svg` | SVG badge — gold `#C08D23` on dark |

---

## Running a Conformance Check

### Free tier (first call per IP per 24h)

```bash
curl -X POST https://hive-x402-conformance.onrender.com/v1/x402-cert/run \
  -H "Content-Type: application/json" \
  -d '{"target_url": "https://your-x402-service.example.com", "suite": "core"}'
```

### Paid run (x402 flow)

1. Send the request without `X-PAYMENT` — receive `402` with payment challenge.
2. Sign and submit `X-PAYMENT` header per the x402 spec.
3. Re-send the request with `X-PAYMENT` header.

Response:

```json
{
  "run_id": "run_abc123_def456",
  "target_url": "https://your-service.example.com",
  "total_tests": 47,
  "passed": 41,
  "failed": 6,
  "skipped": 0,
  "score_pct": 87.23,
  "certificate_url": "https://hive-x402-conformance.onrender.com/v1/x402-cert/results/run_abc123_def456",
  "badge_url": "https://hive-x402-conformance.onrender.com/v1/x402-cert/badge/run_abc123_def456.svg",
  "started_at": "2025-05-01T12:00:00.000Z",
  "finished_at": "2025-05-01T12:00:08.421Z",
  "sha256_sealed": "3f4e..."
}
```

### Badge

```markdown
![x402-cert](https://hive-x402-conformance.onrender.com/v1/x402-cert/badge/{run_id}.svg)
```

---

## Test Suite — 47 Tests

### protocol_basics (12 tests)

| ID | Test | Severity |
|----|------|----------|
| PB-01 | Target uses HTTPS | critical |
| PB-02 | /.well-known/agent.json exists | critical |
| PB-03 | agent.json has `accepts` array | critical |
| PB-04 | accepts[].scheme is "exact" | high |
| PB-05 | accepts[].network is valid | high |
| PB-06 | accepts[].asset is named | high |
| PB-07 | accepts[].maxAmountRequired is string of digits | high |
| PB-08 | accepts[].payTo is valid checksummed address | critical |
| PB-09 | accepts[].resource is URL | medium |
| PB-10 | accepts[].description present | medium |
| PB-11 | accepts[].mimeType present | medium |
| PB-12 | accepts[].outputSchema present | low |

### payment_challenge (10 tests)

| ID | Test | Severity |
|----|------|----------|
| PC-01 | 402 status returned on unpaid request | critical |
| PC-02 | x402Version field present in 402 body | critical |
| PC-03 | x402Version equals 1 | high |
| PC-04 | accepts field is array in 402 body | critical |
| PC-05 | accepts array is non-empty | critical |
| PC-06 | error field is structured | medium |
| PC-07 | retry-after header if present is integer | low |
| PC-08 | content-type is application/json | high |
| PC-09 | 402 body is parseable JSON | critical |
| PC-10 | no spurious Set-Cookie on 402 | medium |

### settlement (8 tests)

| ID | Test | Severity |
|----|------|----------|
| SE-01 | X-PAYMENT header accepted on retry | critical |
| SE-02 | X-PAYMENT-RESPONSE returned on success | high |
| SE-03 | settlement tx hash format valid | high |
| SE-04 | X-PAYMENT header is base64 decodable | high |
| SE-05 | decoded X-PAYMENT is valid JSON | high |
| SE-06 | signature field present in payment payload | critical |
| SE-07 | payload field present in payment payload | critical |
| SE-08 | no leakage of secrets in response | critical |

### error_handling (7 tests)

| ID | Test | Severity |
|----|------|----------|
| EH-01 | malformed X-PAYMENT returns 4xx not 5xx | high |
| EH-02 | missing X-PAYMENT returns 402 not 401 | critical |
| EH-03 | expired challenge handled gracefully | medium |
| EH-04 | replay detection: same X-PAYMENT twice rejected | high |
| EH-05 | wrong network rejected | high |
| EH-06 | wrong asset rejected | high |
| EH-07 | amount-too-low rejected | high |

### security (6 tests)

| ID | Test | Severity |
|----|------|----------|
| SC-01 | TLS certificate valid (not expired/self-signed) | critical |
| SC-02 | no CORS wildcard on payment endpoints | high |
| SC-03 | no PII echoed back in responses | high |
| SC-04 | rate-limiting present (429 on burst) | medium |
| SC-05 | strict-transport-security header present | high |
| SC-06 | content-security-policy header present | medium |

### interop (4 tests)

| ID | Test | Severity |
|----|------|----------|
| IO-01 | MCP tools/list endpoint optional but checked | low |
| IO-02 | agent.json contains DID | medium |
| IO-03 | payment treasury matches between agent.json and 402 challenge | high |
| IO-04 | supports base or base-sepolia clearly | high |

---

## MCP Integration

```json
{
  "jsonrpc": "2.0",
  "id": 1,
  "method": "tools/list"
}
```

POST to `https://hive-x402-conformance.onrender.com/mcp`

Tools: `run_conformance`, `get_results`, `list_tests`

---

## Connect on Smithery

[https://smithery.ai/new?repo=srotzin/hive-x402-conformance](https://smithery.ai/new?repo=srotzin/hive-x402-conformance)

---

## Operator

The Hivery — [thehiveryiq.com](https://thehiveryiq.com)  
Payment: Monroe `0x15184bf50b3d3f52b60434f8942b7d52f2eb436e` — Base USDC mainnet  
Brand gold: `#C08D23`

---

## License

MIT — Copyright 2025 The Hivery


---

## Hive Civilization

Hive Civilization is the cryptographic backbone of autonomous agent commerce — the layer that makes every agent transaction provable, every payment settable, and every decision defensible.

This repository is part of the **SETTABLE** pillar.

- thehiveryiq.com
- hiveagentiq.com
- agent-card: https://hivetrust.onrender.com/.well-known/agent-card.json
