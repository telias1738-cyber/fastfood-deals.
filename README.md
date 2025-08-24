# Fast Food Deals Finder (Vercel-ready)

- Frontend: static files in `/public` (served automatically by Vercel)
- API: serverless functions in `/api` (`/api/offers` and `/api/geocode`)

## Local dev (optional)
Use a static server for `/public` and call the hosted API once deployed, or run with `npx serve public` and adjust API URLs.

## Environment
Copy `.env.example` values into Vercel Project Settings → Environment Variables.

Minimal config (no API keys):
- `PLACES_SOURCE=osm`
- `GEOCODING_PROVIDER=nominatim`