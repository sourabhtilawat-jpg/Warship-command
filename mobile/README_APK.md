# Warship Command – Android APK (no server needed)

The APK bundles the **room-code build** of the game: one phone hosts the match inside the app, friends join with a 5-letter code
(internet needed only to exchange the code through the free PeerJS service; gameplay is then peer-to-peer).

1. From the project root: `npm install && npm run build:party`
2. Install JDK 17 + the Android SDK (or Android Studio).
3. `cd mobile && npm install && npm run apk`
   → `mobile/android/app/build/outputs/apk/debug/app-debug.apk` (`adb install` it, or Android Studio ▸ Build ▸ Generate Signed APK for release).

Landscape, microphone, vibration permissions are preconfigured. To use a hosted server instead, add `"url": "https://your-domain"` under `server` in `capacitor.config.json` and use the normal build.
