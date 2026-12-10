# Kinmap: family location sharing for Android

Kinmap is a free, open-source family safety app inspired by *Spot – Family Safety* (P Labs). Family members share their live location with consent. Each phone shows everyone on a private map. Anyone can send an SOS with their location, and the family gets an alert.

You run it on your own free Supabase project. That means no ads, no Google Maps key and no paid push service.

---

## Contents
1. [Features](#features)
2. [Technology choices](#technology-choices)
3. [Set up the backend (15 min, free)](#1-set-up-the-backend-free)
4. [Build the APK](#2-build-the-apk)
5. [Install and first run](#3-install-and-first-run)
6. [What was tested](#what-was-tested)
7. [Limitations (please read)](#limitations)
8. [Project structure](#project-structure)
9. [Licences](#licences)

---

## Features

| Area | What works |
|---|---|
| **Onboarding** | 3-step intro. A permission flow with the "prominent disclosure" screen that Google Play requires before it asks for background location. |
| **Accounts** | Email and password sign-up and sign-in, with validation and clear error messages. Edit your profile: name, phone and avatar colour. Delete your account and all of its data. |
| **Families** | Create a family and get a 6-character invite code. Join with a code. Belong to any number of families and switch between them. Rename a family, reset the code, make someone admin, remove members, or leave. When the last admin leaves, another member is promoted automatically. |
| **Live map** | OpenStreetMap map with an avatar pin for each member. Pins update in real time through Supabase Realtime. They show online/idle/offline status, an accuracy circle, a blue dot for you, and buttons to fit everyone or centre on yourself. Pins with no update for 30 minutes turn grey. |
| **Member details** | Street address (reverse geocoded on the phone), last-updated time, accuracy, speed, battery level, distance from you. Buttons for directions in any maps app, calling, and opening history. |
| **Last known location** | If the phone is offline, fixes are saved on the device and uploaded later in order. The family list and map are cached, so the app opens with last known locations even without internet. |
| **Location history** | 7-day picker per member. The route is drawn on the map with start and end markers. Shows distance travelled and active hours, plus a timeline of stops and trips. History is kept for 30 days and can be cleared from Settings. |
| **Online/offline** | A presence heartbeat gives "Active now", "Recently active" or "Seen 2 h ago". An offline banner appears when the phone has no internet. |
| **Sharing controls** | Pause or resume sharing. When paused, your coordinates are deleted from the server and family sees "Sharing paused". A separate toggle controls sharing while the app is closed. |
| **Background location** | Android foreground service with a persistent notification. Updates about once a minute or every 40 m. Starts again on its own when you reopen the app. |
| **SOS** | Hold the button for 3 seconds (so it can't be sent by accident) and pick a quick message. Your location goes to *every* family you belong to. Family members get a red banner, a high-priority notification and vibration. Also: "I'm safe now", a one-tap call to 112, and an SMS fallback to family phones when you're offline. |
| **Notifications** | SOS alerts (on their own high-priority channel), "X joined your family", and low-battery warnings for family members. |
| **Security** | Postgres row-level security on every table. You can only see people who share a family with you, and you can only write your own data. All membership changes go through checked server functions. |

## Technology choices

| Need | Choice | Why |
|---|---|---|
| App framework | **React Native + Expo SDK 58** (TypeScript, Expo Router) | Open source (MIT). A single TypeScript codebase. Expo's location, task-manager and notification modules handle the hard Android parts, and "prebuild" produces a standard Gradle project you can build anywhere. |
| Backend | **Supabase** (Postgres, Auth, Realtime) | Open source (Apache-2.0). Free hosted plan, or self-host with Docker. Row-level security keeps family data private without a custom server. |
| Maps | **Leaflet** in a WebView with **OpenStreetMap** tiles (falls back to OSM France tiles) | No API key, no billing account, no SDK licence. Leaflet is bundled into the app, so no CDN is needed. |
| Push alerts | Realtime while the app is open, plus polling in the background location task | Avoids Firebase Cloud Messaging, which needs a proprietary Google project and `google-services.json`. See [limitations](#limitations). |
| Geocoding | Android's built-in geocoder (`expo-location`) | Free, no key. |
| APK build | **GitHub Actions** workflow (`.github/workflows/android-apk.yml`) | Free. Builds the release APK in the cloud, so you don't need Android Studio. |

---

## 1. Set up the backend (free)

1. Create a free account at <https://supabase.com> and click **New project**. Choose a region near you (e.g. *Mumbai*). Save the database password somewhere safe.
2. Open **SQL Editor → New query**, paste the whole of [`supabase/schema.sql`](supabase/schema.sql) and click **Run**. It is safe to run again later.
3. **Turn off email confirmation.** Go to **Authentication → Sign In / Providers → Email** and switch **Confirm email** off.
   > Supabase's built-in email service only delivers to members of your Supabase team, about 2 emails an hour, so family members would never get the confirmation link. Turning confirmation off is fine for a private family app. If you'd rather keep it on, set up a free custom SMTP provider (e.g. Brevo) under **Authentication → Emails → SMTP Settings**.
4. Go to **Project Settings → API** (or the **Connect** button). Copy the **Project URL** and the **anon / publishable key**.
   *Never* use the `service_role` / secret key in the app.

## 2. Build the APK

### Option A: GitHub Actions (recommended; nothing to install)

1. Create a GitHub repository and push this folder to it:
   ```bash
   git init && git add . && git commit -m "Kinmap"
   git branch -M main
   git remote add origin https://github.com/<you>/kinmap.git
   git push -u origin main
   ```
2. *(Recommended)* In the repo, go to **Settings → Secrets and variables → Actions** and add the following:
   - `SUPABASE_URL` and `SUPABASE_ANON_KEY`. These are baked into the APK, so family members don't have to type anything.
   - Optionally, your own signing key, so you can publish updates safely:
     ```bash
     keytool -genkeypair -v -storetype JKS -keystore kinmap.jks -alias kinmap -keyalg RSA -keysize 2048 -validity 10000
     base64 -w0 kinmap.jks   # → secret ANDROID_KEYSTORE_BASE64
     ```
     Then add `ANDROID_KEYSTORE_PASSWORD`, `ANDROID_KEY_ALIAS` (`kinmap`) and `ANDROID_KEY_PASSWORD`. Keep `kinmap.jks` safe: you need the same key for every future update.
3. Open the **Actions** tab, then **Build Android APK**. It runs on every push, or click **Run workflow**. After about 15–20 minutes, download **Kinmap-APK** from the run's *Artifacts* section and unzip it.
   If you push a tag such as `v1.0.0`, the APK is also attached to a GitHub Release.

### Option B: Build on your own computer

You need Node 22, JDK 17 and the Android SDK (installing Android Studio gives you the SDK).

```bash
npm ci
cp .env.example .env        # fill in your Supabase URL + anon key (optional)
npm run apk                 # → android/app/build/outputs/apk/release/app-release.apk
```

To use your own keystore locally, set `ANDROID_KEYSTORE_PATH`, `ANDROID_KEYSTORE_PASSWORD`, `ANDROID_KEY_ALIAS` and `ANDROID_KEY_PASSWORD` before running `npm run apk`.

> **No server baked in?** That's fine. The APK asks for the server on first launch. One person enters the URL and key, then goes to **Settings → Server → Copy connection code** and sends that code to the family. Everyone else just pastes it.

## 3. Install and first run

1. Copy the APK to each phone and open it. Android will ask you to allow **Install unknown apps** for your browser or file manager.
2. Go through the intro, create an account, then choose **Create family**. Share the invite code from the **Family** tab with the others, who choose **Join family**.
3. Allow location access with **"Allow all the time"**, and allow notifications. Without these, sharing only works while the app is open.
4. **Important on Xiaomi, Redmi, POCO, Oppo, Realme, Vivo, OnePlus and Samsung:** these phones kill background apps aggressively. Open **Settings → Apps → Kinmap → Battery** and pick **No restrictions / Unrestricted**. On MIUI/HyperOS, also turn on **Autostart**. See <https://dontkillmyapp.com> for your model.

---

## What was tested

The APK itself could not be compiled where this project was written, because the build machine had no access to Google's Android SDK servers. Everything that could be checked without it was:

- **Database:** [`supabase/test/rls.test.mjs`](supabase/test/rls.test.mjs) runs `schema.sql` (twice, to prove it is idempotent) on a real PostgreSQL with a Supabase auth stub. It then acts as several users and checks: sign-up creates a profile; create and join with an invite code; outsiders can see nothing (live location, profile, history, SOS); nobody can write another user's location; history thinning; stale fixes don't overwrite newer ones; pausing clears coordinates; SOS raise and resolve; admin-only actions; resetting the code invalidates the old one; removed members lose access; an admin leaving promotes the next member; the last member leaving deletes the family; account deletion; anonymous callers are refused. **All passed.** Run them yourself with `cd supabase/test && npm install && npm test`.
- **App code:** `tsc --noEmit` passes with strict TypeScript, and `expo export --platform android` bundles the full app into Hermes bytecode.
- **Native config:** `expo prebuild` generates the Android project. The manifest was checked for location, background location, foreground-service and notification permissions, and for the location foreground service.
- **Map page:** loaded in headless Chrome. Markers, selection, the "me" dot, routes, the tile-server fallback and the messages back to the app all work with no JavaScript errors.
- **Helpers:** connection-code encoding round-trips, time and distance formatting, the status logic, and the history stop/trip grouping (2,000 points in about 2 ms).

**Not yet tested on a real phone.** After your first CI build, please try it on two phones: sign up, create and join a family, watch the pins move, put one phone in your pocket with the screen off, and send a test SOS.

## Limitations

- **SOS alerts when the app is fully closed.** True push notifications on Android need Firebase Cloud Messaging, which is free but proprietary and needs a Google project. Kinmap avoids it. Alerts arrive instantly while the app is open, and about once a minute while background sharing is running, because the background task checks for new SOS alerts. If someone has background sharing off *and* the app closed, they see the alert the next time they open the app. The SOS screen also has an **SMS fallback** to family phone numbers. Adding FCM later is a contained change: `expo-notifications` plus a Supabase Edge Function.
- **Force-stop / battery killers.** If Android or the user force-stops the app, background updates stop until the app is opened again. That is an Android rule.
- **Free Supabase plan.** Projects with almost no activity for 7 days are paused. A family using the app daily keeps it active. If it does get paused, click **Resume** in the Supabase dashboard. Free-plan limits (500 MB database, 50k monthly users) are far beyond what a family needs.
- **Map tiles.** OpenStreetMap's free tile servers are meant for light, non-commercial use. A family app is well within that. For a public release, use your own tile server or a paid provider; the tile URLs are in `src/map/mapHtml.ts`.
- **Password reset** is not built in, because it needs working email (see backend step 3). An admin can reset a password in the Supabase dashboard under **Authentication → Users**.
- **iOS** was not a goal. The code is mostly cross-platform, but iOS builds need a Mac and an Apple developer account.
- **App name and icon.** "Kinmap" and its icon are original, to avoid copying Spot's trademark. Change them in `app.json` and `assets/`.

## Project structure

```
index.ts                     entry: registers the background task, then starts the router
app.json                     name, icon, package id, Android permissions, config plugins
src/app/                     screens (Expo Router)
  onboarding.tsx  server-setup.tsx  permissions.tsx  family-setup.tsx  profile.tsx  sos.tsx
  (auth)/sign-in.tsx  (auth)/sign-up.tsx
  (tabs)/index.tsx (map)  family.tsx  history.tsx  settings.tsx
  member/[id].tsx
src/providers/               Auth, Family (data + realtime + offline cache), Sharing (location engine)
src/lib/                     supabase client, config, location + background task, notifications, formatting
src/map/                     Leaflet page (inlined, offline-capable) used by FamilyMap
src/components/              UI kit, map component, member rows, family switcher
supabase/schema.sql          tables, row-level security, server functions, realtime
supabase/test/               database security tests
.github/workflows/           free cloud APK build
scripts/                     keystore signing patch, Leaflet inliner
```

## Licences

Kinmap is MIT-licensed. It uses: React Native and Expo (MIT), Supabase client (MIT) and server (Apache-2.0), Leaflet (BSD-2-Clause), map data © OpenStreetMap contributors (ODbL).
