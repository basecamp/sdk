#!/usr/bin/env bash
# Tier 5 (Runtime Integration) static checks. Run from an SDK repository's root; prints one
# JSON object of criteria. Every Tier 5 criterion is PROPOSED (RUBRIC.md, Tier 5): its source
# is an unmerged basecamp-sdk branch, so action.yml reports these with "proposed": true and
# never counts them toward score, total or the critical count. When a source merges, move its
# check into action.yml's counted checks and raise total there.
set -uo pipefail

report='{}'
proposed() { report=$(jq -c --arg k "$1" --argjson p "$2" --arg n "$3" '.[$k] = {"pass": $p, "proposed": true, "note": $n}' <<< "$report"); }

# Lines of spec/**/*.smithy with // comments stripped, so a commented-out declaration
# does not count.
smithy_code() {
  find spec -name '*.smithy' -type f -print0 2>/dev/null | xargs -0 -r cat | sed -e 's#//.*##'
}

openapi() { [ -f openapi.json ] && jq -e "$1" openapi.json > /dev/null 2>&1; }

# 5E.1 Date formats projected from a wire-format trait (basecamp-sdk SPEC §10, "Date/Time
# Fields"). A Smithy timestamp already projects format: date-time on its own, so date-time
# proves nothing, and a declared but inert trait (the seed's state) leaves only those: the
# trait must be declared, and the OpenAPI must carry a projection only the trait makes, a
# format: date or a true x-<app>-date-or-date-time.
# grep without -q reads the whole stream: under pipefail, -q quitting at the first match
# would leave the writer to die of SIGPIPE on a large model and fail the pipeline.
if smithy_code | grep -E '^[[:space:]]*enum[[:space:]]+[A-Za-z0-9_]*[wW]ireFormat\b' > /dev/null \
  && openapi '[.. | objects | select(.format? == "date" or (to_entries | any((.key | test("^x-[a-z0-9]+-date-or-date-time$")) and .value == true)))] | length > 0'; then
  proposed "5E.1" true "wire-format trait declared; openapi.json carries a projection only it makes"
else
  proposed "5E.1" false "no wire-format trait in spec/, or no format: date or date-or-date-time marker in openapi.json"
fi

# shellcheck disable=SC2016 # $e is a jq variable, not a shell one
# 5E.2 Every enum schema is marked open (SPEC §10, "Open Enums"): every non-empty enum list,
# whatever its type, carries x-<app>-open-enum with the value true.
if openapi '[.. | objects | select((.enum? | type) == "array" and (.enum | length) > 0)] as $e
    | ($e | length) > 0 and ($e | all(to_entries | any((.key | test("^x-[a-z0-9]+-open-enum$")) and .value == true)))'; then
  proposed "5E.2" true "every enum carries x-<app>-open-enum: true"
else
  proposed "5E.2" false "openapi.json has no enum, or an enum without x-<app>-open-enum: true"
fi

# 5F.1 Visibility trait bridged to x-<app>-visibility (SPEC §5, "Internal Operations"), and
# no operation carrying any value but "internal".
if smithy_code | grep -E 'specificationExtension\(as: *"x-[a-z0-9]+-visibility"\)' > /dev/null \
  && openapi '[.. | objects | to_entries[] | select(.key | test("^x-[a-z0-9]+-visibility$")) | select(.value != "internal")] | length == 0'; then
  proposed "5F.1" true "visibility trait bridged; every marked operation is internal"
else
  proposed "5F.1" false "no x-<app>-visibility trait in spec/, or a visibility other than internal in openapi.json"
fi

echo "$report"
