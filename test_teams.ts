import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import dotenv from 'dotenv';

// Load environment variables (SMTP etc.)
dotenv.config();

const __dirname = path.dirname(fileURLToPath(import.meta.url));

// Teams webhook now lives in config.json (falls back to env for compatibility)
let webhookUrl: string | undefined = process.env.TEAMS_WEBHOOK_URL;
try {
  const config = JSON.parse(fs.readFileSync(path.join(__dirname, 'config.json'), 'utf8'));
  webhookUrl = config?.teams?.webhookUrl || webhookUrl;
} catch {
  /* config.json missing — fall back to env */
}

if (!webhookUrl) {
  console.error('\n====================================================');
  console.error('❌ ERROR: Teams webhook URL is not set.');
  console.error('Please configure "teams.webhookUrl" in config.json before running this test.');
  console.error('See config.example.json for the expected structure.');
  console.error('====================================================\n');
  process.exit(1);
}

console.log('====================================================');
console.log('Sending Test Card to Microsoft Teams...');
console.log(`Webhook URL: ${webhookUrl.substring(0, 45)}...`);
console.log('====================================================');

const testCard = {
  '@type': 'MessageCard',
  '@context': 'http://schema.org/extensions',
  'themeColor': '06B6D4',
  'summary': 'Pulse Teams Integration Test Success',
  'sections': [
    {
      'activityTitle': '🔌 Pulse Connection Test',
      'activitySubtitle': 'Notification Channel: Microsoft Teams Webhook',
      'facts': [
        { 'name': 'Status', 'value': '🟢 Connection Verified' },
        { 'name': 'Source', 'value': 'Pulse Centralized Monitor' },
        { 'name': 'Time', 'value': new Date().toLocaleString() },
      ],
      'text': 'Great news! Your central Incident Notification Service is now fully connected to this Microsoft Teams channel. Critical alerts, exceptions, and business failures will automatically appear here.',
      'markdown': true,
    },
  ],
};

async function runTest(): Promise<void> {
  try {
    const response = await fetch(webhookUrl as string, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(testCard),
    });

    if (!response.ok) {
      const errText = await response.text();
      throw new Error(`Teams responded with status ${response.status}: ${errText}`);
    }

    console.log('\n====================================================');
    console.log('🟢 SUCCESS: Test card dispatched successfully!');
    console.log('Check your Microsoft Teams channel to see the card.');
    console.log('====================================================\n');
  } catch (error) {
    const msg = error instanceof Error ? error.message : String(error);
    console.error('\n====================================================');
    console.error('❌ CONNECTION FAILED:', msg);
    console.error('Please verify that:');
    console.error('1. The URL is correct.');
    console.error('2. Your internet connection is active.');
    console.error('====================================================\n');
  }
}

runTest();
