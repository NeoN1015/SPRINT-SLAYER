#!/bin/bash
# Builds SprintSlayer.apk on Ubuntu, Debian or WSL. Install the tools once:
#   sudo apt install aapt apksigner zipalign dalvik-exchange libandroid-23-java default-jdk-headless
#
# Usage:  bash android/build.sh
# Options, set in front of the command:
#   CONFIG=path/to/config.js   build your own database details into the app
#   SIGNING=path/to/folder     where your signing key is (default: android/signing, made on first run)
#
# Raise versionCode in AndroidManifest.xml for every update, or phones refuse it.
set -e
CONFIG=${CONFIG:+$(realpath "$CONFIG")}
SIGNING=${SIGNING:+$(realpath "$SIGNING")}
cd "$(dirname "$0")"
APP=../app
CONFIG=${CONFIG:-$APP/config.js}
SIGNING=${SIGNING:-signing}
JAR=/usr/lib/android-sdk/platforms/android-23/android.jar
T=$(mktemp -d)

# Keep this key. Phones only accept updates signed with the same one.
if [ ! -f "$SIGNING/sprintslayer.jks" ]; then
  mkdir -p "$SIGNING"
  PASSWORD=$(openssl rand -hex 16)
  echo "PASSWORD=$PASSWORD" > "$SIGNING/password.txt"
  keytool -genkeypair -keystore "$SIGNING/sprintslayer.jks" -storepass "$PASSWORD" -alias app \
    -keyalg RSA -keysize 2048 -validity 10000 -dname "CN=Sprint Slayer"
fi
. "$(realpath "$SIGNING/password.txt")"

mkdir -p "$T/assets/fonts" "$T/classes" "$T/stub"
cp $APP/{index.html,supabase.js,online.js,manifest.webmanifest,icon-192.png,icon-512.png} "$T/assets/"
cp "$CONFIG" "$T/assets/config.js"
cp $APP/fonts/* "$T/assets/fonts/"

aapt package -f -M AndroidManifest.xml -S res -A "$T/assets" -0 woff2 -I $JAR -F "$T/app.apk"
# This class is newer than the Android library above, so compile against a stand-in. It is not packed.
echo 'package android.webkit; public abstract class RenderProcessGoneDetail {}' > "$T/stub/RenderProcessGoneDetail.java"
javac -nowarn --release 8 -cp $JAR -d "$T/stubc" "$T"/stub/*.java 2>/dev/null
javac -nowarn --release 8 -cp "$JAR:$T/stubc" -d "$T/classes" src/com/neon/sprintslayer/*.java
(cd "$T" && dalvik-exchange --dex --min-sdk-version=24 --output=classes.dex classes && aapt add app.apk classes.dex > /dev/null)
zipalign -f 4 "$T/app.apk" "$T/aligned.apk"
apksigner sign --v4-signing-enabled false --ks "$SIGNING/sprintslayer.jks" --ks-pass "pass:$PASSWORD" --out SprintSlayer.apk "$T/aligned.apk"
echo "Built android/SprintSlayer.apk"
