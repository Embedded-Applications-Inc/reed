#!/usr/bin/env bash
# Installs Reed for the current user (no root needed):
#   ~/.local/opt/reed             the app
#   ~/.local/bin/reed             launcher on your PATH
#   ~/.local/share/applications   menu entry, which also offers Reed for Markdown files
set -euo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"
PREFIX="${HOME}/.local"
APP_DIR="${PREFIX}/opt/reed"
ICON_DIR="${PREFIX}/share/icons/hicolor/512x512/apps"

rm -rf "$APP_DIR"
mkdir -p "$APP_DIR" "${PREFIX}/bin" "${PREFIX}/share/applications" "$ICON_DIR"
cp -r "$HERE/reed/." "$APP_DIR/"
cp "$HERE/reed.png" "$ICON_DIR/com.embeddedinc.reed.png"
ln -sf "$APP_DIR/reed" "${PREFIX}/bin/reed"

cat > "${PREFIX}/share/applications/com.embeddedinc.reed.desktop" <<EOF
[Desktop Entry]
Type=Application
Name=Reed
GenericName=Markdown editor
Comment=Write Markdown
Exec="${APP_DIR}/reed" %F
Icon=com.embeddedinc.reed
Terminal=false
Categories=Office;TextEditor;
MimeType=text/markdown;
StartupWMClass=Reed
EOF

command -v update-desktop-database >/dev/null && update-desktop-database "${PREFIX}/share/applications" || true
command -v gtk-update-icon-cache >/dev/null && gtk-update-icon-cache -q "${PREFIX}/share/icons/hicolor" 2>/dev/null || true
echo "Reed is installed. Start it from your app menu, or run: reed [file.md]"

# Recent Ubuntu versions keep apps outside the system folders from using the sandbox that Reed needs.
if [[ "$(cat /proc/sys/kernel/apparmor_restrict_unprivileged_userns 2>/dev/null)" == 1 ]]; then
  cat <<EOF

This system restricts sandboxed apps. The .deb package sets this up for you; with this
install, if Reed does not start, allow it once with:

  sudo tee /etc/apparmor.d/reed >/dev/null <<'PROFILE'
abi <abi/4.0>,
include <tunables/global>
profile reed "${APP_DIR}/reed" flags=(unconfined) {
  userns,
}
PROFILE
  sudo apparmor_parser -r /etc/apparmor.d/reed
EOF
fi
