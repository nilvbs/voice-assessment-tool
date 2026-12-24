# VBS Voice Assessment Tool

Candidate and reviewer UI for the Virtual Building Studio Voice & Sales Readiness Assessment.

The backend lives in `vbs_central_communicate_server` and is exposed at:

`/external-apis/voice-assessment`

## Setup

1. Copy `.env.example` to `.env`.
2. For local development, keep `VITE_API_ORIGIN` empty and run the central server on port `3500`.
3. Install and start the UI:

```bash
npm install
npm run dev
```

- UI: http://localhost:5173
- Local API proxy: `/external-apis` → `http://localhost:3500`

## Production

Set `VITE_API_ORIGIN` to the central server origin before building, for example:

```bash
VITE_API_ORIGIN=https://tracker.virtualbuildingstudio.com
npm run build
```

The built files are written to `dist`. Serve `index.html` for `/`, `/admin`, and `/invite/*`.

Invite links are created by the central server and should open this UI origin.
