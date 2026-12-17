import { describe, expect, it, vi } from 'vitest';

vi.mock('@udyaibase/database', () => ({ prisma: {} }));

import { BATCH, newsletterBatchKey, runNewsletterSend, type BatchResult, type ClaimedCampaign, type NewsletterStore, type PendingCopy } from '@/lib/newsletter-send';

/** A campaign and its subscribers in memory, behaving like the database store. */
function memory(subscribers: number, status: 'DRAFT' | 'SENDING' | 'FAILED' | 'SENT' = 'DRAFT') {
  const state = { status: status as string, started: status !== 'DRAFT', locked: false, totalSent: 0, snapshots: 0 };
  const rows = new Map<string, { id: string; sent: boolean; error: string | null; active: boolean }>();
  const fill = () => { for (let i = 0; i < subscribers; i++) { const id = `r${String(i).padStart(5, '0')}`; if (!rows.has(id)) rows.set(id, { id, sent: false, error: null, active: true }); } };
  if (state.started) fill();
  const store: NewsletterStore = {
    async claim(id) {
      if (state.locked || state.status === 'SENT') return null;
      const first = !state.started;
      state.status = 'SENDING'; state.started = true; state.locked = true;
      return { id, subject: 'Hello', previewText: null, contentJson: {}, sendStartedAt: new Date('2026-12-15T04:00:00Z'), first } satisfies ClaimedCampaign;
    },
    async snapshot() { state.snapshots++; fill(); },
    async pending(_id, after, take) {
      return [...rows.values()].filter((r) => !r.sent && r.active && r.id > after).sort((a, b) => a.id.localeCompare(b.id)).slice(0, take)
        .map((r): PendingCopy => ({ id: r.id, subscriberId: `s-${r.id}`, email: `${r.id}@x.co`, trackingOptOut: false }));
    },
    async markSent(ids) { for (const id of ids) rows.get(id)!.sent = true; },
    async markError(ids, error) { for (const id of ids) rows.get(id)!.error = error; },
    async keepLock() {},
    async counts() { const all = [...rows.values()]; return { sent: all.filter((r) => r.sent).length, left: all.filter((r) => !r.sent && r.active).length }; },
    async finish(_id, s, sent) { state.status = s; state.totalSent = sent; state.locked = false; },
  };
  return { state, rows, store };
}

const build = (_c: ClaimedCampaign, copy: PendingCopy) => copy.email;
const never = () => false;

describe('sending a newsletter campaign', () => {
  it('sends to everyone in batches of 100 and counts what was accepted', async () => {
    const m = memory(250);
    const send = vi.fn(async (): Promise<BatchResult> => ({ ok: true }));
    const r = await runNewsletterSend('c1', { store: m.store, build, send, overTime: never });
    expect(r).toEqual({ ok: true, status: 'SENT', sent: 250, left: 0, error: null });
    expect(send.mock.calls.map((c: any[]) => c[0].length)).toEqual([BATCH, BATCH, 50]);
    expect(m.state).toMatchObject({ status: 'SENT', totalSent: 250, locked: false });
  });

  it('a second press while it is sending does nothing', async () => {
    const m = memory(10);
    let second: unknown;
    const send = vi.fn(async (): Promise<BatchResult> => {
      second = await runNewsletterSend('c1', { store: m.store, build, send: async () => ({ ok: true }), overTime: never });
      return { ok: true };
    });
    await runNewsletterSend('c1', { store: m.store, build, send, overTime: never });
    expect(second).toEqual({ ok: false, reason: 'not_sendable' });
    expect(send).toHaveBeenCalledTimes(1);
  });

  it('a campaign that was sent cannot be sent again', async () => {
    const m = memory(5, 'SENT');
    const send = vi.fn(async (): Promise<BatchResult> => ({ ok: true }));
    expect(await runNewsletterSend('c1', { store: m.store, build, send, overTime: never })).toEqual({ ok: false, reason: 'not_sendable' });
    expect(send).not.toHaveBeenCalled();
  });

  it('stops at the time limit and the next run emails only the people who are left', async () => {
    const m = memory(350);
    const got: string[] = [];
    const send = async (batch: string[]): Promise<BatchResult> => { got.push(...batch); return { ok: true }; };
    let batches = 0;
    const first = await runNewsletterSend('c1', { store: m.store, build, send, overTime: () => batches++ >= 2 });
    expect(first).toMatchObject({ ok: true, status: 'SENDING', sent: 200, left: 150 });
    const second = await runNewsletterSend('c1', { store: m.store, build, send, overTime: never });
    expect(second).toMatchObject({ ok: true, status: 'SENT', sent: 350, left: 0 });
    // Nobody twice, nobody missed. The list is made once, on the first run.
    expect(new Set(got).size).toBe(350);
    expect(got).toHaveLength(350);
    expect(m.state.snapshots).toBe(1);
  });

  it('a refused batch is not counted as sent, and Continue tries only those people again', async () => {
    const m = memory(300);
    let call = 0;
    const flaky = async (): Promise<BatchResult> => (++call === 2 ? { ok: false, error: 'refused' } : { ok: true });
    const first = await runNewsletterSend('c1', { store: m.store, build, send: flaky, overTime: never });
    expect(first).toEqual({ ok: true, status: 'FAILED', sent: 200, left: 100, error: 'refused' });
    const retried: string[] = [];
    const second = await runNewsletterSend('c1', { store: m.store, build, send: async (b: string[]) => { retried.push(...b); return { ok: true }; }, overTime: never });
    expect(second).toMatchObject({ status: 'SENT', sent: 300, left: 0 });
    expect(retried).toHaveLength(100);
    expect(retried[0]).toBe('r00100@x.co');
  });

  it('gives up after three refused batches in a row instead of trying the whole list', async () => {
    const m = memory(1000);
    const send = vi.fn(async (): Promise<BatchResult> => ({ ok: false, error: 'limit reached' }));
    const r = await runNewsletterSend('c1', { store: m.store, build, send, overTime: never });
    expect(send).toHaveBeenCalledTimes(3);
    expect(r).toEqual({ ok: true, status: 'FAILED', sent: 0, left: 1000, error: 'limit reached' });
    expect(m.state.locked).toBe(false);
  });

  it('someone who unsubscribes during the send is not emailed and does not hold the campaign open', async () => {
    const m = memory(150);
    const send = async (batch: string[]): Promise<BatchResult> => { if (batch.length === BATCH) m.rows.get('r00120')!.active = false; return { ok: true }; };
    const r = await runNewsletterSend('c1', { store: m.store, build, send, overTime: never });
    expect(r).toMatchObject({ status: 'SENT', sent: 149, left: 0 });
    expect(m.rows.get('r00120')!.sent).toBe(false);
  });

  it('an empty list finishes as sent to nobody', async () => {
    const m = memory(0);
    expect(await runNewsletterSend('c1', { store: m.store, build, send: async () => ({ ok: true }), overTime: never })).toEqual({ ok: true, status: 'SENT', sent: 0, left: 0, error: null });
  });

  it('the same batch of people always has the same key, so the email service ignores an exact repeat', () => {
    expect(newsletterBatchKey('c1', ['a', 'b'])).toBe(newsletterBatchKey('c1', ['a', 'b']));
    expect(newsletterBatchKey('c1', ['a', 'b'])).not.toBe(newsletterBatchKey('c1', ['a', 'c']));
    expect(newsletterBatchKey('c1', ['a', 'b'])).not.toBe(newsletterBatchKey('c2', ['a', 'b']));
    expect(newsletterBatchKey('c1', ['a']).length).toBeLessThanOrEqual(256);
  });
});
