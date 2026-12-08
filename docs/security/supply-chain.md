# Release bundle provenance

For periodic dependency and source-security feedback, see [recurring security checks](recurring-checks.md). Vulnerability assessment is separate from build provenance.

DBE has a GitHub-only build and signing path for `decision-brief-engine-mock.tar.gz`, a separately downloadable compiled web bundle. The [published v0.4.1 release](https://github.com/this-side-down/decision-brief-engine/releases/tag/v0.4.1) records the corrected Mock-default/WebGPU-opt-in profile, signed source, archive digest and independently verified downloaded assets. The legacy `mock` asset basename is retained for compatibility. The [SLSA 1.2 Build assessment](slsa-build-assessment.md) records the assessed L3 build controls, evidence and platform assumptions. This is a self-assessment, not third-party certification.

The archive contains allowlisted static files under `dist/`, plus the project `LICENSE` packaged as `dist/LICENSE.txt`. The notice preserves the committed LF bytes: only checkout CRLF sequences are converted to LF, with every other byte unchanged. The checker requires that notice and compares its bytes with the same canonicalized `LICENSE` from the reviewed source checkout; it never normalizes the archive itself. `SHA256SUMS` hashes the actual compressed archive. Application source files, node_modules, source maps, model weights and local configuration are excluded. This is a static web bundle, not an npm package or container. Unsigned delivery adaptation/configuration, downloaded model/runtime artifacts and Vercel hosting are outside the assessment. Chainguard Checks, Workspaces and Wolfi compatibility provide separate advisory evidence, not provenance for these bytes. The dated GitLab validation records below remain historical and outside the assessment.

## Workflow and trust boundary

- [Release validation](../../.github/workflows/release-validation.yml) runs on pull requests with read-only permissions and calls only the reusable build. It cannot reach signing or OIDC.
- [Release bundle](../../.github/workflows/release.yml) is manual and defaults to unsigned `validate`. The approved `attest` route is restricted to this repository's `main` branch. No workflow creates a release, tag, package or deployment.
- [Reusable release build](../../.github/workflows/release-build.yml) has no caller inputs or secrets. It checks out `github.sha`, uses Node 22.23.5, and runs `npm ci`, the fixed strict Mock evaluator, `npm run check` and release-tool tests. The corrected fixed profile keeps Mock as the default, enables opt-in WebGPU with `Qwen3.5-4B-q4f16_1-MLC` and split-stage generation, and disables browser diagnostics. Each job uses a fresh GitHub-hosted Ubuntu runner. Dependency/build caches and persisted checkout credentials are disabled.
- [Trusted release provenance](../../.github/workflows/release-provenance.yml) independently gates the main-only manual route and invokes the build internally. A separate signing job downloads only the current run's internally returned artifact ID, recomputes the archive digest and signs a fixed subject path. It executes no repository, dependency or artifact code. Only that job receives `id-token: write` and `attestations: write`. A fresh read-only verification job checks the same bytes against the GitHub OIDC issuer, repository, builder workflow, builder commit, source commit/ref and hosted-runner constraints.

The corrected profile is included in v0.4.1. Its fresh signed archive, checksum and downloaded Sigstore bundle passed published-asset verification against the exact release source. The existing v0.4.0 archive was built with WebGPU disabled and remains immutable. Each later release requires fresh reviewed source, signing and verification; neither an older signature nor replacement bytes under an existing release can substitute.

The archive SHA-256 and Actions artifact ID are separate identities. The Actions upload digest describes its transport archive, not the release archive. Upload paths name exactly the archive and checksum under ignored `.local/release/`.

Same-repository reusable workflow references resolve at the caller's commit, so the manual entry, provenance wrapper, build and source share `github.sha`. Consumers must review and pin that exact commit. The expected signer is `this-side-down/decision-brief-engine/.github/workflows/release-provenance.yml`, not the caller workflow. There are no caller-controlled source, command, predicate, profile or artifact inputs; `mode` only selects validation or signing of the fixed recipe.

`actions/attest` publishes provenance to GitHub and, for this public repository, Sigstore's public transparency service. **It has no dry-run mode.** `push-to-registry: false` prevents registry upload, not attestation publication. A maintainer must explicitly approve signing; unsigned validation never invokes it.

## Published v0.4.1 evidence

The [v0.4.1 release](https://github.com/this-side-down/decision-brief-engine/releases/tag/v0.4.1) was published on 2026-12-03 with these identities:

| Evidence | Identity |
| --- | --- |
| Source and signer commit | [`2e2092f4e63cda34d4fc9669b993fb5f17f1eb2d`](https://github.com/this-side-down/decision-brief-engine/commit/2e2092f4e63cda34d4fc9669b993fb5f17f1eb2d) |
| Build, signing and verification | [Run 47066366920](https://github.com/this-side-down/decision-brief-engine/actions/runs/47066366920) |
| Public provenance | [Attestation 75665230](https://github.com/this-side-down/decision-brief-engine/attestations/75665230) |
| Compressed archive SHA-256 | `989aa306987fc9f1ed264a42bcb1509436bed7b34b83364fea9f4ecbe8386b4e` |

The archive contains seven static files, including the project MIT notice. The archive, `SHA256SUMS` and `decision-brief-engine-mock.sigstore.jsonl` were downloaded anonymously after publication and verified again. Native verification checked the exact source, signer, issuer, workflow and hosted-runner constraints; changed bytes, a wrong source commit and a wrong source ref were rejected. The compiled profile keeps Mock as the default, enables the existing opt-in WebGPU model and split-stage setting, and disables browser diagnostics. Downloaded model weights remain outside the archive. Release distribution verification does not by itself establish production deployment or feature correctness.

On 2026-12-05, the current lockfile's npm audit reported no known advisories, and no open Dependabot alerts were observed. An offline Semgrep scan completed with three warnings triaged as constant test-fixture false positives; selected secret-pattern checks reported no matches. These are bounded, point-in-time observations, not a guarantee that the repository or its upstream components are vulnerability-free. Hosted CodeQL and repository-history secret scanning were not performed.

## Validated signed checkpoint

The [approved main run](https://github.com/this-side-down/decision-brief-engine/actions/runs/46818063908) completed build, sign and verification for source and signer commit `799463cd914c75fc74db0567db1a61cf2490d467`. Its source package still reports **v0.3.3**: these bytes are a historical validation checkpoint, not a v0.4.0 release asset.

| Identity | Observed value |
| --- | --- |
| Subject | `decision-brief-engine-mock.tar.gz` |
| Archive SHA-256 | `0a340aa2e39b271ab39ada23cd84b16173366f000d6b69e2a34ef9d73846fa24` |
| Inventory | 6 allowlisted static files; 2,345,308 compressed bytes |
| Provenance | [Public GitHub attestation](https://github.com/this-side-down/decision-brief-engine/attestations/75028763) |
| Issuer | `https://token.actions.githubusercontent.com` |
| Signer | `release-provenance.yml@refs/heads/main`, at the source commit above |

GitHub CLI verification accepted the original archive under the full issuer/repository/signer/source/ref/hosted policy and verified its Sigstore transparency timestamp. It rejected a different source commit, signer workflow, signer commit and source ref. A modified archive also failed against the **original downloaded attestation bundle**; this did not rely only on a missing-attestation lookup. The same original bundle accepted the unchanged archive. The verified statement's build type, workflow parameters, source dependency, builder and invocation matched the expected run; see the [assessment](slsa-build-assessment.md#statement-and-verification-evidence).

## Validation without signing

From a clean checkout with Node 22.23.5 and no inherited `VITE_*` overrides, set the five fixed values: `VITE_GENERATION_MODE=mock`, `VITE_ENABLE_WEBGPU_INFERENCE=true`, `VITE_WEBGPU_MODEL_ID=Qwen3.5-4B-q4f16_1-MLC`, `VITE_WEBGPU_SPLIT_STAGE=true` and `VITE_BROWSER_GENERATION_DIAGNOSTICS=false`, then run:

```sh
node --test scripts/release/*.test-node.mjs
npm ci
npm run --silent eval:pipeline -- --mode=mock --fixture=platform-rearchitecture-review --json --fail-on-quality
npm run check
node scripts/release/bundle.mjs pack
node scripts/release/bundle.mjs check
```

The bounded ustar/gzip packager normalizes metadata: identical `dist/` and canonicalized project `LICENSE` input produces identical archive bytes. Reproducible application builds across platforms are not established. The checker reads archive bytes without extracting or executing them and rejects links, unexpected names, source maps, malformed headers, checksum changes and missing or altered project license notices. Use the release's reviewed source checkout when checking downloaded assets; either LF or CRLF checkout line endings work for `LICENSE`. Link tests report a specific skip if Windows forbids creating links; hosted Linux validation must exercise those cases. Tests using a `gh` policy double are not cryptographic evidence.

## Download and verify a release bundle

After a release has published its verified assets, obtain its archive, checksum and attestation bundle from that release. Read the release notes for the **full source commit and signing run**; do not substitute the latest main commit or a locally rebuilt archive. For v0.4.1:

```sh
gh release download v0.4.1 --repo this-side-down/decision-brief-engine \
  --pattern decision-brief-engine-mock.tar.gz --pattern SHA256SUMS \
  --pattern decision-brief-engine-mock.sigstore.jsonl --dir .local/release
node scripts/release/bundle.mjs check
node scripts/release/verify.mjs <full-source-commit-from-release-notes>
```

The helper performs checksum/inventory inspection, then invokes this constrained policy against GitHub's attestation lookup:

```sh
gh attestation verify .local/release/decision-brief-engine-mock.tar.gz \
  --repo this-side-down/decision-brief-engine \
  --cert-oidc-issuer https://token.actions.githubusercontent.com \
  --signer-workflow this-side-down/decision-brief-engine/.github/workflows/release-provenance.yml \
  --signer-digest <full-source-commit-from-release-notes> \
  --source-digest <full-source-commit-from-release-notes> \
  --source-ref refs/heads/main \
  --deny-self-hosted-runners
```

To verify against the downloaded attestation instead of looking it up, add `--bundle .local/release/decision-brief-engine-mock.sigstore.jsonl` to that same `gh` command. Keep every identity/source constraint. Never execute the bundle as part of verification. A checksum alone detects changes relative to its manifest; the signed provenance authenticates the artifact's expected build identity.

## Final-release distribution gate

For each new version, human merge of the version metadata and successful CI on the actual final `main` revision come first. A maintainer then approves a fresh `attest` run, downloads its exact archive/checksum, inspects the inventory including project license presence/integrity, and verifies the identity/source policy. The old six-file checkpoint predates the license-notice packaging fix and cannot substitute for this release. Save the attestation with `gh attestation download <archive-path> --repo this-side-down/decision-brief-engine`; it writes a digest-named JSONL file in the current directory (with a dash instead of a colon on Windows). Preserve its bytes under the release asset name `decision-brief-engine-mock.sigstore.jsonl`.

Publish those same three files and record the full source commit, run URL, archive SHA-256 and assessment link in the release notes. Download the published assets and repeat checksum/inventory and constrained bundle verification. A source-code ZIP, older checkpoint or rebuilt archive cannot substitute. The v0.4.1 release records this completed distribution gate for the corrected profile; the v0.4.0 evidence remains historical. The signing workflows do not publish a release automatically.

## Verified production delivery

On 2026-12-05, production was promoted to the unchanged static files from the published v0.4.1 archive identified above. Fresh native GitLab main validation, public-source alignment and comparison with the signed release inputs preceded staging. Protected staged responses and subsequent anonymous checks of both public domains matched the original archive's decoded-body sizes and SHA-256 values for `/` plus all seven static paths, including `/index.html`, with expected MIME types and no redirects. A maintainer approved promotion of that same staged Production deployment without rebuilding. Deployment Protection and the manual domain-assignment hold remain enabled, and the previous working deployment is retained for rollback.

Browser checks on the public custom domain covered the v0.4.1 label, Mock Capture/Brief/Trace, visible WebGPU opt-in, download disclosure, cancellation back to Mock, and mobile, desktop and short-window layouts. One short synthetic input completed real WebGPU Capture/Brief/Trace using the existing model on its first attempt, with no console errors. Passing schema and semantic-quality guards does not establish factual accuracy or general model quality; experimental output still requires human review. Clipboard contents and completed file downloads remain unverified. [#184](https://github.com/this-side-down/decision-brief-engine/issues/184) records these observations separately from archive build provenance. They do not extend the archive's Build L3 self-assessment to GitLab validation, the unsigned adapter/configuration or Vercel hosting.

The following v0.4.0 observations are retained historical evidence. That earlier Mock-only delivery was rolled back because it hid the WebGPU selector; byte identity and Mock smoke checks did not establish feature parity.

On 2026-12-02, production was promoted to the unchanged static files from the published v0.4.0 archive, SHA-256 `9c746d50080e9758da0f4912211019dd5d1f207aa4994b73c449bc4f37f6a6f8`. Its signed source is `c69b853c23f968212e79804e613200b399f80d12`; the [signing run](https://github.com/this-side-down/decision-brief-engine/actions/runs/46824059454) and [public attestation](https://github.com/this-side-down/decision-brief-engine/attestations/75043986) identify the GitHub build. Successful native GitLab main CI, alignment with actual public main and compatibility of application/build inputs with the signed source were separate release gates. GitLab's separately compiled validation artifact was not the deployed artifact.

The verified archive passed through the unsigned fixed Build Output adapter below. After staged verification and explicit human approval, the same Production deployment was promoted without rebuilding. Anonymous checks of the public custom domain verified HTTP 200, expected MIME types, no redirects, and exact decoded-body sizes and SHA-256 values for `/` and all seven static paths. Deployment Protection was unchanged, automatic production-domain assignment remained disabled, and the prior production deployment remains available for rollback.

Protected staging checks used separately authorized access, and custom-domain/MIME checks used a separate bounded verifier. The published helper below has no protection-authentication, custom-domain or MIME-checking option. Staged responsive checks and live desktop Mock/Decision Trace smoke checks passed; clipboard contents and completed downloads were not independently observed. These observations bind this deployment to the archive; they do not extend the archive's Build L3 self-assessment to GitLab, the adapter/configuration or Vercel hosting.

## Prepare and check Vercel delivery

With Node 22 and GitHub CLI available, keep the original three release assets in the reviewed checkout's `.local/release/`. Use the full signed source and archive SHA-256 from that release. The dependency-free adapter uses the existing bounded archive parser, then verifies the **downloaded native Sigstore bundle** with the fixed issuer/repository/signer/source/main-ref/hosted-runner policy. It also checks the native verified statement's subject, workflow, source dependency and builder. Any failure stops before output writes.

```sh
node scripts/release/prepare-vercel-output.mjs --root <reviewed-checkout> --source <full-signed-source> --sha256 <archive-sha256> --output <fresh-delivery-directory>
```

The delivery directory must be absent, have an existing real parent, and sit outside all Git repository ancestry. Links, path collisions and Windows-unsafe names are rejected. Each validated `dist/x` is copied unchanged to `.vercel/output/static/x`; `.vercel/output/config.json` is exactly `{"version":3}` plus LF. No install, application build, `vercel build` or `vercel pull` runs. `release-manifest.json` stays outside the uploaded output and records the public source/archive identity, adapter module hash, configuration hash and each exact archive-to-served path/size/SHA-256 mapping. It contains no account identifiers, local paths or environment values. The adapter/configuration are unsigned; their hashes provide binding evidence, not an extension of the archive's SLSA assessment.

After human merges, require fresh successful GitHub CI on the actual main revision: release/security-tool tests, locked dependency installation, the fixed strict Mock evaluator with a JSON parse check, and `npm run check`. Compare application/build inputs with the signed release source. Keep the existing production domains held and rollback deployment retained. Only then may an authorized maintainer upload this prebuilt output to the existing GitHub-connected project's **Production** target with domain assignment skipped. Use reviewed tooling and existing project identity without adding linkage files, environment files or other configuration to the delivery directory. The verifier permits only the manifest and `.vercel/output/**`, with an exact static inventory and fixed config.

Obtain the candidate's immutable deployment URL and Production/ready identity from the deployment receipt; a `.vercel.app` hostname alone does not prove immutability. Before any promotion, run:

```sh
node scripts/release/verify-deployment.mjs --root <reviewed-checkout> --source <full-signed-source> --sha256 <archive-sha256> --output <delivery-directory> --origin https://<immutable-deployment-host>.vercel.app
```

The verifier repeats native bundle verification, recomputes the manifest from the signed archive, and rejects changed config, missing/extra files, root configuration or links before requesting the deployment. It requires HTTP 200 and exact decoded binary body hashes for `/`, `/index.html` and every static file, with no redirect, credentials, query or cross-origin response. Requests are sequential, limited to 4,097 responses and 256 MiB in total, with a 10-second deadline per response. Its deterministic JSON summary goes to stdout; retain it with the private deployment/source/native-CI/rollback receipt outside the uploaded output. Local policy doubles and loopback gzip tests are not real hosted verification evidence. Hosted Linux must exercise link rejection cases skipped by restricted Windows hosts.

For each release, verify browser behavior, MIME types and platform routing/header settings separately. Check a fresh visitor's Mock default, visible opt-in WebGPU, download disclosure and cancellation without a model download; record any actual inference attempt separately. Byte identity alone does not establish feature parity. Human approval must identify the verified staged deployment before promoting that same Production deployment; these tools never deploy or promote. Advisory checks, unsigned assembly/configuration, downloaded model artifacts and Vercel hosting remain outside the signed archive's Build L3 self-assessment. The dated GitLab observations above remain historical evidence. See Vercel's [Build Output API](https://vercel.com/docs/build-output-api), [static-file mapping](https://vercel.com/docs/build-output-api/primitives#static-files) and [staged deployment options](https://vercel.com/docs/cli/deploy).

References: [SLSA 1.2 Build requirements](https://slsa.dev/spec/v1.2/build-requirements), [GitHub attestations](https://docs.github.com/en/actions/concepts/security/artifact-attestations), [reusable workflows](https://docs.github.com/en/actions/how-tos/reuse-automations/reuse-workflows), [native attestation action](https://github.com/actions/attest), [GitHub CLI verification](https://cli.github.com/manual/gh_attestation_verify), [attestation download](https://cli.github.com/manual/gh_attestation_download).
