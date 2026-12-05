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

# shellcheck disable=SC2016 # $p, $d and $e are jq variables, not shell ones
# 5E.2 Every enum schema is marked open (SPEC §10, "Open Enums"): every non-empty enum list,
# whatever its type, is marked with x-<app>-open-enum: true, in one of two forms. The bare
# form carries the marker beside the list. The anyOf form (basecamp-sdk since #1154) puts the
# list in one branch of an anyOf and the marker on the wrapper, beside the anyOf, with another
# branch that admits any other value. That branch is recognized by an allowlist, not by
# ruling out closed spellings one at a time: the boolean schema true, or an object carrying
# nothing but annotations (title, description) and at most a type that names something besides
# null (in the string or the OpenAPI 3.1 array spelling), such as {"type": "string"} or {}. Any
# other branch (an enum, a const, a null-only type, an allOf, a pattern) is not counted as
# open, even where it might be: a false here asks for the idiom SPEC §10 shows. The list counts
# as marked only when it is a direct anyOf branch of a marked wrapper with such a branch; a
# marker on any farther ancestor does not mark it.
if openapi 'def marked: to_entries | any((.key | test("^x-[a-z0-9]+-open-enum$")) and .value == true);
    def open_branch: . == true
      or (type == "object" and ((keys - ["type", "title", "description"]) | length) == 0
        and ([.type // empty] | flatten | length == 0 or any(. != "null")));
    def open_wrapper: marked and (.anyOf | type) == "array" and (.anyOf | any(open_branch));
    . as $d
    | [paths(type == "object" and (.enum | type) == "array" and (.enum | length) > 0)] as $e
    | ($e | length) > 0
      and ($e | all(. as $p
        | ($d | getpath($p) | marked)
          or (($p | length) >= 2 and $p[-2] == "anyOf" and ($p[-1] | type) == "number"
            and ($d | getpath($p[:-2]) | open_wrapper))))'; then
  proposed "5E.2" true "every enum carries x-<app>-open-enum: true, beside its list or on its anyOf wrapper"
else
  proposed "5E.2" false "openapi.json has no enum, or an enum marked neither beside its list nor on an anyOf wrapper with an open branch"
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
