#!/bin/sh
# Builds dist/VerseMemorizer.apk from the built single-file HTML + this wrapper.
# Linux/macOS mirror of make_apk.ps1 (same steps, same outputs).
# Usage: sh android/make_apk.sh   (from anywhere; needs JDK + Android SDK build-tools)
set -e
A="$(cd "$(dirname "$0")" && pwd)"
ROOT="$(cd "$A/.." && pwd)"
SDK="${ANDROID_HOME:-$HOME/Android/Sdk}"
BT="$SDK/build-tools/36.1.0"
AJ="$SDK/platforms/android-36.1/android.jar"
[ -f "$AJ" ] || { echo "missing $AJ" >&2; exit 1; }
[ -d "$BT" ] || { echo "missing $BT" >&2; exit 1; }
[ -f "$ROOT/dist/VerseMemorizer.html" ] || { echo "run tools/build.js first" >&2; exit 1; }

B="$A/build"
rm -rf "$B"
mkdir -p "$B/assets" "$B/classes" "$B/gen" "$B/dex"

# 1. assets: the single-file app + the status-bar bridge script
{ cat "$ROOT/dist/VerseMemorizer.html"; echo; cat "$A/bridge.html"; } > "$B/assets/VerseMemorizer.html"

# 2. resources + manifest -> base apk (also generates R.java)
"$BT/aapt2" compile --dir "$A/res" -o "$B/res.zip"
"$BT/aapt2" link -o "$B/base.apk" -I "$AJ" --manifest "$A/AndroidManifest.xml" \
  -A "$B/assets" --java "$B/gen" --min-sdk-version 26 --target-sdk-version 34 \
  --version-code 11 --version-name 4.0.2 "$B/res.zip"

# 3. compile the shell against android.jar
javac -nowarn -Xlint:-options -source 11 -target 11 -classpath "$AJ" -d "$B/classes" \
  "$B/gen/com/versememorizer/app/R.java" $(find "$A/src" -name '*.java')

# 4. dex
"$BT/d8" --lib "$AJ" --min-api 26 --output "$B/dex" $(find "$B/classes" -name '*.class')

# 5. merge dex, align, sign
jar uf "$B/base.apk" -C "$B/dex" classes.dex
"$BT/zipalign" -f 4 "$B/base.apk" "$B/aligned.apk"
KS="$A/vm.keystore"
if [ ! -f "$KS" ]; then
  keytool -genkeypair -keystore "$KS" -alias vm -keyalg RSA -keysize 2048 -validity 10000 \
    -storepass versemem -keypass versemem -dname "CN=Verse Memorizer, OU=Personal, C=US"
fi
OUT="$ROOT/dist/VerseMemorizer.apk"
"$BT/apksigner" sign --ks "$KS" --ks-pass pass:versemem --key-pass pass:versemem --out "$OUT" "$B/aligned.apk"
"$BT/apksigner" verify "$OUT"
echo "Wrote $OUT ($(du -h "$OUT" | cut -f1))"
