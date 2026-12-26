#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
[[ "$(uname -s)" == Darwin ]] || { echo "Xcode macOS runner required"; exit 1; }
npm ci --no-audit --no-fund
test ! -e ios || { echo "Use a fresh working copy (ios already exists)"; exit 1; }
# The canonical online web bundle must have been prepared and validated from
# the reviewed private source. No fallback to a legacy public app or API.
node --input-type=module - <<'JS'
import {readFileSync,cpSync,rmSync,mkdirSync} from 'node:fs';import {createHash} from 'node:crypto';
const m=JSON.parse(readFileSync('online-www.manifest.json','utf8'));
for(const f of m.files){if(!/^[\w./-]+$/.test(f.file)||f.file.includes('..')||f.file.startsWith('/'))throw Error('Invalid native asset path');const b=readFileSync('online-www/'+f.file);if(b.length!==f.bytes||createHash('sha256').update(b).digest('hex')!==f.sha256)throw Error('Native asset manifest mismatch')}
rmSync('www',{recursive:true,force:true});mkdirSync('www');for(const f of m.files){const dest='www/'+f.file;mkdirSync(dest.slice(0,dest.lastIndexOf('/')),{recursive:true});cpSync('online-www/'+f.file,dest)}
JS
npx cap add ios --packagemanager SPM
node native/prepare-online-ios.mjs
npx cap sync ios
icon_dir=ios/App/App/Assets.xcassets/AppIcon.appiconset
if [[ -f "$icon_dir/Contents.json" ]]; then
  icon_file="$(python3 -c 'import json,sys; d=json.load(open(sys.argv[1])); print(next(x["filename"] for x in d["images"] if x.get("filename")))' "$icon_dir/Contents.json")"
  sips -z 1024 1024 www/icons/icon-512.png --out "$icon_dir/$icon_file" >/dev/null
fi
xcodebuild -project ios/App/App.xcodeproj -scheme App -configuration Release -destination 'generic/platform=iOS' -sdk iphoneos -derivedDataPath build/derived CODE_SIGNING_ALLOWED=NO CODE_SIGNING_REQUIRED=NO CODE_SIGN_IDENTITY='' build
app=build/derived/Build/Products/Release-iphoneos/App.app
test -f "$app/Info.plist"
rm -rf build/Payload;mkdir -p build/Payload;cp -R "$app" build/Payload/
(cd build && /usr/bin/zip -q -r MedUp-online-unsigned.ipa Payload)
file "$app/App" | grep -E 'Mach-O.*arm64'
unzip -t build/MedUp-online-unsigned.ipa
