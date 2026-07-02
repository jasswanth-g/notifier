# Pulse — The heartbeat of your microservices

Pulse is a lightweight, centralized incident notification service for microservices. When any service hits an exception or logical error, it reports the details to Pulse via a simple REST API. Pulse records the incident in Redis, prevents duplicate alert storms via fingerprint deduplication, dispatches notifications (Microsoft Teams / Email) with automatic retries, and renders a real-time Incident Log UI.

---

## Technical Stack & Architecture

- **Backend**: Node.js & Express REST API.
- **Store**: Redis for everything — incidents, environment settings, and the notification log. All keys are namespaced under a configurable prefix (default `pulse:`) so Pulse can safely share a Redis instance. Secondary indices are maintained for ordering, deduplication, and filtering.
- **Frontend**: Vanilla HTML5, CSS3, and JavaScript ES6 with Lucide icons — a single full-width Incident Log view.
- **Alert Routing**: JSON webhook cards to Microsoft Teams and SMTP HTML emails, each dispatched with retry + exponential backoff.

---

## Configuration

Pulse reads two files. Both are gitignored — copy the provided `*.example` files to get started.

### `config.json` — connections & identity (copy from `config.example.json`)

```json
{
  "redis": {
    "url": "rediss://default:your-password@your-host:6379",
    "keyPrefix": "pulse"
  },
  "teams": {
    "webhookUrl": "https://your-teams-or-power-automate-webhook-url"
  },
  "incidentKey": {
    "padding": 6,
    "envPrefixes": { "production": "PROD", "testing": "TEST", "development": "DEV" }
  },
  "indices": {
    "order": { "key": "incidents:index", "sortBy": "lastOccurrence" },
    "dedup": { "key": "active", "field": "fingerprint" },
    "filter": { "fields": ["serviceName", "environmentKey", "severity", "status"] }
  }
}
```

- **`redis.url`** — connection string (`redis://` or `rediss://` for TLS). **Required.**
- **`redis.keyPrefix`** — namespace for all keys (default `pulse`).
- **`teams.webhookUrl`** — Teams / Power Automate incoming webhook. Omit to disable Teams alerts.
- **`incidentKey`** — controls the generated human incident IDs (see below).
- **`indices`** — Redis indices Pulse maintains for ordering, dedup, and filtering.

### `.env` — app & email (copy from `.env.example`)

```env
PORT=3000
APP_URL=http://localhost:3000

# Email SMTP Alerting (Optional)
SMTP_HOST=smtp.mailgun.org
SMTP_PORT=587
SMTP_USER=alerts@company.com
SMTP_PASS=securepassword
SMTP_FROM="Pulse Incident Service" <noreply@incidents.local>
NOTIFICATION_EMAIL=oncall-team@company.com
```

---

## Quick Start Guide

### 1. Install & Run

Ensure you have Node.js (v18+) and a reachable Redis instance.

```bash
# Install dependencies
npm install

# Configure connections
cp config.example.json config.json   # then edit redis.url + teams.webhookUrl
cp .env.example .env                 # optional: PORT / APP_URL / SMTP

# Start the service (runs on http://localhost:3000)
npm start
```

Pulse fails fast with a clear error if it cannot reach Redis.

### 2. Verify Integrations & Test Alerts

- **Incident Simulation** — fires a series of unique errors plus rapid duplicates to exercise deduplication:
  ```bash
  npm run simulate
  ```
- **Microsoft Teams Webhook Test** — sends a dedicated test card using `teams.webhookUrl` from `config.json`:
  ```bash
  npm run test-teams
  ```
- **Health check** — liveness/readiness probe:
  ```bash
  curl http://localhost:3000/api/health
  ```

---

## Microservice Integration Guide

To report an error, make a `POST` request to `http://<pulse-host>:3000/api/incidents`.

### Request Parameters (JSON)

| Parameter | Type | Required | Description |
| :--- | :--- | :--- | :--- |
| `serviceName` | `string` | **Yes** | The microservice identifier (e.g. `BillingEngine`). |
| `environment` | `string` | **Yes** | Host environment (normalized to `production`/`testing`/`development`). |
| `message` | `string` | **Yes** | High-level summary of the error. (`errorMessage` accepted as a legacy alias.) |
| `severity` | `string` | No | `info`, `warning`, `error`, or `critical`. **Defaults to `critical`.** `info` is stored but never notifies. |
| `info` | `object`/any | No | Any JSON the sender wants attached — stored in Redis verbatim and shown under "View Details". |
| `exception` | `string` | No | Stack trace or log snippet (stored capped at 4000 chars). |
| `transactionId` | `string` | No | Tracking/correlation ID; stored in a capped `transactionIds[]` array. |
| `timestamp` | `string` | No | ISO event time (uses server time if blank). |

