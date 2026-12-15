#!/usr/bin/env python3
"""Validate every conformance case against conformance/schema.json.

Each conformance/tests/*.json file is an array of cases; each case must validate
against the case schema. A field the schema does not name (a misspelled override,
an assertion type no runner knows) fails here rather than being skipped silently
by a runner, which would leave the case testing something other than it says.

Also checks that every {{token}} in a mock response header is one the schema
defines, and that case names are unique within a file (runners report by name).

Usage: hack/check-conformance.py [ROOT]   (ROOT defaults to the repository root)
Needs: jsonschema (CI pins it in hack/check-conformance.requirements.txt).
"""
import json
import pathlib
import re
import sys

from jsonschema import Draft202012Validator

KNOWN_TOKENS = {"{{foreignOrigin}}"}
TOKEN = re.compile(r"\{\{[^}]*\}\}")


def main() -> int:
    root = pathlib.Path(sys.argv[1] if len(sys.argv) > 1 else pathlib.Path(__file__).resolve().parent.parent)
    schema = json.loads((root / "conformance/schema.json").read_text())
    Draft202012Validator.check_schema(schema)
    validator = Draft202012Validator(schema)

    problems = []
    files = sorted((root / "conformance/tests").glob("*.json"))
    if not files:
        problems.append("no conformance/tests/*.json files found")
    for path in files:
        rel = path.relative_to(root)
        try:
            cases = json.loads(path.read_text())
        except json.JSONDecodeError as e:
            problems.append(f"{rel}: not JSON: {e}")
            continue
        if not isinstance(cases, list):
            problems.append(f"{rel}: top level must be an array of cases")
            continue
        seen = set()
        for i, case in enumerate(cases):
            label = f"{rel}[{i}]" + (f" {case.get('name')!r}" if isinstance(case, dict) else "")
            errors = sorted(validator.iter_errors(case), key=lambda e: list(e.absolute_path))
            for error in errors:
                where = "/".join(str(p) for p in error.absolute_path) or "(case)"
                problems.append(f"{label}: {where}: {error.message}")
            # The checks below read fields by their schema types, so they run only on a
            # case the schema accepts.
            if errors:
                continue
            name = case.get("name")
            if name in seen:
                problems.append(f"{label}: duplicate case name")
            seen.add(name)
            for response in case.get("mockResponses") or []:
                for header, value in ((response or {}).get("headers") or {}).items():
                    text = value if isinstance(value, str) else ""
                    for token in TOKEN.findall(text):
                        if token not in KNOWN_TOKENS:
                            problems.append(f"{label}: header {header}: unknown token {token}")
                    # A malformed token ({{foreignOrign}/x, {{foreignOrigin) matches nothing
                    # above, so any brace left once the well-formed tokens are gone is one.
                    rest = TOKEN.sub("", text)
                    if "{{" in rest or "}}" in rest:
                        problems.append(f"{label}: header {header}: malformed {{{{token}}}} in {text!r}")

    for problem in problems:
        print(f"::error::{problem}")
    count = sum(len(json.loads(p.read_text())) for p in files if p.read_text().lstrip().startswith("["))
    print(f"{len(files)} files, {count} cases, {len(problems)} problems")
    return 1 if problems else 0


if __name__ == "__main__":
    sys.exit(main())
