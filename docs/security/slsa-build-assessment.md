# SLSA 1.2 Build assessment

## Scope and conclusion

This is DBE's published self-assessment of the GitHub build/signing path for the compiled web archive `decision-brief-engine-mock.tar.gz`. The reviewed controls and observed signed-release evidence support **SLSA 1.2 Build L3 build-platform requirements**, subject to the platform trust assumptions below. It is not third-party certification. The [published v0.4.1 release](https://github.com/this-side-down/decision-brief-engine/releases/tag/v0.4.1) records the corrected Mock-default/WebGPU-opt-in source, archive and downloaded-asset verification; the checkpoint details below remain historical evidence.

The v0.4.1 fixed recipe keeps Mock as the default while enabling the existing opt-in `Qwen3.5-4B-q4f16_1-MLC` model and split-stage setting. Fresh build, signing, full-statement review and published-asset verification are complete; the [release evidence](supply-chain.md#published-v041-evidence) records the exact source, run, attestation and archive digest. The legacy `mock` asset basename is unchanged. Existing v0.4.0 Mock-only assets remain immutable. Artifact identity and build provenance do not establish browser inference quality or production delivery.

The [observed run](https://github.com/this-side-down/decision-brief-engine/actions/runs/46818063908) used source and signer commit `799463cd914c75fc74db0567db1a61cf2490d467` on `main`. Its source package was still v0.3.3. The archive digest was `0a340aa2e39b271ab39ada23cd84b16173366f000d6b69e2a34ef9d73846fa24`; its [public attestation](https://github.com/this-side-down/decision-brief-engine/attestations/75028763) and verification results are historical checkpoint evidence, not a release-version substitution.

The v0.4.0 packager additionally includes the project's MIT notice as canonical LF bytes in `dist/LICENSE.txt` and checks its presence/integrity against the reviewed source `LICENSE`. Only source-checkout CRLF sequences are converted to LF; every other byte is preserved, and downloaded archive bytes are never normalized. This distribution fix was not present in the historical six-file checkpoint; final v0.4.0 evidence is recorded in its release.

The scope excludes the Source track, dependency security, application correctness, reproducible application builds, npm/container distribution, GitLab validation, unsigned adapter/configuration and Vercel hosting. A valid signature alone does not establish a SLSA level or preservation of opt-in features.

## Requirement matrix

The normative references are the [SLSA 1.2 Build requirements](https://slsa.dev/spec/v1.2/build-requirements), [provenance requirements](https://slsa.dev/spec/v1.2/build-provenance) and [platform assessment guidance](https://slsa.dev/spec/v1.2/assessing-build-platforms).

| Requirement | DBE control and observed evidence | Assessment / limit |
| --- | --- | --- |
| Producer: choose a suitable platform | Standard GitHub-hosted Ubuntu jobs, immutable official action pins and a reviewed reusable build/signing wrapper | Met for this scope using the published platform assurances below |
| Producer: consistent build process | One source SHA, fixed Node 22.23.5 and Mock-default/WebGPU-opt-in profile, lockfile install, strict Mock gate, tests/typecheck/build and bounded packaging; successful v0.4.1 run recorded above | Met for the reviewed release; later revisions require fresh checks |
| Producer: distribute provenance | Native provenance is publicly available; the consumer guide supports GitHub lookup and a portable downloaded Sigstore bundle | v0.4.1 distribution and downloaded-asset verification are complete; v0.4.0 evidence remains historical |
| Platform: provenance exists (L1+) | Actual in-toto statement names the archive and independently recomputed compressed-byte SHA-256 | Met at the checkpoint |
| Platform: authentic provenance (L2+) | Real GitHub OIDC/Sigstore verification accepted exact bytes, certificate identity/source constraints and a public transparency timestamp | Met at the checkpoint; depends on trusted platform/signing services |
| Platform: unforgeable provenance (L3) | Trusted wrapper owns the build internally. No arbitrary caller recipe, source, artifact or predicate inputs. Only the isolated signing job has OIDC/write authority; it performs no checkout, dependency install or artifact execution | Met for the reviewed design and observed execution under the stated platform assumptions; artifact subject/digest are permitted build outputs |
| Platform: hosted build (L2+) | Build/sign/verify jobs all use standard `ubuntu-24.04` hosted runners; workflow/run evidence confirms the nested build; certificate policy rejects self-hosted signing runners | Met; the CLI runner constraint alone does not establish the nested build's runner |
| Platform: isolated build (L3) | Fresh hosted jobs, no dependency/build caches, build lacks signing authority, signing downloads only the current run's internal immutable artifact ID and recomputes its digest | Met using GitHub's hosted VM isolation assurance; DBE has not independently tested hypervisor/control-plane isolation |
| Provenance: complete relevant external parameters (L3) | Actual workflow build type, repository/ref/path, source dependency, builder and run match the fixed recipe and invocation; no unexpected external parameters | Met at the checkpoint after statement review. `mode` selects signing or validation, without changing the recipe; any future caller build inputs require reassessment |

## Statement and verification evidence

The statement returned by successful native verification, rather than an unverified JSON payload, was reviewed for:

- `_type=https://in-toto.io/Statement/v1` and `predicateType=https://slsa.dev/provenance/v1`.
- `buildType=https://actions.github.io/buildtypes/workflow/v1`.
- An external `workflow` object containing only the expected repository, `refs/heads/main` and `.github/workflows/release.yml` path. No arbitrary caller build parameters were present.
- The source repository dependency at the full checkpoint commit, a `workflow_dispatch` event and `github-hosted` runner metadata.
- Builder `https://github.com/this-side-down/decision-brief-engine/.github/workflows/release-provenance.yml@refs/heads/main`, matching signer/source certificate digests and the exact run/attempt invocation.
- The archive subject and actual compressed-byte digest above, GitHub issuer `https://token.actions.githubusercontent.com`, and verified Sigstore transparency timestamp.

GitHub CLI accepted the exact archive using repository, GitHub issuer, signer workflow, signer commit, source commit/ref and hosted-runner constraints. Real rejection checks returned nonzero for a wrong source commit, signer workflow, signer commit and source ref. Modified archive bytes failed against the original downloaded bundle, while unchanged bytes passed against that same bundle. Policy-double tests are separate coverage of command constraints, not evidence of these cryptographic results.

The CLI flags do not separately enforce the build type or absence of extra external-parameter fields. The explicit statement review above supplies that checkpoint evidence and must be repeated for the final release. Native provenance includes the source revision; it does not enumerate every npm dependency. Dependency enumeration is best effort under the specification. Networked locked installation does not establish dependency safety or reproducibility.

## Platform assumptions

The trusted boundary includes GitHub Actions' control plane and standard hosted VM runtime, artifact transport/storage, the reviewed wrapper and pinned signing actions, GitHub OIDC, and Sigstore's certificate/transparency services. Build code and dependencies execute without signing authority on a separate VM. Their ability to affect their own output does not grant authority to forge another build's provenance.

GitHub documents standard hosted jobs as fresh isolated VMs and recommends a reusable workflow that owns both build and attestation as its route to SLSA Build L3. DBE relies on those published assurances; it has not independently audited GitHub administrators, VM isolation or Sigstore operations. GitHub's guidance is framed around SLSA v1; this document separately maps DBE to the v1.2 requirements. See [hosted runners](https://docs.github.com/en/actions/concepts/runners/github-hosted-runners), [secure use](https://docs.github.com/en/actions/reference/security/secure-use), [reusable-workflow attestation guidance](https://docs.github.com/en/actions/how-tos/secure-your-work/use-artifact-attestations/increase-security-rating) and the [native workflow build type](https://github.com/actions/buildtypes/blob/main/workflow/v1/README.md).

The repository's workflow can evolve. Exact signer/source SHA constraints bind consumer trust to the reviewed revision rather than any future workflow at the same path. Main-only routing is an additional control, not a substitute for that pin. A complete final-release statement review and renewed checks are required after source or workflow changes.

## Chainguard's separate contribution

Chainguard Checks and Workspaces provide advisory dependency installation, strict Mock evaluation and full project checks. The optional [Wolfi run at the checkpoint source](https://github.com/this-side-down/decision-brief-engine/actions/runs/46819248735) passed compatibility validation in the pinned image. Its Node 26 environment is separate from the fixed Node 22 release builder.

Cosign verified the upstream signature and SLSA v1 provenance for `cgr.dev/chainguard/node@sha256:86e22ff4e0044fb38147b3366d864ec508a6dd0b72312d2ffe24abe27f50335c`, using issuer `https://token.actions.githubusercontent.com` and identity `https://github.com/chainguard-images/images/.github/workflows/release.yaml@refs/heads/main`, with transparency verification. The verified provenance subject matched that exact image digest. This establishes upstream image identity, not DBE build provenance: none of these advisory tools builds or attests the release archive, and no upstream SLSA level transfers to DBE.

## Subsequent release and promotion gates

The corrected v0.4.1 release has completed fresh build, signing, full-statement review and published-asset verification. Existing v0.4.0 assets remain immutable. Each subsequent release still requires human-reviewed source, successful CI on the actual revision, fresh signing, archive/license inspection, source/signer/issuer/ref verification and verification of the exact published assets. The [supply-chain guide](supply-chain.md#final-release-distribution-gate) gives the procedure. Verify the actual compiled Mock default, browser opt-in and consent behavior before each promotion; functional evidence and production-delivery verification remain separate from build provenance.
