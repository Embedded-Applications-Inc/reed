#!/usr/bin/env bash
# Installs the latest Reed on Linux, or updates it:
#
#   wget -qO- https://raw.githubusercontent.com/Embedded-Applications-Inc/reed/main/install-linux.sh | bash
#
# On Debian, Ubuntu and systems based on them it installs the .deb package for all users, and asks
# for your password. Elsewhere it installs the tarball for you alone.
set -euo pipefail

# Can be set to try a release that is not public yet.
RELEASE="${REED_RELEASE:-https://api.github.com/repos/Embedded-Applications-Inc/reed/releases/latest}"

fail() {
  echo "Reed was not installed: $1" >&2
  exit 1
}

# Prints what is at an address. Ubuntu comes with wget, other systems often with curl.
fetch() {
  if command -v curl >/dev/null; then curl -fsSL "$1"; else wget -qO- "$1"; fi
}

as_root() {
  if [ "$(id -u)" = 0 ]; then "$@"; else sudo "$@"; fi
}

# In a function, so that nothing runs if only a part of this script arrives.
main() {
  [ "$(uname -s)" = Linux ] || fail "this script is for Linux."
  [ "$(uname -m)" = x86_64 ] || fail "there are only packages for Intel and AMD computers (x86_64), and this is $(uname -m)."
  command -v curl >/dev/null || command -v wget >/dev/null || fail "it needs wget or curl."

  local kind=tar.gz
  if command -v apt-get >/dev/null && command -v dpkg >/dev/null; then kind=deb; fi

  local release found name sum url
  release="$(fetch "$RELEASE")" || fail "could not read the latest release. Are you online?"
  # The name, checksum and address of the package, in the order in which GitHub lists them.
  found="$(sed 's/[,{}]/&\n/g' <<<"$release" | awk -F'"' -v end="-linux-x64.$kind" '
    $2 == "name" { name = substr($4, length($4) - length(end) + 1) == end ? $4 : "" }
    $2 == "digest" && name != "" { sum = $4 }
    $2 == "browser_download_url" && name != "" { print name, sum, $4; exit }')"
  read -r name sum url <<<"$found" || true
  case "$sum" in sha256:*) ;; *) fail "the latest release has no .$kind package." ;; esac
  [ -n "$url" ] || fail "the latest release has no .$kind package."

  # Not local, for the trap that runs after this function.
  work="$(mktemp -d)"
  trap 'rm -rf "$work"' EXIT
  chmod 755 "$work" # apt reads the package as another user

  echo "Downloading $name (about 100 MB)..."
  fetch "$url" >"$work/$name" || fail "the download failed. Try again."
  echo "${sum#sha256:}  $work/$name" | sha256sum --check --status || fail "the download is damaged. Try again."

  if [ "$kind" = deb ]; then
    echo "Installing. This may ask for your password."
    as_root apt-get install -y "$work/$name" ||
      { as_root apt-get update && as_root apt-get install -y "$work/$name"; } ||
      fail "apt could not install the package. Its message is above."
    # A copy from the tarball would start instead of this one.
    if [ -e "$HOME/.local/opt/reed" ]; then
      rm -rf "$HOME/.local/opt/reed"
      rm -f "$HOME/.local/bin/reed" "$HOME/.local/share/applications/com.embeddedinc.reed.desktop"
      local profile
      profile="/etc/apparmor.d/reed-$(id -un)"
      if [ -e "$profile" ]; then
        as_root apparmor_parser -R "$profile" || true
        as_root rm -f "$profile"
      fi
      echo "Removed the older copy of Reed in ~/.local/opt/reed. Your settings were kept."
    fi
    echo "Reed is installed. Start it from your apps menu, or run: reed"
  else
    mkdir "$work/reed"
    tar -xzf "$work/$name" -C "$work/reed" --strip-components 1
    "$work/reed/install.sh"
  fi
}

main
