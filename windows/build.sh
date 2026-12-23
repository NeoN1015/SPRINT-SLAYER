#!/bin/bash
# Builds SprintSlayer.exe and SprintSlayer-Setup.exe on Ubuntu, Debian or WSL. Install the tools once:
#   sudo apt install mono-mcs mono-devel binutils-mingw-w64-x86-64 gcc nsis
#
# Usage:  bash windows/build.sh
# Option: CONFIG=path/to/config.js   build your own database details into the app
#
# For a new version, change the number in SprintSlayer.cs, app.rc and installer.nsi.
set -e
CONFIG=${CONFIG:+$(realpath "$CONFIG")}
cd "$(dirname "$0")"
APP=../app
CONFIG=${CONFIG:-$APP/config.js}

# Everything the app needs is packed inside the exe.
R=("-resource:$CONFIG,site/config.js")
for f in index.html supabase.js online.js manifest.webmanifest icon-192.png icon-512.png $(cd $APP && ls fonts/*); do
  R+=("-resource:$APP/$f,site/$f")
done
for f in lib/*.dll; do R+=("-resource:$f,$f"); done

x86_64-w64-mingw32-windres --preprocessor=gcc --preprocessor-arg=-E --preprocessor-arg=-xc-header \
  --preprocessor-arg=-DRC_INVOKED -O res -i app.rc -o app.res
mcs -sdk:4.7.2-api -target:winexe -platform:x64 -optimize+ -win32res:app.res -out:SprintSlayer.exe "${R[@]}" \
  -r:System.Windows.Forms -r:System.Drawing -r:lib/Microsoft.Web.WebView2.Core.dll \
  -r:lib/Microsoft.Web.WebView2.WinForms.dll SprintSlayer.cs
rm app.res
makensis -V2 installer.nsi
echo "Built windows/SprintSlayer.exe and windows/SprintSlayer-Setup.exe"
