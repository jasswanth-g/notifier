// Environment alert settings persistence in Redis.
import { getClient } from '../config/redis';
import { k } from '../utils/keys';
import type { Settings } from '../types';

export function defaultSettings(): Settings {
  return {
    production: {
      notificationsEnabled: true,
      teamsWebhookUrl: '',
      customMessage: '[PROD ALERT] Attention: A critical error was detected in Production!',
    },
    staging: {
      notificationsEnabled: false,
      teamsWebhookUrl: '',
      customMessage: '[STAGING ALERT] Pre-production exception logged.',
    },
    testing: {
      notificationsEnabled: false,
      teamsWebhookUrl: '',
      customMessage: '[TEST ALERT] Standard testing exception logged.',
    },
    development: {
      notificationsEnabled: false,
      teamsWebhookUrl: '',
      customMessage: '[DEV ALERT] Local development stack trace logged.',
    },
  };
}

export async function get(): Promise<Settings> {
  const raw = await getClient().get(k('settings'));
  const stored = raw ? (JSON.parse(raw) as Partial<Settings>) : {};
  // Backfill any env keys missing from stored settings (e.g. newly added "staging")
  return { ...defaultSettings(), ...stored };
}

export async function set(settings: Settings): Promise<Settings> {
  await getClient().set(k('settings'), JSON.stringify(settings));
  return settings;
}

export async function exists(): Promise<number> {
  return getClient().exists(k('settings'));
}
