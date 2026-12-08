# Delivery architecture

GitHub is DBE's single source for code, issues, pull requests, required CI and releases. The existing Vercel project is connected to GitHub; production uses verified signed release files and a separate human promotion decision. Optional Chainguard tools shorten the developer feedback loop without becoming merge or deployment authority.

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
    reviewer(["Human reviewer"])
    main["Protected main"]
    security["Weekly / manual security scans"]
    wolfi["Manual pinned-Wolfi compatibility workflow"]
    pullRequest -->|"Current merge inputs"| ci
    ci -->|"Tests, types, build and strict quality"| reviewer
    reviewer -->|"Approve and merge"| main
    main -->|"Actual merged revision"| ci
    main -->|"Scheduled or manual"| security
    main -.->|"Advisory compatibility"| wolfi
  end

  subgraph chainguard["Chainguard · independent advisory feedback"]
    checks["Checks · isolated microVMs via GitHub App"]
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

The required check does not sign, publish or deploy. A separately approved main-only release route builds the fixed Mock-default/WebGPU-opt-in profile, then passes the artifact to an isolated signing job with no source checkout or application execution. The [SLSA 1.2 Build L3 self-assessment](../security/slsa-build-assessment.md) covers only that GitHub-built archive under its stated platform assumptions; it is not third-party certification. Advisory tools, the unsigned adapter/configuration, Vercel hosting and downloaded model/WASM artifacts are outside that assessment.

Production delivery verifies the original published archive and provenance, stages its exact static files in the existing Vercel project with automatic domain assignment disabled, then checks byte identity and browser behavior. A human promotes the same staged deployment without rebuilding. Deployment Protection remains enabled and a known good deployment is retained for rollback. An ordinary Git-triggered build does not authorize production promotion. See [production delivery](../project/ai-native-development.md#production-delivery) and the [verification record](../security/supply-chain.md#verified-production-delivery).

The browser runs Mock by default. Opt-in WebGPU inference downloads model/runtime files separately and runs locally in the browser; no hosted inference service is part of this architecture. Ollama is a local development and evaluation option. [Recurring security checks](../security/recurring-checks.md) report bounded findings feedback, not proof that dependencies, model downloads or the application are safe.

The earlier GitLab trial is historical evidence, with no active source, CI or delivery responsibility. [#210](https://github.com/this-side-down/decision-brief-engine/issues/210) records the simplification; completed [#184](https://github.com/this-side-down/decision-brief-engine/issues/184) and [#190](https://github.com/this-side-down/decision-brief-engine/issues/190) retain the underlying experiments.
