#!/bin/bash
set -euo pipefail

# The published app helper requires an installed bundle and the real user
# staging directory. Run only on the clean macOS runner for this workflow.
[[ "${GITHUB_ACTIONS:-}" == true && "${RUNNER_OS:-}" == macOS && "$EUID" -ne 0 ]]
arch="$1"
version="$2"
case "$arch" in
  arm64) checksum=1977ffd7669692bebfb634b058e9cc456a4ef882a8a7ac71f6d35aa212ffe3c0 ;;
  x64) checksum=7eab08da053a7af928046b9beec498a654a510cddc1a5d1616cae906073ff552 ;;
  *) exit 1 ;;
esac
[[ "${GITHUB_RUN_ID:-}" =~ ^[0-9]+$ && "$version" =~ ^[0-9]+\.[0-9]+\.[0-9]+$ ]]

scratch="$(mktemp -d "$RUNNER_TEMP/levik-upgrade.XXXXXX")"
old_zip="$scratch/legacy.zip"
legacy="LevikVPN-macOS-1.1.201-$arch.zip"
candidate="$PWD/release/LevikVPN-macOS-$version-$arch.zip"
install_dir="/Applications/Levik VPN CI $GITHUB_RUN_ID"
bundle="$install_dir/Levik VPN.app"
profile="$HOME/Library/Application Support/levik-vpn-macos"
staging="$profile/update-staging"
marker="$profile/levik-upgrade-qa.txt"

[[ ! -e "$install_dir" && ! -e "$profile" ]]
[[ -f "$candidate" ]]
/usr/bin/curl --fail --silent --show-error --location --max-time 240 \
  "https://github.com/leviknet/levik-vpn-macos/releases/download/v1.1.201/$legacy" -o "$old_zip"
printf '%s  %s\n' "$checksum" "$old_zip" | /usr/bin/shasum -a 256 -c -
/usr/bin/ditto -x -k "$old_zip" "$scratch/legacy"
/usr/bin/codesign --verify --deep --strict "$scratch/legacy/Levik VPN.app"
sudo /bin/mkdir -m 755 "$install_dir"
sudo /usr/bin/ditto "$scratch/legacy/Levik VPN.app" "$bundle"

mkdir -p "$staging"
prepared="$(mktemp -d "$staging/ci-install.XXXXXX")"
printf '%s\n' 'isolated-user-data-preserved' > "$marker"
/usr/bin/ditto -x -k "$candidate" "$prepared"
/usr/bin/codesign --verify --deep --strict "$prepared/Levik VPN.app"

"$bundle/Contents/MacOS/Levik VPN" --disable-background-networking >"$scratch/old-app.log" 2>&1 &
old_app=$!
installer=
trap 'kill -TERM "$old_app" 2>/dev/null || true' EXIT
sleep 5
kill -0 "$old_app"
sudo "$bundle/Contents/Resources/native/levik-helper" --install-update "$old_app" \
  "$prepared/Levik VPN.app" "$version" "$prepared/.installer-ready" >"$scratch/helper.log" 2>&1 &
installer=$!
for ((attempt=0; attempt < 1200; attempt++)); do
  if [[ -f "$prepared/.installer-ready" ]]; then
    [[ "$(cat "$prepared/.installer-ready")" == ready ]] || {
      cat "$prepared/.installer-ready"
      exit 1
    }
    break
  fi
  kill -0 "$installer" || { cat "$scratch/helper.log"; exit 1; }
  sleep 0.1
done
[[ "$(cat "$prepared/.installer-ready")" == ready ]]
kill -TERM "$old_app"
wait "$old_app" || true
trap - EXIT
wait "$installer" || { cat "$scratch/helper.log"; exit 1; }
[[ "$(/usr/bin/plutil -extract CFBundleShortVersionString raw -o - "$bundle/Contents/Info.plist")" == "$version" ]]
/usr/bin/codesign --verify --deep --strict "$bundle"
[[ "$(cat "$marker")" == isolated-user-data-preserved ]]
printf 'Published macOS 1.1.201 helper installed candidate %s (%s), with user profile preserved.\n' "$version" "$arch"
