#!/usr/bin/env bash
set -eu
PREFIX="${HOME}/.local"
rm -rf "${PREFIX}/opt/reed"
rm -f "${PREFIX}/bin/reed" "${PREFIX}/share/applications/com.embeddedinc.reed.desktop" \
      "${PREFIX}/share/icons/hicolor/512x512/apps/com.embeddedinc.reed.png"
command -v update-desktop-database >/dev/null && update-desktop-database "${PREFIX}/share/applications" || true
echo "Reed is removed. (Its settings in ~/.config/Reed were kept.)"
