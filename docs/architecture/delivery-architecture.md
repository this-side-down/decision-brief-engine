# Delivery architecture

GitHub is DBE's single source for code, issues, pull requests, required CI and releases. The existing Vercel project is connected to GitHub; production uses verified signed release files and a separate human promotion decision. Optional Chainguard tools shorten the developer feedback loop without becoming merge or deployment authority.

```mermaid
flowchart TB
  subgraph Development["Development · contributor boundary"]
    Architect["Product architect / contributor"]
    Agent["Claude Code or Codex"]
    Checkout["Local checkout or optional<br/>Chainguard Workspace"]
    Ollama["Local Ollama<br/>development only"]
    Architect -->|scope and intent| Agent
    Agent -->|edit and check| Checkout
    Checkout -.->|local evaluation| Ollama
  end

  subgraph GitHub["GitHub · authoritative source and review"]
    Repo["DBE repository<br/>issues and pull requests"]
    CI["Required CI · Node 22<br/>tool tests · strict Mock JSON<br/>tests · typecheck · build"]
    Reviewer["Human reviewer<br/>merge decision"]
    Main["Protected main"]
    Security["Weekly / manual security checks<br/>public counts · private findings"]
    Build["Main-only release build<br/>fixed profile · Node 22"]
    Sign["Isolated provenance job<br/>GitHub OIDC / Sigstore"]
    Archive["Published static archive<br/>checksum and provenance"]
    Repo -->|current PR inputs| CI
    CI -->|evidence| Reviewer
    Reviewer -->|approved merge| Main
    Main --> Security
    Main -->|explicit release approval| Build
    Build -->|immutable build artifact| Sign
    Sign -->|verified assets · human publication| Archive
  end

  subgraph Advisory["Chainguard · advisory feedback"]
    Checks["Checks · GitHub App<br/>independent PR / main check"]
    Wolfi["Manual compatibility workflow<br/>pinned Wolfi image"]
  end

  subgraph Delivery["Vercel · separate delivery boundary"]
    Stage["Verify original archive and provenance<br/>unsigned Build Output adapter<br/>prebuilt Production staging · domains held"]
    Maintainer["Human release maintainer<br/>verify bytes and behavior · authorize promotion"]
    Production["Production · dbe.this-side-down.com<br/>same staged bytes · no rebuild<br/>retained deployment for rollback"]
    Stage -->|staged evidence| Maintainer
    Maintainer -->|promote verified deployment| Production
  end

  subgraph Runtime["Browser · application boundary"]
    App["Mock default<br/>Capture Layer → Decision Brief + Trace<br/>Markdown export"]
    WebGPU["Explicit WebGPU / WebLLM opt-in<br/>experimental local inference"]
    Models["External model / WASM downloads<br/>outside signed archive"]
    App -->|visitor opt-in| WebGPU
    Models -->|download to browser| WebGPU
  end

  Checkout -->|branch and pull request| Repo
  Repo -.->|independent feedback| Checks
  Main -.->|manual compatibility run| Wolfi
  Archive -->|verify expected source and digest| Stage
  Production -->|static files| App
```

Solid arrows show source, artifact and delivery flow. Dashed arrows show optional feedback. The reviewer and release maintainer are roles; one person may hold both. Hosted Checks evaluates PR merge inputs independently of a Workspace's potentially uncommitted working tree. GitHub CI also runs after a push to main; release decisions require its actual merged revision, not an earlier PR pass.

The required check does not sign, publish or deploy. A separately approved main-only release route builds the fixed Mock-default/WebGPU-opt-in profile, then passes the artifact to an isolated signing job with no source checkout or application execution. The [SLSA 1.2 Build L3 self-assessment](../security/slsa-build-assessment.md) covers only that GitHub-built archive under its stated platform assumptions; it is not third-party certification. Advisory tools, the unsigned adapter/configuration, Vercel hosting and downloaded model/WASM artifacts are outside that assessment.

Production delivery verifies the original published archive and provenance, stages its exact static files in the existing Vercel project with automatic domain assignment disabled, then checks byte identity and browser behavior. A human promotes the same staged deployment without rebuilding. Deployment Protection remains enabled and a known good deployment is retained for rollback. An ordinary Git-triggered build does not authorize production promotion. See [production delivery](../project/ai-native-development.md#production-delivery) and the [verification record](../security/supply-chain.md#verified-production-delivery).

The browser runs Mock by default. Opt-in WebGPU inference downloads model/runtime files separately and runs locally in the browser; no hosted inference service is part of this architecture. Ollama is a local development and evaluation option. [Recurring security checks](../security/recurring-checks.md) report bounded findings feedback, not proof that dependencies, model downloads or the application are safe.

The earlier GitLab trial is historical evidence, with no active source, CI or delivery responsibility. [#210](https://github.com/this-side-down/decision-brief-engine/issues/210) records the simplification; completed [#184](https://github.com/this-side-down/decision-brief-engine/issues/184) and [#190](https://github.com/this-side-down/decision-brief-engine/issues/190) retain the underlying experiments.
