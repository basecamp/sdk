#!/usr/bin/env bats
# tier5.sh: the proposed Tier 5 static checks (5E.1, 5E.2, 5F.1), run against fixture repos.
# 5E.2 has fixtures for both open-enum forms: the bare list beside its marker, and the anyOf
# wrapper carrying the marker around the list (basecamp-sdk since #1154).

setup() {
  SCRIPT="$BATS_TEST_DIRNAME/../tier5.sh"
  REPO="$(mktemp -d)"
  mkdir -p "$REPO/spec"
  cd "$REPO" || exit 1
}

teardown() {
  rm -rf "${REPO:?}"
}

check() { bash "$SCRIPT" | jq -r --arg k "$1" '.[$k].pass'; }

wire_trait() {
  printf 'namespace app.traits\n@trait(selector: "string")\nenum appWireFormat {\n  DATE = "date"\n}\n' > spec/traits.smithy
}

@test "5E.1 passes with the wire-format trait and a projected date format" {
  wire_trait
  echo '{"components":{"schemas":{"A":{"type":"string","format":"date"}}}}' > openapi.json
  [ "$(check 5E.1)" = true ]
}

@test "5E.1 passes when the only projection is the date-or-date-time extension" {
  wire_trait
  echo '{"components":{"schemas":{"A":{"type":"string","x-app-date-or-date-time":true}}}}' > openapi.json
  [ "$(check 5E.1)" = true ]
}

@test "5E.1 fails on a Smithy timestamp's date-time with no wire-format trait" {
  echo '{"components":{"schemas":{"A":{"type":"string","format":"date-time"}}}}' > openapi.json
  [ "$(check 5E.1)" = false ]
}

@test "5E.1 fails on a declared but inert trait whose only date format is a timestamp's date-time" {
  wire_trait
  echo '{"components":{"schemas":{"A":{"type":"string","format":"date-time"}}}}' > openapi.json
  [ "$(check 5E.1)" = false ]
}

@test "5E.1 fails when the trait is only in a comment" {
  printf '// enum appWireFormat {\n' > spec/traits.smithy
  echo '{"components":{"schemas":{"A":{"type":"string","format":"date"}}}}' > openapi.json
  [ "$(check 5E.1)" = false ]
}

@test "5E.1 passes on a large model whose trait comes first" {
  wire_trait
  # Enough after the match that a reader stopping early would make the writer hit SIGPIPE.
  yes '// filler line for a large model' | head -n 400000 >> spec/traits.smithy
  echo '{"components":{"schemas":{"A":{"type":"string","format":"date"}}}}' > openapi.json
  [ "$(check 5E.1)" = true ]
}

@test "5E.1 fails on a date-or-date-time marker that is not true" {
  wire_trait
  echo '{"components":{"schemas":{"A":{"type":"string","x-app-date-or-date-time":false}}}}' > openapi.json
  [ "$(check 5E.1)" = false ]
}

@test "5E.2 passes when every enum is marked open with true" {
  echo '{"components":{"schemas":{"A":{"type":"string","enum":["a"],"x-app-open-enum":true}}}}' > openapi.json
  [ "$(check 5E.2)" = true ]
}

@test "5E.2 fails on an unmarked integer enum" {
  echo '{"components":{"schemas":{"A":{"type":"integer","enum":[1,2]}}}}' > openapi.json
  [ "$(check 5E.2)" = false ]
}

@test "5E.2 fails on an unmarked untyped enum" {
  echo '{"components":{"schemas":{"A":{"enum":["a","b"]}}}}' > openapi.json
  [ "$(check 5E.2)" = false ]
}

@test "5E.2 fails when a property named enum is the only match" {
  echo '{"components":{"schemas":{"A":{"type":"object","properties":{"enum":{"type":"string"}}}}}}' > openapi.json
  [ "$(check 5E.2)" = false ]
}

@test "5E.2 fails on an open-enum marker that is not literally true" {
  echo '{"components":{"schemas":{"A":{"type":"string","enum":["a"],"x-app-open-enum":"false"},"B":{"type":"string","enum":["b"],"x-app-open-enum":0}}}}' > openapi.json
  [ "$(check 5E.2)" = false ]
}

@test "5E.2 passes on the anyOf form, marked on the wrapper" {
  # basecamp-sdk's shape since #1154: the list in one branch, any string in the other.
  echo '{"components":{"schemas":{"A":{"anyOf":[{"type":"string","enum":["a","b"]},{"type":"string"}],"x-app-open-enum":true}}}}' > openapi.json
  [ "$(check 5E.2)" = true ]
}

@test "5E.2 passes on a document mixing the bare and anyOf forms" {
  echo '{"components":{"schemas":{"A":{"type":"string","enum":["a"],"x-app-open-enum":true},"B":{"anyOf":[{"type":"string","enum":["b"]},{"type":"string"}],"x-app-open-enum":true}}}}' > openapi.json
  [ "$(check 5E.2)" = true ]
}

@test "5E.2 fails on the anyOf form with no marker" {
  echo '{"components":{"schemas":{"A":{"anyOf":[{"type":"string","enum":["a"]},{"type":"string"}]}}}}' > openapi.json
  [ "$(check 5E.2)" = false ]
}

@test "5E.2 fails on an anyOf wrapper whose marker is not literally true" {
  echo '{"components":{"schemas":{"A":{"anyOf":[{"type":"string","enum":["a"]},{"type":"string"}],"x-app-open-enum":"true"}}}}' > openapi.json
  [ "$(check 5E.2)" = false ]
}

