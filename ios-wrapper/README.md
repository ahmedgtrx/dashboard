# MedUp iOS staging wrapper
This creates an installable **unsigned device app**, bundled with the existing MedUp UI using Capacitor; it is **not** a shortcut or public-site WebView. Native installation still requires Apple signing. The current draft is intentionally offline-only until the new Cloudflare backend's native auth contract is implemented. It does not read, upload, or bundle actual study-session history, personal progress, passwords, refresh tokens or database credentials. It clears the public topic studied flags and a stopped-at marker.

## Build
Source is pinned to public ahmedgtrx/dashboard commit `7b657f73265eb3bf865714cd635b76905569891e`. The script rejects unreviewed main changes. On Linux, only the web build can be tested; Xcode is required for the device IPA.

1. `npm ci` (Node 22).
2. `npm run prepare:web` creates sanitized local `www/`.
3. On macOS with Xcode use a fresh copy and run `bash build-unsigned-ios.sh`.
4. The output is `build/MedUp-unsigned.ipa`; inspect the device arm64 binary and ZIP contents. It is not installable until signed.
5. Optional isolated GitHub Actions branch: place this folder at `ios-wrapper/` of a separately authorized scratch branch named `native-ios-scratch`, copy the supplied workflow to root `.github/workflows/`, and push only that branch after verifying public repository/free standard runner quota. Do not push main, include credentials or deploy Pages. Build output artifact is accessible to signed-in GitHub users on a public repository; **do not use this workflow for private data or private source**. Artifact retention 1 day.

## Windows installation once IPA exists
- Official AltStore Classic Windows instructions: https://faq.altstore.io/altstore-classic/how-to-install-altstore-windows
- Install AltServer and its required official Apple components (follow upstream Windows instructions); pair the iPhone with USB, choose Trust, and install AltStore on the connected device with your own Apple ID through AltServer. The user controls credential entry.
- Enable iPhone Developer Mode if requested (Settings → Privacy & Security → Developer Mode, restart/confirm). Transfer the signed or unsigned IPA to your own device; use AltStore's My Apps + selector to import and sign it with your Apple ID.
- Free signing expires after 7 days. AltStore can attempt Wi-Fi automatic refresh while AltServer is running on the paired Windows PC and both devices are reachable. No development free-signing guarantee indefinitely with PC off; paid Apple Developer membership is optional, not authorized here. No untrusted third-party signing, jailbreak or exploit.

## Cloudflare native synchronization (future release gate)
Use a deliberate native session exchange, not web cookies or arbitrary CORS. System-browser ASWebAuthenticationSession + OAuth PKCE, short-lived one-time authorization code bound to app and verifier; server validates provider identity and links only a verified owner. Native app stores revocable opaque refresh/access credentials in iOS Keychain, never in embedded files, query logs or WebView localStorage. A minimal native bridge exposes authorized desk state/preferences/sessions/tasks through exact API calls and refuses arbitrary URLs; same-origin web API keeps existing HttpOnly CSRF-protected cookie design. The backend agent will define the exact mobile exchange endpoints. Check token expiry, rotation, logout, offline merge, user switching and ID preservation against synthetic staging data before enabling. No prod auth or DB changes in this wrapper.

References: https://capacitorjs.com/docs/v8/ios ; https://capacitorjs.com/docs/ios/spm ; https://developer.apple.com/documentation/authenticationservices/aswebauthenticationsession
