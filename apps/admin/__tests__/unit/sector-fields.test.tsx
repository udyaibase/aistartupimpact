// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act } from 'react';
import { createRoot } from 'react-dom/client';

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
vi.mock('@/app/(dashboard)/startups-dir/manage/actions', () => ({
  getSectorTreeAction: async () => [{ name: 'Financial Services', slug: 'financial-services', subs: [{ name: 'Payments', slug: 'payments' }, { name: 'Insurance', slug: 'insurance' }] }, { name: 'Education', slug: 'education', subs: [] }],
}));
import SectorFields from '@/components/shared/SectorFields';

const box = document.createElement('div'); document.body.append(box);
let root: ReturnType<typeof createRoot>;
const show = async (value: any, onChange = vi.fn()) => { root = createRoot(box); await act(async () => { root.render(<SectorFields categories={['Financial Services', 'Education']} value={value} onChange={onChange} />); }); return onChange; };
const sel = (id: string) => box.querySelector<HTMLSelectElement>(`#${id}`)!;
const pick = (id: string, v: string) => act(async () => { sel(id).value = v; sel(id).dispatchEvent(new Event('change', { bubbles: true })); });
afterEach(() => act(async () => root.unmount()));

describe('admin startup form: sector, sub-sector and AI role', () => {
  it('shows what is saved, with the sub-sectors of that sector', async () => {
    await show({ category: 'Financial Services', subSector: 'insurance', aiRole: 'foundation-models' });
    expect([sel('category').value, sel('subSector').value, sel('aiRole').value]).toEqual(['Financial Services', 'insurance', 'foundation-models']);
    expect([...sel('subSector').options].map((o) => o.text)).toEqual(['Select sub-sector', 'Payments', 'Insurance']);
    expect(sel('aiRole').options).toHaveLength(9);
  });

  it('clears the sub-sector when the sector changes', async () => {
    const onChange = await show({ category: 'Financial Services', subSector: 'payments' });
    await pick('category', 'Education');
    expect(onChange).toHaveBeenCalledWith({ category: 'Education', subSector: '' });
  });

  it('keeps an old sector name visible, so opening a startup does not change it', async () => {
    await show({ category: 'FinTech' });
    expect(sel('category').value).toBe('FinTech');
    expect(sel('subSector').disabled).toBe(true);
  });
});
