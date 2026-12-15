#!/usr/bin/env bash
# Installs the Smithy CLI for the smithy-verify action, refusing an archive whose
# SHA-256 is not the one pinned for its version.
#
# The archive is downloaded to a file (curl -f, so an HTTP error is a failure rather
# than an error page handed on), its digest is checked, and only then is it
# extracted. A version with no pinned digest fails before anything is fetched unless
# the caller passes the digest it expects in SMITHY_CLI_SHA256.
#
# Environment:
#   SMITHY_CLI_VERSION  the release to install (required)
#   SMITHY_CLI_SHA256   the archive's expected SHA-256, overriding the pin (optional)
#   SMITHY_DEST         the directory to extract into (required)
#
# On success the CLI is at $SMITHY_DEST/smithy-cli-linux-x86_64/bin/smithy.
set -euo pipefail

: "${SMITHY_CLI_VERSION:?SMITHY_CLI_VERSION is required}"
: "${SMITHY_DEST:?SMITHY_DEST is required}"

# The digests Smithy publishes beside each archive (smithy-cli-linux-x86_64.zip.sha256),
# checked against a download of that archive when the pin was added. Add a row when
# the action's default version moves.
pinned_sha256() {
  case "$1" in
    1.49.0) echo 898033f57f82e35f2ca5aaae61b8c305bf1b25bf98d88c48459a9c12a7900610 ;;
    *) return 1 ;;
  esac
}

if ! [[ "$SMITHY_CLI_VERSION" =~ ^[0-9]+\.[0-9]+\.[0-9]+$ ]]; then
  echo "::error::smithy-cli-version must look like 1.2.3, got: $SMITHY_CLI_VERSION" >&2
  exit 1
fi

expected="${SMITHY_CLI_SHA256:-}"
if [ -z "$expected" ] && ! expected="$(pinned_sha256 "$SMITHY_CLI_VERSION")"; then
  echo "::error::No SHA-256 is pinned for Smithy CLI $SMITHY_CLI_VERSION; pass smithy-cli-sha256" >&2
  exit 1
fi
expected="$(printf '%s' "$expected" | tr '[:upper:]' '[:lower:]')"
if ! [[ "$expected" =~ ^[0-9a-f]{64}$ ]]; then
  echo "::error::smithy-cli-sha256 must be 64 hex digits" >&2
  exit 1
fi

sha256_of() {
  if command -v sha256sum >/dev/null 2>&1; then
    sha256sum "$1" | cut -d' ' -f1
  else
    shasum -a 256 "$1" | cut -d' ' -f1
  fi
}

work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT
archive="$work/smithy-cli.zip"

curl -fsSL --proto '=https' --tlsv1.2 -o "$archive" \
  "https://github.com/smithy-lang/smithy/releases/download/${SMITHY_CLI_VERSION}/smithy-cli-linux-x86_64.zip"

actual="$(sha256_of "$archive")"
if [ "$actual" != "$expected" ]; then
  echo "::error::Smithy CLI $SMITHY_CLI_VERSION archive SHA-256 mismatch: expected $expected, got $actual" >&2
  exit 1
fi

mkdir -p "$SMITHY_DEST"
unzip -q -o "$archive" -d "$SMITHY_DEST"
test -x "$SMITHY_DEST/smithy-cli-linux-x86_64/bin/smithy"
