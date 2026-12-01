# Release bundle provenance

This increment prepares a GitHub-only path toward **SLSA 1.2 Build L3** for one downloadable compiled Mock web bundle. It does not establish L3 conformance or certification. Current validation produces an **unsigned** Actions artifact; real signing, cryptographic verification and distribution remain open. A signature alone does not establish L3.

The subject is `decision-brief-engine-mock.tar.gz`, containing only allowlisted static files under `dist/`. `SHA256SUMS` hashes the actual compressed archive. Source files, node_modules, source maps, model weights and local configuration are excluded. The archive is a static web bundle, not an npm package or container. Existing GitLab validation and the independently built Vercel production deployment remain outside this claim. Chainguard Checks, Workspaces and Wolfi compatibility supply advisory evidence, not provenance for these bytes.

## Workflow and trust boundary

- [Release validation](../../.github/workflows/release-validation.yml) runs on `pull_request` with read-only permissions and calls only the reusable build. It cannot reach signing or OIDC.
- [Release bundle](../../.github/workflows/release.yml) is manual and defaults to `validate`. Its future `attest` route is restricted to this repository's `main` branch. No workflow creates a release, tag, package or deployment.
- [Reusable release build](../../.github/workflows/release-build.yml) has no caller inputs or secrets. It checks out `github.sha`, uses Node 22.23.5, runs `npm ci`, the fixed strict Mock evaluator, `npm run check` and portable release-tool tests. Mock mode is fixed; WebGPU and browser diagnostics are disabled. Every job uses a fresh GitHub-hosted Ubuntu runner. Dependency/build caches and persisted checkout credentials are disabled.
- [Trusted release provenance](../../.github/workflows/release-provenance.yml) independently gates the future main-only manual route and invokes the build internally. Its separate signing job downloads only the current run's internally returned artifact ID, recomputes the archive digest and signs a fixed subject path. It executes no repository, dependency or artifact code. Only that job receives `id-token: write` and `attestations: write`. A fresh verification job receives read permissions and checks the same bytes against repository, builder workflow, builder commit, source commit/ref and hosted-runner constraints.

The build returns the archive's SHA-256 separately from the Actions artifact ID; the Actions upload digest describes its transport archive and is not the release archive digest. Artifact uploads name exactly two validated files under ignored `.local/release/`; hidden-file inclusion is enabled only to reach those explicit paths.

Same-repository `uses: ./.github/workflows/...` references resolve at the caller's commit. Consequently the manual entry, provenance wrapper, reusable build and checked-out source share `github.sha`. Consumers must review and pin that exact commit. Inside a called workflow, `github.workflow_ref` identifies the caller; it must not be used to invent the trusted wrapper identity. The verifier explicitly expects `this-side-down/decision-brief-engine/.github/workflows/release-provenance.yml` and constrains both signer and source digests to the approved commit. There are no caller-controlled source, command, predicate, profile or artifact inputs; `mode` only selects the route.

`actions/attest` publishes provenance to GitHub and, for a public repository, the public Sigstore transparency service. **It has no dry-run mode.** `push-to-registry: false` disables registry upload, not attestation publication. Validation never invokes it. A later explicitly approved signing run is required before evaluating signed evidence; a human must separately approve distribution of the verified bytes.

## Requirement and evidence map

