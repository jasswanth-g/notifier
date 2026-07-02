import dotenv from 'dotenv';

// Load environment variables
dotenv.config();

const webhookUrl = process.env.TEAMS_WEBHOOK_URL;

if (!webhookUrl) {
  console.error('\n====================================================');
  console.error('❌ ERROR: TEAMS_WEBHOOK_URL is not set in your .env file.');
  console.error('Please configure TEAMS_WEBHOOK_URL in .env before running this test.');
  console.error('Example: TEAMS_WEBHOOK_URL=https://yourcompany.webhook.office.com/webhookb2/...');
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
  'themeColor': '06B6D4', // Pulse Neon Blue
  'summary': 'Pulse Teams Integration Test Success',
  'sections': [
    {
      'activityTitle': '🔌 Pulse Connection Test',
      'activitySubtitle': 'Notification Channel: Microsoft Teams Webhook',
      'facts': [
        { 'name': 'Status', 'value': '🟢 Connection Verified' },
        { 'name': 'Source', 'value': 'Pulse Centralized Monitor' },
        { 'name': 'Time', 'value': new Date().toLocaleString() }
      ],
      'text': 'Great news! Your central Incident Notification Service is now fully connected to this Microsoft Teams channel. Critical alerts, exceptions, and business failures will automatically appear here.',
      'markdown': true
    }
  ]
};

async function runTest() {
  try {
    const response = await fetch(webhookUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(testCard)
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
    console.error('\n====================================================');
    console.error('❌ CONNECTION FAILED:', error.message);
    console.error('Please verify that:');
    console.error('1. The URL is correct.');
    console.error('2. Your internet connection is active.');
    console.error('====================================================\n');
  }
}

runTest();
