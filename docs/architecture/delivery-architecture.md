# Delivery architecture

GitHub is DBE's single source for code, issues, pull requests, required CI and releases. The existing Vercel project is connected to GitHub; production uses verified signed release files and a separate human promotion decision. Chainguard commit-signature verification is required for merges; workload Checks and optional Workspaces provide separate developer feedback.

```mermaid
flowchart TB
  subgraph development["Development · contributor boundary"]
    architect(["Product architect / contributor"])
    agent["Claude Code / Codex"]
    workingTree["Local checkout or optional Chainguard Workspace"]
    ollama["Local Ollama · development only"]
    architect -->|"Scope and constraints"| agent
    agent -->|"Edit and run pre-push checks"| workingTree
    workingTree -.->|"Optional evaluation"| ollama
  end

  subgraph github["GitHub · source, review and CI authority"]
    pullRequest["Repository and pull requests"]
    ci["Required PR / main CI · Node 22"]
    mergeGate{"Both required checks pass"}
    reviewer(["Maintainer / reviewer"])
    main["Protected main"]
    mainAudit["Main commit signature audit · read-only"]
    security["Weekly / manual security scans"]
    wolfi["Manual pinned-Wolfi compatibility workflow"]
    pullRequest -->|"Current merge inputs"| ci
    ci -->|"Passing CI"| mergeGate
    mergeGate -->|"Ready for maintainer review"| reviewer
    reviewer -->|"Review and merge"| main
    main -->|"Actual merged revision"| ci
    main -->|"Exact pushed commit"| mainAudit
    main -->|"Scheduled or manual"| security
    main -.->|"Advisory compatibility"| wolfi
  end

  subgraph chainguard["Chainguard · source verification and feedback"]
    commitVerification["Required commit-signature verification"]
    checks["Advisory Checks · isolated microVMs via GitHub App"]
  end

  subgraph release["GitHub Actions · signed release boundary"]
    build["Approved main-only release build"]
    sign["Isolated signing · GitHub OIDC / Sigstore"]
    archive["Published archive, checksum and provenance"]
    build -->|"Immutable build artifact"| sign
    sign -->|"Maintainer publication"| archive
  end

  subgraph delivery["Maintainer-controlled delivery"]
    verify["Verify archive / provenance; unsigned Build Output adapter"]
    maintainer(["Release maintainer · verify bytes and behavior"])
    subgraph vercel["Vercel · existing GitHub-connected project"]
      preview["Git-triggered preview / validation builds"]
      staging["Prebuilt Production staging · domains held"]
      production["dbe.this-side-down.com · verified production"]
      rollback["Retained known-good deployment"]
    end
    verify -->|"Upload exact static files"| staging
    staging -->|"Verification evidence"| maintainer
    maintainer -->|"Promote same deployment · no rebuild"| production
    rollback -.->|"Authorized recovery"| production
  end

  subgraph browser["Browser · application boundary"]
    app["Mock default · Capture, Brief, Trace and Markdown export"]
    webgpu["Explicit WebGPU / WebLLM opt-in"]
    app -->|"Visitor selects Live in browser"| webgpu
  end
  models["External model / WASM hosts"]

  workingTree -->|"Branch and PR"| pullRequest
  pullRequest -->|"Every PR commit"| commitVerification
  commitVerification -->|"Trusted signature"| mergeGate
  pullRequest -.->|"PR merge inputs"| checks
  main -.->|"Post-merge validation"| checks
  checks -.->|"Advisory verdict"| reviewer
  pullRequest -->|"Git integration"| preview
  main -->|"Explicit release approval"| build
  archive -->|"Expected source and digest"| verify
  production -->|"Static application files"| app
  models -->|"Separate browser downloads"| webgpu
```

Solid arrows show source, artifact and control flow. Dashed arrows show advisory, optional and recovery paths. The reviewer and release maintainer are roles; one person may hold both. Hosted Checks evaluates PR merge inputs independently of a Workspace's potentially uncommitted working tree. GitHub CI also runs after a push to main; release decisions require its actual merged revision, not an earlier PR pass.

| Control | Current role |
| --- | --- |
| Required GitHub CI: `typecheck-and-build` | Approved signing-policy guard, tests, typecheck, build, release/security-tool tests and the fixed Mock fixture's strict quality/JSON contract |
| Required Chainguard check: `Enforce - Commit Signing` | Verify every PR commit against the trusted GitHub platform keys in [.chainguard/source.yaml](../../.chainguard/source.yaml) |
| Main commit signature audit | Independently verify the exact new main commit against the approved public-key authority; post-merge evidence, not a merge requirement |
| Chainguard workload Checks and manual pinned-Wolfi workflow | Advisory validation; neither is a required merge check |
| Recurring dependency and source-security scans | Scheduled/manual monitoring; not a required merge check |
| Workspaces and local evaluator commands | Optional development feedback; `--fail-on-quality` is opt-in outside the fixed CI fixture |

Both required checks are bound to their expected GitHub Apps, with strict base freshness enabled. A maintainer owns review and merge; the current ruleset requires no approving reviews. The fixed Mock fixture does not establish that every generated brief passes product-quality evaluation.

Commit verification is active, with signed-pass, unsigned-rejection and fresh-PR evidence recorded in [#213](https://github.com/this-side-down/decision-brief-engine/issues/213#issuecomment-7526891732). A GitHub platform signature does not prove individual human authorship, review or code safety. See [commit signing](../project/commit-signing.md) for publication and recovery guidance.

The [main-signature audit](../../.github/workflows/commit-signing.yml) checks the newly created main commit separately from Guardener's PR verification. Its README badge is scoped to main push runs. A failure is post-merge detection; it does not undo a merge or authorize production promotion. See [commit signing](../project/commit-signing.md#main-commit-signature-audit) for the verification and badge boundaries.

The required checks do not sign, publish or deploy. Commit verification and release-archive signing are separate controls. A separately approved main-only release route builds the fixed Mock-default/WebGPU-opt-in profile, then passes the artifact to an isolated signing job with no source checkout or application execution. The [SLSA 1.2 Build L3 self-assessment](../security/slsa-build-assessment.md) covers only that GitHub-built archive under its stated platform assumptions; it is not third-party certification. Advisory tools, the unsigned adapter/configuration, Vercel hosting and downloaded model/WASM artifacts are outside that assessment.

Production delivery verifies the original published archive and provenance, stages its exact static files in the existing Vercel project with automatic domain assignment disabled, then checks byte identity and browser behavior. A human promotes the same staged deployment without rebuilding. Deployment Protection remains enabled and a known good deployment is retained for rollback. An ordinary Git-triggered build does not authorize production promotion. See [production delivery](../project/ai-native-development.md#production-delivery) and the [verification record](../security/supply-chain.md#verified-production-delivery).

The browser runs Mock by default. Opt-in WebGPU inference downloads model/runtime files separately and runs locally in the browser; no hosted inference service is part of this architecture. Ollama is a local development and evaluation option. [Recurring security checks](../security/recurring-checks.md) report bounded findings feedback, not proof that dependencies, model downloads or the application are safe.

The earlier GitLab trial is historical evidence, with no active source, CI or delivery responsibility. [#210](https://github.com/this-side-down/decision-brief-engine/issues/210) records the simplification; completed [#184](https://github.com/this-side-down/decision-brief-engine/issues/184) and [#190](https://github.com/this-side-down/decision-brief-engine/issues/190) retain the underlying experiments.
