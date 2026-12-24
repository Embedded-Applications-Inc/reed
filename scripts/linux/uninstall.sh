#!/usr/bin/env bash
set -eu
PREFIX="${HOME}/.local"
rm -rf "${PREFIX}/opt/reed"
rm -f "${PREFIX}/bin/reed" "${PREFIX}/share/applications/com.embeddedinc.reed.desktop" \
      "${PREFIX}/share/icons/hicolor/512x512/apps/com.embeddedinc.reed.png"
command -v update-desktop-database >/dev/null && update-desktop-database "${PREFIX}/share/applications" || true
PROFILE="/etc/apparmor.d/reed-$(id -un)"
if [ -e "$PROFILE" ]; then
  echo "Removing what allowed Reed's sandbox. This may ask for your password."
  sudo apparmor_parser -R "$PROFILE" || true
  sudo rm -f "$PROFILE"
fi
echo "Reed is removed. (Its settings in ~/.config/Reed were kept.)"
