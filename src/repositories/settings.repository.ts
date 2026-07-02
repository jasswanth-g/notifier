// Environment alert settings persistence in Redis.
import { getClient } from '../config/redis';
import { k } from '../utils/keys';
import type { Settings } from '../types';

export function defaultSettings(): Settings {
  return {
    production: {
      notificationsEnabled: true,
      customMessage: '[PROD ALERT] Attention: A critical error was detected in Production!',
    },
    testing: {
      notificationsEnabled: false,
      customMessage: '[TEST ALERT] Standard testing exception logged.',
    },
    development: {
      notificationsEnabled: false,
      customMessage: '[DEV ALERT] Local development stack trace logged.',
    },
  };
}

export async function get(): Promise<Settings> {
  const raw = await getClient().get(k('settings'));
  return raw ? (JSON.parse(raw) as Settings) : defaultSettings();
}

export async function set(settings: Settings): Promise<Settings> {
  await getClient().set(k('settings'), JSON.stringify(settings));
  return settings;
}

export async function exists(): Promise<number> {
  return getClient().exists(k('settings'));
}
