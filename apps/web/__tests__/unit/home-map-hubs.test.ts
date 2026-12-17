import { describe, expect, it } from 'vitest';
import { readFileSync } from 'fs';
import { join } from 'path';
import { CITY_DATABASE } from '@udyaibase/utils/src/cities';
import { STATE_HUBS, hubCity, kmBetween } from '@/lib/home-hubs';

const src = (p: string) => readFileSync(join(__dirname, '../..', p), 'utf8');

/**
 * The home page map (17 December 2026): startups first, and smaller places are counted under their state's
 * well-known city instead of each getting a dot of its own.
 */
describe('which city a place is shown under', () => {
  it('a smaller place goes to its state\'s hub', () => {
    expect(hubCity('Mysuru')).toBe('Bengaluru');
    expect(hubCity('Mangaluru')).toBe('Bengaluru');
    expect(hubCity('Vadodara')).toBe('Ahmedabad');
    expect(hubCity('Surat')).toBe('Ahmedabad');
    expect(hubCity('Kanpur')).toBe('Lucknow');
    expect(hubCity('Mohali')).toBe('Chandigarh');
  });

  it('where a state has more than one hub, the nearest one is used', () => {
    expect(hubCity('Thane')).toBe('Mumbai');
    expect(hubCity('Navi Mumbai')).toBe('Mumbai');
    expect(hubCity('Amaravati')).toBe('Vijayawada');
    expect(hubCity('Madurai')).toBe('Coimbatore');
  });

  it('the capital region counts under Delhi, whatever the state', () => {
    for (const c of ['Gurugram', 'Noida', 'Ghaziabad', 'Faridabad', 'Greater Noida']) expect(hubCity(c), c).toBe('Delhi');
    // Further away in the same states: not the capital region.
    expect(hubCity('Lucknow')).toBe('Lucknow');
  });

  it('a hub is shown as itself, and so is a place we cannot locate', () => {
    for (const hubs of Object.values(STATE_HUBS)) for (const h of hubs) expect(hubCity(h), h).toBe(h);
    expect(hubCity('Atlantis')).toBe('Atlantis');
  });

  it('every hub is a real city in the list, in the state it stands for (or the shared capital)', () => {
    const india = new Map(CITY_DATABASE.filter((c) => c.country === 'India').map((c) => [c.city, c.state]));
    for (const [state, hubs] of Object.entries(STATE_HUBS)) {
      for (const h of hubs) {
        expect(india.has(h), `${h} is in the city list`).toBe(true);
        if (h !== 'Chandigarh') expect(india.get(h), h).toBe(state);
      }
    }
  });

  it('every Indian city in the list ends up under a hub that exists', () => {
    const known = new Set(CITY_DATABASE.filter((c) => c.country === 'India' && c.lat != null).map((c) => c.city));
    for (const c of known) expect(known.has(hubCity(c)), c).toBe(true);
  });

  it('measures distance in kilometres', () => {
    expect(Math.round(kmBetween({ lat: 28.7041, lng: 77.1025 }, { lat: 28.4595, lng: 77.0266 }))).toBeLessThan(40); // Delhi to Gurugram
    expect(Math.round(kmBetween({ lat: 12.9716, lng: 77.5946 }, { lat: 17.385, lng: 78.4867 }))).toBeGreaterThan(450); // Bengaluru to Hyderabad
  });
});

describe('the map on the home page', () => {
  const hero = src('components/home/HomeHero.tsx');
  it('shows Startups first, then Funding, then Jobs', () => {
    expect(hero).toContain("const LAYER_ORDER = ['startups', 'funding', 'jobs'] as const;");
    expect(hero).toContain('const layers = LAYER_ORDER.filter(');
  });
  it('says which nearby places a city\'s numbers include', () => {
    expect(hero).toContain('Includes {nearbyLine(city.includes)}');
    expect(src('lib/home.ts')).toContain('const name = hubCity(own);');
  });
});
