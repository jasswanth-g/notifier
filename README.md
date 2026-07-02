# Pulse | Centralized Incident Notification Service

Pulse is a lightweight, zero-dependency database alerting portal for microservices. When any service encounters an exception or logical error, it reports details to Pulse via a simple REST API. Pulse records the issue, prevents duplicate alert storms, dispatches notifications (via Teams/Email), and renders a real-time dark-mode dashboard.

---

## Technical Stack & Architecture

- **Backend**: Node.js & Express API, using a clean in-memory database with automatic file persistence (`incidents.json`). No external SQLite/SQL database server compiles are needed.
- **Frontend**: Vanilla HTML5, CSS3, and JavaScript ES6, utilizing Chart.js for analytics and Lucide icons.
- **Alert Routing**: Direct JSON webhook alerts to Microsoft Teams channels and SMTP HTML formatting for emails.

---

## Quick Start Guide

### 1. Install & Run

Ensure you have Node.js (v18+) installed.

```bash
# Install dependencies
npm install

# Start the service (runs on http://localhost:3000)
npm start
```

### 2. Configure Notifications

Create a `.env` file in the project root:
```env
PORT=3000
DATABASE_PATH=./incidents.json
APP_URL=http://localhost:3000

# Microsoft Teams Webhook (Optional)
TEAMS_WEBHOOK_URL=https://yourcompany.webhook.office.com/webhookb2/...

# Email SMTP Alerting (Optional)
SMTP_HOST=smtp.mailgun.org
SMTP_PORT=587
SMTP_USER=alerts@company.com
SMTP_PASS=securepassword
SMTP_FROM="Pulse Alerting" <noreply@company.com>
NOTIFICATION_EMAIL=oncall-team@company.com
```

### 3. Verify Integrations & Test Alerts

You can verify your configuration and trigger simulated alerts to test the system:

- **Incident Simulation Test**:
  Runs a script simulating a series of unique errors across services, as well as rapid duplicates to test the deduplication algorithm:
  ```bash
  npm run simulate
  ```

- **Microsoft Teams Webhook Test**:
  Tests your `TEAMS_WEBHOOK_URL` configuration by sending a dedicated test card to your channel:
  ```bash
  npm run test-teams
  ```

---

## Microservice Integration Guide

To report an error, make a `POST` request to `http://<pulse-host>:3000/api/incidents`.

### Request Parameters (JSON)

| Parameter | Type | Required | Description |
| :--- | :--- | :--- | :--- |
| `serviceName` | `string` | **Yes** | The microservice identifier (e.g. `BillingEngine`). |
| `environment` | `string` | **Yes** | Host environment (e.g. `production`, `staging`, `dev`). |
| `severity` | `string` | **Yes** | Priority level: `info`, `warning`, `error`, or `critical`. |
| `errorMessage` | `string` | **Yes** | High-level summary of the error. |
| `exception` | `string` | No | Stack trace, debug detail, or log snippet. |
| `transactionId` | `string` | No | Tracking/Correlation ID (e.g. `tx-87293`). |
| `timestamp` | `string` | No | ISO date string (uses server time if blank). |

---

### Copy-Paste Integration Snippets

#### 1. Shell (curl)
```bash
curl -X POST http://localhost:3000/api/incidents \
  -H "Content-Type: application/json" \
  -d '{
    "serviceName": "PaymentService",
    "environment": "production",
    "severity": "critical",
    "errorMessage": "Stripe API Connection Timeout",
    "transactionId": "tx-890281"
  }'
```

#### 2. Node.js (JavaScript fetch)
```javascript
async function reportIncident(serviceName, environment, severity, errorMessage, exception = null, transactionId = null) {
  try {
    const response = await fetch('http://localhost:3000/api/incidents', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        serviceName,
        environment,
        severity,
        errorMessage,
        exception,
        transactionId,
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
reportIncident(
  'BillingEngine',
  'production',
  'critical',
  'DatabaseConnectionTimeout: pool exhausted',
  'KnexTimeoutError: Connection pool exhausted after 5000ms\n    at Pool.acquire...'
);
```

#### 3. Python (`requests`)
```python
import requests
import datetime

def report_incident(service, env, severity, message, exception=None, tx_id=None):
    payload = {
        "serviceName": service,
        "environment": env,
        "severity": severity,
        "errorMessage": message,
        "exception": exception,
        "transactionId": tx_id,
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
    severity="error",
    message="JWT signature verification failed",
    tx_id="tx-809182"
)
```

---

## Deduplication Logic

Pulse groups active alerts dynamically to avoid notification fatigue. 

1. When a new incident is posted, a unique fingerprint (SHA-256) is computed:
   `sha256(serviceName + ":" + environment + ":" + errorMessage)`
2. Pulse searches the database for an active (`status !== 'Resolved'`) incident matching that fingerprint.
3. **If found**:
   - The occurrence count is incremented (`occurrenceCount += 1`).
   - The transaction ID and exceptions are appended to the existing card details.
   - **No new alert notifications are sent** (alert storm prevention).
4. **If not found** (or the previous incident with this fingerprint has been marked `Resolved` on the dashboard):
   - A new ticket card is opened.
   - Alerts are dispatched immediately via Microsoft Teams webhook cards and SMTP emails.
