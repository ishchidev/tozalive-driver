# tozalive-driver

Field app for the TOZALIVE platform. One app, two permission-gated modules:

- **XARITALASH (Mapper)** — record real GPS tracks of mahalla service streets and
  save them to the TOZALIVE backend/database. (Phase 1 — implemented.)
- **HAYDOVCHI (Driver)** — vehicle selection, daily stops, weekly schedule,
  mahalla maps, completion/undo and problem reports.

Built with Expo SDK 58, React Native 0.88, Expo Router, TypeScript, NativeWind, TanStack Query,
Google Maps in `react-native-webview`, `expo-location`, `expo-task-manager`. Runs in **Expo Go on Android**
(background GPS needs a dev or release build, see below).

## Architecture

- **Auth** — reuses the existing TOZALIVE staff login `POST /auth/login`
  (`{username | phone, password}` → `{accessToken, refreshToken}`). The JWT carries `role` + per-user
  `permissions[]`. The app decodes it client-side to pick the module; the
  **backend gateway is the real enforcement point**.
- **Access model** (backend RBAC catalog, `@toza/contracts`):
  - `mapping:view` → open Mapper module + read geography/streets (GET).
  - `mapping:edit` → record sessions, push GPS batches, submit streets (POST).
  - `driver:view` / `driver:edit` → Driver module.
  - `developer` / `super_admin` (god roles) get both modules automatically.
- **Backend** — a dedicated `@toza/mapping` microservice (port `3008`), routed by
  the gateway under `/api/v1/mapping/*`. Data in Postgres/PostGIS:
  `mapping_sessions`, `mapping_points` (raw GPS evidence), `service_streets`
  (final `LineString` geometry). Mahalla master data is **referenced**, never
  duplicated.
- **Offline-first** — GPS is written to a persistent AsyncStorage journal and
  synced to the backend in **idempotent batches** (`(session_id, seq)` unique),
  so an interrupted/offline recording is never lost and retries don't duplicate.

## Prerequisites

