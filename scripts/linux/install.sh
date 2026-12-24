#!/usr/bin/env bash
# Installs Reed for the current user (no root needed):
#   ~/.local/opt/reed             the app
#   ~/.local/bin/reed             launcher on your PATH
#   ~/.local/share/applications   menu entry, which also offers Reed for Markdown files
# With --yes it also allows Reed's sandbox, on systems that ask for that, without asking first.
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

# Recent Ubuntu versions keep apps outside the system folders from using the sandbox that Reed needs,
# until an AppArmor profile allows it. That is the one step that needs sudo.
if [[ "$(cat /proc/sys/kernel/apparmor_restrict_unprivileged_userns 2>/dev/null)" == 1 ]]; then
  PROFILE="/etc/apparmor.d/reed-$(id -un)"
  allow() {
    sudo tee "$PROFILE" >/dev/null <<EOF && sudo apparmor_parser -r "$PROFILE"
# Written by Reed's install.sh and removed by its uninstall.sh.
abi <abi/4.0>,
include <tunables/global>
profile reed-$(id -un) "${APP_DIR}/reed" flags=(unconfined) {
  userns,
}
EOF
  }

  echo
  echo "This system blocks sandboxed apps in your home folder until you allow them, and Reed is one."
  answer=n
  if [[ "${1:-}" == --yes ]]; then
    answer=y
  elif { : >/dev/tty; } 2>/dev/null; then
    read -r -p "Allow Reed now? This asks for your password. [Y/n] " answer </dev/tty || answer=n
  fi
  if [[ "$answer" =~ ^([Yy].*)?$ ]] && allow; then
    echo "Allowed. Reed is ready."
  else
    echo "Reed will not start until you do. To allow it, install it again and answer yes."
    echo "Or install the .deb package instead, which needs no extra step."
  fi
fi
