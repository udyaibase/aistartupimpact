'use client';

import { useEffect, useState } from 'react';
import { AI_ROLES, type SectorOption } from '@udyaibase/utils/startup-sectors';
import { getSectorTreeAction } from '@/app/(dashboard)/startups-dir/manage/actions';

const LABEL = 'text-xs font-semibold text-gray-500 dark:text-gray-400 uppercase mb-1.5 block font-jakarta';

type Value = { category?: string; subSector?: string | null; aiRole?: string | null };

/** The three answers that file a startup: sector, sub-sector, and what it builds. Used by the add and edit pages. */
export default function SectorFields({ categories, value, onChange, required }: {
  categories: string[]; value: Value; onChange: (v: Value) => void; required?: boolean;
}) {
  const [sectors, setSectors] = useState<SectorOption[]>([]);
  useEffect(() => { getSectorTreeAction().then((r) => { if (Array.isArray(r)) setSectors(r); }).catch(() => {}); }, []);
  const subs = sectors.find((s) => s.name === value.category)?.subs ?? [];
  // An old or switched-off name stays visible, so opening a startup never changes its sector by itself.
  const names = value.category && !categories.includes(value.category) ? [value.category, ...categories] : categories;
  const star = required ? ' *' : '';

  return (
    <>
      <div>
        <label htmlFor="category" className={LABEL}>Sector{star}</label>
        {/* A sub-sector belongs to one sector, so choosing another sector clears it. */}
        <select id="category" name="category" value={value.category || ''} required={required} className="input-field text-sm"
          onChange={(e) => onChange({ category: e.target.value, subSector: '' })}>
          <option value="">Select sector</option>
          {names.map((c) => <option key={c} value={c}>{c}</option>)}
        </select>
      </div>
      <div>
        <label htmlFor="subSector" className={LABEL}>Sub-sector</label>
        <select id="subSector" name="subSector" value={value.subSector || ''} disabled={!subs.length} className="input-field text-sm disabled:opacity-60"
          onChange={(e) => onChange({ subSector: e.target.value })}>
          <option value="">{subs.length ? 'Select sub-sector' : 'Choose a sector first'}</option>
          {subs.map((s) => <option key={s.slug} value={s.slug}>{s.name}</option>)}
        </select>
      </div>
      <div>
        <label htmlFor="aiRole" className={LABEL}>AI role (what it builds)</label>
        <select id="aiRole" name="aiRole" value={value.aiRole || ''} className="input-field text-sm"
          onChange={(e) => onChange({ aiRole: e.target.value })}>
          <option value="">Select AI role</option>
          {AI_ROLES.map((r) => <option key={r.slug} value={r.slug}>{r.name}</option>)}
        </select>
        {value.aiRole && <p className="mt-1 text-[11px] text-gray-500 font-jakarta">{AI_ROLES.find((r) => r.slug === value.aiRole)?.about}</p>}
      </div>
    </>
  );
}
