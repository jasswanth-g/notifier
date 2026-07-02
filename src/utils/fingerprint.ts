import crypto from 'crypto';

// Deterministic dedup fingerprint: sha256(service:env:message)
export function calculateFingerprint(serviceName: string, environment: string, message: string): string {
  const normService = (serviceName || 'unknown').trim().toLowerCase();
  const normEnv = (environment || 'unknown').trim().toLowerCase();
  const normMsg = (message || '').trim().toLowerCase();
  return crypto.createHash('sha256').update(`${normService}:${normEnv}:${normMsg}`).digest('hex');
}
