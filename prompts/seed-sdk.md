# Seed SDK

Bootstrap a new SDK repository from seed templates.

## Prerequisites

- Smithy CLI installed
- Target language toolchains installed
- `basecamp/sdk` repo available locally

## Language Selection

Decide which languages to include based on the target audience:

| Platform target | Languages | Profile |
|-----------------|-----------|---------|
| Web + server + mobile | Go, TypeScript, Ruby, Swift, Kotlin, Rust | full-sdk |
| Web + server + native tooling | Go, TypeScript, Ruby, Rust | full-sdk |
| Web + server | Go, TypeScript, Ruby | full-sdk |
| Single platform (e.g., CLI tool) | One of the above | single-language |

The profile determines which rubric criteria apply (111 for full-sdk, 96 for single-language; 91 and 76 are counted while Tier 5 is proposed). Choose the minimal set that covers your deployment surface, then add languages later if needed.

The Makefile records the choice as `SDK_LANGUAGES`, a list of target prefixes
(`go ts rb swift kt rs` is the full set), and `make check`, `make generate-services`,
`make conformance` and `make clean` range over it; per-language targets for languages
outside the list still exist and still fail. Set it in Phase 3, and keep the
`conformance` matrix in `.github/workflows/test.yml` to the same languages in Phase 5.

## Template Variable Reference

All `.tmpl` files use Go template syntax. Replace these placeholders before renaming:

| Placeholder | Description | Example |
|-------------|-------------|---------|
| `{{.AppName}}` | Lowercase app identifier, used in code namespaces and paths | `hey`, `fizzy`, `bc4` |
| `{{.AppTitle}}` | Title-case app name for display, class prefixes, README | `HEY`, `Fizzy`, `Basecamp` |
| `{{.ModulePath}}` | Go module import path | `github.com/basecamp/hey-sdk` |
| `{{.NpmScope}}` | npm scope for TypeScript package | `@basecamp` |
| `{{.NpmPackage}}` | Full npm package name | `@basecamp/hey` |
| `{{.RubyGem}}` | Ruby gem name | `hey-sdk` |
| `{{.RubyModule}}` | Ruby module name | `Hey` |
| `{{.SwiftPackage}}` | Swift package name | `Hey` |
| `{{.KotlinPackage}}` | Kotlin Gradle module name | `hey-sdk` |
| `{{.GithubOrg}}` | GitHub organization | `basecamp` |
| `{{.GithubRepo}}` | GitHub repository name | `hey-sdk` |
| `{{.AccountId}}` | Default account ID used in path templates | `12345` |

Verify every placeholder is replaced: `grep -r '{{\..*}}' .` should return zero results after substitution.

## Generation Order

Files have dependencies. Follow this order to avoid broken intermediate states.

### Phase 1: Repository skeleton

These files have no inter-dependencies.

1. `.editorconfig` -- copy directly (no `.tmpl`)
2. `.gitignore.tmpl` -> `.gitignore`
3. `AGENTS.md.tmpl` -> `AGENTS.md`
4. `CONTRIBUTING.md.tmpl` -> `CONTRIBUTING.md`
5. `README.md.tmpl` -> `README.md`
6. `SPEC.md.tmpl` -> `SPEC.md` (a skeleton of the Runtime Integration contracts; fill each section in as the SDK implements it)

**Checkpoint:** `git init && git add -A` succeeds. No template syntax in any file.

### Phase 2: Smithy spec

The spec drives everything downstream.

1. `spec/smithy-build.json` -- copy directly
2. `spec/traits.smithy.tmpl` -> `spec/model/traits.smithy`
3. Add your service model to `spec/model/` (operations, shapes)

**Checkpoint:** `cd spec && smithy validate` exits 0.

### Phase 3: Build pipeline

1. `Makefile.tmpl` -> `Makefile`, then set `SDK_LANGUAGES` at the top to the prefixes of
   the languages chosen above
2. `scripts/` -- copy build helper scripts

**Checkpoint:** `make smithy-build` produces `openapi.json`.

### Phase 4: Per-language SDKs

Initialize each language in parallel -- they are independent of each other. The seed
ships no generator for any language: each `<prefix>-generate-services` recipe names an
artifact the scaffold step has to produce, and `scripts/check-generate-targets.sh
<prefix>` runs the target only after asserting that artifact exists and the target's
plan invokes it, so a scaffold that quietly produced nothing fails there rather than
at the first spec change.

#### Go
1. Copy `seed/go/` into `go/`
2. `cd go && go mod init {{.ModulePath}}`
3. Scaffold client, error types, service base, and the generator at `go/cmd/generate-services/`
4. `scripts/check-generate-targets.sh go` (runs `make go-generate-services`)

**Checkpoint:** `make go-check` passes (format + vet + test).

