// Environment alert settings business logic.
import * as repo from '../repositories/settings.repository';
import type { Settings, EnvironmentKey } from '../types';

const ENV_KEYS: EnvironmentKey[] = ['production', 'staging', 'testing', 'development'];

export async function get(): Promise<Settings> {
  return repo.get();
}

export async function update(partial: Partial<Settings>): Promise<Settings> {
  const settings = await repo.get();
  for (const envKey of ENV_KEYS) {
    const patch = partial[envKey];
    if (patch) {
      settings[envKey] = { ...settings[envKey], ...patch };
    }
  }
  return repo.set(settings);
}

// Seed defaults once on startup if none exist yet.
export async function seedDefaults(): Promise<void> {
  if (!(await repo.exists())) {
    await repo.set(repo.defaultSettings());
    console.log('[STORE] Seeded default environment settings.');
  }
}