@test "5E.2 fails on a marked anyOf wrapper with no open branch" {
  echo '{"components":{"schemas":{"A":{"anyOf":[{"type":"string","enum":["a"]},{"type":"string","enum":["b"]}],"x-app-open-enum":true}}}}' > openapi.json
  [ "$(check 5E.2)" = false ]
}

@test "5E.2 fails on a marked anyOf wrapper whose other branch only admits null" {
  echo '{"components":{"schemas":{"A":{"anyOf":[{"type":"string","enum":["a"]},{"type":"null"}],"x-app-open-enum":true}}}}' > openapi.json
  [ "$(check 5E.2)" = false ]
}

@test "5E.2 fails on a marked anyOf wrapper whose other branch admits only null, spelled as a 3.1 type array" {
  echo '{"components":{"schemas":{"A":{"anyOf":[{"type":"string","enum":["a"]},{"type":["null"]}],"x-app-open-enum":true}}}}' > openapi.json
  [ "$(check 5E.2)" = false ]
}

@test "5E.2 passes on a marked anyOf wrapper whose open branch is a 3.1 type array with null" {
  echo '{"components":{"schemas":{"A":{"anyOf":[{"type":"string","enum":["a"]},{"type":["string","null"]}],"x-app-open-enum":true}}}}' > openapi.json
  [ "$(check 5E.2)" = true ]
}

@test "5E.2 passes on a marked anyOf wrapper whose open branch is the boolean schema true" {
  echo '{"components":{"schemas":{"A":{"anyOf":[{"type":"string","enum":["a"]},true],"x-app-open-enum":true}}}}' > openapi.json
  [ "$(check 5E.2)" = true ]
}

@test "5E.2 passes on a marked anyOf wrapper whose open branch is the empty schema" {
  echo '{"components":{"schemas":{"A":{"anyOf":[{"type":"string","enum":["a"]},{}],"x-app-open-enum":true}}}}' > openapi.json
  [ "$(check 5E.2)" = true ]
}

@test "5E.2 fails on a marked anyOf wrapper whose other branch is the boolean schema false" {
  echo '{"components":{"schemas":{"A":{"anyOf":[{"type":"string","enum":["a"]},false],"x-app-open-enum":true}}}}' > openapi.json
  [ "$(check 5E.2)" = false ]
}

@test "5E.2 fails on a marked anyOf wrapper whose other branch is a closed value inside allOf" {
  echo '{"components":{"schemas":{"A":{"anyOf":[{"type":"string","enum":["a"]},{"allOf":[{"const":"b"}]}],"x-app-open-enum":true}}}}' > openapi.json
  [ "$(check 5E.2)" = false ]
}

@test "5E.2 fails on a marked anyOf wrapper whose other branch is a const" {
  echo '{"components":{"schemas":{"A":{"anyOf":[{"type":"string","enum":["a"]},{"const":"b"}],"x-app-open-enum":true}}}}' > openapi.json
  [ "$(check 5E.2)" = false ]
}

@test "5E.2 fails when the marker is on an ancestor farther than the anyOf wrapper" {
  echo '{"components":{"schemas":{"A":{"type":"object","x-app-open-enum":true,"properties":{"s":{"anyOf":[{"type":"string","enum":["a"]},{"type":"string"}]}}}}}}' > openapi.json
  [ "$(check 5E.2)" = false ]
}

@test "5E.2 fails on a marked oneOf wrapper" {
  echo '{"components":{"schemas":{"A":{"oneOf":[{"type":"string","enum":["a"]},{"type":"string"}],"x-app-open-enum":true}}}}' > openapi.json
  [ "$(check 5E.2)" = false ]
}

@test "5E.2 fails on a document with no enum" {
  echo '{"components":{"schemas":{"A":{"type":"string"}}}}' > openapi.json
  [ "$(check 5E.2)" = false ]
}

@test "5F.1 passes with the bridged trait and only internal values" {
  printf '@specificationExtension(as: "x-app-visibility")\nenum appVisibility {\n  INTERNAL = "internal"\n}\n' > spec/traits.smithy
  echo '{"paths":{"/a":{"get":{"x-app-visibility":"internal"}}}}' > openapi.json
  [ "$(check 5F.1)" = true ]
}

@test "5F.1 fails when the trait is commented out" {
  printf '// @specificationExtension(as: "x-app-visibility")\n' > spec/traits.smithy
  [ "$(check 5F.1)" = false ]
}

@test "5F.1 fails when the OpenAPI carries a visibility other than internal" {
  printf '@specificationExtension(as: "x-app-visibility")\n' > spec/traits.smithy
  echo '{"paths":{"/a":{"get":{"x-app-visibility":"beta"}}}}' > openapi.json
  [ "$(check 5F.1)" = false ]
}

@test "5F.1 fails with no openapi.json" {
  printf '@specificationExtension(as: "x-app-visibility")\n' > spec/traits.smithy
  [ "$(check 5F.1)" = false ]
}

@test "5F.1 fails with a malformed openapi.json" {
  printf '@specificationExtension(as: "x-app-visibility")\n' > spec/traits.smithy
  echo '{"paths":' > openapi.json
  [ "$(check 5F.1)" = false ]
}

@test "5F.1 passes on a large model whose trait comes first" {
  printf '@specificationExtension(as: "x-app-visibility")\n' > spec/traits.smithy
  yes '// filler line for a large model' | head -n 400000 >> spec/traits.smithy
  echo '{"paths":{}}' > openapi.json
  [ "$(check 5F.1)" = true ]
}

@test "every check reports proposed" {
  echo '{}' > openapi.json
  [ "$(bash "$SCRIPT" | jq '[.[] | .proposed] | all and length == 3')" = true ]
}
