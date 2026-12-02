# Release bundle provenance

DBE has a GitHub-only build and signing path for `decision-brief-engine-mock.tar.gz`, a separately downloadable compiled Mock web bundle. A real signed checkpoint has passed cryptographic verification and rejection checks. The [SLSA 1.2 Build assessment](slsa-build-assessment.md) records the assessed L3 build controls, evidence and platform assumptions. This is a self-assessment, not third-party certification. The v0.4.0 candidate still requires fresh signing at its final merged source and verification of the published release assets.

The archive contains allowlisted static files under `dist/`, plus the project `LICENSE` packaged as `dist/LICENSE.txt`. The notice preserves the committed LF bytes: only checkout CRLF sequences are converted to LF, with every other byte unchanged. The checker requires that notice and compares its bytes with the same canonicalized `LICENSE` from the reviewed source checkout; it never normalizes the archive itself. `SHA256SUMS` hashes the actual compressed archive. Application source files, node_modules, source maps, model weights and local configuration are excluded. This is a static web bundle, not an npm package or container. GitLab validation and the independently built Vercel production deployment are outside the assessment. Chainguard Checks, Workspaces and Wolfi compatibility provide separate advisory evidence, not provenance for these bytes.

## Workflow and trust boundary

- [Release validation](../../.github/workflows/release-validation.yml) runs on pull requests with read-only permissions and calls only the reusable build. It cannot reach signing or OIDC.
- [Release bundle](../../.github/workflows/release.yml) is manual and defaults to unsigned `validate`. The approved `attest` route is restricted to this repository's `main` branch. No workflow creates a release, tag, package or deployment.
- [Reusable release build](../../.github/workflows/release-build.yml) has no caller inputs or secrets. It checks out `github.sha`, uses Node 22.23.5, and runs `npm ci`, the fixed strict Mock evaluator, `npm run check` and release-tool tests. Mock mode is fixed; WebGPU and browser diagnostics are disabled. Each job uses a fresh GitHub-hosted Ubuntu runner. Dependency/build caches and persisted checkout credentials are disabled.
- [Trusted release provenance](../../.github/workflows/release-provenance.yml) independently gates the main-only manual route and invokes the build internally. A separate signing job downloads only the current run's internally returned artifact ID, recomputes the archive digest and signs a fixed subject path. It executes no repository, dependency or artifact code. Only that job receives `id-token: write` and `attestations: write`. A fresh read-only verification job checks the same bytes against the GitHub OIDC issuer, repository, builder workflow, builder commit, source commit/ref and hosted-runner constraints.

The archive SHA-256 and Actions artifact ID are separate identities. The Actions upload digest describes its transport archive, not the release archive. Upload paths name exactly the archive and checksum under ignored `.local/release/`.

Same-repository reusable workflow references resolve at the caller's commit, so the manual entry, provenance wrapper, build and source share `github.sha`. Consumers must review and pin that exact commit. The expected signer is `this-side-down/decision-brief-engine/.github/workflows/release-provenance.yml`, not the caller workflow. There are no caller-controlled source, command, predicate, profile or artifact inputs; `mode` only selects validation or signing of the fixed recipe.

`actions/attest` publishes provenance to GitHub and, for this public repository, Sigstore's public transparency service. **It has no dry-run mode.** `push-to-registry: false` prevents registry upload, not attestation publication. A maintainer must explicitly approve signing; unsigned validation never invokes it.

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

From a clean checkout with Node 22.23.5 and no inherited `VITE_*` overrides, set `VITE_GENERATION_MODE=mock`, `VITE_ENABLE_WEBGPU_INFERENCE=false` and `VITE_BROWSER_GENERATION_DIAGNOSTICS=false`, then run:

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

After a release has published its verified assets, obtain its archive, checksum and attestation bundle from that release. Read the release notes for the **full source commit and signing run**; do not substitute the latest main commit or a locally rebuilt archive. For example, once v0.4.0 is published:

```sh
gh release download v0.4.0 --repo this-side-down/decision-brief-engine \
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

Publish those same three files and record the full source commit, run URL, archive SHA-256 and assessment link in the release notes. Download the published assets and repeat checksum/inventory and constrained bundle verification. A source-code ZIP, older checkpoint or rebuilt archive cannot substitute. This durable distribution and final-download check remains open for the v0.4.0 candidate; the signing workflows do not publish a release automatically.

References: [SLSA 1.2 Build requirements](https://slsa.dev/spec/v1.2/build-requirements), [GitHub attestations](https://docs.github.com/en/actions/concepts/security/artifact-attestations), [reusable workflows](https://docs.github.com/en/actions/how-tos/reuse-automations/reuse-workflows), [native attestation action](https://github.com/actions/attest), [GitHub CLI verification](https://cli.github.com/manual/gh_attestation_verify), [attestation download](https://cli.github.com/manual/gh_attestation_download).
