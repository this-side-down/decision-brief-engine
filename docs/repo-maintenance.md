# Repository Maintenance

## CI

GitHub Actions runs on pull requests and pushes to `main`.

The required CI check is `CI / typecheck-and-build`, or `typecheck-and-build` if GitHub displays the shorter name. The Chainguard App's `Enforce - Commit Signing` check is also required for PR merges.

The [CI workflow](../.github/workflows/ci.yml) runs:

- The [approved signing-policy guard](project/commit-signing.md#required-signing-policy-guard) before dependency installation
- Dependency-free release and security-tool tests
- `npm ci` using the committed lockfile
- The fixed strict Mock evaluator with a JSON parse check
- `npm run check` (tests, typecheck, and production build)

The job ID and required-check name remain `typecheck-and-build`.

The separate [main commit signature audit](project/commit-signing.md#main-commit-signature-audit) verifies the exact main push tip after merge. It provides badge evidence, not an additional required merge check. Investigate a failing audit before a release.

Chainguard workload Checks and manual Wolfi compatibility checks are advisory. [Recurring dependency and source-security checks](security/recurring-checks.md) provide scheduled or manual monitoring; they do not replace the required merge checks.

[Production delivery](project/ai-native-development.md#production-delivery) verifies the signed release archive and stages its static files on Vercel without rebuilding. A human maintainer authorizes promotion of that verified deployment.

## Branch ruleset

Path:

Repo -> Settings -> Rules -> Rulesets -> New ruleset -> New branch ruleset

Ruleset:

- Name: `main-protection`
- Enforcement: Active
- Bypass list: None
- Target branches: Include default branch

Enable:

- Restrict deletions
- Require a pull request before merging
- Require status checks to pass
- Block force pushes

Pull request settings:

- Required approvals: 0
- Require review from Code Owners: off
- Dismiss stale pull request approvals: off
- Require approval of most recent reviewable push: off
- Require conversation resolution before merging: on, if available

Status check settings:

- Require branches to be up to date before merging: on
- Required status check: `typecheck-and-build` (expected source: GitHub Actions)
- Required status check: `Enforce - Commit Signing` (expected source: Chainguard App)

Do not enable:

- GitHub's native `Require signed commits` rule (separate from the required Chainguard verification check)
- Require deployments
- Restrict creations
- Restrict updates
- Commit metadata restrictions
- Tag rules
- Push ruleset

## Recommended repository settings

Settings -> General -> Pull Requests:

- Allow squash merging: on
- Allow merge commits: off
- Allow rebase merging: off
- Automatically delete head branches: on
- Always suggest updating pull request branches: on, if available
- Allow auto-merge: optional for human maintainers; agents must not enable auto-merge or merge a pull request

Settings -> Actions -> General:

- Actions permissions: allow GitHub-created actions and verified creators
- Workflow permissions: read repository contents and packages
- Do not allow GitHub Actions to create and approve pull requests

Settings -> Code security and analysis:

- Dependency graph: on
- Dependabot alerts: on
- Dependabot security updates: on
- Secret scanning: on
- Push protection: on, if available

Settings -> General -> Repository details:

- Description: Mocked AI-native decision brief demo with a visible Capture Layer.
- Website: https://dbe.this-side-down.com/
- Topics: `ai`, `product-management`, `decision-support`, `vite`, `react`, `typescript`
