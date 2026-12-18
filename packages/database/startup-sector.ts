import { isAiRole, type SectorOption } from '@udyaibase/utils/startup-sectors';
import { Prisma, prisma } from './index';

type Db = Prisma.TransactionClient | typeof prisma;

/** The sectors and their sub-sectors, for the forms. */
export async function listSectors(db: Db = prisma): Promise<SectorOption[]> {
  const rows = await db.startupSector.findMany({
    where: { isActive: true }, orderBy: [{ level: 'asc' }, { sortOrder: 'asc' }, { name: 'asc' }],
    select: { id: true, name: true, slug: true, parentId: true, level: true },
  });
  return rows.filter((r) => r.level === 0).map((m) => ({
    name: m.name, slug: m.slug, subs: rows.filter((r) => r.parentId === m.id).map((r) => ({ name: r.name, slug: r.slug })),
  }));
}

/**
 * Files a startup under its sub-sector and sets its AI role. The one way these two are written, whoever saves:
 * a founder, an admin, or an approved edit. Call it after "category" is saved.
 *
 * "category" holds the name of the main sector and the two must never disagree, so a sub-sector is accepted only
 * when it belongs to that sector. When the sector changes and no matching sub-sector is given, the startup is filed
 * under the sector itself. A value left undefined stays as it is; null or '' clears it.
 */
export async function fileStartup(db: Db, id: string, input: { subSector?: string | null; aiRole?: string | null }) {
  const s = await db.startup.findUnique({ where: { id }, select: { category: true, sectorId: true, aiRole: true, Sector: { select: { slug: true, level: true } } } });
  if (!s) return;
  const wanted = input.subSector === undefined ? (s.Sector?.level === 1 ? s.Sector.slug : null) : input.subSector || null;
  const main = s.category ? await db.startupSector.findFirst({ where: { level: 0, name: s.category }, select: { id: true } }) : null;
  const sub = main && wanted ? await db.startupSector.findFirst({ where: { level: 1, slug: wanted, parentId: main.id }, select: { id: true } }) : null;
  const sectorId = sub?.id ?? main?.id ?? null;
  const aiRole = input.aiRole === undefined ? s.aiRole : isAiRole(input.aiRole) ? input.aiRole : null;
  if (sectorId === s.sectorId && aiRole === s.aiRole) return;
  await db.startup.update({ where: { id }, data: { sectorId, aiRole }, select: { id: true } });
}
