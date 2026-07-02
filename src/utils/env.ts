import type { EnvironmentKey } from '../types';

// Normalize a free-form environment string to a canonical key.
export function getNormalizedEnvKey(envString: string): EnvironmentKey {
  const env = (envString || '').trim().toLowerCase();
  if (env.includes('prod')) return 'production';
  if (env.includes('test') || env.includes('stage')) return 'testing';
  return 'development';
}
