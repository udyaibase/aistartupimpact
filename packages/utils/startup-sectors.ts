/**
 * What every screen needs to know about the startup structure: the AI roles, short sector labels, and where an old
 * category name went. The sectors and sub-sectors themselves live in the database ("StartupSector"); the full
 * approved list is packages/database/startup-sectors.json, and a test keeps this file in step with it.
 *
 * Safe to import in browser code: no dependencies.
 */

/** What a startup builds. One per startup, stored as the slug in "Startup"."aiRole". */
export const AI_ROLES = [
  { slug: 'foundation-models', name: 'Foundation models', about: 'Trains or owns core AI models that others build on' },
  { slug: 'ai-infrastructure-and-compute', name: 'AI infrastructure and compute', about: 'Compute, chips, serving, data and plumbing for AI' },
  { slug: 'ai-developer-tools', name: 'AI developer tools', about: 'Tools for people who build AI products' },
  { slug: 'ai-application-for-a-business-function', name: 'AI application for a business function', about: 'A product for one job done in many industries: sales, support, hiring, finance' },
  { slug: 'ai-application-for-one-industry', name: 'AI application for one industry', about: 'A product made for one industry: health, farming, law, banking' },
  { slug: 'consumer-ai-product', name: 'Consumer AI product', about: 'A product used by individuals, not companies' },
  { slug: 'robotics-and-ai-hardware', name: 'Robotics and AI hardware', about: 'Physical machines or devices with AI inside' },
  { slug: 'ai-services-and-consulting', name: 'AI services and consulting', about: 'Builds AI for clients; sells work, not a product' },
] as const;

export const isAiRole = (v: unknown): v is string => typeof v === 'string' && AI_ROLES.some((r) => r.slug === v);
export const aiRoleName = (slug: string | null | undefined) => AI_ROLES.find((r) => r.slug === slug)?.name ?? null;

/** Shorter names for small places (chips, cards). A sector that is not here shows its full name. */
const SHORT: Record<string, string> = {
  'Healthcare & Life Sciences': 'Healthcare', 'Financial Services': 'Finance', 'Retail & E-commerce': 'Retail', 'Agriculture & Food': 'Agriculture',
  'Manufacturing & Industrial': 'Manufacturing', 'Logistics & Supply Chain': 'Logistics', 'Mobility & Automotive': 'Mobility', 'Energy & Climate': 'Climate',
  'Real Estate & Construction': 'Real Estate', 'Media & Entertainment': 'Media', 'Travel & Hospitality': 'Travel', 'Aerospace & Space': 'Space',
  'Government & Defense': 'Government', 'Marketing & Sales': 'Marketing', 'HR & Workforce': 'HR', 'Legal & Compliance': 'Legal',
  'Developer & Data Tools': 'Dev & Data Tools', 'AI Infrastructure & Models': 'AI Infrastructure', 'Robotics & Hardware': 'Robotics', 'AI Services & Consulting': 'AI Services',
};
export const sectorShortLabel = (name: string) => SHORT[name] ?? name;

/** The sector that replaced each old category name, so a saved or shared link with the old name still works. */
const REPLACED: Record<string, string> = {
  'AI Infrastructure & MLOps': 'AI Infrastructure & Models', 'Enterprise Software & SaaS': 'Enterprise Software',
  'HealthTech & BioTech': 'Healthcare & Life Sciences', HealthTech: 'Healthcare & Life Sciences', 'Pharma & Life Sciences': 'Healthcare & Life Sciences',
  'MarTech & AdTech': 'Marketing & Sales', EdTech: 'Education', FinTech: 'Financial Services', 'Insurance & InsurTech': 'Financial Services',
  Cybersecurity: 'Security', HRTech: 'HR & Workforce', 'Developer Tools & DevOps': 'Developer & Data Tools', 'Developer Tools': 'Developer & Data Tools',
  'Data & Analytics': 'Developer & Data Tools', 'DeepTech & Hardware': 'Robotics & Hardware', 'Robotics & Industrial Automation': 'Robotics & Hardware',
  'E-Commerce & Retail Tech': 'Retail & E-commerce', AgriTech: 'Agriculture & Food', FoodTech: 'Agriculture & Food', LegalTech: 'Legal & Compliance',
  'Manufacturing & Industry 4.0': 'Manufacturing & Industrial', 'Mobility & Transportation': 'Mobility & Automotive',
  'Construction & InfraTech': 'Real Estate & Construction', 'PropTech (Real Estate Tech)': 'Real Estate & Construction',
  'CleanTech & Energy': 'Energy & Climate', 'Climate & Sustainability': 'Energy & Climate', 'Consumer Apps & Social': 'Consumer',
  'TravelTech & Hospitality': 'Travel & Hospitality', 'Defense & GovTech': 'Government & Defense', 'Telecom & Connectivity': 'Telecom', SpaceTech: 'Aerospace & Space',
};
export const currentSectorName = (name: string) => REPLACED[name] ?? name;

/** One sector with its sub-sectors, as the forms receive it. */
export type SectorOption = { name: string; slug: string; subs: { name: string; slug: string }[] };