Every stored incident is stamped with server-side `createdAt` / `updatedAt` timestamps in addition to `firstOccurrence` / `lastOccurrence`.

### Generated Incident IDs

Each incident gets a stable, human-identifiable key, prefixed by environment and sequenced per-year:

```
PROD-2026-000001    TEST-2026-000042    DEV-2026-000108
```

### Copy-Paste Integration Snippets

#### 1. Shell (curl)
```bash
curl -X POST http://localhost:3000/api/incidents \
  -H "Content-Type: application/json" \
  -d '{
    "serviceName": "PaymentService",
    "environment": "production",
    "message": "Stripe API Connection Timeout",
    "severity": "critical",
    "transactionId": "tx-890281",
    "info": { "region": "us-east-1", "attempt": 3 }
  }'
```

#### 2. Node.js (JavaScript fetch)
```javascript
async function reportIncident(serviceName, environment, message, opts = {}) {
  try {
    const response = await fetch('http://localhost:3000/api/incidents', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        serviceName,
        environment,
        message,
        severity: opts.severity,       // optional, defaults to "critical"
        exception: opts.exception,     // optional
        transactionId: opts.transactionId,
        info: opts.info,               // optional, any JSON
        timestamp: new Date().toISOString()
      })
    });
    const result = await response.json();
    console.log(`Pulse Status: ${response.status} - Deduplicated: ${result.deduplicated}`);
  } catch (error) {
    console.error('Failed to report incident to Pulse:', error);
  }
}

// Example usage:
reportIncident('BillingEngine', 'production', 'DatabaseConnectionTimeout: pool exhausted', {
  severity: 'critical',
  exception: 'KnexTimeoutError: Connection pool exhausted after 5000ms\n    at Pool.acquire...',
  info: { poolSize: 100, host: 'db-prod-01' }
});
```

#### 3. Python (`requests`)
```python
import requests
import datetime

def report_incident(service, env, message, severity=None, exception=None, tx_id=None, info=None):
    payload = {
        "serviceName": service,
        "environment": env,
        "message": message,
        "severity": severity,            # optional, defaults to "critical"
        "exception": exception,
        "transactionId": tx_id,
        "info": info,                    # optional, any JSON
        "timestamp": datetime.datetime.utcnow().isoformat() + "Z"
    }
    try:
        r = requests.post("http://localhost:3000/api/incidents", json=payload, timeout=5)
        print(f"Pulse Response: {r.status_code} - {r.json().get('message')}")
    except Exception as e:
        print(f"Failed to call Pulse: {e}")

# Example usage:
report_incident(
    service="AuthService",
    env="production",
    message="JWT signature verification failed",
    severity="error",
    tx_id="tx-809182",
    info={"userId": "u_123", "issuer": "auth0"}
)
```

---

## API Reference

| Method & Path | Purpose |
| :--- | :--- |
| `POST /api/incidents` | Report an incident (create or deduplicate). |
| `GET /api/incidents` | Query feed with `serviceName`, `environment`, `severity`, `status`, `searchText`, `limit`, `offset`. |
| `GET /api/incidents/:id` | Fetch a single incident by numeric id. |
| `PATCH /api/incidents/:id` | Update `status` (`Open`/`Acknowledged`/`Resolved`) and `notes`. |
| `GET /api/incidents/metadata` | Distinct service names and environments. |
| `GET /api/settings` · `POST /api/settings` | Read / update per-environment alert config. |
| `GET /api/notifications/log` | Recent dispatched/suppressed notifications. |
| `GET /api/health` | Liveness/readiness: Redis status, incident count, webhook configured. |

---

## Deduplication Logic

Pulse groups active alerts dynamically to avoid notification fatigue.

1. When a new incident is posted, a unique fingerprint (SHA-256) is computed:
   `sha256(serviceName + ":" + environment + ":" + message)`
2. Pulse looks up an active (non-`Resolved`) incident matching that fingerprint via the `dedup` index.
3. **If found**:
   - The occurrence count is incremented (`occurrenceCount += 1`), and `lastOccurrence` moves forward.
   - The transaction ID and exception are merged into the existing incident (both capped).
   - The latest `info` payload replaces the previous one.
   - **No new alert is sent** (alert-storm prevention).
4. **If not found** (or the matching incident was marked `Resolved`):
   - A new incident is opened with a freshly generated incident key.
   - Alerts are dispatched via Teams and/or SMTP, each with retry + exponential backoff.