1. TOZALIVE backend running ([tozalive-backend](https://github.com/ishchidev/tozalive-backend) or `backend/` in
   [tozahudud-platform](https://github.com/ishchidev/tozahudud-platform)), incl. the mapping service:
   ```bash
   cd tozalive-backend
   yarn dev:backend        # starts all 9 services incl. mapping:3008
   ```
2. For an existing platform database, apply only the additive driver migration:
   ```bash
   cd tozalive-backend
   yarn db:driver
   ```
   `db:push` below is only for a brand-new disposable local database. Do not run
   a broad schema push on an existing PostGIS database. Fresh local setup:
   ```bash
   cd tozalive-backend
   yarn db:push            # creates mapping_sessions / mapping_points / service_streets
   yarn db:mapping         # adds the PostGIS LineString column + GIST indexes (014_mapping.sql)
   yarn db:driver          # driver reports/completions and offline request idempotency (015_driver.sql)
   ```
3. A phone and computer on the **same Wi-Fi** (so the phone reaches `:3000`).

## Run (Expo Go, Android)

```bash
npm ci
npx expo start            # scan the QR with Expo Go on your Android phone
```

The API base URL is auto-derived from the Metro host IP. For a staging/prod
build, set `EXPO_PUBLIC_API_URL` (see `.env.example`). **No API keys are baked
in** — Google Maps works via Expo Go on Android with no key.

## Test account

- Quickest: log in with a **super_admin** account (god role → both modules).
- Proper mapper: in the admin panel (`/users`), create/edit a user and tick
  **Mapping: view + edit** (and optionally **Driver: view**).

## Phase 1 acceptance flow

login → (module selector if both) → **XARITALASH** → pick a mahalla (e.g. Yoshlik
MFY, Sherobod) → map loads at the mahalla center → **+ YANGI KO'CHA CHIZISH** →
name (auto "Yoshlik 1-ko'cha") → **CHIZISHNI BOSHLASH** → walk/drive 300–500 m
(live red polyline grows) → **CHIZISHNI YAKUNLASH** → review distance/time/points
→ **SAQLASH VA YUBORISH** → kill app → reopen → same mahalla → the saved street
redraws as a polyline (fetched from the backend).

## Driver permissions and offline behavior

Give field accounts `driver:view` to read vehicles, schedules and maps and
`driver:edit` to mark/undo service or submit reports. The backend validates every
request; client module gates are only navigation. Driver completion requests use
an actual assigned schedule row and an explicit Asia/Tashkent service date.

Selected vehicle, pending driver actions and mapping GPS journals are isolated by
staff user ID. Logout clears the query cache and stops active session providers.
The same user can recover pending work after logging in again. Legacy anonymous
queue/journal keys are intentionally not imported: ownership cannot be proven,
so another account must never silently submit that old data.

Driver actions are persisted before transmission and sent sequentially. Network
and authentication failures retain pending work. Server/rate-limit errors retry
up to six times; permanent errors are shown as failed work. Report retries reuse
one `clientRequestId` UUID, protected by the server's per-reporter unique index.
A failed device-storage write is shown as failure, never as safely queued.
Device loss or clearing app storage still removes locally pending work.

## Phone GPS tracking

During a work session the app records the phone's position next to the truck tracker
(`src/lib/tracking`): `tracker.ts` runs the location task, `track-store.ts` keeps unsent
points on the device, `link-state.ts` decides what the driver sees.

- Points go to `POST /driver/session/:id/points` (idempotent per session and second) and
  need a mapping service that has this endpoint. Other new response fields are optional.
- Tracking stops when the session ends or the user signs out.
- Expo Go and web track only while the app is open. Background tracking needs a dev or
  release build, because it uses a foreground service (Android) and background location (iOS).

## Verification

```bash
npm run typecheck
npm run lint
npm test
```

Regression tests cover ordering while new actions arrive, offline mark/undo,
service-day rollover, authentication expiry, stopped owners, report idempotency
keys, bounded retries, restore/enqueue races and storage failure recovery.

## CI and repositories

`ci.yml` runs typecheck and tests when the repo variable `CI_ENABLED` is `true`. There is no store or OTA
deploy yet (no `eas.json`). In the platform checkout this repo lives in `driver/` as a nested repository:

```bash
git clone https://github.com/ishchidev/tozalive-driver.git driver
```

### Project repositories

| Repo | Vazifasi |
|---|---|
| [tozalive-backend](https://github.com/ishchidev/tozalive-backend) | Backend: NestJS servislar, umumiy paketlar, Prisma sxema |
| [tozalive-admin](https://github.com/ishchidev/tozalive-admin) | Admin panel (Next.js) |
| [tozalive-app](https://github.com/ishchidev/tozalive-app) | Aholi ilovasi (Expo) |
| **tozalive-driver** | Haydovchi va xaritalash ilovasi (Expo) |
| [tozahudud-landing](https://github.com/ishchidev/tozahudud-landing) | Sayt: tozalive.uz (Next.js) |
| [tozahudud-devops](https://github.com/ishchidev/tozahudud-devops) | Helm, ArgoCD, muhit sozlamalari |
| [tozahudud-platform](https://github.com/ishchidev/tozahudud-platform) | Asosiy monorepo: prod admin, backend va aholi ilovasi hozircha shundan chiqadi |

## Logo and icons

The mark is drawn in code: `brand/shield.cjs` (frame, colours) and `brand/truck.cjs` (what is inside);
`brand/premium.cjs` renders it as enamel and metal.
`node brand/build.cjs` rewrites every icon in `assets/images` and the store files in `brand/out`; do not
retouch those by hand. It needs `sharp` (`npx -y -p sharp@0.34.4 node brand/build.cjs`). Rules for using the
logo are in `brand/out/brend-qollanma.pdf`. Icon and splash changes need a new native build, not an OTA update.
