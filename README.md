# Wasser — 20-litre jar water

Landing page for a packaged-drinking-water brand (20 L jars, bulk supply from its own plant).

## Develop
```bash
npm install
npm run build      # outputs ./dist
npm run preview    # build + serve on http://localhost:4173
```
Source lives in `src/` (`index.html`, `style.css`, `main.js`, `scene.js` for the Three.js scenes).

## Deploy (Netlify)
`netlify.toml` is configured: build command `npm run build`, publish dir `dist`, long-lived caching for `/assets/*`.

## Notes
- Phone / low-core devices automatically use a lighter 3D pipeline (no mirror floor, depth of field or bloom).
- Heavy scenes initialise lazily as they approach the viewport.
- Orders are stored in `localStorage` for now; wire `#orderForm` to a backend / admin dashboard.
- Placeholder content (phone, address, pricing, plant details, factory model) is marked in the page and must be replaced with real business information.
