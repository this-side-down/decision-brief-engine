# Recurring security checks

[Recurring security checks](../../.github/workflows/security-checks.yml) audits the locked npm dependency graph and scans committed source with selected Semgrep Community Edition rules. It runs manually on `main` and weekly on Tuesday at 15:23 UTC. GitHub schedules can be delayed and can be disabled after repository inactivity; this is periodic feedback, not a continuous security guarantee or a new merge gate.

Pull requests run deterministic privacy and failure-policy tests plus the pinned Linux engine against a disposable synthetic fixture. They do not scan repository source for findings or gain write permissions. Security findings remain separate from the required application CI and production release process. [#208](https://github.com/this-side-down/decision-brief-engine/issues/208) records the completed implementation and actual-main acceptance checks.

## Run and interpret a check

Use a clean, committed checkout with Node **22.23.5**, its bundled npm **10.9.9**, Git, Docker running Linux containers and `tar`. Choose a fresh output directory whose existing parent is outside every Git repository:

```sh
node scripts/security/check.mjs --private-output <absolute-private-evidence-directory>
```

The portable command also works from PowerShell; quote paths containing spaces. It exports the exact committed tree, rejects links and unsafe tracked paths, and verifies the snapshot against Git blob identities. Ignored files, installed dependencies and Git metadata are not scanned. An empty ignore file in the private snapshot prevents a blanket test-directory exclusion.

The dependency check runs `npm audit --json --package-lock-only --ignore-scripts` against a private copy of the package metadata, with empty user/global configuration and the official npm registry. It does not install dependencies, execute lifecycle scripts or apply fixes. Public dependency names and versions are sent to the registry's advisory service. The source scan uses the digest-pinned official Semgrep image offline, non-root and read-only, without host credentials, metrics or automatic version checks.

Every tracked JavaScript/TypeScript target must appear in the completed source scan; a missing or skipped required file is an error. Generic secret-pattern coverage of other file types remains best effort. Only the public source/rule/fixture copies are made readable to the unprivileged container; their enclosing evidence directory and raw reports retain private permissions. Local read-only Git commands may use the host home for normal Git/EOL configuration. Docker uses an empty private configuration and home, with no forwarded registry credentials.

The public JSON has fixed statuses, numeric counts, the tested commit and tool/rule pins:

| Exit | Meaning | Maintainer action |
| --- | --- | --- |
| `0` | Both checks completed; no active findings under the reviewed policy | Read the coverage limits below; a pass is not proof of safety |
| `1` | Any known dependency advisory or unreviewed source/secret-pattern finding | Triage privately and open a separate bounded fix |
| `2` | Setup, download, integrity, timeout, engine, schema or parsing failure | Repair the check; do not treat missing coverage as a pass |

All severities and confidence levels count. Native exits remain separate from the policy verdict: Semgrep can exit `1` for the three exact reviewed fixture findings while the aggregate policy exits `0`. Counts explicitly distinguish raw, triaged and active findings. Tool failures take precedence over a finding verdict.

## Finding custody

Treat public-repository Actions logs, summaries and artifacts as public. The workflow publishes no raw report, SARIF, advisory detail, matched code, source path, rule identifier or native error message. All subprocess output is bounded and captured in the private evidence directory; only an allowlisted summary is printed.

Hosted raw files exist only in the runner's temporary storage and are discarded when the hosted runner is retired. **This increment provides no durable private hosted report or downloadable private artifact.** For durable triage, a maintainer reruns the same committed command locally and retains its output in an access-controlled directory outside Git. On Unix, files and directories request restrictive modes; Windows maintainers must use a directory with appropriate inherited access controls. Never paste raw reports into public issues or attach them to a public workflow. Detailed findings belong in private tracking. No new service login, secret or permission grant is required.

## Reviewed exceptions and pin maintenance

[The policy](../../scripts/security/policy.json) pins the scanner image, upstream rule revision, archive checksum and each of 60 selected rule files: JavaScript, TypeScript/React and generic secret patterns. Rule contents are downloaded at runtime, not redistributed under DBE's MIT license. The upstream **Semgrep Rules License** remains alongside the extracted files; see [its terms](https://semgrep.dev/legal/rules-license/).

Only three previously reviewed constant-HTML test fixtures have exceptions. Each is bound to one rule, repository path, complete Git blob, exact match location and an expiry date. A changed file, new occurrence or expired exception is an active finding, not an automatic suppression. No whole test directory, confidence level or rule is disabled. Review the private report and source before changing an exception. Pin updates require a new reviewed PR, scanner compatibility checks and the controlled-finding drill; do not switch to a floating registry pack or silently broaden the baseline.

To verify the real engine's failure path without changing application code or evaluator expectations:

```sh
node scripts/security/check.mjs --self-test --private-output <different-fresh-private-directory>
```

This creates a disposable clean JavaScript fixture, then introduces a browser-URL source flowing into an `eval` sink. The fixed taint rule must detect that source-to-sink flow. The harness succeeds only after observing native/policy exits `0`/`0`, then `1`/`1`. Its overall exit `0` means the failure-path test passed, not that the seeded source was clean. Unit tests separately exercise malformed reports, engine failures, exception drift and canary-output privacy. Private process-status files retain native exits, signals and timeout status even when a command fails.

## Coverage and completion boundary

The advisory database and the selected Community Edition source/secret-pattern rules cover known cases at the tested revision. They do not comprehensively audit upstream source, malicious packages, model weights/WASM downloads, the full Git history, runtime behavior or deployment infrastructure. Schema-complete output and a valid release signature do not establish vulnerability absence. This workflow neither certifies SLSA compliance nor extends the archive-only [build assessment](slsa-build-assessment.md).

The merged workflow supplies ongoing manual and weekly checks on GitHub `main`; no second repository or source reconciliation is required. After reviewed policy or scanner changes, run the manual check on the actual merged revision and record only its sanitized result. Check scheduled-run health periodically and triage findings privately. Candidate-equivalent local runs, PR unit tests and the synthetic Linux engine drill remain distinct from an actual-main scan. These checks do not deploy or alter production.

References: [npm audit](https://docs.npmjs.com/cli/v10/commands/npm-audit/), [Semgrep metrics](https://docs.semgrep.dev/metrics), [GitHub manual and scheduled events](https://docs.github.com/en/actions/reference/workflows-and-actions/events-that-trigger-workflows).
