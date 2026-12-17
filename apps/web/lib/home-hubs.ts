import { CITY_DATABASE } from '@udyaibase/utils/src/cities';

/**
 * The home page map shows a handful of well-known cities, not every town. A place is counted under its state's
 * hub: the capital or the IT city people know it by. A startup in Mysuru is counted under Bengaluru, one in
 * Warangal under Hyderabad. Where a state has more than one hub, the nearest one is used. The card for a hub says
 * which nearby places it includes, so the number is never passed off as the city's alone.
 *
 * This is for the home map only. Listings, search and the India AI pages keep each place's own name.
 */
export const STATE_HUBS: Record<string, string[]> = {
  'Andhra Pradesh': ['Visakhapatnam', 'Vijayawada'],
  'Arunachal Pradesh': ['Itanagar'],
  Assam: ['Guwahati'],
  Bihar: ['Patna'],
  Chandigarh: ['Chandigarh'],
  Chhattisgarh: ['Raipur'],
  Delhi: ['Delhi'],
  Goa: ['Panaji'],
  Gujarat: ['Ahmedabad'],
  // Chandigarh is the capital of both Haryana and Punjab. Gurugram and Faridabad go to Delhi (see NCR below).
  Haryana: ['Chandigarh'],
  'Himachal Pradesh': ['Shimla'],
  'Jammu & Kashmir': ['Srinagar', 'Jammu'],
  Jharkhand: ['Ranchi'],
  Karnataka: ['Bengaluru'],
  Kerala: ['Kochi', 'Thiruvananthapuram'],
  'Madhya Pradesh': ['Indore', 'Bhopal'],
  Maharashtra: ['Mumbai', 'Pune', 'Nagpur'],
  Manipur: ['Imphal'],
  Meghalaya: ['Shillong'],
  Mizoram: ['Aizawl'],
  Nagaland: ['Kohima'],
  Odisha: ['Bhubaneswar'],
  Punjab: ['Chandigarh'],
  Rajasthan: ['Jaipur'],
  Sikkim: ['Gangtok'],
  'Tamil Nadu': ['Chennai', 'Coimbatore'],
  Telangana: ['Hyderabad'],
  Tripura: ['Agartala'],
  'Uttar Pradesh': ['Lucknow'],
  Uttarakhand: ['Dehradun'],
  'West Bengal': ['Kolkata'],
};

/** The National Capital Region: places this close to Delhi count under Delhi whatever state they are in (Gurugram, Noida, Ghaziabad, Faridabad). */
const NCR_KM = 60;
const NCR_HUB = 'Delhi';

type Place = { city: string; state: string; lat: number; lng: number };
const PLACES = new Map<string, Place>();
for (const c of CITY_DATABASE) {
  if (c.country === 'India' && c.lat != null && c.lng != null) PLACES.set(c.city.toLowerCase(), { city: c.city, state: c.state ?? '', lat: Number(c.lat), lng: Number(c.lng) });
}

/** Distance in kilometres between two points on the map. */
export function kmBetween(a: { lat: number; lng: number }, b: { lat: number; lng: number }): number {
  const rad = (d: number) => (d * Math.PI) / 180;
  const h = Math.sin(rad(b.lat - a.lat) / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(rad(b.lng - a.lng) / 2) ** 2;
  return 2 * 6371 * Math.asin(Math.sqrt(h));
}

/**
 * The hub a place is shown under on the home map. Takes and returns the standard city name (see
 * standardizeCityName). A hub returns itself; a place we cannot locate, or in a state with no hub listed, also
 * returns itself, so nothing ever disappears from the map.
 */
export function hubCity(city: string): string {
  const place = PLACES.get(city.toLowerCase());
  if (!place) return city;
  const delhi = PLACES.get(NCR_HUB.toLowerCase());
  if (delhi && kmBetween(place, delhi) <= NCR_KM) return delhi.city;
  const hubs = (STATE_HUBS[place.state] ?? []).map((h) => PLACES.get(h.toLowerCase())).filter((h): h is Place => !!h);
  if (!hubs.length) return place.city;
  return hubs.reduce((best, h) => (kmBetween(place, h) < kmBetween(place, best) ? h : best)).city;
}
