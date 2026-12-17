import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';

const mockSession = vi.hoisted(() => vi.fn());
vi.mock('next-auth', () => ({ getServerSession: (...a: any[]) => mockSession(...a) }));
vi.mock('@/lib/auth', () => ({ authOptions: {} }));
const db = vi.hoisted(() => ({ $queryRaw: vi.fn() }));
vi.mock('@udyaibase/database', () => ({ prisma: db }));

const sqlOf = (call: any[]) => (call[0] as TemplateStringsArray).join('?');
const search = async (q: string) => {
  const { GET } = await import('@/app/api/mentions/route');
  return (await GET(new NextRequest(`http://localhost/api/mentions?q=${encodeURIComponent(q)}`))).json();
};

describe('article @-tags search', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockSession.mockResolvedValue({ user: { role: 'WRITER' } });
  });

  it('suggests startups and tools listed in the public directory, and founders only when they have a live public page', async () => {
    db.$queryRaw
      .mockResolvedValueOnce([{ id: 's1', name: 'Sarvam AI', slug: 'sarvam-ai', avatar: null, tagline: 'Indic LLMs' }])
      .mockResolvedValueOnce([{ id: 't1', name: 'Sarvam Translate', slug: 'sarvam-translate', avatar: null, tagline: '' }])
      .mockResolvedValueOnce([{ id: 'f1', name: 'Sarvam Founder', slug: 'sarvam-founder', avatar: null, tagline: 'Founder' }]);
    const { results } = await search('sarvam');
    expect(db.$queryRaw).toHaveBeenCalledTimes(3);
    const [startupSql, toolSql, founderSql] = db.$queryRaw.mock.calls.map(sqlOf);
    expect(startupSql).toMatch(/"Startup"[\s\S]*"deletedAt" IS NULL AND "isApproved" = true/);
    expect(toolSql).toMatch(/"AiTool"[\s\S]*"deletedAt" IS NULL AND status = 'APPROVED'/);
    // A founder is offered only with a live account, a profile they haven't hidden, and something public behind it.
    expect(founderSql).toMatch(/"deletedAt" IS NULL AND fu\."deactivatedAt" IS NULL AND fu\.status <> 'SUSPENDED'/);
    expect(founderSql).toMatch(/public_profile FROM founder_settings/);
    expect(founderSql).toMatch(/EXISTS \(SELECT 1 FROM "Startup"[\s\S]*"isApproved" = true/);
    // Never their contact or sign-in details.
    expect(founderSql).not.toMatch(/fu\.email|fu\.phone|passwordHash/);
    expect(results.map((r: any) => [r.type, r.slug])).toEqual([['startup', 'sarvam-ai'], ['tool', 'sarvam-translate'], ['founder', 'sarvam-founder']]);
  });

  it('needs an editorial sign-in and at least 2 letters', async () => {
    mockSession.mockResolvedValue({ user: { role: 'EVENT_ORGANIZER' } });
    const { GET } = await import('@/app/api/mentions/route');
    expect((await GET(new NextRequest('http://localhost/api/mentions?q=sarvam'))).status).toBe(401);
    mockSession.mockResolvedValue({ user: { role: 'WRITER' } });
    expect((await search('s')).results).toEqual([]);
    expect(db.$queryRaw).not.toHaveBeenCalled();
  });
});
