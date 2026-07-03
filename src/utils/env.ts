import type { EnvironmentKey } from '../types';

// Normalize a free-form environment string to a canonical key.
export function getNormalizedEnvKey(envString: string): EnvironmentKey {
  const env = (envString || '').trim().toLowerCase();
  if (env.includes('prod')) return 'production';
  if (env.includes('test')) return 'testing';
  if (env.includes('stag')) return 'staging'; // matches "stage" and "staging"
  return 'development';
}
