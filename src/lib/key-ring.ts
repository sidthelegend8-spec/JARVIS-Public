/**
 * The main Gemini key and up to 10 backups. When Google says a key is out of quota it rests 15 minutes; when it
 * refuses a key outright it rests a day; either way the next key is used. Resting keys are still tried last, so a
 * wrong guess never leaves the assistant silent. Keys never leave the PC except to Google.
 */
export const MAX_BACKUP_KEYS = 10;
export const QUOTA_REST_MS = 15 * 60 * 1000;
export const REFUSED_REST_MS = 24 * 60 * 60 * 1000;

export type KeyFault = 'quota' | 'refused' | null;

/** The main key first, then the backups: trimmed, blanks and repeats dropped, main + 10 at most. */
export function geminiKeys(settings: { geminiKey?: string; backupKeys?: string[] }): string[] {
  const all = [settings.geminiKey, ...(settings.backupKeys || []).slice(0, MAX_BACKUP_KEYS)]
    .map((k) => (typeof k === 'string' ? k.trim() : ''))
    .filter(Boolean);
  return [...new Set(all)].slice(0, MAX_BACKUP_KEYS + 1);
}

/** Is this failure the key's fault? Out of quota, refused, or neither (a network drop, a bad model...). */
export function classify(text: string): KeyFault {
  const t = String(text || '');
  if (/\b429\b|quota|exhausted|rate.?limit/i.test(t)) return 'quota';
  if (/\b40[13]\b|api.?key.*(not valid|invalid|expired)|api_key_invalid|permission_denied|unauthenticated/i.test(t)) return 'refused';
  return null;
}

export class KeyRing {
  private until = new Map<string, number>();

  constructor(private now: () => number = Date.now) {}

  rest(key: string, fault: KeyFault): void {
    if (!fault || !key) return;
    this.until.set(key, this.now() + (fault === 'quota' ? QUOTA_REST_MS : REFUSED_REST_MS));
  }

  resting(key: string): boolean {
    return (this.until.get(key) ?? 0) > this.now();
  }

  /** Usable keys in their order, then resting ones, soonest back first. */
  order(keys: string[]): string[] {
    const ready = keys.filter((k) => !this.resting(k));
    const resting = keys.filter((k) => this.resting(k)).sort((a, b) => this.until.get(a)! - this.until.get(b)!);
    return [...ready, ...resting];
  }
}

/** One ring for the whole app: the voice, research, memory and screen reading all share what each key has hit. */
export const keyRing = new KeyRing();

/**
 * Runs `work` with each key in turn until one isn't out of quota or refused. Any other failure is returned at once:
 * it would fail the same way on every key.
 */
export async function withKeys<T>(keys: string[], work: (key: string) => Promise<T>, ring: KeyRing = keyRing): Promise<T> {
  const order = ring.order(keys);
  if (!order.length) throw new Error('No Gemini API key configured.');
  let last: unknown;
  for (const key of order) {
    try {
      return await work(key);
    } catch (e: any) {
      const fault = classify(e?.message || String(e));
      if (!fault) throw e;
      ring.rest(key, fault);
      last = e;
    }
  }
  throw last;
}
