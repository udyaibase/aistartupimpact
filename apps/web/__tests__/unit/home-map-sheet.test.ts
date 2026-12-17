import { describe, expect, it } from 'vitest';
import { readFileSync } from 'fs';
import { join } from 'path';
import { eventCityWords } from '@/lib/india-ai/map-data';
import { buildCityRows, type MapData } from '@/components/india-ai/map-model';

const src = (p: string) => readFileSync(join(__dirname, '../..', p), 'utf8');
const hero = src('components/home/HomeHero.tsx');
const sheet = src('components/home/HomeMapSheet.tsx');
const route = src('app/api/india-ai/map-data/route.ts');

/** The India AI map opens over the home page: half the screen, then the whole screen (17 December 2026). */
describe('home page map sheet', () => {
  it('the big map is fetched only when a visitor opens it', () => {
    expect(hero).toContain("dynamic(() => import('@/components/home/HomeMapSheet'), { ssr: false })");
    expect(hero).toContain('{mapOpen && <HomeMapSheet');
    expect(sheet).toContain("dynamic(() => import('@/components/india-ai/RealIndiaMap')");
    expect(sheet).toContain("fetch('/api/india-ai/map-data'");
  });

  it('a tap on a city still picks the city; the Expand button or the map itself opens the sheet', () => {
    expect(hero).toContain("if (!(e.target as HTMLElement).closest('button')) setMapOpen(true);");
    expect(hero).toContain('onClick={() => setMapOpen(true)} aria-haspopup="dialog"');
  });

  it('it opens at half the screen and grows to the whole screen', () => {
    expect(sheet).toContain("useState<Size>('half')");
    expect(sheet).toContain("style={{ height: full ? '100dvh' : '50dvh' }}");
  });

  it('it opens on the city and layer the visitor had chosen', () => {
    expect(hero).toContain('<HomeMapSheet city={city?.name ?? null} layer={layer}');
    expect(sheet).toContain('<RealIndiaMap data={data} initial={{ city, layer }} embedded />');
  });

  it('back, Escape, a tap outside and the close button all close it, and the page scrolls again', () => {
    expect(sheet).toContain("window.addEventListener('popstate', onPop)");
    expect(sheet).toContain("if (e.key === 'Escape') close();");
    expect(sheet).toContain('<div aria-hidden onClick={close}');
    expect(sheet).toContain('document.body.style.overflow = overflow;');
  });

  it('the data address is rate limited and never answers with an empty map as if it were fine', () => {
    expect(route).toContain('checkRateLimit(apiRateLimit');
    expect(route).toContain('status: 503');
  });
});

/** The map data goes to the browser, so an event's private address must not be in it. */
describe('event places in the map data', () => {
  const cities = [
    { cityName: 'Bengaluru', aliases: ['Bangalore'] },
    { cityName: 'Delhi', aliases: ['New Delhi'] },
    { cityName: 'Pune', aliases: [] },
  ];

  it('keeps only the city word, never the venue or street', () => {
    const out = eventCityWords(['NIMHANS Convention Centre, 12 Hosur Road, Bangalore 560029', '4th Floor, Baner Road, Pune'], cities);
    expect(out).toEqual(['bangalore', 'pune']);
    expect(out.join(' ')).not.toMatch(/nimhans|hosur|baner|560029/);
  });

  it('an event in no listed city is left out', () => {
    expect(eventCityWords(['Some hall, Kochi'], cities)).toEqual([]);
  });

  it('every city keeps the event count it had with the full address', () => {
    const places = ['nimhans convention centre, bengaluru', 'hall 2, new delhi', 'tech park, pune', 'whitefield, bangalore'];
    const base = {
      cities: cities.map((c, i) => ({ id: `c${i}`, cityName: c.cityName, aliases: c.aliases, state: 'X', latitude: 1, longitude: 1 })),
      startups: [], jobsByCity: [], rounds: [], activity: [],
    } as unknown as MapData;
    const count = (eventPlaces: string[]) => buildCityRows({ ...base, eventPlaces }).map((r) => r.metrics.events);
    expect(count(eventCityWords(places, cities))).toEqual(count(places));
  });
});
