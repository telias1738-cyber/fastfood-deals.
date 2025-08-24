const el = (sel) => document.querySelector(sel);
let map, markerLayer;

function initMap() {
  map = L.map('map');
  L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19 }).addTo(map);
  markerLayer = L.layerGroup().addTo(map);
}

function setMarkers(items) {
  markerLayer.clearLayers();
  items.forEach(p => {
    if (typeof p.lat !== 'number' || typeof p.lng !== 'number') return;
    const m = L.marker([p.lat, p.lng]).addTo(markerLayer);
    m.bindPopup(`<b>${p.name}</b><br/>${p.address || ''}`);
  });
  if (items[0] && typeof items[0].lat === 'number') {
    map.setView([items[0].lat, items[0].lng], 13);
  }
}

function card(place) {
  const offers = place.offers || [];
  const list = offers.length
    ? offers.map(o => `<li>• ${o.title}</li>`).join('')
    : `<li style="color:#94a3b8">No auto-detected promos. Check offers page below.</li>`;
  const rating = place.rating ? `<span class="badge">★ ${place.rating} (${place.user_ratings_total||0})</span>` : '';
  const chain = place.chain?.name ? `<span class="badge">${place.chain.name}</span>` : '';

  return `
    <div class="card">
      <div class="flex" style="justify-content:space-between">
        <div style="font-weight:700;font-size:18px">${place.name}</div>
        <div class="flex" style="gap:6px">${rating}${chain}</div>
      </div>
      <div style="opacity:.8;margin:6px 0">${place.address || ''}</div>
      ${place.chain?.offersUrl ? `<div style="margin:8px 0"><a href="${place.chain.offersUrl}" target="_blank">Open official offers page ↗</a></div>` : ''}
      <ul style="margin:8px 0 0 0; padding-left:14px;">${list}</ul>
    </div>
  `;
}

async function search({lat, lng, radius}) {
  const url = new URL('/api/offers', window.location.origin);
  url.searchParams.set('lat', lat);
  url.searchParams.set('lng', lng);
  url.searchParams.set('radius', radius);
  const res = await fetch(url);
  const data = await res.json();
  if (!data.ok) throw new Error(data.error || 'Search failed');
  return data.results;
}

function render(items) {
  const q = el('#filter').value.trim().toLowerCase();
  const filtered = items.filter(p => {
    const hay = [p.name, p.address, p.chain?.name, ...(p.offers||[]).map(o=>o.title)]
      .filter(Boolean).join(' ').toLowerCase();
    return hay.includes(q);
  });
  el('#results').innerHTML = filtered.map(card).join('');
  setMarkers(filtered);
}

async function geocodeAddress(addr) {
  const url = new URL('/api/geocode', window.location.origin);
  url.searchParams.set('q', addr);
  const r = await fetch(url); return r.json();
}

async function main() {
  initMap();
  let current = [];

  el('#useLocation').onclick = () => {
    navigator.geolocation.getCurrentPosition(async (pos) => {
      const {latitude: lat, longitude: lng} = pos.coords;
      const radius = Number(el('#radius').value);
      current = await search({ lat, lng, radius });
      render(current);
    }, (err) => alert('Location error: ' + err.message), { enableHighAccuracy: true });
  };

  el('#searchAddress').onclick = async () => {
    const addr = el('#address').value.trim();
    if (!addr) return alert('Type an address first.');
    const g = await geocodeAddress(addr);
    if (!g || !g.lat) return alert(g.error || 'No results for that address.');
    const radius = Number(el('#radius').value);
    const results = await search({ lat: g.lat, lng: g.lng, radius });
    render(results);
  };

  el('#filter').addEventListener('input', () => render(current));
  el('#radius').addEventListener('change', () => render(current));
}

main();