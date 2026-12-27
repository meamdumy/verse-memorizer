# Builds dist/VerseMemorizer.apk from the built single-file HTML + this wrapper.
# Usage (from anywhere):  powershell -ExecutionPolicy Bypass -File verse-memorizer-mobile\android\make_apk.ps1
$ErrorActionPreference = 'Stop'
$A      = $PSScriptRoot
$ROOT   = Split-Path $A -Parent
$SDK    = "$env:LOCALAPPDATA\Android\Sdk"
$BT     = "$SDK\build-tools\36.1.0"
$AJ     = "$SDK\platforms\android-36.1\android.jar"
$JAR    = "$env:JAVA_HOME\bin\jar.exe"
if (-not (Test-Path $AJ))    { throw "missing $AJ" }
if (-not (Test-Path $BT))    { throw "missing $BT" }
if (-not (Test-Path "$ROOT\dist\VerseMemorizer.html")) { throw "run tools/build.js first" }
if (-not (Test-Path "$A\res\mipmap-xxxhdpi\ic_launcher.png")) {
  & node "$ROOT\tools\make_icon.js"
  if ($LASTEXITCODE -ne 0) { throw "make_icon failed" }
}

$BUILD = "$A\build"
if (Test-Path $BUILD) { Remove-Item $BUILD -Recurse -Force }
New-Item -ItemType Directory -Force -Path "$BUILD\assets", "$BUILD\classes", "$BUILD\gen", "$BUILD\dex" | Out-Null

# 1. assets: the single-file app + the status-bar bridge script
#    (explicit UTF-8: PS 5.1 would otherwise read the file as ANSI and double-encode it)
$html   = Get-Content "$ROOT\dist\VerseMemorizer.html" -Raw -Encoding UTF8
$bridge = Get-Content "$A\bridge.html" -Raw -Encoding UTF8
[IO.File]::WriteAllText("$BUILD\assets\VerseMemorizer.html", $html + "`n" + $bridge, (New-Object Text.UTF8Encoding $false))

# 2. resources + manifest -> base apk (also generates R.java)
& "$BT\aapt2.exe" compile --dir "$A\res" -o "$BUILD\res.zip"
if ($LASTEXITCODE) { throw "aapt2 compile" }
& "$BT\aapt2.exe" link -o "$BUILD\base.apk" -I $AJ --manifest "$A\AndroidManifest.xml" `
  -A "$BUILD\assets" --java "$BUILD\gen" --min-sdk-version 26 --target-sdk-version 34 `
  --version-code 5 --version-name 2.2.1 "$BUILD\res.zip"
if ($LASTEXITCODE) { throw "aapt2 link" }

# 3. compile the shell against android.jar
$src = Get-ChildItem -Recurse "$A\src" -Filter *.java | ForEach-Object { $_.FullName }
& javac -nowarn -Xlint:-options -source 11 -target 11 -classpath $AJ -d "$BUILD\classes" "$BUILD\gen\com\versememorizer\app\R.java" $src
if ($LASTEXITCODE) { throw "javac" }

# 4. dex
& "$BT\d8.bat" --lib $AJ --min-api 26 --output "$BUILD\dex" (Get-ChildItem -Recurse "$BUILD\classes" -Filter *.class | ForEach-Object { $_.FullName })
if ($LASTEXITCODE) { throw "d8" }

# 5. merge dex, align, sign
& $JAR uf "$BUILD\base.apk" -C "$BUILD\dex" classes.dex
if ($LASTEXITCODE) { throw "jar" }
& "$BT\zipalign.exe" -f 4 "$BUILD\base.apk" "$BUILD\aligned.apk"
if ($LASTEXITCODE) { throw "zipalign" }
$KS = "$A\vm.keystore"
if (-not (Test-Path $KS)) {
  & keytool -genkeypair -keystore $KS -alias vm -keyalg RSA -keysize 2048 -validity 10000 `
    -storepass versemem -keypass versemem -dname "CN=Verse Memorizer, OU=Personal, C=US"
  if ($LASTEXITCODE) { throw "keytool" }
}
$OUT = "$ROOT\dist\VerseMemorizer.apk"
& "$BT\apksigner.bat" sign --ks $KS --ks-pass pass:versemem --key-pass pass:versemem --out $OUT "$BUILD\aligned.apk"
if ($LASTEXITCODE) { throw "apksigner" }
& "$BT\apksigner.bat" verify $OUT
if ($LASTEXITCODE) { throw "apksigner verify" }
Write-Host ("Wrote {0} ({1:N2} MB)" -f $OUT, ((Get-Item $OUT).Length / 1MB))