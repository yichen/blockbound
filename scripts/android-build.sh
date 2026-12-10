#!/usr/bin/env bash
# Build the Capacitor Android debug APK.
# Requires: Node 20+, Java 21, Android SDK (platform 36 + build-tools).
set -euo pipefail
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT"

export ANDROID_HOME="${ANDROID_HOME:-$HOME/Library/Android/sdk}"
export ANDROID_SDK_ROOT="$ANDROID_HOME"
export PATH="$ANDROID_HOME/platform-tools:$PATH"

if [ -z "${JAVA_HOME:-}" ]; then
  if [ -x /opt/homebrew/opt/openjdk@21/bin/java ]; then
    export JAVA_HOME=/opt/homebrew/opt/openjdk@21
  elif [ -x /usr/libexec/java_home ]; then
    export JAVA_HOME="$(/usr/libexec/java_home -v 21 2>/dev/null || true)"
  fi
fi
if [ -z "${JAVA_HOME:-}" ]; then
  echo "Java 21 is required. Install it with: brew install openjdk@21" >&2
  exit 1
fi

export GRADLE_USER_HOME="${GRADLE_USER_HOME:-$ROOT/.gradle}"

echo "› Building web bundle"
npm run build
echo "› Syncing into Capacitor"
npx cap sync android
echo "› Building Android debug APK"
(cd android && ./gradlew assembleDebug --no-daemon)

APK="$ROOT/android/app/build/outputs/apk/debug/app-debug.apk"
echo ""
echo "APK: $APK"
ls -lh "$APK"