The reference is the [SLSA 1.2 Build requirements](https://slsa.dev/spec/v1.2/build-requirements). The following describes implementation and evidence boundaries, not an achieved level.

| Requirement | Prepared control | Current evidence / remaining work |
| --- | --- | --- |
| Consistent process and suitable platform | Fixed source, lockfile, Mock profile and reviewed workflow at one commit; hosted runners; immutable action pins | Source/static policy review and hosted validation observed at the checkpoint below; later revisions require fresh checks |
| Provenance exists and is distributed | Native provenance action targets the exact compressed archive; future consumers verify through GitHub | Unsigned packaging only now; real provenance generation, contents and durable distribution are open |
| Authentic provenance (L2+) | GitHub OIDC/native attestations; constrained `gh attestation verify` | Real signatures, transparency entry and verification **UNOBSERVED** |
| Unforgeable provenance (L3) | Trusted reusable wrapper owns the build; no arbitrary caller recipe/input; signing authority isolated from build code | Architecture prepared; inspect a real statement's builder/source fields and assess control-plane protection before any L3 claim |
| Hosted and isolated builds (L2/L3) | Separate ephemeral hosted build/sign/verify jobs, no self-hosted runners or cross-build caches | Hosted validation build observed; signing/verification execution, platform isolation and full L3 requirements assessment remain open |
| Consumer policy and negative cases | Exact repository, reusable signer and signer/source digest, `refs/heads/main`, deny self-hosted runners | Local policy doubles reject altered bytes/wrong source/wrong builder; actual cryptographic negative drills remain open |

Observed checkpoint: [unsigned hosted validation run](https://github.com/this-side-down/decision-brief-engine/actions/runs/46702340903) passed for PR head `78400dbcb3d7537f49ef7800231c80e0c334cc47`, tested as merge revision `401087434d096c2b54e035b7acfbe86c1cb669cf`. Node 22.23.5/npm 10.9.9 completed all 21 release-tool tests with no skips, the strict Mock evaluator, all 623 project tests, typecheck, build, packaging and archive inspection. This is historical evidence for those revisions; it does not establish later checks, signing, cryptographic verification or L3 conformance.

## Validation without signing

From a clean checkout using Node 22.23.5 and no inherited `VITE_*` overrides, set `VITE_GENERATION_MODE=mock`, `VITE_ENABLE_WEBGPU_INFERENCE=false` and `VITE_BROWSER_GENERATION_DIAGNOSTICS=false`, then run:

```sh
node --test scripts/release/*.test-node.mjs
npm ci
npm run --silent eval:pipeline -- --mode=mock --fixture=platform-rearchitecture-review --json --fail-on-quality
npm run check
node scripts/release/bundle.mjs pack
node scripts/release/bundle.mjs check
```

The packager uses a bounded deterministic ustar/gzip subset with normalized metadata: identical `dist/` input produces identical normalized archive bytes. Reproducible application builds across platforms are not established; local and hosted bundles differ. The checker reads archive bytes without extracting or executing them; it rejects links, unexpected names, source maps, malformed headers and checksum changes. Filesystem-link tests report a specific skip when a Windows host forbids creating links; hosted Linux validation must exercise those cases. Tests using a `gh` policy double are not cryptographic evidence.

## Verify a future approved signed bundle

Obtain the archive and `SHA256SUMS` from the exact successful approved signing run, retain its source commit and run URL, and place the two files under `.local/release/` in a reviewed checkout. Confirm the archive digest and safe inventory, then authenticate the provenance using a current GitHub CLI:

```sh
node scripts/release/bundle.mjs check
node scripts/release/verify.mjs <approved-full-main-commit>
```

The second command invokes:

```sh
gh attestation verify .local/release/decision-brief-engine-mock.tar.gz \
  --repo this-side-down/decision-brief-engine \
  --signer-workflow this-side-down/decision-brief-engine/.github/workflows/release-provenance.yml \
  --signer-digest <approved-full-main-commit> \
  --source-digest <approved-full-main-commit> \
  --source-ref refs/heads/main \
  --deny-self-hosted-runners
```

Never execute the bundle as part of verification. On the first approved real signing run, inspect the actual provenance fields and verify that altered archive bytes, a different source commit and a different signer workflow all fail the real verifier. Retain sanitized evidence and assess the complete SLSA requirements before making a level claim. Only then may a human separately publish those exact verified bytes; the workflow does not publish a GitHub Release automatically.

References: [GitHub attestations](https://docs.github.com/en/actions/how-tos/secure-your-work/use-artifact-attestations/use-artifact-attestations), [reusable workflows](https://docs.github.com/en/actions/how-tos/reuse-automations/reuse-workflows), [native attestation action](https://github.com/actions/attest), [GitHub CLI verification options](https://cli.github.com/manual/gh_attestation_verify).
