import fetch from 'node-fetch';
import cheerio from 'cheerio';
import LRU from 'lru-cache';

const GOOGLE_PLACES_API_KEY = process.env.GOOGLE_PLACES_API_KEY || '';
const PLACES_SOURCE = (process.env.PLACES_SOURCE || 'osm').toLowerCase();
const RADIUS_METERS = Number(process.env.SEARCH_RADIUS_METERS || 5000);
const MAX_RESULTS = Number(process.env.MAX_RESULTS || 40);
const CACHE_TTL_SECONDS = Number(process.env.CACHE_TTL_SECONDS || 900);

const cache = new LRU({ max: 500, ttl: CACHE_TTL_SECONDS * 1000 });

const chains = [
  { name: "McDonald's", keywords: ['mcdonald', 'mc donald'], offersUrl: 'https://www.mcdonalds.com/ca/en-ca/mcdonalds-deals.html' },
  { name: 'Burger King', keywords: ['burger king', 'bk'], offersUrl: 'https://www.burgerking.ca/offers' },
  { name: "Wendy's", keywords: ['wendy'], offersUrl: 'https://www.wendys.com/en-ca/deals' },
  { name: 'Taco Bell', keywords: ['taco bell'], offersUrl: 'https://www.tacobell.ca/deals' },
  { name: 'KFC', keywords: ['kfc', 'kentucky fried chicken'], offersUrl: 'https://www.kfc.ca/deals' },
  { name: 'Subway', keywords: ['subway'], offersUrl: 'https://www.subway.com/en-CA/deals' },
  { name: 'Popeyes', keywords: ['popeyes'], offersUrl: 'https://www.popeyeschicken.ca/offers' },
  { name: 'A&W', keywords: ['a&w', 'a & w'], offersUrl: 'https://web.aw.ca/en/our-menu/deals' },
  { name: 'Tim Hortons', keywords: ['tim hortons', 'tims'], offersUrl: 'https://www.timhortons.ca/offers' },
  { name: 'Pizza Pizza', keywords: ['pizza pizza'], offersUrl: 'https://www.pizzapizza.ca/deals/' }
];

function normalizeName(s) { return (s || '').toLowerCase(); }
function matchChain(placeName) {
  const n = normalizeName(placeName);
  return chains.find(ch => ch.keywords.some(k => n.includes(k))) || null;
}

async function scrapeGeneric(url, keywords = []) {
  try {
    const cached = cache.get(`scrape:${url}`);
    if (cached) return cached;
    const res = await fetch(url, { headers: { 'user-agent': 'Mozilla/5.0' } });
    if (!res.ok) throw new Error(`Fetch failed ${res.status}`);
    const html = await res.text();
    const $ = cheerio.load(html);
    const texts = [];
    $('h1, h2, h3, h4, .card, .tile, [role="listitem"], li, .offer, .deal').each((_, el) => {
      const t = $(el).text().replace(/\s+/g, ' ').trim();
      if (t && t.length > 5) texts.push(t);
    });
    const keyrx = keywords.length ? new RegExp(keywords.join('|'), 'i') : null;
    const items = (keyrx ? texts.filter(t => keyrx.test(t)) : texts).slice(0, 12);
    const results = items.map(t => ({ title: t, url }));
    cache.set(`scrape:${url}`, results);
    return results;
  } catch (e) {
    return [];
  }
}

async function getNearbyPlaces({ lat, lng, radius = RADIUS_METERS, max = MAX_RESULTS }) {
  const key = `places:${PLACES_SOURCE}:${lat.toFixed(4)},${lng.toFixed(4)}:${radius}:${max}`;
  const cached = cache.get(key);
  if (cached) return cached;

  let results = [];
  if (PLACES_SOURCE === 'osm') {
    const overpass = `https://overpass-api.de/api/interpreter?data=${encodeURIComponent(`
      [out:json][timeout:25];
      node["amenity"="fast_food"](around:${radius},${lat},${lng});
      out center;
    `)}`;
    const res = await fetch(overpass);
    const data = await res.json();
    results = (data.elements || []).map(e => ({
      place_id: `osm-${e.id}`,
      name: (e.tags && e.tags.name) || 'Fast food',
      lat: e.lat, lng: e.lon,
      address: (e.tags && (e.tags['addr:full'] || e.tags['addr:street'] || '')) || '',
      source: 'osm'
    }));
  } else {
    const url = new URL('https://maps.googleapis.com/maps/api/place/nearbysearch/json');
    url.searchParams.set('location', `${lat},${lng}`);
    url.searchParams.set('radius', String(radius));
    url.searchParams.set('type', 'restaurant');
    url.searchParams.set('keyword', 'fast food');
    url.searchParams.set('key', GOOGLE_PLACES_API_KEY);
    const res = await fetch(url);
    const data = await res.json();
    results = (data.results || []).slice(0, max).map(r => ({
      place_id: r.place_id,
      name: r.name,
      lat: r.geometry?.location?.lat,
      lng: r.geometry?.location?.lng,
      address: r.vicinity || r.formatted_address || '',
      rating: r.rating,
      user_ratings_total: r.user_ratings_total,
      source: 'google'
    }));
  }

  cache.set(key, results);
  return results;
}

export default async function handler(req, res) {
  try {
    const { lat, lng } = req.query;
    const radius = Number(req.query.radius || RADIUS_METERS);
    const latN = Number(lat), lngN = Number(lng);
    if (!Number.isFinite(latN) || !Number.isFinite(lngN)) {
      return res.status(400).json({ ok: false, error: 'lat,lng required' });
    }

    const places = await getNearbyPlaces({ lat: latN, lng: lngN, radius });
    const enriched = await Promise.all(places.map(async p => {
      const ch = matchChain(p.name);
      if (!ch) return { ...p, chain: null, offers: [] };
      const offers = await scrapeGeneric(ch.offersUrl, ['deal','offer','coupon','save','bundle','bucket','mobile']);
      return { ...p, chain: { name: ch.name, offersUrl: ch.offersUrl }, offers };
    }));

    res.setHeader('Cache-Control', 's-maxage=300, stale-while-revalidate=600');
    res.json({ ok: true, count: enriched.length, radius, results: enriched });
  } catch (e) {
    res.status(500).json({ ok: false, error: e.message });
  }
}