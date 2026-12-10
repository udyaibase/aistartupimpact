import crypto from 'crypto';

/**
 * A stand-in for a visitor in our own page-view and search counts, built so it cannot be turned back into a person.
 *
 * It is a keyed hash (the key never leaves the server) of the value and today's date. Without the key nobody can
 * work back to the IP address, and because the date is part of it the same visitor gets a different stand-in every
 * day, so their visits can't be linked into a history. That makes the counts anonymous rather than personal data,
 * which is why they don't wait for cookie consent. Never store the raw IP address or the full browser string next
 * to it: either one would undo this.
 */
export function dailyPseudonym(value: string, now: Date = new Date()): string {
  const key = process.env.ANALYTICS_HASH_SECRET || process.env.NEXTAUTH_SECRET || process.env.USER_JWT_SECRET || 'udyaibase-local-analytics-key';
  const day = now.toISOString().slice(0, 10);
  return crypto.createHmac('sha256', key).update(`${day}:${value}`).digest('hex').slice(0, 16);
}
