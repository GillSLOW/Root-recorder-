#!/bin/bash
# Builds root-recorder.apk. Needs (Ubuntu): aapt apksigner zipalign dalvik-exchange libandroid-23-java, and a JDK.
set -euo pipefail; cd "$(dirname "$0")"
J=/usr/lib/android-sdk/platforms/android-23/android.jar; rm -rf out; mkdir -p out/cls out/stubs
javac -nowarn -source 8 -target 8 -bootclasspath $J -d out/stubs $(find stubs -name '*.java')
mkdir -p out/gen && aapt package -f -m -J out/gen -M app/AndroidManifest.xml -S app/res -I $J
javac -nowarn -source 8 -target 8 -bootclasspath $J -cp out/stubs -d out/cls $(find app/src out/gen -name '*.java')
dalvik-exchange --dex --min-sdk-version=26 --output=out/classes.dex out/cls
aapt package -f -M app/AndroidManifest.xml -S app/res -A app/assets -I $J -F out/raw.apk
(cd out && aapt add raw.apk classes.dex >/dev/null)
[ -f signing.keystore ] || keytool -genkeypair -keystore signing.keystore -storepass plantmap -alias plantmap -keyalg RSA -keysize 2048 -validity 20000 -dname "CN=Root Recorder"
zipalign -f 4 out/raw.apk out/aligned.apk
apksigner sign --ks signing.keystore --ks-pass pass:plantmap --out root-recorder.apk out/aligned.apk
apksigner verify --verbose root-recorder.apk | head -5
