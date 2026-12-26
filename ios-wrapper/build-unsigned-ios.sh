#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
[[ "$(uname -s)" == Darwin ]] || { echo "Xcode macOS runner required"; exit 1; }
npm ci --no-audit --no-fund
npm run prepare:web
test ! -e ios || { echo "Use a fresh working copy (ios already exists)"; exit 1; }
npx cap add ios --packagemanager SPM
npx cap sync ios
# Replace the template app icon with the existing MedUp public icon, upscaled for iOS.
icon_dir=ios/App/App/Assets.xcassets/AppIcon.appiconset
if [[ -f "$icon_dir/Contents.json" ]]; then
  icon_file="$(python3 -c 'import json,sys; d=json.load(open(sys.argv[1])); print(next(x["filename"] for x in d["images"] if x.get("filename")))' "$icon_dir/Contents.json")"
  sips -z 1024 1024 www/icons/icon-512.png --out "$icon_dir/$icon_file" >/dev/null
fi
xcodebuild -project ios/App/App.xcodeproj -scheme App -configuration Release \
  -destination 'generic/platform=iOS' -sdk iphoneos -derivedDataPath build/derived \
  CODE_SIGNING_ALLOWED=NO CODE_SIGNING_REQUIRED=NO CODE_SIGN_IDENTITY='' build
app=build/derived/Build/Products/Release-iphoneos/App.app
test -f "$app/Info.plist"
rm -rf build/Payload
mkdir -p build/Payload
cp -R "$app" build/Payload/
(cd build && /usr/bin/zip -q -r MedUp-unsigned.ipa Payload)
# Validate device-app executable and package layout; no signing credentials used.
file "$app/App" | grep -E 'Mach-O.*arm64'
unzip -t build/MedUp-unsigned.ipa
echo "Unsigned device IPA: build/MedUp-unsigned.ipa. Sideload signer still required."
