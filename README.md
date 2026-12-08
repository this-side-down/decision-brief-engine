# Decision Brief Engine

Decision Brief Engine (DBE) is an open-source browser app for turning rough notes into a decision brief that a person can inspect, edit, and share. It makes the decision context, tradeoffs, risks, and proposed next steps visible for review.

```mermaid
flowchart LR
  input["Notes or example + brief type"]
  capture["Capture Layer"]
  brief["Decision Brief + Decision Trace"]
  export["Review and export Markdown"]

  input --> capture --> brief --> export
```

Meeting and planning notes often mix facts, assumptions, options, and commitments. DBE separates that material into a visible Capture Layer and shows the basis for recommendations and next steps alongside the brief. The aim is to make a decision easier to review, including what is still uncertain.

This is an experimental Product Lab project. The public demo starts with deterministic sample output; real model generation is available through local Ollama or an explicit, experimental browser opt-in.

## Who it is for

- Product managers and founders preparing feature, scope, or prioritization decisions from discovery and planning notes.
- Strategy and operations leads making options, constraints, ownership, and next actions explicit.
- Developers exploring local inference, structured generation, and checks for source-grounded AI output.

Choose a **Product**, **Strategy**, or **Execution** brief to shape the output.

## What it produces

- **Capture Layer:** a structured account of the source notes, including decisions, goals, risks, assumptions, constraints, and open questions.
- **Decision Brief:** readable Markdown covering context, options, a recommendation, risks, and next steps.
- **Decision Trace:** a user-facing rationale connecting recommendations and next steps to captured evidence, assumptions, alternatives, and missing context. This appears as **Traceable Basis** and is included in Markdown exports.

The Capture Layer is generated first. After brief generation, the interface brings the brief and its trace together for review. The Markdown editor updates the preview and exports; review the Traceable Basis as well when changing the brief. No raw model thinking or chain-of-thought is exposed.

## Status

