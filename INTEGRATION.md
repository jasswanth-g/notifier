# Reporting Incidents to Pulse

**Pulse — The heartbeat of your microservices.**

When your service hits an error or important condition, send it to Pulse with a single HTTP `POST`. Pulse records it, deduplicates repeats, and alerts the on-call channel (Microsoft Teams / email).

---

## Endpoint

```
POST  http://<PULSE_HOST>:3000/api/incidents
Content-Type: application/json
```

> Replace `<PULSE_HOST>` with the host where Pulse runs (locally: `localhost`).

---

## The payload

Only **three** fields are required. Everything else is optional.

```json
{
  "serviceName": "PaymentService",
  "environment": "production",
  "message": "Stripe API connection timeout"
}
```

Full payload with all optional fields:

```json
{
  "serviceName": "PaymentService",
  "environment": "production",
  "message": "Stripe API connection timeout",
  "severity": "critical",
  "timestamp": "2026-07-02T16:40:00.000Z",
  "info": {
    "region": "us-east-1",
    "attempt": 3,
    "orderId": "ord_8821",
    "traceId": "abc-123"
  }
}
```

### Fields

| Field | Required | Type | Default | Description |
| :--- | :--- | :--- | :--- | :--- |
| `serviceName` | **Yes** | string | — | Name of the reporting service, e.g. `PaymentService`. |
| `environment` | **Yes** | string | — | Where it happened. Accepts anything; normalized to `production` / `staging` / `testing` / `development` (matches on `prod`, `stage`, `test`, else `development`). |
| `message` | **Yes** | string | — | Short summary of the error/condition. Drives grouping (see Deduplication). |
| `severity` | No | string | `critical` | One of `info`, `warning`, `error`, `critical`. **Case-insensitive** (`CRITICAL` = `critical`). |
| `info` | No | any JSON | `null` | Any structured context you want to attach (object, values, IDs…). Stored **exactly as sent** and shown under "View Details". |
| `timestamp` | No | ISO 8601 string | server time | When the event occurred. **If omitted, Pulse sets it automatically** — you don't need to send it. |

> **`message` vs `errorMessage`:** `errorMessage` is accepted as a legacy alias for `message`. Prefer `message`.

---

## Behavior you should know

- **Required fields:** omit any of `serviceName`, `environment`, or `message` → `400 Bad Request`.
- **Severity defaults to `critical`** if you don't send one. `info` severity is recorded but **never** triggers a notification.
- **`info` is free-form** — put whatever JSON helps whoever gets paged (stack info, IDs, counts, links). It does not need a fixed shape.
- **Timestamps are safe:** Pulse always records its own server-side `createdAt`/`updatedAt`; your `timestamp` (if sent) only sets the event time.
- **Deduplication (no alert storms):** repeated reports with the **same `serviceName` + `environment` + `message`** are grouped into one open incident — the occurrence count goes up and **no duplicate alert is sent**. A brand-new alert fires again only after that incident is marked **Resolved** (or if the `message` differs).
- **Per-environment alerting:** `production` alerts by default; `testing` and `development` are muted by default (configurable in Pulse). Reporting from those still records the incident — it just won't page anyone.

---

## Responses

**`201 Created`** — a new incident was opened (an alert is dispatched):

```json
{
  "message": "Incident reported and created.",
  "deduplicated": false,
  "incident": {
    "incidentKey": "PROD-2026-000042",
    "id": 42,
    "serviceName": "PaymentService",
    "environment": "production",
    "severity": "critical",
    "message": "Stripe API connection timeout",
    "status": "Open",
    "occurrenceCount": 1,
    "firstOccurrence": "2026-07-02T16:40:00.000Z",
    "...": "..."
  }
}
```

**`200 OK`** — grouped into an existing open incident (no new alert):

```json
{ "message": "Incident reported and deduplicated.", "deduplicated": true, "incident": { "occurrenceCount": 5, "...": "..." } }
```

**`400 Bad Request`** — validation failed:

```json
{ "error": "Bad Request", "message": "Missing required fields: serviceName, environment, message" }
```

> `incidentKey` (e.g. `PROD-2026-000042`) is your human-friendly reference for the incident.

---

## Copy-paste examples

### curl

```bash
curl -X POST http://<PULSE_HOST>:3000/api/incidents \
  -H "Content-Type: application/json" \
  -d '{
    "serviceName": "PaymentService",
    "environment": "production",
    "message": "Stripe API connection timeout",
    "severity": "critical",
    "info": { "region": "us-east-1", "attempt": 3 }
  }'
```

### Node.js (fetch)

```javascript
async function reportIncident(message, { severity, info } = {}) {
  const res = await fetch('http://<PULSE_HOST>:3000/api/incidents', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      serviceName: 'PaymentService',
      environment: process.env.NODE_ENV || 'development',
      message,
      severity,   // optional; defaults to "critical"
      info,       // optional; any JSON
    }),
  });
  if (!res.ok) console.error('Pulse rejected report:', res.status, await res.text());
}

// usage
await reportIncident('Stripe API connection timeout', {
  severity: 'critical',
  info: { region: 'us-east-1', attempt: 3 },
});
```

### Python (requests)

```python
import os, requests

def report_incident(message, severity=None, info=None):
    payload = {
        "serviceName": "PaymentService",
        "environment": os.getenv("ENV", "development"),
        "message": message,
        "severity": severity,   # optional; defaults to "critical"
        "info": info,           # optional; any JSON
    }
    try:
        r = requests.post("http://<PULSE_HOST>:3000/api/incidents", json=payload, timeout=5)
        if not r.ok:
            print("Pulse rejected report:", r.status_code, r.text)
    except Exception as e:
        print("Failed to reach Pulse:", e)

# usage
report_incident(
    "Stripe API connection timeout",
    severity="critical",
    info={"region": "us-east-1", "attempt": 3},
)
```

### Java (HttpClient)

```java
var body = """
  {
    "serviceName": "PaymentService",
    "environment": "production",
    "message": "Stripe API connection timeout",
    "severity": "critical",
    "info": { "region": "us-east-1", "attempt": 3 }
  }
  """;

var request = HttpRequest.newBuilder()
    .uri(URI.create("http://<PULSE_HOST>:3000/api/incidents"))
    .header("Content-Type", "application/json")
    .POST(HttpRequest.BodyPublishers.ofString(body))
    .build();

HttpClient.newHttpClient().send(request, HttpResponse.BodyHandlers.ofString());
```

---

## Tips

- **Keep `message` stable** for the same class of error (e.g. `"Stripe API connection timeout"`), and put the variable details in `info`. This makes deduplication group the noise while preserving per-occurrence context.
- **Don't block your request path on Pulse** — fire-and-forget or wrap in a try/catch; a monitoring call should never take down your service.
- **Explore interactively:** live API docs are at `http://<PULSE_HOST>:3000/api-docs`.
