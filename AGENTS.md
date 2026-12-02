# GraveLocator PWA — notes

## Run locally
```bash
cd frontend
npm run dev          # http://localhost:5173  (Supabase remote mode via frontend/.env)
```

## Deploy to Vercel (account: malungkotdecem-9082, project: calbayog-grave-locator)
Production URL: https://calbayog-grave-locator-theta.vercel.app

The folder is NOT a git repo — deploys go through the Vercel CLI's prebuilt
output so env vars come from the local `frontend/.env` (VITE_* are baked in at
build time; none need to be configured on Vercel):

```bash
cd frontend
npm run build
rm -rf .vercel/output/static && cp -r dist .vercel/output/static
npx vercel deploy --prebuilt --prod
```

`.vercel/output/config.json` contains the SPA rewrite (filesystem → /index.html)
— keep it.

## Excel sketch maps
Block layouts come from `frontend/src/*/data/sketchMaps.json`, generated from
the office's MAP-CONTROL workbook. Re-import after editing the Excel:

```bash
cd frontend
node scripts/import-sketch-maps.mjs "C:/Users/John Daile/Downloads/MAP-CONTROL-2026 (2).xlsx"
```

## Verify changes
`cd frontend && npm run lint && npm run build` (lint is oxlint; pre-existing
warnings in admin pages are expected).
