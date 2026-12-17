import { describe, it, expect } from 'vitest';
import { cleanFaqs, cleanLines, EXTRAS_LIMITS } from '@/lib/events/page-extras';
import { cleanEventInput } from '@/lib/events/event-input';

describe('optional parts of the public event page', () => {
  it('lists drop blanks, repeats and anything that is not text, and are cut to size', () => {
    expect(cleanLines(['  Founder talks ', '', 'founder talks', 7, null, 'Workshops'], 8, 80)).toEqual(['Founder talks', 'Workshops']);
    expect(cleanLines(Array.from({ length: 20 }, (_, i) => `Item ${i}`), 8, 80)).toHaveLength(8);
    expect(cleanLines(['x'.repeat(200)], 8, 80)[0]).toHaveLength(80);
    expect(cleanLines('not a list', 8, 80)).toEqual([]);
  });

  it('FAQs need both a question and an answer', () => {
    expect(cleanFaqs([{ q: ' Is it free? ', a: ' Yes. ' }, { q: 'Only a question', a: '' }, { q: '', a: 'Only an answer' }, 'junk', null]))
      .toEqual([{ q: 'Is it free?', a: 'Yes.' }]);
    expect(cleanFaqs(Array.from({ length: 20 }, (_, i) => ({ q: `Q${i}`, a: 'A' })))).toHaveLength(EXTRAS_LIMITS.faqs);
    expect(cleanFaqs({ q: 'x', a: 'y' })).toEqual([]);
  });

  it('the server cleans them when an event is saved, and leaves them alone when they are not sent', () => {
    const sent = cleanEventInput({ highlights: ['A', 'A', ''], audience: 'oops', faqs: [{ q: 'Q', a: 'A' }, { q: 'Q2' }] });
    expect(sent.ok && sent.data.highlights).toEqual(['A']);
    expect(sent.ok && sent.data.audience).toEqual([]);
    expect(sent.ok && sent.data.faqs).toEqual([{ q: 'Q', a: 'A' }]);
    const notSent = cleanEventInput({ title: 'Hello' });
    expect(notSent.ok && notSent.data.highlights).toBeUndefined();
  });
});
