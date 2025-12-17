# Gemini Trip Planner — PWA

This repository contains a Vite + React Progressive Web App scaffold for the Gemini Trip Planner UI you provided.

Quick start

1. Install dependencies:

```powershell
npm install
```

2. Run development server:

```powershell
npm run dev
```

3. Build for production:

```powershell
npm run build
npm run preview
```

Config / Environment

- `VITE_FIREBASE_CONFIG` (optional): JSON string of Firebase config if you want Firestore/auth features locally.
- `VITE_GEMINI_API_KEY` (optional): key for the Gemini API used by AI features.
- `VITE_APP_ID` (optional): application id used when reading/writing Firestore.

You can either set these in an `.env` file (not committed) or expose them on `window` before the app loads, e.g.:

```html
<script>
  window.__FIREBASE_CONFIG = { /* ... */ };
  window.__initial_auth_token = '<token-if-any>';
</script>
```

PWA

- The service worker is `public/sw.js` and is registered by `src/registerServiceWorker.js`.
- The web manifest is `public/manifest.json`.

Notes

- Tailwind is provided via CDN in `index.html` for quick styling compatibility with your existing classes. For production, integrate Tailwind properly into the build if desired.
- This scaffold intentionally keeps your original UI code mostly intact while wiring up PWA features, a Vite build, and sensible defaults.
