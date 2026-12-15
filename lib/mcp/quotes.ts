import { randomBytes } from "node:crypto";

/**
 * Quotes for paid actions asked through MCP (rule: no paid call without the
 * estimated cost shown, and a confirmation). The first call returns the cost
 * and a token; only a second call carrying that token, with the same
 * arguments, spends. A token is single-use and expires.
 */
export interface Quote {
  token: string;
  key: string;
  usd: number;
  expiresAt: number;
}

export const QUOTE_TTL_MS = 30 * 60_000;

const g = globalThis as { __nikkaQuotes?: Map<string, Quote> };
const quotes = () => (g.__nikkaQuotes ??= new Map());

/** Stable key of an action and its arguments (object keys sorted). */
export function quoteKey(action: string, args: unknown): string {
  const sort = (v: unknown): unknown =>
    Array.isArray(v)
      ? v.map(sort)
      : v && typeof v === "object"
        ? Object.fromEntries(
            Object.entries(v)
              .filter(([, x]) => x !== undefined)
              .sort(([a], [b]) => a.localeCompare(b))
              .map(([k, x]) => [k, sort(x)]),
          )
        : v;
  return `${action}:${JSON.stringify(sort(args))}`;
}

export function issueQuote(key: string, usd: number, now = Date.now()): Quote {
  for (const [t, q] of quotes()) if (q.expiresAt < now) quotes().delete(t);
  const quote = { token: randomBytes(9).toString("base64url"), key, usd, expiresAt: now + QUOTE_TTL_MS };
  quotes().set(quote.token, quote);
  return quote;
}

export type Redeem = { ok: true; quote: Quote } | { ok: false; reason: string };

/** Uses up a token if it is known, fresh and was issued for exactly this action. */
export function redeemQuote(token: string, key: string, now = Date.now()): Redeem {
  const quote = quotes().get(token);
  if (!quote) return { ok: false, reason: "Devis inconnu (déjà utilisé, ou NIKKA a redémarré) : redemande un devis." };
  if (quote.key !== key) return { ok: false, reason: "Ce devis a été fait pour d'autres arguments : redemande un devis." };
  quotes().delete(token);
  if (quote.expiresAt < now) return { ok: false, reason: "Devis expiré : redemande un devis." };
  return { ok: true, quote };
}
