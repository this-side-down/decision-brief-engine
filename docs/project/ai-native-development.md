# AI-Native Development

Decision Brief Engine is human-directed and AI-assisted. This document makes that operating model inspectable without treating AI output as authority or lowering the standard for public code.

## Authority

- The human product owner controls product intent, scope, sensitive-data boundaries, merge decisions, releases, and public claims.
- AI tools may support research, product reasoning, repository analysis, implementation, tests, documentation, and review.
- GitHub is the authoritative source for development, issues, pull requests, CI, decisions, and releases.
- No agent may merge, tag, release, add hosted data handling, or change the product boundary without explicit human authority.

Tool assignments can change. The authority model does not.

## Change workflow

1. Start from a bounded issue or an explicit product decision.
2. Inspect the live repository and preserve existing architecture, deployment, versioning, and release contracts.
3. Make the smallest coherent change on a branch.
4. Add or update deterministic evidence with the behavior.
5. Run `npm run check`.
6. Open a GitHub pull request that explains the outcome, boundary, and validation.
7. Let the existing protected-branch and human merge process decide what ships.

AI-assisted changes receive the same review and quality bar as any other change. Generated code is not accepted because it was generated, and human-written code is not exempt from evidence.

See [the DBE typecheck experiment (#190)](https://github.com/this-side-down/decision-brief-engine/issues/190) for the evidence behind the advisory pre-push check and why CI validates the current merge inputs.

Maintainers can run [Wolfi compatibility](../../.github/workflows/wolfi-check.yml) from the GitHub Actions tab after lockfile, Node, or build-tool changes. It runs `npm ci` and `npm run check` in a pinned Chainguard Wolfi image and records the selected revision, image digest, and runtime versions. The existing required PR check remains the merge gate.

## Production delivery

DBE is hosted on the existing Vercel project, connected to this GitHub repository. Development, public contributions and release validation use one GitHub source and review path. The [delivery architecture](../architecture/delivery-architecture.md) shows the active components and trust boundaries.

Production serves the original static files from the corrected [v0.4.1 release](https://github.com/this-side-down/decision-brief-engine/releases/tag/v0.4.1). Its fixed profile preserves Mock default, opt-in `Qwen3.5-4B-q4f16_1-MLC` and split-stage generation. The verified staged Production deployment was promoted without rebuilding after fresh CI, source alignment, byte verification and browser checks. The [delivery record](../security/supply-chain.md#verified-production-delivery) records the evidence and any unobserved behavior separately from the archive's build provenance.

The release gate is a maintainer-controlled procedure:

1. Review and merge the change into protected GitHub main.
2. Require successful GitHub CI on the actual merged main revision. The required `typecheck-and-build` job runs dependency-free release/security-tool tests, `npm ci`, the fixed strict Mock evaluator with a JSON parse check, and `npm run check` for tests, typecheck, and build. Record the exact revision and compare application/build inputs with the signed release source; a PR result does not substitute for actual-main validation.
3. Verify the original published GitHub archive against its expected SHA-256, full signed source and downloaded native provenance bundle. The [portable adapter](../security/supply-chain.md#prepare-and-check-vercel-delivery) copies its validated static files unchanged into fixed Vercel Build Output. Stage that prebuilt output as a **Production** deployment with automatic domain assignment skipped; no application rebuild or environment pull is needed. Ordinary CI build output is separate from these deployed bytes.
4. Verify every staged static response plus `/` and `/index.html` against the archive, then check MIME types, Mock default/generation, the visible WebGPU opt-in and its download disclosure/cancel behavior, Decision Trace, Markdown export and desktop/mobile layout. Record actual model-loading/inference results separately. Protected staging requires separately authorized access; the portable verifier accepts only explicit immutable Vercel origins and provides no authentication or MIME options. Recheck source, CI, immutable deployment identity and the current production mapping before the human release maintainer authorizes promotion of that same staged deployment without rebuilding.
5. Verify the public custom domain's file bytes, sizes, HTTP status, redirects and MIME types separately, then recheck the app. Confirm Deployment Protection and the manual domain-assignment hold, and retain the previous eligible production deployment for rollback. Record any unobserved browser/export behavior explicitly.

The earlier GitLab trial and the 2026-12-02/2026-12-05 deliveries remain dated observations in the [production verification record](../security/supply-chain.md#verified-production-delivery), not active delivery dependencies. The v0.4.0 deployment was rolled back for a WebGPU regression: byte identity and Mock smoke checks had missed the lost opt-in feature. The SLSA Build L3 self-assessment applies only to the archive's GitHub build, excluding advisory validation, unsigned adaptation/configuration, model downloads and Vercel hosting. A prior PR result describes only the inputs it tested; a changed base or source requires fresh validation. See [#190](https://github.com/this-side-down/decision-brief-engine/issues/190) and [#184](https://github.com/this-side-down/decision-brief-engine/issues/184) for the underlying experiments and delivery decisions.

Rollback restores a retained production deployment in the same Vercel project. Select the recorded last known good deployment as the rollback target. Verify the public domain and Mock flow afterward and keep automatic domain assignment off. Restoring a build and reverting the project's Git connection or build settings are separate recovery actions.

Wolfi compatibility remains a manual advisory GitHub workflow. Chainguard hosted Checks supplies independent advisory feedback on GitHub pull requests and main; Workspaces supplies isolated working-tree feedback for contributors and coding agents. Neither replaces the required GitHub CI check or the human review and release decisions.

## Public repository standard

- Keep abstractions proportional to repeated product needs.
- Prefer stable browser and framework primitives over a new dependency when they solve the problem cleanly.
- Keep domain contracts and inference adapters independent from presentation details.
- Use synthetic or explicitly public fixtures. Do not commit private personal, customer, or other sensitive source material.
- Never commit prompts containing secrets, credentials, or sensitive source content.
- Keep private project URLs, account identifiers, session/runner identifiers, personal paths, and raw operational logs out of public changes. Use placeholders or sanitized summaries for delivery examples.
- Record failed experiments and measured limitations without converting them into product claims.
- Preserve attribution required by dependencies and the repository's MIT license.

## AI transparency boundary

DBE's product views show the Capture Layer, Decision Trace, validation findings, bounded correction outcomes, and diagnostic metadata.

The public Mock demo is deterministic and makes no model call. Local Ollama and gated browser inference remain explicit runtime choices with documented boundaries.

By default, DBE keeps decision content in session memory. The browser stores the selected generation-mode preference and may cache downloaded WebGPU model files.

Developers can enable [local WebGPU diagnostics](../ai/browser-generation-diagnostics.md) on their local Vite server to save raw model output to disk. This capture is off by default.

## Framework posture

The current application uses React, TypeScript, Vite, and Tailwind because they support the shipped product and its deployment path. A newer framework is not adopted for novelty alone. It must first prove user value, accessibility, local-only compatibility, maintainability, and an exit path in a bounded experiment outside the shipped runtime.
