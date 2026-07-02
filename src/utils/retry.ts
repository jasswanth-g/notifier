// Retry an async operation with exponential backoff.
export async function withRetry<T>(label: string, fn: () => Promise<T>, attempts = 3, baseDelay = 500): Promise<T> {
  let lastErr: unknown;
  for (let attempt = 1; attempt <= attempts; attempt++) {
    try {
      return await fn();
    } catch (error) {
      lastErr = error;
      const msg = error instanceof Error ? error.message : String(error);
      console.warn(`[RETRY] ${label} attempt ${attempt}/${attempts} failed: ${msg}`);
      if (attempt < attempts) {
        await new Promise((r) => setTimeout(r, baseDelay * 2 ** (attempt - 1)));
      }
    }
  }
  throw lastErr;
}
