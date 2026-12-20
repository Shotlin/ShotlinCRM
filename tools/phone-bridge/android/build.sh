#!/bin/sh
# Builds callaudio.jar (the small program the bridge runs on the phone). Needs a JDK and Android build tools:
#   brew install openjdk@17 && brew install --cask android-commandlinetools
set -e
cd "$(dirname "$0")"
SDK="${ANDROID_HOME:-/opt/homebrew/share/android-commandlinetools}"
JDK="${JAVA_HOME:-/opt/homebrew/opt/openjdk@17}"
JAR="$SDK/platforms/android-36/android.jar"
OUT=$(mktemp -d)
"$JDK/bin/javac" --release 11 -Xlint:-options -cp "$JAR" -d "$OUT" CallAudio.java
JAVA_HOME="$JDK" d8 --min-api 33 --lib "$JAR" --output callaudio.jar "$OUT"/*.class
rm -rf "$OUT"