#### TypeScript
1. Copy `seed/typescript/` into `typescript/`
2. `cd typescript && npm init --scope={{.NpmScope}}`
3. Scaffold client, error types, service base, and the generator at `typescript/scripts/generate-services.ts`
4. `scripts/check-generate-targets.sh ts` (runs `make ts-generate-services`)

**Checkpoint:** `make ts-check` passes (tsc + lint + test).

#### Ruby
1. Copy `seed/ruby/` into `ruby/`
2. `cd ruby && bundle init`
3. Scaffold client, error types, service base, and the generator at `ruby/scripts/generate-services.rb`
4. `scripts/check-generate-targets.sh rb` (runs `make rb-generate-services`)

**Checkpoint:** `make rb-check` passes (rubocop + test).

#### Swift
1. Copy `seed/swift/` into `swift/`
2. Initialize `Package.swift`
3. Scaffold client, error types, service base, and `swift/Makefile` with a `generate`
   target that runs the generator with `swift run` -- the root `swift-generate-services`
   delegates to it
4. `scripts/check-generate-targets.sh swift` (runs `make swift-generate-services`)

**Checkpoint:** `swift build && swift test` pass.

#### Kotlin
1. Copy `seed/kotlin/` into `kotlin/`
2. Initialize `build.gradle.kts`
3. Scaffold client, error types, service base, and the generator at `kotlin/generator/`
4. `scripts/check-generate-targets.sh kt` (runs `make kt-generate-services`)

**Checkpoint:** `./gradlew build` passes.

#### Rust
1. Copy `seed/rust/` into `rust/`. Unlike the other scaffolds this is a complete,
   compilable crate (`rust/sdk/`) with an empty `src/generated/` tree; the runtime —
   client, auth, errors, hooks, retry, pagination, security — is already there.
2. Port `rust/generator` from basecamp/basecamp-sdk, add `"generator"` to `members` in
   `rust/Cargo.toml`, and adapt its `names.toml`. Rename the types it emits to the seed's:
   walks return `WalkPage<…>` here, where basecamp-sdk's generator writes `Page<…>`, and
   SPEC §8's page siblings return `Page<…>`, where it writes `PageRead<…>`.
3. `cd rust && cargo generate-lockfile` and commit `Cargo.lock`. Every `rs-*` target
   passes `--locked`, so the lockfile must already know the generator: one generated
   before the workspace gained that member fails the next step with "the lock file
   needs to be updated but --locked was passed".
4. `scripts/check-generate-targets.sh rs` (runs `make rs-generate-services`)

**Checkpoint:** `make rs-check` passes (fmt + clippy + tests + docs + deny + drift +
publish dry-run). Before the generator exists, `cd rust && cargo test && cargo publish
--dry-run` already pass on the scaffold as shipped.

### Phase 5: Conformance & CI

1. Copy `conformance/` from this repo (tests + schema)
2. Initialize per-language conformance runners
3. Copy `.github/` workflow templates; trim the `conformance` matrix in `test.yml` to
   the languages in `SDK_LANGUAGES`
4. `rubric-audit.json` -- create initial audit with profile and date

**Checkpoint:** `make conformance` runs (tests may fail -- that's the gap to close).

### Phase 6: Full verification

```bash
make check       # smithy-check + generate-services-check + the profile's lang checks + conformance + audit-check
```

All checks must pass before the first commit to main.

## Post-Bootstrap Verification

Run these per-language to confirm the SDK is functional end-to-end:

| Language | Smoke test |
|----------|------------|
| Go | `cd go && go build ./... && go test ./...` |
| TypeScript | `cd typescript && npm run build && npm test` |
| Ruby | `cd ruby && bundle exec rake` |
| Swift | `cd swift && swift build && swift test` |
| Kotlin | `cd kotlin && ./gradlew build` |
| Rust | `cd rust && cargo build --workspace --locked && cargo test --workspace --locked` |

Then cross-language:

```bash
scripts/check-generate-targets.sh   # Every generate target in the profile runs, against a real generator
make conformance                    # Conformance tests for the profile's languages
make audit-check                    # rubric-audit.json exists, fresh, must-pass criteria met
```

Finally, run the `rubric-audit` skill to establish a baseline score and identify gaps to close.

## Post-Bootstrap Setup

- Set up GitHub repository secrets for publishing
- Rust publishes with no stored secret: create the `release-crates` environment
  (restricted to `v*` tags, required reviewers), then do the one-time manual first
  publish and Trusted Publishing setup in CONTRIBUTING.md before the first `make release`
- Enable branch protection on main
- Configure Dependabot via `.github/dependabot.yml`
- Run `rubric-audit` skill to establish baseline score
- Use [close-gap.md](close-gap.md) to systematically address failing criteria