**Source version:** v0.4.1 — Browser Inference Restoration\
**Public demo:** [https://dbe.this-side-down.com/](https://dbe.this-side-down.com/)\
**Latest published release:** https://github.com/this-side-down/decision-brief-engine/releases/latest

The public demo serves the verified v0.4.1 static bundle with Mock as the default and explicit **Live in browser** opt-in. See [CHANGELOG.md](CHANGELOG.md) for release history.

## Try the demo

1. Open the [public demo](https://dbe.this-side-down.com/) and choose Product, Strategy, or Execution.
2. Load a matching example to see the workflow with known sample material.
3. Select **Generate Capture Layer**, inspect the result, then select **Generate Decision Brief**.
4. Review the brief and Traceable Basis, edit the Markdown if needed, then use **Copy Markdown** or **Download .md**.

**Mock demo** uses predefined example outputs and deterministic templates. Pasting other notes in this mode does not run AI analysis. Use a model-backed mode below to evaluate generation on your own material, and review the result before relying on it.

## Run locally

Use Node 22, matching CI:

```sh
git clone https://github.com/this-side-down/decision-brief-engine.git
cd decision-brief-engine
npm ci
npm run dev
```

The default Mock workflow needs no account, model runtime, or model-provider credentials. The local development server prints its URL when it starts.

## Generation modes and limits

| Mode | Purpose | Requirements and limits |
| --- | --- | --- |
| Mock demo | Explore the workflow with sample output and templates | Default; no model download or external model call |
| Local Ollama | Run real generation locally, including the long-input path | Local Ollama with `qwen3:4b`; speed and quality depend on the model and hardware |
| Live in browser | Evaluate experimental on-device generation for short-to-medium notes | Compatible WebGPU browser/device; explicit opt-in and about 2.2 GiB for the public demo model |

Generation and source-grounding checks can fail, particularly with incomplete context or weaker model output. A visible trace and a passing schema check do not guarantee a correct recommendation. DBE can reject an unsupported result rather than return a completed brief. Human review remains necessary.

The current application has no accounts, saved decision workspace, collaboration, or third-party content integrations. Notes are pasted into the app and reviewed artifacts are exported manually.

### Local inference (Ollama)

Set in `.env.local`:

```sh
VITE_GENERATION_MODE=ollama
VITE_OLLAMA_BASE_URL=/ollama
VITE_OLLAMA_MODEL=qwen3:4b
VITE_OLLAMA_HOST=http://127.0.0.1:11434
```

Validate the runtime before generating:

```sh
npm run health:ollama
```

See [Local Ollama setup and health check](docs/ai/ollama-local-setup.md) for setup, troubleshooting, and a smoke-test checklist, and [Qwen3 JSON-mode notes](docs/ai/ollama-qwen3-json-quirk.md) for known behavior.

### Browser inference (experimental, gated)

The public demo offers **Live in browser** on supported devices. Other builds hide this option unless `VITE_ENABLE_WEBGPU_INFERENCE=true` is set at build time. Opt-in requires confirmation before downloading the model; cancellation returns to Mock.

The published v0.4.1 browser profile uses `Qwen3.5-4B-q4f16_1-MLC` through `@mlc-ai/web-llm` 0.2.84. Browser evaluation currently supports short-to-medium notes and three examples: Household Move Planning, Q4 Workforce Allocation, and Local Inference Setup Flow. Long-form browser support remains tracked in [#166](https://github.com/this-side-down/decision-brief-engine/issues/166).

See [browser inference UX](docs/product/live-browser-inference-ux.md), [browser diagnostics and limitations](docs/ai/browser-generation-diagnostics.md), and the [evaluation plan](docs/ai/evaluation-plan.md).

## Data handling (v0)

This is implementation guidance, not a legal privacy policy.

- Decision content stays in session memory by default. Export Markdown to keep a copy.
- Mock makes no model call. Browser inference processes notes on the device; model/runtime files download separately from external hosts.
- Local Ollama mode sends notes to the configured local Ollama runtime.
- The selected generation mode is stored locally, and browser model files may be cached. Optional diagnostics on a local Vite server can save raw model output to disk.
- The public app has no hosted inference API, app backend, account system, hosted analytics, or server-side decision storage.

Any future hosted inference path requires a separate data-handling review.

## Engineering quality

[![Main commit signature](https://github.com/this-side-down/decision-brief-engine/actions/workflows/commit-signing.yml/badge.svg?branch=main&event=push)](https://github.com/this-side-down/decision-brief-engine/actions/workflows/commit-signing.yml?query=branch%3Amain+event%3Apush)

DBE uses React 19, TypeScript 6, Vite 8, and Tailwind 4. The required [GitHub CI check](.github/workflows/ci.yml) verifies the approved signing policy, then runs release/security-tool tests, locked dependency installation, the strict Mock evaluator with a JSON parse check, and `npm run check` on Node 22.

Protected `main` requires both `typecheck-and-build` and Chainguard's `Enforce - Commit Signing` on current PR inputs. See [commit-signing guidance](docs/project/commit-signing.md) for GitHub-signed publication and the policy's trust limits.

The [main-signature audit](.github/workflows/commit-signing.yml) independently verifies the exact commit for each push to main against the same trusted keys. The badge reports push runs on main; PR runs validate the candidate commit separately. This post-merge audit does not replace the required PR checks or authorize a release or deployment.

Before contributing, run:

```sh
npm run check
```

This runs tests, TypeScript typecheck, and the production build. For focused checks, use `npm run typecheck` or `npm test`. `npm run build` creates the production bundle; `npm run preview` serves it locally.

Coding agents and contributors can also check one gallery fixture before pushing:

```sh
npm run --silent eval:pipeline -- --mode=mock --fixture=platform-rearchitecture-review --json --fail-on-quality
```

Quality failures return exit `3` with parseable JSON. Unflagged mode is report-only. Local feedback is advisory; required CI and commit-signature checks gate merges. See the [pipeline evaluation guide](docs/ai/pipeline-eval-harness.md) for diagnostics, exit codes, and evaluation modes.

### Chainguard Checks and Workspaces

The optional [Chainguard check](.chainguard/ci.yaml) runs installation, strict Mock evaluation, and the full project check on GitHub PRs and main commits. The manual [Wolfi compatibility workflow](.github/workflows/wolfi-check.yml) runs `npm ci` and `npm run check` in a pinned image. Both provide advisory evidence alongside the required CI and commit-signature checks.

The [Workspace environment](.chainguard/develop.yaml) provides Node 22, npm, and Claude Code. With `chainctl` installed and Workspaces enabled:

```sh
chainctl develop
# In the Workspace:
run-ci dbe-check
```

`run-ci` checks the working tree, including uncommitted edits. Hosted Checks independently validates PR merge inputs with network access restricted to the npm registry; the Workspace uses normal internet access. These tools require Chainguard access and allowance. Claude sign-in is needed only for the coding agent. DBE and its Mock demo do not require these services.

### Production delivery

GitHub is the authoritative source for development, PR review, required CI, and releases. Vercel hosts the public demo.

```mermaid
flowchart TB
  contributor["Contributor / coding agent"]
  github["GitHub · required CI + commit signing"]
  advisory["Chainguard Checks / Wolfi"]
  archive["Signed release archive"]
  vercel["Vercel · verified static delivery"]
  browser["Browser · Mock / opt-in WebGPU"]

  contributor --> github
  advisory -.->|"Advisory feedback"| github
  github -->|"Approved release"| archive
  archive -->|"Verify, stage and human promotion"| vercel
  vercel --> browser
```

Production serves the original static files from the [verified v0.4.1 release](https://github.com/this-side-down/decision-brief-engine/releases/tag/v0.4.1). A maintainer verifies the signed archive and staged bytes and behavior, then promotes that same deployment without rebuilding. Automatic production-domain assignment stays off, and a known-good deployment is retained for rollback.

See the [delivery architecture](docs/architecture/delivery-architecture.md), [production procedure](docs/project/ai-native-development.md#production-delivery), and [verification record](docs/security/supply-chain.md#verified-production-delivery).

The [SLSA 1.2 Build L3 self-assessment](docs/security/slsa-build-assessment.md) covers only the archive's GitHub build under its documented platform assumptions; it is not third-party certification. Advisory tools, unsigned delivery adaptation/configuration, external model artifacts, and Vercel hosting remain outside that scope. [Recurring security checks](docs/security/recurring-checks.md) provide separate dependency and source-security feedback.

## Documentation

- [Product specification](docs/product/mvp-spec.md) and [brief types](docs/product/brief-types.md)
- [Capture Layer contract](docs/product/capture-layer.md) and [Decision Trace schema](docs/architecture/decision-trace-schema.md)
- [MVP architecture](docs/architecture/mvp-architecture.md) and [AI prompt contracts](docs/ai/prompt-contracts.md)
- [Evaluation plan](docs/ai/evaluation-plan.md) and [Capture Layer harness](docs/ai/capture-layer-eval-harness.md)
- [Browser model and prompt evaluation](docs/ai/browser-model-prompt-variant-eval.md)
- [Development and privacy guidance](docs/project/ai-native-development.md)
- [Supply-chain verification](docs/security/supply-chain.md) and [release policy](docs/project/release-process.md)
- [Repository maintenance](docs/repo-maintenance.md)

## Contributing and help

Use [issues](https://github.com/this-side-down/decision-brief-engine/issues) for questions, bug reports, and proposed changes. Keep PRs focused, describe the behavior changed, and include validation results. Use synthetic or explicitly public fixtures and follow the [development and privacy guidance](docs/project/ai-native-development.md).

## Product Lab

Maintained by [this-side-down](https://github.com/this-side-down) as part of Product Lab, an exploration of AI-native product systems, decision support, and inspectable development workflows.

## License

Licensed under the [MIT License](LICENSE).
