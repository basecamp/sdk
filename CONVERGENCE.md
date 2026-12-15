# Convergence

Where basecamp-sdk, fizzy-sdk and hey-sdk stand against the contracts the rubric's Tier 5
(Runtime Integration) scores, and the path for each to converge. Facts only, each with the
ref it was read from; a branch named here is unmerged unless it says otherwise. The
contracts themselves are basecamp-sdk's `SPEC.md` sections, cited by name in `RUBRIC.md`.

Read as of 2026-12-04: basecamp-sdk `main` and its branches `page-reads` (#1139),
`request-options` (#1143), `executor-seam`, `typed-dates-open-enums` (#1140),
`internal-endpoints` (#1144) and `conformance-walk-pins` (#1145); fizzy-sdk `main` and
`page-reads` (#265); hey-sdk `main`.

## Single-page reads: the `Page<T>` record

SPEC §8, "Single-Page Reads": a page sibling per `Link`-paginated operation answering
`Page<T>` with `items`, `next` (the absolute URL of the next page, as an opaque string),
`totalCount` and `hasNext`.

| SDK | Where it stands | Ref |
|-----|-----------------|-----|
| basecamp-sdk | `Page<T>` in TypeScript, Swift, Kotlin, Go, Python and Ruby. **Rust names the record `PageRead<T>`** because `Page<T>` was already the walk's public cursor, and renaming it would break every walking caller. | #1139: `typescript/src/pagination.ts`, `swift/Sources/Basecamp/Pagination.swift`, `kotlin/sdk/src/commonMain/kotlin/com/basecamp/sdk/Pagination.kt`, `go/pkg/basecamp/page.go`, `python/src/basecamp/_pagination.py`, `ruby/lib/basecamp/page.rb`; `rust/basecamp-sdk/src/pagination.rs` (`pub struct PageRead`, and its doc comment) |
| fizzy-sdk | `Page<T>` with `items`, `next`, `totalCount` in Kotlin, Swift, TypeScript, Ruby and Go. **Rust keeps one `Page<T>`**: the walk's page, whose `list()` already returned `Page<Vec<T>>`, gains `next()`, and each `*_page(.., continuation)` sibling returns that same `Page<Vec<T>>` (a `value`, not `items`). | #265: `rust/fizzy-sdk/src/pagination.rs`, `rust/fizzy-sdk/src/generated/services/boards.rs` (`list_page`) |
| hey-sdk | No page siblings. `Page<Value>` in Swift, Kotlin and Rust is the walk's page: `value` (the whole response), `nextURL`, **`nextPage`** (the `page` query value of the next link, to pass as `page` on the same read), **`nextCursor`** (a last page's `Link` that carries no page parameter: where a change feed says to poll next) and `totalCount`. TypeScript answers `ApiResponse` with `totalCount`, `nextPage` and `nextUrl`. Go has only the walks (`GetAll`, `GetAllWithLimit`, `FollowPagination`). | `main`: `swift/Sources/Hey/Page.swift`, `kotlin/sdk/src/commonMain/kotlin/com/basecamp/hey/Pagination.kt`, `rust/hey-sdk/src/pagination.rs`, `typescript/src/protocol.ts`, `go/pkg/hey/pagination.go` |
| seed | `Page<T>` is the record (`items`, `next`, `total_count`); the walk's cursor is `WalkPage<T>`, so a new SDK is not born with basecamp-sdk's Rust collision. | this repo: `seed/rust/sdk/src/pagination.rs.tmpl` |

Path to converge:

- **basecamp-sdk Rust `PageRead`** is a legacy divergence. It can move to the shared name in
  a breaking release by renaming the walk's `Page<T>` (the seed's `WalkPage<T>`) and
  `PageRead<T>` to `Page<T>` together; until then its docs say which is which.
- **fizzy-sdk Rust** answers a sibling with the walk's type. Converging means a record with
  `items` beside the walk's type, which in fizzy's Rust crate is the same rename question:
  the walk's `Page` would become `WalkPage` in a breaking release.
- **hey-sdk** has the most to decide. Its walk type already holds the name `Page` in three
  languages, so adding SPEC §8's record hits the same collision. Its cursor fields differ in
  kind, not just name: `nextPage` is a page parameter value the caller passes back as
  `page`, where the SPEC's `next` is an absolute URL passed back verbatim and origin-checked;
  and `nextCursor` (a sync bookmark on a feed's last page) has no SPEC §8 counterpart, the
  nearest being §23's cursor operations, which get no page sibling at all. hey-sdk's ADR-002
  (`docs/decisions/adr-002-pagination-contract.md`) records why sync bookmarks are response
  fields, not pagination.

## Per-call request options

SPEC §13, "Per-Call Request Options" (#1143): `RequestOptions` carrying opaque caller values
to the transport, plus caller headers, `configure`, and TypeScript's `signal`.

| SDK | Where it stands | Ref |
|-----|-----------------|-----|
| basecamp-sdk | All seven SDKs, on the branch. | #1143 |
| fizzy-sdk | None on generated operations. **Rust already exports a `RequestOptions`** for raw calls, with a different meaning: `no_retry` and `idempotent`, which the SDK itself reads to change retry policy. | `main`: `rust/fizzy-sdk/src/client.rs` (`pub struct RequestOptions`), `rust/fizzy-sdk/src/raw.rs` |
| hey-sdk | **TypeScript already exports a `RequestOptions`**: `signal` (the SPEC's field) and `format: "json"` (ask Rails for the explicit `.json` route), passed to its `Transport.execute`. Swift and Kotlin have a per-call `noCache()` on their operation builders, the nearest thing to the SPEC's `networkOnly` cache policy. | `main`: `typescript/src/protocol.ts` (`interface RequestOptions`), `kotlin/sdk/src/commonMain/kotlin/com/basecamp/hey/Operation.kt` (`fun noCache`), `swift/Sources/Hey/HeyOperation.swift` (`func noCache`) |

Path to converge: no renames now. Both existing types can become the shared `RequestOptions`
rather than a second one beside it. hey's `signal` already is a SPEC field; `format` can be
a value under a key hey owns. fizzy's `no_retry` and `idempotent` are read by the SDK, which
the SPEC allows only for fields a SPEC section names as universal, so they need either such a
section or a move to the executor (an app that wants its own retry policy is the case §13's
"Request Executor" exists for). hey's `noCache()` maps to the `networkOnly` policy.

## Request executor, cache policy and reactive reads

SPEC §13, "Request Executor" and "Cache Policy and Reactive Reads"; SPEC §6 `cache_miss`.
On basecamp-sdk's `executor-seam` branch, which has Swift only so far, and the SDK store on
#1142.

- **fizzy-sdk** and **hey-sdk**: no executor seam, cache-policy option or `observe` on
  `main`. A content search for `RequestExecutor`, `CachePolicy` and `cache_miss` finds only
  hey-sdk Swift's `URLSessionConfiguration.requestCachePolicy`, Foundation's own setting
  (`swift/Sources/Hey/URLSessionTransport.swift`).
- **hey-sdk** has a pluggable response cache (`ResponseCache`, `InMemoryCache`, and in Rust
  `FileCache`): `swift/Sources/Hey/Cache.swift`, `kotlin/sdk/src/commonMain/kotlin/com/basecamp/hey/Cache.kt`,
  `rust/hey-sdk/src/cache.rs`. **fizzy-sdk** has ETag caches in Go, TypeScript, Swift, Kotlin,
  Ruby and Rust (`go/pkg/fizzy/cache.go`, `typescript/src/cache/etag-cache.ts`,
  `swift/Sources/Fizzy/HTTP/ETagCache.swift`,
  `kotlin/sdk/src/commonMain/kotlin/com/basecamp/fizzy/http/ETagCache.kt`,
  `ruby/lib/fizzy/cache.rb`, `rust/fizzy-sdk/src/cache.rs`).

Path to converge: wait for the executor to merge in basecamp-sdk with more than one language;
then each port puts its existing cache beneath the default executor, as SPEC §13 places
basecamp-sdk's.

## Typed dates, open enums and internal visibility

SPEC §10, "Date/Time Fields" and "Open Enums" (#1140); SPEC §5, "Internal Operations" (#1144).

- Neither fizzy-sdk nor hey-sdk carries a wire-format trait, an open-enum extension or a
  visibility trait on `main` (`spec/fizzy-traits.smithy`, `spec/hey-traits.smithy`).
- basecamp-sdk's `WireFormatSchemaMapper` on #1140 writes `x-basecamp-date-or-date-time` and
  `x-basecamp-open-enum` as constants
  (`spec/smithy-bare-arrays/src/main/java/com/basecamp/smithy/WireFormatSchemaMapper.java`).
  Shared through this repo's `smithy-bare-arrays`, it needs the prefix as a setting first
  (a follow-up, not yet raised on #1140).
- The seed carries `{{.AppName}}WireFormat` and `{{.AppName}}Visibility`
  (`seed/spec/traits.smithy.tmpl`), the first inert until the mapper is here.

## Conformance schemas

Three copies of the case schema, diverging:

- **this repo** `conformance/schema.json`: the shared one, with `requestQueryAbsent`,
  `foreignRequestCount` and `{{foreignOrigin}}` from #1145 and the `developmentHttpHosts`
  override. Its objects are closed, and CI (`hack/check-conformance.py`) validates every case
  against it. `security.json`'s redirect and development-host cases use those fields, which
  the runners here do not implement yet.
- **basecamp-sdk** `conformance/schema.json`: ahead of this repo on `main` (`mode`/`live` and
  `liveAssertions`, `networkError`, `errorRaised`, `headerAbsent`, `requestMethod`,
  `requestBody`, `requestBodyAbsent`, `index`, the `path`-required rule, `page` and
  `maxRetries` overrides), and further on its branches (`continuation`/`followNext` on #1139,
  `requestOptions` on #1143 and `executor-seam`).
- **fizzy-sdk** `conformance/schema.json`: its own shape (a file is an array of cases).
- **hey-sdk** has no schema file; its TypeScript runner carries the contract
  (`conformance/runner/typescript/contract.ts`).

Path to converge: bring basecamp-sdk's merged `main` fields here as one change, then let each
branch's fields follow as they merge, so this file stops trailing the SDK that writes most
of the cases.

## Server-provided links

Pending: basecamp-sdk SPEC §24, "Server-Provided Links", on branch `hypermedia-links`, not
yet pushed. Nothing to compare until it is.
