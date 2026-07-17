// Notification dispatch: Teams webhook + SMTP email, each with retry, plus logging.
import nodemailer from 'nodemailer';
import * as settingsService from './settings.service';
import * as logRepo from '../repositories/notificationLog.repository';
import { withRetry } from '../utils/retry';
import { getNormalizedEnvKey } from '../utils/env';
import { app, smtp } from '../config/index';
import type { Incident, NotificationChannels, Severity } from '../types';

const SEVERITY_COLORS: Record<Severity, string> = {
  critical: 'D9383A',
  error: 'E25C3C',
  warning: 'F1A12C',
  info: '3B82F6',
};

const SEVERITY_EMOJIS: Record<Severity, string> = {
  critical: '🚨 CRITICAL',
  error: '❌ ERROR',
  warning: '⚠️ WARNING',
  info: 'ℹ️ INFO',
};

async function logNotification(incident: Incident, channels: NotificationChannels, customMessage = ''): Promise<void> {
  await logRepo.append({
    timestamp: new Date().toISOString(),
    notifiedChannels: channels,
    customMessagePrefix: customMessage || null,
    incident: {
      id: incident.id,
      incidentKey: incident.incidentKey,
      serviceName: incident.serviceName,
      environment: incident.environment,
      severity: incident.severity,
      message: incident.message,
      transactionIds: incident.transactionIds,
      firstOccurrence: incident.firstOccurrence,
    },
  });
  console.log(`[LOGGED] Alert logged for ${incident.incidentKey} (${incident.serviceName}, ${incident.severity})`);
}

async function sendTeams(webhookUrl: string, incident: Incident, customPrefix = ''): Promise<boolean> {
  const themeColor = SEVERITY_COLORS[incident.severity] || '6B7280';
  const emoji = SEVERITY_EMOJIS[incident.severity] || '🔔 ALERT';

  const displayMsg = customPrefix ? `${customPrefix}\n\n${incident.message}` : incident.message;

  const cardData: Record<string, unknown> = {
    '@type': 'MessageCard',
    '@context': 'http://schema.org/extensions',
    'themeColor': themeColor,
    'summary': `Incident Alert: ${emoji} in ${incident.serviceName}`,
    'sections': [
      {
        'activityTitle': `[${emoji}] Incident Alert`,
        'facts': [
          { 'name': 'Issue Number', 'value': incident.incidentKey },
          { 'name': 'Service', 'value': incident.serviceName },
          { 'name': 'Severity', 'value': incident.severity.toUpperCase() },
          { 'name': 'Message', 'value': displayMsg },
        ],
        'markdown': true,
      },
    ],
  };

  try {
    await withRetry(`Teams:${incident.incidentKey}`, async () => {
      const response = await fetch(webhookUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(cardData),
      });
      if (!response.ok) {
        throw new Error(`Teams Webhook responded with status ${response.status}`);
      }
    });
    console.log(`[TEAMS SUCCESS] Sent card for ${incident.incidentKey}`);
    return true;
  } catch (error) {
    const msg = error instanceof Error ? error.message : String(error);
    console.error('[TEAMS ERROR] Failed to send Teams notification:', msg);
    return false;
  }
}

async function sendEmail(incident: Incident, customPrefix = ''): Promise<boolean> {
  const { host, port, user, pass, from, to } = smtp;
  if (!host || !to) return false;

  const transporter = nodemailer.createTransport({
    host,
    port: Number(port) || 587,
    secure: Number(port) === 465,
    auth: user && pass ? { user, pass } : undefined,
  });

  const emoji = SEVERITY_EMOJIS[incident.severity] || '🔔 ALERT';
  const subject = `[${emoji}] ${incident.serviceName.toUpperCase()} - ${incident.environment.toUpperCase()} Incident`;

  const displayMsg = customPrefix
    ? `<div style="background: #f1f5f9; padding: 12px; border-left: 4px solid #3b82f6; border-radius: 4px; font-weight: bold; margin-bottom: 16px; color: #1e3a8a;">${customPrefix}</div><p>${incident.message}</p>`
    : `<p>${incident.message}</p>`;

  const txDisplay = incident.transactionIds.join(', ');

  const htmlContent = `
    <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; border-top: 8px solid #${SEVERITY_COLORS[incident.severity] || '6b7280'}; border-radius: 4px; box-shadow: 0 4px 6px rgba(0,0,0,0.1); padding: 24px;">
      <h2>${emoji} Incident Reported</h2>
      <p><strong>Incident ID:</strong> ${incident.incidentKey}</p>
      <p>Service: <strong>${incident.serviceName}</strong> | Environment: <strong>${incident.environment}</strong></p>
      <hr style="border: 0; border-top: 1px solid #eee;" />
      ${displayMsg}
      ${txDisplay ? `<p><strong>Transaction ID:</strong> ${txDisplay}</p>` : ''}
      <p><strong>Detected Time:</strong> ${incident.firstOccurrence}</p>
      ${incident.exception ? `<p><strong>Exception Stack Trace:</strong></p><pre style="background: #f9f9f9; padding: 12px; border-radius: 4px; overflow-x: auto; color: #ef4444;">${incident.exception}</pre>` : ''}
      <p style="margin-top: 24px; text-align: center;"><a href="${app.url}" style="background: #2563eb; color: #fff; padding: 8px 16px; text-decoration: none; border-radius: 4px; font-weight: bold;">Go to Incident Log</a></p>
    </div>
  `;

  try {
    await withRetry(`Email:${incident.incidentKey}`, () =>
      transporter.sendMail({
        from: from || '"Incident Service" <noreply@incidents.local>',
        to,
        subject,
        html: htmlContent,
      })
    );
    console.log(`[EMAIL SUCCESS] Sent alert to ${to}`);
    return true;
  } catch (error) {
    const msg = error instanceof Error ? error.message : String(error);
    console.error('[EMAIL ERROR] Failed to send email:', msg);
    return false;
  }
}

/**
 * Dispatch notifications for an incident, honoring per-environment suppression.
 */
export async function dispatch(incident: Incident): Promise<NotificationChannels> {
  if (incident.severity === 'info') {
    return { teams: false, email: false, simulated: false };
  }

  const envKey = incident.environmentKey || getNormalizedEnvKey(incident.environment);
  const settings = (await settingsService.get())[envKey] || { notificationsEnabled: false, teamsWebhookUrl: '', customMessage: '' };

  if (!settings.notificationsEnabled) {
    console.log(`[NOTIFIER] Notifications are disabled for environment '${envKey}'. Alert suppressed.`);
    const suppressed: NotificationChannels = { teams: false, email: false, simulated: 'suppressed' };
    await logNotification(incident, suppressed, `[ALERT DISABLED FOR ${envKey.toUpperCase()}]`);
    return suppressed;
  }

  const customPrefix = settings.customMessage || '';
  const notified: NotificationChannels = { teams: false, email: false, simulated: false };

  // Send only to this environment's configured webhook — no global fallback.
  if (settings.teamsWebhookUrl) {
    notified.teams = await sendTeams(settings.teamsWebhookUrl, incident, customPrefix);
  }
  notified.email = await sendEmail(incident, customPrefix);

  await logNotification(incident, notified, customPrefix);
  notified.simulated = true;
  return notified;
}

export async function recentLogs(limit = 100) {
  return logRepo.list(limit);
}
