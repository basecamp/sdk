# SDK Rubric

Standards for Basecamp SDK repositories. Every SDK — whether multi-language or single-language — is scored against this rubric.

## Profiles

| Profile | Criteria | Critical | Static | Conformance | Manual |
|---------|----------|----------|--------|-------------|--------|
| **Full SDK** | 111 | 10 | 56 | 28 | 27 |
| **Single-language** | 96 | 9 | 45 | 26 | 25 |

Tier 5 (Runtime Integration) is proposed while its sources are unmerged: its criteria are scored `na` and the counted figures are those above less Tier 5 (91 / 76).

## Evidence Types

| Type | Verified by |
|------|-------------|
| `static` | `rubric-check` action — file existence, pattern grep, structural check |
| `conformance` | `conformance-run` action — behavioral test must pass |
| `manual` | `rubric-audit` skill or human review. Produces `rubric-audit.json` artifact |

## Must-Pass Criteria

Non-negotiable gates. `make release` checks `rubric-audit.json` for manual must-pass criteria.

| # | Criterion | Profile | Evidence |
|---|-----------|---------|----------|
| 1A.1 | Smithy validates | all | static |
| 1A.2 | OpenAPI derived from Smithy | all | static |
| 1A.6 | No hand-written API methods | multi | manual |
| 1C.3 | No manual path construction | all | manual |
| 2A.1 | Structured error type | all | static |
| 2A.3 | HTTP→error code mapping | all | conformance |
| 2B.4 | POST not retried | all | conformance |
| 2C.5 | Cross-origin pagination rejection | all | conformance |
| 3C.1 | HTTPS enforcement | all | conformance |
| 4A.1 | Smithy→OpenAPI freshness check | all | static |

Full SDK: 10 critical (4 static, 4 conformance, 2 manual). Single-language: 9 (1A.6 excluded; 4 static, 4 conformance, 1 manual).

## Manual Audit Artifact

`rubric-audit.json` is a required file in the repo root, produced by the `rubric-audit` skill or human review.

```json
{
  "profile": "full-sdk",
  "date": "2026-03-04",
  "reviewer": "agent:rubric-audit",
  "criteria": {
    "1A.6": { "pass": true, "note": "All 175 operations generated" },
    "1B.2": { "pass": true },
    "1C.3": { "pass": true, "note": "No fmt.Sprintf with paths found" }
  }
}
```

`make release` validates: (1) file exists, (2) all must-pass manual criteria present and passing, (3) date within 30 days.

## Conformance Skip & Waiver Policy

Conformance runners may skip tests where an SDK's architecture intentionally diverges from the tested behavior. Skips affect scoring mechanically:

**Critical criteria:** A skip on a critical criterion counts as a **fail**. Critical criteria cannot be waived. The test must either pass or the SDK must be fixed. `make release` blocks on any critical skip.

**Non-critical criteria:** A skip on a non-critical criterion counts as a **0** (not scored) unless a waiver is recorded. A waiver converts the skip to a **pass with note** for scoring purposes.

### Recording a waiver

Waivers are recorded in `rubric-audit.json` alongside manual criteria:

```json
{
  "2B.3": {
    "pass": true,
    "waiver": true,
    "note": "Ruby SDK only retries GET; PUT/DELETE retry omitted by design",
    "language": "ruby"
  }
}
```

Requirements for a valid waiver:
1. The criterion is **not** critical (critical criteria cannot be waived)
2. The `note` field explains the architectural reason for the divergence
3. The `language` field identifies which SDK(s) the waiver applies to
4. A human reviewer has approved the waiver (reviewer field in rubric-audit.json)

### Current known skips

