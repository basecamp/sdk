#!/usr/bin/env bats
# Behaviour of install-smithy.sh against a stubbed curl (test/stubs/curl). Run with
# `bats actions/smithy-verify/test`.

setup() {
  ACTION_DIR="$(cd "$BATS_TEST_DIRNAME/.." && pwd)"
  export CURL_LOG="$BATS_TEST_TMPDIR/curl.log"
  export SMITHY_DEST="$BATS_TEST_TMPDIR/dest"
  export PATH="$ACTION_DIR/test/stubs:$PATH"
  : > "$CURL_LOG"

  # A stand-in archive laid out like the real one.
  local src="$BATS_TEST_TMPDIR/src"
  mkdir -p "$src/smithy-cli-linux-x86_64/bin"
  printf '#!/bin/sh\necho smithy\n' > "$src/smithy-cli-linux-x86_64/bin/smithy"
  chmod +x "$src/smithy-cli-linux-x86_64/bin/smithy"
  export CURL_FIXTURE="$BATS_TEST_TMPDIR/smithy.zip"
  (cd "$src" && zip -qr "$CURL_FIXTURE" smithy-cli-linux-x86_64)
  FIXTURE_SHA256="$(sha256_of "$CURL_FIXTURE")"
  export SMITHY_CLI_VERSION=1.49.0
  unset SMITHY_CLI_SHA256
}

sha256_of() {
  if command -v sha256sum >/dev/null 2>&1; then
    sha256sum "$1" | cut -d' ' -f1
  else
    shasum -a 256 "$1" | cut -d' ' -f1
  fi
}

install_smithy() {
  run "$ACTION_DIR/install-smithy.sh"
}

not_installed() { [ ! -e "$SMITHY_DEST/smithy-cli-linux-x86_64" ]; }

@test "installs an archive whose digest matches the one given" {
  export SMITHY_CLI_SHA256="$FIXTURE_SHA256"
  install_smithy
  [ "$status" -eq 0 ]
  [ -x "$SMITHY_DEST/smithy-cli-linux-x86_64/bin/smithy" ]
}

@test "accepts the digest in upper case" {
  SMITHY_CLI_SHA256="$(printf '%s' "$FIXTURE_SHA256" | tr '[:lower:]' '[:upper:]')"
  export SMITHY_CLI_SHA256
  install_smithy
  [ "$status" -eq 0 ]
}

@test "refuses an archive that does not match the version's pinned digest, extracting nothing" {
  install_smithy
  [ "$status" -ne 0 ]
  [[ "$output" == *"SHA-256 mismatch"* ]]
  not_installed
}

@test "refuses an archive that does not match the digest given, extracting nothing" {
  export SMITHY_CLI_SHA256=0000000000000000000000000000000000000000000000000000000000000000
  install_smithy
  [ "$status" -ne 0 ]
  [[ "$output" == *"SHA-256 mismatch"* ]]
  not_installed
}

@test "a version with no pinned digest fails before downloading" {
  export SMITHY_CLI_VERSION=1.50.0
  install_smithy
  [ "$status" -ne 0 ]
  [[ "$output" == *"No SHA-256 is pinned"* ]]
  [ ! -s "$CURL_LOG" ]
}

@test "a malformed version fails before downloading" {
  export SMITHY_CLI_VERSION='1.49.0/../x'
  export SMITHY_CLI_SHA256="$FIXTURE_SHA256"
  install_smithy
  [ "$status" -ne 0 ]
  [ ! -s "$CURL_LOG" ]
}

@test "a digest that is not 64 hex digits fails before downloading" {
  export SMITHY_CLI_SHA256=abc123
  install_smithy
  [ "$status" -ne 0 ]
  [ ! -s "$CURL_LOG" ]
}

@test "an HTTP error fails the install" {
  export SMITHY_CLI_SHA256="$FIXTURE_SHA256"
  export CURL_FAIL=1
  install_smithy
  [ "$status" -ne 0 ]
  not_installed
}

@test "fetches the zip archive for the version over HTTPS, failing on HTTP errors" {
  export SMITHY_CLI_SHA256="$FIXTURE_SHA256"
  install_smithy
  [ "$status" -eq 0 ]
  grep -q -- '-f' "$CURL_LOG"
  grep -q -- "https://github.com/smithy-lang/smithy/releases/download/1.49.0/smithy-cli-linux-x86_64.zip" "$CURL_LOG"
}
