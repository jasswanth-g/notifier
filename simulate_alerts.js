// Using native fetch in Node 20

const serverUrl = 'http://localhost:3000/api/incidents';

// Helper delay function
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// Format ISO timestamp offset by N days
function getPastDateString(daysAgo) {
  const d = new Date();
  d.setDate(d.getDate() - daysAgo);
  return d.toISOString();
}

const mockAlerts = [
  // 1. Standalone warnings/errors across days to populate trend chart
  {
    serviceName: 'AuthService',
    environment: 'production',
    severity: 'error',
    errorMessage: 'TokenExpiredError: JWT signature verification failed for user session pool.',
    transactionId: 'tx-809182',
    timestamp: getPastDateString(5)
  },
  {
    serviceName: 'InventoryManager',
    environment: 'testing',
    severity: 'warning',
    errorMessage: 'LowStockWarning: Item SKU-1049 (Premium Widget) falls below threshold (5 items left).',
    transactionId: 'tx-223401',
    timestamp: getPastDateString(4)
  },
  {
    serviceName: 'OrderPipeline',
    environment: 'production',
    severity: 'critical',
    errorMessage: 'KafkaBrokerConnectionError: Disconnected from order-topic cluster partition 2.',
    exception: 'Error: Connection lost to broker kafka-prod-02:9092\n    at Socket.onTimeout (/app/node_modules/kafkajs/src/network/connection.js:192:15)',
    transactionId: 'tx-098712',
    timestamp: getPastDateString(2)
  },
  {
    serviceName: 'PaymentService',
    environment: 'production',
    severity: 'critical',
    errorMessage: 'StripeGatewayException: Service unavailable (HTTP 503).',
    exception: 'StripeError: Request failed with status code 503 from api.stripe.com\n    at StripeAPI.request (/app/services/stripe.js:42:19)',
    transactionId: 'tx-776655',
    timestamp: getPastDateString(1)
  },
  // 2. Info logs (Should NOT trigger alerts, but will display on dashboard)
  {
    serviceName: 'NotificationDispatcher',
    environment: 'production',
    severity: 'info',
    errorMessage: 'CronJobComplete: Synced 450 customer marketing notification preferences.',
    transactionId: 'tx-551100',
    timestamp: new Date().toISOString()
  }
];

// Target duplicate incident to verify deduplication
const duplicateAlert = {
  serviceName: 'BillingEngine',
  environment: 'production',
  severity: 'critical',
  errorMessage: 'DatabaseConnectionTimeout: Connection pool exhausted (max 100 connections reached).',
  exception: 'KnexTimeoutError: Connection pool of database-prod-replica-01 exhausted after 5000ms SLA limit.',
  transactionId: 'tx-999901',
  timestamp: new Date().toISOString()
};

async function sendAlert(alert) {
  try {
    const res = await fetch(serverUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(alert)
    });
    
    if (!res.ok) {
      console.error(`  [FAILED] Server returned status ${res.status}: ${await res.text()}`);
      return null;
    }
    
    const data = await res.json();
    console.log(`  [SUCCESS] Service: ${alert.serviceName} | Severity: ${alert.severity}`);
    console.log(`    Status Code : ${res.status}`);
    console.log(`    Deduplicated: ${data.deduplicated}`);
    console.log(`    Incident ID : ${data.incident.id}`);
    console.log(`    Occurrences : ${data.incident.occurrenceCount}`);
    return data;
  } catch (error) {
    console.error(`  [ERROR] Connection to server failed: ${error.message}`);
    return null;
  }
}

async function runSimulation() {
  console.log('====================================================');
  console.log('STARTING INCIDENT SIMULATION TEST');
  console.log(`Targeting endpoint: ${serverUrl}`);
  console.log('====================================================');
  
  // 1. Send distinct historical alerts
  console.log('\n--- Part 1: Reporting Historical & Standalone Alerts ---');
  for (const alert of mockAlerts) {
    console.log(`Sending alert for service ${alert.serviceName}...`);
    await sendAlert(alert);
    await sleep(200);
  }
  
  // 2. Send initial occurrence of duplicate alert
  console.log('\n--- Part 2: Sending Initial BillingEngine Database Timeout Error ---');
  const initialResult = await sendAlert(duplicateAlert);
  if (!initialResult) {
    console.error('Simulation halted: Initial alert failed.');
    return;
  }
  
  // 3. Send rapid fire duplicate occurrences of the same alert
  console.log('\n--- Part 3: Sending 4 Rapid-Fire Duplicate DB Timeout Errors (Expect Deduplication) ---');
  for (let i = 1; i <= 4; i++) {
    console.log(`Sending duplicate error occurrence #${i}...`);
    // Alter transaction ID to simulate distinct customer paths causing the same database choke
    const alertDuplicate = {
      ...duplicateAlert,
      transactionId: `tx-99990${i + 1}`,
      timestamp: new Date().toISOString()
    };
    await sendAlert(alertDuplicate);
    await sleep(200);
  }
  
  console.log('\n====================================================');
  console.log('SIMULATION RUN COMPLETE');
  console.log('Open http://localhost:3000 to verify:');
  console.log('1. Deduplication worked (BillingEngine has 5 occurrences collapsed under 1 open incident).');
  console.log('2. Distinct errors populated properly.');
  console.log('3. Historical charts display trend line and severity percentages.');
  console.log('====================================================');
}

runSimulation();
