#!/usr/bin/env bash
# Build VerseMemorizer.apk without Gradle: aapt2 -> javac -> d8 -> merge -> zipalign -> apksigner
# All paths handed to NATIVE Windows tools are converted with cygpath (MSYS
# /c/... paths are not understood by aapt2/javac/d8/etc. when conversion is off).
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
SDK="${LOCALAPPDATA:-$HOME/AppData/Local}/Android/Sdk"
ANDROID="$ROOT/android"
BUILD="$ANDROID/build"
PLATFORM="$SDK/platforms/android-36.1/android.jar"
BT="$SDK/build-tools/36.1.0"
AAPT2="$BT/aapt2.exe"
D8="$BT/d8.bat"
ZIPALIGN="$BT/zipalign.exe"
APKSIGNER="$BT/apksigner.bat"
KEYSTORE="$ROOT/tools/debug.keystore"

w() { cygpath -w "$1"; }   # MSYS path -> Windows path for native tools

[ -f "$PLATFORM" ] || { echo "missing android.jar at $PLATFORM"; exit 1; }
[ -f "$AAPT2" ] || { echo "missing aapt2 at $AAPT2"; exit 1; }

rm -rf "$BUILD"
mkdir -p "$BUILD/staging/assets/icons" "$BUILD/classes" "$BUILD/dex"

echo "[1/7] copying web app into assets..."
cp "$ROOT/web/index.html" "$ROOT/web/bible-data.js" "$ROOT/web/manifest.webmanifest" "$ROOT/web/sw.js" "$BUILD/staging/assets/"
cp "$ROOT/web/icons/"icon-*.png "$BUILD/staging/assets/icons/"

echo "[2/7] compiling resources..."
mkdir -p "$ANDROID/app/src/main/res/drawable"
cp "$ROOT/web/icons/ic_launcher.png" "$ANDROID/app/src/main/res/drawable/ic_launcher.png"
cp "$ROOT/web/icons/ic_notification.png" "$ANDROID/app/src/main/res/drawable/ic_notification.png"
"$AAPT2" compile --dir "$(w "$ANDROID/app/src/main/res")" -o "$(w "$BUILD/res.zip")"

echo "[3/7] linking resources + manifest..."
"$AAPT2" link -o "$(w "$BUILD/base.apk")" -I "$(w "$PLATFORM")" \
  --manifest "$(w "$ANDROID/app/src/main/AndroidManifest.xml")" \
  --min-sdk-version 24 --target-sdk-version 36 \
  --version-code 9 --version-name "2.0" \
  "$(w "$BUILD/res.zip")"

echo "[4/7] compiling Java..."
find "$ANDROID/app/src/main/java" -name '*.java' > "$BUILD/sources.txt"
cygpath -w -f "$BUILD/sources.txt" > "$BUILD/sources.win.txt"
# NOTE: source/target 11 (not 8) — JDK 21 javac with -source 8 emits a 6-arg
# LambdaMetafactory indy that android.jar lacks ("Unable to find method
# metafactory"). d8 still desugars lambdas for min-api 24, so the APK is safe.
javac -source 11 -target 11 -bootclasspath "$(w "$PLATFORM")" -d "$(w "$BUILD/classes")" @"$(w "$BUILD/sources.win.txt")" 2>&1 | grep -v "^Note:" || true
ls "$BUILD/classes/app/versememorizer/" | head

echo "[5/7] dexing..."
find "$BUILD/classes" -name '*.class' > "$BUILD/classlist.txt"
cygpath -w -f "$BUILD/classlist.txt" > "$BUILD/classlist.win.txt"
"$D8" --release --min-api 24 --lib "$(w "$PLATFORM")" --output "$(w "$BUILD/dex")" $(tr '\n' ' ' < "$BUILD/classlist.win.txt")
cp "$BUILD/dex/classes.dex" "$BUILD/staging/classes.dex"

echo "[6/7] merging dex+assets into apk, aligning..."
python "$(w "$ROOT/tools/merge_apk.py")" "$(w "$BUILD/base.apk")" "$(w "$BUILD/merged.apk")" "$(w "$BUILD/staging")"
"$ZIPALIGN" -f 4 "$(w "$BUILD/merged.apk")" "$(w "$BUILD/aligned.apk")"

echo "[7/7] signing..."
if [ ! -f "$KEYSTORE" ]; then
  keytool -genkeypair -keystore "$(w "$KEYSTORE")" -storepass android -keypass android \
    -alias androiddebugkey -dname "CN=Android Debug,O=Android,C=US" \
    -keyalg RSA -keysize 2048 -validity 10000
fi
"$APKSIGNER" sign --ks "$(w "$KEYSTORE")" --ks-pass pass:android --ks-key-alias androiddebugkey \
  --key-pass pass:android --out "$(w "$ROOT/VerseMemorizer.apk")" "$(w "$BUILD/aligned.apk")"

echo "OK -> $ROOT/VerseMemorizer.apk ($(du -h "$ROOT/VerseMemorizer.apk" | cut -f1))"