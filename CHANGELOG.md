# Changelog

All notable product milestones for Decision Brief Engine are documented here.

This project uses pre-1.0 versioning (`v0.x.y`) for capability milestones rather than strict mature semver guarantees. See [docs/project/release-process.md](docs/project/release-process.md) for tagging and release guidance.

## [Unreleased]

### Planned

- Add long-input browser inference under #166.
- Improve bounded Capture quality retry effectiveness under #162.
- Add user-visible cancellation during browser generation.

## v0.4.1 — Browser Inference Restoration

**Release date pending**

v0.4.1 prepares a corrected release bundle that keeps Mock as the default while preserving the existing opt-in browser inference path. Fresh signing and publication from the final v0.4.1 source remain pending.

### Fixed

- Restored the fixed build profile's WebGPU opt-in with the existing `Qwen3.5-4B-q4f16_1-MLC` model and split-stage generation; browser diagnostics remain disabled (#204).
- Added regression tests for Mock default, stored preferences, disabled features, the Ollama lock and rendered mode controls. Existing unit-test scenarios isolate their environment without changing generation or quality expectations.

### Validation evidence

- The merged recipe fix passed [main CI](https://github.com/this-side-down/decision-brief-engine/actions/runs/47058146648) with 633 tests, typecheck and build; advisory Chainguard Checks also passed.
- [Unsigned fixed-profile validation](https://github.com/this-side-down/decision-brief-engine/actions/runs/47056816911) passed all 65 release-tool tests without skips. This is validation of the recipe fix, not a signed v0.4.1 release artifact.

### Runtime posture

- Production remains temporarily on the retained v0.3.3 deployment with Mock default and explicit browser-model download consent.
- Published v0.4.0 Mock-only assets remain immutable. A corrected signed release and any production promotion require later review and verification.
- No new model, dependency, generation algorithm or quality threshold is introduced.

## v0.4.0 — Verifiable Release Bundles

**2026-12-01**

v0.4.0 added a separately downloadable compiled Mock web bundle with signed build provenance and verification tools. Its final source, archive and published-asset verification are recorded in the [published release](https://github.com/this-side-down/decision-brief-engine/releases/tag/v0.4.0).

### Added

- A fixed GitHub-hosted release build with a bounded static-file archive, archive checksum and safe inventory checker. The archive includes the project MIT license notice as canonical LF bytes in `dist/LICENSE.txt`; inspection requires its presence and integrity.
- A main-only signing route that isolates GitHub OIDC authority from application and dependency execution, followed by verification against the GitHub issuer, repository, builder, source commit and hosted-runner policy.
- Consumer verification instructions and a scoped SLSA 1.2 Build assessment with real signed-checkpoint evidence and explicit platform assumptions.
- An opt-in `--fail-on-quality` evaluator flag: product-quality failures return exit `3` while preserving parseable JSON and the existing report-only default (#196).
- Optional Chainguard Checks and a Node 22 Workspace for the strict Mock evaluator and full project check (#197).

### Validation evidence

- [Main CI](https://github.com/this-side-down/decision-brief-engine/actions/runs/46817429341) and advisory Chainguard Checks passed at `799463cd914c75fc74db0567db1a61cf2490d467`.
- The [approved signing run](https://github.com/this-side-down/decision-brief-engine/actions/runs/46818063908) built, signed and verified a historical checkpoint whose source still reported v0.3.3. Native verification accepted its exact bytes and rejected modified bytes, a wrong source commit, a wrong signer workflow, a wrong signer commit and a wrong source ref. This checkpoint is not a v0.4.0 release artifact.
- Final v0.4.0 CI, signed archive identity and downloaded-release verification are recorded in the [published release](https://github.com/this-side-down/decision-brief-engine/releases/tag/v0.4.0); the historical checkpoint above remains distinct.

### Runtime posture

- Mock remains the public default; the release bundle fixes Mock mode and disables experimental browser inference.
- Local Ollama remains the supported real-generation path for long inputs.
- Browser WebGPU inference remains experimental and opt-in for short-to-medium notes.
- Hosted inference remains deferred. This release adds no inference capability and does not change the production deployment.

## v0.3.3 — Responsive Workspace and Build Transparency

**2026-11-10**

v0.3.3 makes the public Mock workflow easier to use on narrow screens and explains how DBE handles data and validates changes.

### Added

- In-app Build details for runtime, data handling, the decision pipeline, source, architecture, and the development workflow.
- A public development guide and advisory pre-push typecheck guidance based on the DBE typecheck experiment.
- `npm run check` to run tests, TypeScript typecheck, and the production build locally and in the existing required CI job.
- A manual, advisory GitHub Actions workflow for checking DBE in a pinned Chainguard Wolfi image (#195).

### Changed

- Stacked the workspace on narrow screens while preserving the brief-first desktop layout.
- Switched to system fonts and refined the public demo domain, link previews, favicon, and button states.
- Updated dependency resolutions in the lockfile to address the audit findings tracked in #192.

### Validation evidence

- The [post-merge CI run](https://github.com/this-side-down/decision-brief-engine/actions/runs/42887443758) for #185 passed 619 tests across 61 files, TypeScript typecheck, and the production build.
- Browser checks covered the public Mock workflow on mobile and desktop, including keyboard and pointer scrolling in Build details on short desktop windows.
- The first hosted Wolfi run on `main` at `d519ec7` passed `npm ci` and `npm run check` (619 tests, typecheck, and production build) with Node 26.13.0 and npm 12.2.2. npm blocked the `esbuild@0.28.1` postinstall under its default policy. [GitHub Actions run](https://github.com/this-side-down/decision-brief-engine/actions/runs/42930706520)

### Runtime posture

- Mock remains the public default.
- Local Ollama remains the supported real-generation path for long inputs.
- Browser WebGPU inference remains experimental and opt-in for short-to-medium notes.
- Hosted inference remains deferred.

## v0.3.2 — Experimental Browser Inference Metadata Correction

**2026-07-16**

v0.3.2 corrects the release metadata omitted from v0.3.1 while preserving the browser-inference implementation delivered in that release.

### Fixed

- Updated `package.json` so the built application reports v0.3.2 instead of v0.3.0.
- Updated the README current-release status, release link, browser model, measured input scope, and runtime posture.
- Added durable changelog coverage for the v0.3.1 browser-inference capability and the v0.3.2 metadata correction.

### Browser capability delivered in v0.3.1

- Gated, opt-in browser inference using `@mlc-ai/web-llm` 0.2.84 and `Qwen3.5-4B-q4f16_1-MLC`.
- Split-stage Capture Layer and Decision Brief generation with strict structured parsing.
- One bounded targeted correction for failing model-owned brief sections.
- Deterministic Recommendation, Suggested Next Steps, and Decision Trace assembly.
- Local model-load and completion diagnostics without exposing hidden reasoning.
- Three browser-compatible public examples: Household Move Planning, Q4 Workforce Allocation, and Local Inference Setup Flow.
- Long-input fixture and Mock/Ollama evaluation coverage preserved while Platform Re-Architecture Review is excluded from the browser-compatible gallery.

### Validation evidence

- 616 automated tests passed across 60 files.
- TypeScript typecheck and production build passed.
- Mock pipeline evaluation passed all 10 cases.
- Preferred browser model completed all three supported public examples in Chrome on an RTX 3080 Ti.
- First model load completed in about 92 seconds; cached load completed in about 12 seconds.

### Runtime posture

- Mock remains the public default.
- Browser inference remains experimental and explicitly opt-in.
- Browser inference supports short-to-medium notes only.
- Local Ollama remains the supported real-generation path for long inputs.
- Browser long-input support is tracked in #166.
- User-visible cancellation during generation is not included.

## v0.3.0 — Long-Form Decision Capture

**2026-07-15**

Decision Brief Engine v0.3.0 adds reliable long-form decision capture for realistic meeting and interview material while preserving source coverage, grounded recommendations, and typed failure behavior.

### Added

- Hierarchical processing for long decision material with planning, chunk-level Capture, deterministic merge behavior, and source-coverage checks.
- Two long-form evaluation fixtures covering platform rearchitecture and regional launch readiness.
- Grounded Capture Layer next-step validation before Decision Brief generation.
- Deterministic source-bound Decision Trace construction for recommendation and next-step rationale.
- Exact Stage A section-body schema with application-owned canonical headings.
- Targeted correction of only failing model-owned Decision Brief sections.
- Capture and Stage A retry diagnostics with typed terminal failures.

### Changed

- Passing Decision Brief sections remain byte-for-byte unchanged during targeted correction.
- Recommendation and Suggested Next Steps remain application-owned and source-bound.
- Summary correction uses a 50-word operating target against the unchanged 60-word validator.
- Sentence correction uses a 30-word operating target against the unchanged 35-word validator.
- Local Ollama `qwen3:4b` is the supported real-generation baseline for ordinary and long-form inputs.

### Quality evidence

- Q4 workforce allocation, platform rearchitecture, and regional launch readiness each produced usable full artifacts.
- Both required long-form fixtures cleared Capture Layer, Decision Brief, Decision Trace, alignment, writing, and groundedness gates.
- Five of six final counted Local Ollama artifacts were usable.
- One Platform run ended in a typed Capture quality failure after the model repeated an unsupported placeholder on its single bounded retry.
- No validator was weakened, no content was silently truncated, and no trace basis was fabricated.

### Known limitation

Local generation can return a typed quality failure when its single bounded correction cannot recover a source-grounded Capture Layer next step. The application rejects that output before Decision Brief generation rather than silently accepting or fabricating an artifact. Follow-up work is tracked in #162.

### Runtime posture

- Mock demo remains the public default.
- Local Ollama `qwen3:4b` remains the supported real-generation path.
- Browser WebGPU remains experimental and gated for v0.3.0.
- Hosted inference remains deferred.

## v0.2.1 — Decision Brief Workspace and Writing Quality Polish

**2026-07-13**

### Added

- Rendered Decision Brief Preview with an explicit Edit Markdown mode.
- Deterministic writing-quality checks for canonical Decision Brief fixtures.

### Changed

- The generated workflow prioritizes the Decision Brief while keeping Raw Input and Capture Layer accessible.
- Markdown edits immediately update Preview, copy, and download output.
- Recommendation wording is aligned across Capture Layer, Decision Brief, and Decision Trace.
- Fixture writing is more concise, decision-first, and domain-aware.
- Singleton basis fields render as plain text while multi-item fields retain bullets.
- Mock conditional wording is clearer and grammatically complete.

### Fixed

- Rendered Preview content remains inside its scrolling surface.
- Expanded Traceable Basis content can be scrolled while its summary remains visible.
- Nested Basis disclosure chevrons correctly indicate open and closed state.
- Canned-language checks avoid obvious substring and legitimate-word false positives.

### Runtime posture

- Mock demo remains the public default.
- Local Ollama remains the strongest real-generation path.
- Browser WebGPU remains experimental and gated.
- Hosted inference remains deferred.

## v0.2.0 — Decision Trace Milestone

Decision Brief Engine v0.2.0 makes recommendations auditable by adding a structured Decision Trace between the Capture Layer and the final Decision Brief, then refining the UI hierarchy so understanding, judgment, and the portable brief do not compete as peer documents.

### Added

- Decision Trace schema and architecture decision record for traceable recommendation rationale.
- Single-envelope Decision Brief generation contract that returns both Markdown and structured Decision Trace output.
- Decision Trace parser and validation for trace entries, confidence, basis fields, and non-generic `would_change_if` conditions.
- Hand-authored Decision Trace fixtures for the three public gallery examples.
- Structural readiness gates for Decision Trace coverage, groundedness, confidence, basis completeness, and change-condition usefulness.
- In-app Traceable Basis UI inside the existing Decision Brief column, with compact progressive disclosure for recommendations and next steps.
- Markdown export support for Decision Trace, so copied and downloaded briefs remain self-contained and auditable.

### Changed

- Traceable Basis is compact by default and no longer repeats full recommendation or next-step statements as collapsed titles.
- Capture Layer remains fully visible before brief generation, then becomes secondary behind a compact summary once a Decision Brief exists.
- Decision Brief is more clearly the primary reading surface after generation.

### Runtime posture

- Mock demo remains the public default.
- Local Ollama remains the strongest real-generation path for local evaluation.
- Browser WebGPU remains gated pending quality improvements.
- Hosted inference remains out of scope.

### Product transparency

- Capture Layer remains the source-of-understanding artifact.
- Decision Trace becomes the source-of-judgment artifact.
- Decision Brief remains the portable output artifact.
- Raw model thinking, hidden reasoning, scratchpad output, and chain-of-thought are not exposed.

### Deferred

- Responsive/narrow viewport improvements, tracked separately in #101.
- Generated workflow UI redesign exploration, tracked separately in #105.
- Public hosted inference.
- WebGPU public ungating.
- Persistence, accounts, collaboration, and long-lived project history.
- Option scoring matrices, rationale graphs, or argument-tree UI.

## v0.1.0 — Public Demo Milestone

Decision Brief Engine v0.1.0 establishes the first coherent public demo milestone.

### Added

- Cleaner three-column demo layout with setup bar.
- Public example gallery with durable fixtures:
  - Q4 Workforce Allocation / Strategy
  - Local Inference Setup Flow / Product
  - Household Move Planning / Execution
- Example-specific mock Capture Layer and Decision Brief outputs.
- Copy/download/export polish with example-aware Markdown filenames.
- Local Ollama health check via `npm run health:ollama`.
- Local Ollama setup documentation for Mac and Windows.
- Generation telemetry with elapsed time, retries, timeout status, and run details.
- WebGPU model-ready flow that preserves explicit generation intent after disclosure/model load.

### Runtime posture

- Mock demo remains the public default.
- Local Ollama is the strongest real-generation path for local evaluation.
- Browser WebGPU remains gated pending quality improvements.
- Hosted inference remains deferred.

### Product transparency

- Capture Layer is the user-facing “show your work” artifact.
- Raw model thinking, hidden reasoning, scratchpad output, and chain-of-thought are not exposed.

See [docs/product/public-demo-milestone.md](docs/product/public-demo-milestone.md) for the full milestone write-up.
