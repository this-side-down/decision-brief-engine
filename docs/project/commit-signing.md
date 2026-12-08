# Commit signing

DBE uses Chainguard Guardener's [commit verification](https://www.chainguard.dev/docs/chainguard/guardener/github/commit-verification) to check every commit in a pull request against [.chainguard/source.yaml](../../.chainguard/source.yaml). The policy trusts GitHub's published platform signing keys. It contains no personal identity allowlist or private key.

A valid signature establishes that GitHub created the commit for an authenticated account. It does not establish that a particular human wrote or reviewed the change. Repository access, required CI and human review remain separate controls. This policy does not accept an arbitrary local GPG or SSH signature, even if GitHub labels it Verified.

## Publishing changes

For web-based contributions, create a branch in GitHub and use the web editor to commit reviewed changes. For outside contributors, use a branch in a fork and open a pull request. Confirm that the resulting commit has a GitHub-verified platform signature.

For local or agent-prepared changes, GitHub's [createCommitOnBranch API](https://docs.github.com/en/graphql/reference/commits#createcommitonbranch) provides a publication route without handing a signing key to the agent:

1. Make and review the change locally; run the appropriate checks.
2. Create a clean remote branch from the reviewed base. Retain existing branches and work.
3. Confirm the authenticated GitHub account and its commit-email privacy settings before publication. API commits use that account's identity; local Git author settings do not override it. Use a GitHub noreply address for public work.
4. Prepare an explicit file list and base64-encoded UTF-8 contents from the reviewed diff. Use the current remote branch SHA as `expectedHeadOid`; a changed branch must stop publication for review.
5. Submit the request using the existing authenticated `gh` session. Verify the returned commit's signature, author privacy, tree and exact diff before opening the PR.
6. Require the current PR's CI and signing results before human merge.

A request file for one reviewed text file has this shape; replace the uppercase placeholders and keep the request outside the checkout:

```json
{
  "query": "mutation($input: CreateCommitOnBranchInput!) { createCommitOnBranch(input: $input) { commit { oid } } }",
  "variables": {
    "input": {
      "branch": {
        "repositoryNameWithOwner": "OWNER/REPOSITORY",
        "branchName": "BRANCH"
      },
      "expectedHeadOid": "CURRENT_REMOTE_BRANCH_SHA",
      "message": { "headline": "Describe the reviewed change" },
      "fileChanges": {
        "additions": [
          { "path": "REVIEWED_FILE_PATH", "contents": "BASE64_UTF8_CONTENTS" }
        ]
      }
    }
  }
}
```

```sh
gh api graphql --input signing-request.json
```

GitHub documents automatic signing when supported; inspect the actual returned commit rather than assuming success. This route records the authenticated account as the author. Preserve agent attribution in the PR description; a platform signature is not a claim of human authorship. Do not upload private files, credentials or an unreviewed working tree.

All commits in a PR must satisfy the policy. Adding a signed commit on top of an unsigned commit does not repair the earlier signature. Prepare a clean signed branch containing the reviewed final change; retain the old branch and evidence rather than rewriting published history automatically. GitHub-signed squash merges are a separate main-branch commit and do not exempt unsigned PR commits.

Dependabot normally creates GitHub-signed commits. Verify its actual result rather than trusting the bot name. Adding other trusted personal keys or keyless identities requires a reviewed policy change; never use an unrestricted identity wildcard to make a failed check pass.

## Required signing-policy guard

The existing required `typecheck-and-build` job runs [the policy guard](../../scripts/security/signing-policy.mjs) before dependency installation. It fails if `.chainguard/source.yaml` is missing, unreadable, not a regular file, or differs from the approved policy. This prevents accidental policy loss from leaving only a neutral no-policy result at the PR gate.

The guard pins the approved file's SHA-256, normalizing CRLF to LF for Windows checkouts. Other edits, including comments or added authorities, require a reviewed update to both the policy and its expected digest. It uses Node built-ins and needs no dependency installation:

```sh
node scripts/security/signing-policy.mjs
node --test scripts/security/signing-policy.test-node.mjs
```

Tests cover the approved policy, missing policy and altered trust, including an additional authority. The guard does not make policy or CI immutable to a maintainer who can change both through review.

## Main commit signature audit

The [Main commit signature workflow](../../.github/workflows/commit-signing.yml) provides separate post-merge evidence. On a push to main it checks out the exact event commit and cryptographically verifies its signature against GitHub's platform keys in a fresh public-only GPG keyring. PR runs validate the real PR head, not GitHub's synthetic merge commit; manual runs are restricted to main.

The [auditor](../../scripts/security/verify-commit-signature.mjs) requires Node 22, Git, GPG and HTTPS access to the policy's public-key endpoint. It requires the expected commit to match the checkout, runs the policy guard, and fails on unsigned or invalid commits, unavailable key material or verification errors. It creates no signatures, uses no private signing key or API credentials, and prints a short verdict without raw commit or GPG output.

The README badge is filtered to `branch=main` and `event=push`. A PR pass does not make it green: the first main result appears after the workflow is merged and a real push audit completes. It reports the latest audited main push, not every historical commit, human authorship or code safety.

This audit detects a problem after merge; it is not an additional required merge check or GitHub's native required-signatures rule. Investigate a failing audit before a release. The audit does not roll back, publish or deploy anything, and it does not extend the release archive's SLSA assessment.

## Activation and validation

Guardener [reads its configuration from the default branch](https://www.chainguard.dev/docs/chainguard/guardener/github/configuration). The PR introducing this file can still show a neutral no-policy result. It does not demonstrate hosted enforcement.

After human merge:

1. Observe `Enforce - Commit Signing` genuinely accept a trusted signed PR commit under the merged policy.
2. In an unmerged validation branch, observe it reject an unsigned PR commit. Close that validation PR without merging; retain the evidence.
3. Make `Enforce - Commit Signing` required for protected main, selecting the Chainguard App as its expected source. Preserve the existing `typecheck-and-build` requirement, strict base checks, review and branch protections. Keep the separate Chainguard workload check advisory.
4. Confirm both required checks apply to a fresh PR before recording enforcement as active.

GitHub accepts neutral and skipped results for a required check, so merely requiring the old no-policy result is insufficient. Local cryptographic verification and a tampered-payload rejection are useful pre-merge evidence, distinct from the hosted pass/fail drill. Keep activation evidence in [#213](https://github.com/this-side-down/decision-brief-engine/issues/213); do not close it on the policy merge alone.

If verification cannot run, diagnose the policy, app result and signature. Do not silently remove the required check or broaden trusted keys. Any maintainer-approved recovery must record the reason and restoration of the gate.

## Release boundary

Source commit verification is separate from the [signed release archive](../security/supply-chain.md) and its [SLSA Build L3 self-assessment](../security/slsa-build-assessment.md). This change adds no signing keys to CI, changes no release workflow and does not deploy production.
