#!/usr/bin/env bash
# Install and launch the Blockbound debug APK on a connected Android device.
set -euo pipefail
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
SDK="${ANDROID_HOME:-$HOME/Library/Android/sdk}"
ADB="$SDK/platform-tools/adb"
APK="$ROOT/android/app/build/outputs/apk/debug/app-debug.apk"
PACKAGE="com.yichen.blockbound"

if [ ! -x "$ADB" ]; then
  echo "adb not found at $ADB. Install Android platform-tools or set ANDROID_HOME." >&2
  exit 1
fi
if [ ! -f "$APK" ]; then
  echo "No APK yet — building it first."
  "$ROOT/scripts/android-build.sh"
fi

DEVICES="$("$ADB" devices | awk 'NR>1 && $2=="device" {print $1}')"
if [ -z "$DEVICES" ]; then
  cat >&2 <<'MSG'
No authorized Android device found.

On the Pixel 7a:
  1. Settings → About phone → tap Build number 7 times.
  2. Settings → System → Developer options → enable USB debugging.
  3. Plug the phone in via USB and tap "Allow" on the RSA debugging prompt.
  4. Run this script again.
MSG
  exit 1
fi

SERIAL="${ANDROID_SERIAL:-$(echo "$DEVICES" | head -1)}"
echo "› Installing on $SERIAL"
"$ADB" -s "$SERIAL" install -r "$APK"
echo "› Launching Blockbound"
"$ADB" -s "$SERIAL" shell am start -n "$PACKAGE/.MainActivity"
echo "Done."
