# Channel 4 — Independent Streaming Platform Concept

An editorial streaming platform prototype pairing a Next.js + TypeScript web & administration interface with a real FFmpeg/ffprobe adaptive HLS pipeline, continuous UTC-aligned live demo broadcast, profile isolation, My4 watchlists, and a companion Python FastAPI + PostgreSQL + S3 Docker Compose stack.

> **Independent design concept**: All programmes, schedules, adverts, and subscriber tiers are fictional and provided strictly for design and engineering demonstration.

## Quick Start (Live Next.js + FFmpeg Runtime)

1. Generate the real adaptive HLS streams, WebVTT captions, and live broadcast segment pool:
   ```bash
   python3 scripts/generate_demo_media.py
   ```
2. Install Node dependencies and start the server on port 3000:
   ```bash
   npm install
   npm run dev
   ```
3. Visit:
   - `/` — Reference-matched Homepage
   - `/shows` & `/categories` — Server-backed Search & Directory
   - `/programmes/out-of-hours` — Programme Detail & Episode List
   - `/watch/ep-ooh-s1e1` — Protected HLS Adaptive Player with WebVTT Captions & Audio Description
   - `/live` — Demo Broadcast Live Channel & UTC/GMT/BST Schedule
   - `/my4` — Watchlist & Viewing History
   - `/account` — Accounts, Profiles & 4+ Subscription Simulator
   - `/admin` — Studio Administration (First-run Admin Claim + FFmpeg Upload Pipeline)
   - `/docs` — Architecture, Media Provenance & API Docs

## Full Local Multi-Container Stack (FastAPI + PostgreSQL + MinIO S3)

```bash
cp .env.example .env
docker compose up --build
```

## Verification Tests

Run the automated verification suite (database integrity, security tokens, path confinement, playback access policy, progress conflict policy, and FFprobe verification of generated HLS outputs):

```bash
node --test tests/api-and-pipeline.test.mjs
```