| Test | Language | Criterion | Critical | Status |
|------|----------|-----------|----------|--------|
| Same-origin pagination (consumer-driven) | Go | 3C.6 | no | waiver-eligible |
| GET retries on 503 (chained retry architecture) | TS | 2B.1 | no | waiver-eligible |
| PUT/DELETE retry (only retries GET) | Ruby | 2B.3 | no | waiver-eligible |
| X-Total-Count metadata (paginate doesn't expose) | Ruby | 2C.2 | no | waiver-eligible |

No critical criteria are skipped in any language.

---

## Tier 1: API Fidelity

16 criteria (single-language: 13)

### 1A. Spec Conformance (7; single-language: 5)

| # | Criterion | Profile | Critical | Evidence |
|---|-----------|---------|----------|----------|
| 1A.1 | Smithy spec exists and validates clean | all | yes | static |
| 1A.2 | OpenAPI generated from Smithy, not hand-edited | all | yes | static |
| 1A.3 | Behavior model generated from Smithy annotations | all | | static |
| 1A.4 | All operations tagged for service grouping | all | | static |
| 1A.5 | API provenance tracks upstream sync point | all | | static |
| 1A.6 | No hand-written API methods; all ops generated | multi | yes | manual |
| 1A.7 | Service generator mappings cover all tagged operations | multi | | static |

### 1B. Type Fidelity (6; single-language: 5)

| # | Criterion | Profile | Critical | Evidence |
|---|-----------|---------|----------|----------|
| 1B.1 | Generated types match OpenAPI schema | all | | static |
| 1B.2 | Request/response body types generated, not hand-constructed | all | | manual |
| 1B.3 | Path parameters use correct types (int64 for IDs) | all | | static |
| 1B.4 | Optional fields nullable/optional in all languages | multi | | manual |
| 1B.5 | Date types use ISO 8601 where spec declares date | all | | manual |
| 1B.6 | Large integer ID preservation (no float64 truncation) | all | | conformance |

### 1C. Path Correctness (3)

| # | Criterion | Profile | Critical | Evidence |
|---|-----------|---------|----------|----------|
| 1C.1 | All API paths match upstream documentation | all | | manual |
| 1C.2 | Account ID scoping applied correctly | all | | conformance |
| 1C.3 | No manual path construction | all | yes | manual |

---

## Tier 2: Behavioral Contracts

27 criteria (single-language: 25)

### 2A. Error Handling (8)

| # | Criterion | Profile | Critical | Evidence |
|---|-----------|---------|----------|----------|
| 2A.1 | Structured error type: code, message, hint, httpStatus, retryable | all | yes | static |
| 2A.2 | Error codes: auth_required, forbidden, not_found, rate_limit, validation, network, api_error, usage | all | | static |
| 2A.3 | HTTP status→error code mapping: 401→auth, 403→forbidden, 404→not_found, 422→validation, 429→rate_limit, 5xx→api_error | all | yes | conformance |
| 2A.4 | Retryable flag set for 429, 503, network errors | all | | conformance |
| 2A.5 | Retry-After header parsed (seconds + HTTP-date) | all | | conformance |
| 2A.6 | Error body truncated to prevent unbounded memory | all | | manual |
| 2A.7 | Request ID extracted from X-Request-Id header | all | | conformance |
| 2A.8 | Exit codes for CLI integration (0-8 mapping) | all | | static |

### 2B. Retry & Idempotency (7; single-language: 6)

| # | Criterion | Profile | Critical | Evidence |
|---|-----------|---------|----------|----------|
| 2B.1 | GET/HEAD retried on 503 with exponential backoff | all | | conformance |
| 2B.2 | GET/HEAD retried on 429 with Retry-After delay | all | | conformance |
| 2B.3 | PUT/DELETE retried (naturally idempotent) | all | | conformance |
| 2B.4 | POST NOT retried unless explicitly idempotent | all | yes | conformance |
| 2B.5 | 4xx client errors (401, 403, 404, 422) NOT retried | all | | conformance |
| 2B.6 | Max retry count configurable | all | | static |
| 2B.7 | Conformance tests pass for retry behavior | multi | | conformance |

### 2C. Pagination (7; single-language: 6)

| # | Criterion | Profile | Critical | Evidence |
|---|-----------|---------|----------|----------|
| 2C.1 | Link header `rel="next"` parsing | all | | conformance |
| 2C.2 | X-Total-Count header parsing | all | | conformance |
| 2C.3 | Automatic page following with safety cap | all | | conformance |
| 2C.4 | maxItems option to cap results | all | | conformance |
| 2C.5 | Cross-origin Link header rejection (SSRF prevention) | all | yes | conformance |
| 2C.6 | Truncation metadata exposed to caller | all | | conformance |
| 2C.7 | Conformance tests pass for pagination | multi | | conformance |

### 2D. Resilience (5)

| # | Criterion | Profile | Critical | Evidence |
|---|-----------|---------|----------|----------|
| 2D.1 | Circuit breaker with configurable thresholds | all | | static |
| 2D.2 | Bulkhead (concurrency limiter) | all | | static |
| 2D.3 | Client-side rate limiter (token bucket) | all | | static |
| 2D.4 | Retry-After header honored by rate limiter | all | | conformance |
| 2D.5 | Resilience patterns scope-isolated (per service.operation) | all | | manual |

---

## Tier 3: Developer Experience

21 criteria

### 3A. Authentication (8)

| # | Criterion | Profile | Critical | Evidence |
|---|-----------|---------|----------|----------|
| 3A.1 | APP_TOKEN env var bypasses OAuth | all | | static |
| 3A.2 | AuthStrategy interface (pluggable auth) | all | | static |
| 3A.3 | BearerAuth default strategy | all | | static |
| 3A.4 | OAuth PKCE discovery (well-known endpoint) | all | | manual |
| 3A.5 | OAuth PKCE code exchange | all | | manual |
| 3A.6 | Token auto-refresh with expiry buffer | all | | manual |
| 3A.7 | Credential storage (keyring preferred, file fallback 0600) | all | | static |
| 3A.8 | APP_NO_KEYRING env to disable keyring | all | | static |

### 3B. Observability (7)

| # | Criterion | Profile | Critical | Evidence |
|---|-----------|---------|----------|----------|
| 3B.1 | Hooks interface (operation + request level) | all | | static |
| 3B.2 | NoopHooks with zero overhead | all | | static |
| 3B.3 | ChainHooks combinator | all | | static |
| 3B.4 | slog/console hooks implementation | all | | static |
| 3B.5 | GatingHooks extension for resilience | all | | static |
| 3B.6 | OpenTelemetry hooks (optional add-on) | all | | static |
| 3B.7 | Prometheus hooks (optional add-on) | all | | static |

### 3C. Security (6)

| # | Criterion | Profile | Critical | Evidence |
|---|-----------|---------|----------|----------|
| 3C.1 | HTTPS enforcement for non-localhost | all | yes | conformance |
| 3C.2 | Response body size limits | all | | manual |
| 3C.3 | Error message truncation | all | | manual |
| 3C.4 | Sensitive header redaction for logging | all | | manual |
| 3C.5 | Webhook signature verification (HMAC-SHA256) | all | | static |
| 3C.6 | Same-origin validation for pagination URLs | all | | conformance |

---

## Tier 4: Infrastructure & Distribution

27 criteria (single-language: 17)

### 4A. Generation Pipeline (7; single-language: 4)

| # | Criterion | Profile | Critical | Evidence |
|---|-----------|---------|----------|----------|
| 4A.1 | Smithy→OpenAPI generation with freshness check | all | yes | static |
| 4A.2 | Behavior model generation with freshness check | all | | static |
| 4A.3 | Per-language service generation from OpenAPI | multi | | static |
| 4A.4 | Service drift detection (generated vs spec) | multi | | static |
| 4A.5 | API version sync across all language constants | multi | | static |
| 4A.6 | URL routes generation (Go route table) | all | | static |
| 4A.7 | Provenance sync to embedded artifacts | all | | static |

### 4B. Testing (7; single-language: 4)

| # | Criterion | Profile | Critical | Evidence |
|---|-----------|---------|----------|----------|
| 4B.1 | Unit tests per language with mock HTTP servers | all | | static |
| 4B.2 | Conformance tests defined in JSON | multi | | static |
| 4B.3 | Conformance runner per language | multi | | static |
| 4B.4 | Conformance tests in CI | multi | | static |
| 4B.5 | Every new operation requires tests (per AGENTS.md) | all | | manual |
| 4B.6 | Type checking per language (tsc, go vet, rubocop) | all | | static |
| 4B.7 | Linting per language | all | | static |

### 4C. Release & Distribution (7; single-language: 3)

| # | Criterion | Profile | Critical | Evidence |
|---|-----------|---------|----------|----------|
| 4C.1 | `make bump VERSION=x.y.z` bumps all languages atomically | multi | | static |
| 4C.2 | Per-language release workflows triggered by tag | multi | | static |
| 4C.3 | GitHub Release with auto-generated notes | all | | static |
| 4C.4 | Release idempotent (re-runnable) | all | | manual |
| 4C.5 | Version constants match across all SDKs | multi | | static |
| 4C.6 | Breaking change detection on PRs | all | | static |
| 4C.7 | Go sub-tag auto-derived from global tag, never force-moved | multi | | static |

### 4D. Developer Experience (6)

| # | Criterion | Profile | Critical | Evidence |
|---|-----------|---------|----------|----------|
| 4D.1 | README with quick-start, per-language examples | all | | static |
| 4D.2 | CONTRIBUTING.md with development workflow | all | | static |
| 4D.3 | AGENTS.md with hard rules, anti-patterns, pipeline | all | | static |
| 4D.4 | Makefile conforming to SDK Makefile convention | all | | static |
| 4D.5 | CI pipeline (test + lint + security + conformance + smithy-verify) | all | | static |
| 4D.6 | Dependabot configuration | all | | static |

---

## Tier 5: Runtime Integration

20 criteria (single-language: 20)

What an app with its own network runtime (a stale-while-revalidate cache, several signed-in identities, optimistic writes) or an agent or CLI needs from an SDK so it never hand-writes an API method over the models: read one page at a time, tell its own transport something about one call, put its own runtime above the SDK's retry and auth loop, ask for a cache-only or cached-then-fresh read, and get dates, enums and first-party operations described in the OpenAPI rather than guessed from names.

The contracts live in basecamp-sdk's `SPEC.md`, cited here by section name. While a section is still on an unmerged basecamp-sdk branch its criteria are **proposed** (the `Status:` line above each table, with the PR that carries it): reported in a scorecard, scored as `na`, and not counted toward a score until the PR merges and that line drops "proposed". In `rubric-audit.json` a proposed criterion is recorded as `{"pass": null, "na": true, "note": "proposed"}`. That keeps a contract still under review from failing every SDK's audit, and keeps the tier's shape visible before it binds.

Tier 5's conformance rows have no cases in this repository's `conformance/tests/` yet: they are on the basecamp-sdk branches each section names, and are ported here as each merges, which is also when the row stops being proposed.

The executor conformance suite (5C.3) ships inside each SDK and runs in its own tests, not in `conformance-run`, so its criteria are `manual` evidence: the audit reads the suite's report from the SDK's CI.

### 5A. Single-Page Reads (4)

Source: SPEC §8, "Single-Page Reads". Status: proposed (basecamp/basecamp-sdk#1139; fixture conventions in #1145).

| # | Criterion | Profile | Critical | Evidence |
|---|-----------|---------|----------|----------|
| 5A.1 | Every `Link`-paginated operation has a generated page sibling (`listPage`, `list_page`, `ListPage`) answering SPEC §8's `Page<T>` record: `items`, `next` (a plain-string continuation), `totalCount` (null when absent, unlike `ListMeta`), `hasNext` | all | | manual |
| 5A.2 | A page read sends exactly one request (plus the retries §7 allows a GET); a continuation is sent verbatim and wins over the call's filters and `page`; an empty one reads the first page | all | | conformance |
| 5A.3 | Continuations are checked at both ends: a `Link` off the request's origin is refused when the page is produced, and a continuation that is not absolute, not on the configured base URL's origin, or not on the exact path this call's own path parameters build (account included, query aside) is refused with `usage` before any request is sent | all | | conformance |
| 5A.4 | The walk and its page sibling share one code path: the same first request and the same next-link resolution and same-origin check | all | | manual |

### 5B. Per-Call Request Options (4)

Source: SPEC §13, "Per-Call Request Options". Status: proposed (basecamp/basecamp-sdk#1143).

| # | Criterion | Profile | Critical | Evidence |
|---|-----------|---------|----------|----------|
| 5B.1 | Every generated operation, and every composite that forwards them, accepts per-call request options in the language's idiom (Go: `context.Context`; Rust: a scoped client), defaulting to empty, and a call with the empty default behaves as before | all | | manual |
| 5B.2 | The caller's opaque values reach the transport unread, and its headers reach the wire, on every request the call makes: every retry attempt, the replay after a 401 refresh, and every page of a walk | all | | conformance |
| 5B.3 | A caller header naming an SDK-owned header (`Authorization`, `User-Agent`, `Accept`, `Content-Type`) or a transport header (`Host`, `Content-Length`, `Transfer-Encoding`, …), or carrying CR, LF or NUL, is refused with `usage` before any request is sent | all | | conformance |
| 5B.4 | Caller headers and `configure` never cross an origin: a redirect or download hop off the API origin drops them with `Authorization`, and a `configure` that changes the origin or method is refused | all | | manual |

### 5C. Request Executor (4)

Source: SPEC §13, "Request Executor". Status: proposed (basecamp-sdk branch `executor-seam`; no PR yet, Swift only at a checkpoint).

| # | Criterion | Profile | Critical | Evidence |
|---|-----------|---------|----------|----------|
| 5C.1 | A policy-free executor seam sits above the SDK's auth, retry and cache loop; the default executor is today's stack, public so an app can wrap it, and a client built without one behaves exactly as before | all | | manual |
| 5C.2 | Under an app executor the SDK adds no auth, no retry (one `execute` per call and per page), no cache and no redirect policy, and refuses at construction a Transport, HTTP client or cache given alongside it | all | | manual |
| 5C.3 | The SDK ships a public, test-framework-free executor conformance suite (`sends-as-given`, `statuses-pass-through`, `non-idempotent-once`, `cache-miss`, `streaming-body`, `cancellation`), and the default executor passes it in CI | all | | manual |
| 5C.4 | Executor outcomes map as the SPEC table says: `CacheMiss` → `cache_miss`, `Timeout` → retryable `network`, cancellation propagates unwrapped, any other failure → `network` with its cause | all | | manual |

### 5D. Cache Policy and Reactive Reads (3)

Source: SPEC §13, "Cache Policy and Reactive Reads"; SPEC §6, the `cache_miss` row and status mapping step 10. Status: proposed (basecamp-sdk branch `executor-seam`; the SDK store in basecamp/basecamp-sdk#1142).

The SPEC defines the policy key and `observe` for Swift, Kotlin and TypeScript, the languages apps with their own caches are written in. 5D.2 and 5D.3 are `na` in an SDK language the SPEC does not name; 5D.1 applies everywhere.

| # | Criterion | Profile | Critical | Evidence |
|---|-----------|---------|----------|----------|
| 5D.1 | `cache_miss` is an error code: a 504 answering a request that carried `Cache-Control: only-if-cached` maps to it, not retryable and never retried | all | | conformance |
| 5D.2 | A cache-policy request option (`default`, `cacheOnly`, `networkOnly`) under the SDK's own key, meaning RFC 9111's directives one request wide; with no SDK store it is sent as `Cache-Control`, and it reaches the transport or executor with the other options. An SDK store serving it is partitioned by credential or caller-given identity, so one identity's entry never answers, or lends validators to, another's request (#1142) | all | | manual |
| 5D.3 | `observe`, one generic cached-then-fresh combinator over any read that forwards its options: a cache emission when something is stored, a network emission that always comes (with `notModified`), stale-on-error, cancellation reaching the request in flight | all | | manual |

### 5E. Typed Dates and Open Enums (3)

Source: SPEC §10, "Date/Time Fields" and "Open Enums". Status: proposed (basecamp/basecamp-sdk#1140). Until the `WireFormatSchemaMapper` it adds is in this repository's `smithy-bare-arrays`, a seeded SDK has nothing to project the trait with; see `seed/spec/traits.smithy.tmpl`.

| # | Criterion | Profile | Critical | Evidence |
|---|-----------|---------|----------|----------|
| 5E.1 | The OpenAPI says which strings are dates: `format: date-time`, `format: date`, and `x-<app>-date-or-date-time` for the either-or form, projected from a Smithy `wireFormat` trait; generators read the format, never a field-name suffix | all | | static |
| 5E.2 | Every enum schema in the OpenAPI carries `x-<app>-open-enum: true`, and every SDK decodes a value outside the list without failing, keeps the raw string and re-encodes it unchanged | all | | static |
| 5E.3 | A calendar date decodes to a date-only type (never a midnight instant) and re-encodes as the same `YYYY-MM-DD`; instants with and without a fraction or offset decode; unknown and known enum values round-trip | all | | conformance |

### 5F. Internal Visibility (2)

Source: SPEC §5, "Internal Operations". Status: proposed (basecamp/basecamp-sdk#1144).

| # | Criterion | Profile | Critical | Evidence |
|---|-----------|---------|----------|----------|
| 5F.1 | A visibility trait emits `x-<app>-visibility: "internal"` (the only value) for first-party operations; an operation without it is public | all | | static |
| 5F.2 | Generators fail closed: each refuses to run, naming the operation, when a marked operation would land outside the one `Internal` service, an unmarked one inside it, or the extension holds another value | all | | manual |

### Pending (not counted)

- **Server-provided links** (link-addressed actions): SPEC §24, "Server-Provided Links" (traits `basecampLink` and `basecampLinkAction`, extensions `x-basecamp-link` and `x-basecamp-link-action`), on basecamp-sdk branch `hypermedia-links`, not yet pushed. It becomes proposed rows 5G once the SPEC text is there to cite.

---

## Totals

| Tier | All | Multi-only | Single-lang |
|------|-----|------------|-------------|
| T1: API Fidelity | 16 | 3 | 13 |
| T2: Behavioral Contracts | 27 | 2 | 25 |
| T3: Developer Experience | 21 | 0 | 21 |
| T4: Infrastructure | 27 | 10 | 17 |
| T5: Runtime Integration | 20 | 0 | 20 |
| **Total** | **111** | **15** | **96** |

Tier 5's 20 are all proposed today (see that tier), so a scorecard counts 91 (single-language: 76) until their sources merge.

---

## Scoring

### Full SDK

```markdown
## Scorecard: [SDK Name] (Full SDK)

| Tier | Score | Max | Critical |
|------|-------|-----|----------|
| T1: API Fidelity | /16 | 16 | /4 |
| T2: Behavioral Contracts | /27 | 27 | /4 |
| T3: Developer Experience | /21 | 21 | /1 |
| T4: Infrastructure | /27 | 27 | /1 |
| T5: Runtime Integration | /0 | 0 | /0 |
| **Total** | **/91** | **91** | **10/10** |

These are the counted figures while all of Tier 5 is proposed. As each Tier 5 criterion binds, add it to T5's Score and Max, the total and its evidence count; with every one binding they read /20, /111 and /56 static, /28 conformance, /27 manual.

Evidence: /53 static, /22 conformance, /16 manual
Proposed (scored na, not counted): N
Waivers: N (0 critical, N non-critical)
Audit artifact: rubric-audit.json [present|missing] [fresh|stale]
```

### Single-language SDK

```markdown
## Scorecard: [SDK Name] (Single-language)

| Tier | Score | Max | Critical |
|------|-------|-----|----------|
| T1: API Fidelity | /13 | 13 | /3 |
| T2: Behavioral Contracts | /25 | 25 | /4 |
| T3: Developer Experience | /21 | 21 | /1 |
| T4: Infrastructure | /17 | 17 | /1 |
| T5: Runtime Integration | /0 | 0 | /0 |
| **Total** | **/76** | **76** | **9/9** |

These are the counted figures while all of Tier 5 is proposed. As each Tier 5 criterion binds, add it to T5's Score and Max, the total and its evidence count; with every one binding they read /20, /96 and /45 static, /26 conformance, /25 manual.

Evidence: /42 static, /20 conformance, /14 manual
Proposed (scored na, not counted): N
Waivers: N (0 critical, N non-critical)
Audit artifact: rubric-audit.json [present|missing] [fresh|stale]
```
