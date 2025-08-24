import fetch from 'node-fetch';

const GEOCODING_PROVIDER = (process.env.GEOCODING_PROVIDER || 'nominatim').toLowerCase();
const GEOCODING_API_KEY = process.env.GEOCODING_API_KEY || process.env.GOOGLE_PLACES_API_KEY || '';

export default async function handler(req, res) {
  try {
    const q = (req.query.q || '').toString();
    if (!q) return res.status(400).json({ error: 'Missing q' });

    if (GEOCODING_PROVIDER === 'google') {
      const url = new URL('https://maps.googleapis.com/maps/api/geocode/json');
      url.searchParams.set('address', q);
      url.searchParams.set('key', GEOCODING_API_KEY);
      const r = await fetch(url);
      const data = await r.json();
      const first = data.results?.[0];
      if (!first) return res.status(404).json({ error: 'No results' });
      const loc = first.geometry.location;
      return res.json({ lat: loc.lat, lng: loc.lng, address: first.formatted_address });
    } else {
      // Nominatim (OpenStreetMap) - no key required
      const url = new URL('https://nominatim.openstreetmap.org/search');
      url.searchParams.set('format', 'json');
      url.searchParams.set('limit', '1');
      url.searchParams.set('q', q);
      const r = await fetch(url, { headers: { 'User-Agent': 'fastfood-deals-app/1.0 (chatgpt demo)' } });
      const arr = await r.json();
      const first = arr[0];
      if (!first) return res.status(404).json({ error: 'No results' });
      return res.json({ lat: Number(first.lat), lng: Number(first.lon), address: first.display_name });
    }
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
}