import { useEffect, useRef, useState } from "react";
import { DisclosureChevron } from "../DisclosureChevron";
import type { GenerationRunRecord } from "../../services/generation/generationRunTelemetry";
import {
  applyRunRecordTransition,
  createRunDetailsDisclosureState,
  createStageCompletionSnapshot,
  formatRunDetailsCollapsedSummary,
  runDetailsDisclosureReducer,
  type RunDetailsDisclosureState,
  type StageCompletionSnapshot,
} from "../../services/generation/runDetailsDisclosure";

type GenerationRunStatusProps = {
  liveStatusMessage?: string;
  failureMessage?: string;
  runDetails?: string[] | null;
  runRecord?: GenerationRunRecord | null;
  runGenerationId?: number;
};

export function RunDetailsPanel({ lines }: { lines: readonly string[] }) {
  return (
    <div
      aria-label="Run details"
      className="mt-2 max-h-[min(30dvh,16rem)] min-h-0 min-w-0 overflow-y-auto overscroll-contain rounded border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-600 [overflow-wrap:anywhere] [@media(max-height:30rem)]:py-0"
      id="generation-run-details-panel"
      role="region"
      tabIndex={0}
    >
      <ul className="space-y-1">
        {lines.map((line) => (
          <li key={line}>{line}</li>
        ))}
      </ul>
    </div>
  );
}

export function GenerationRunStatus({
  liveStatusMessage,
  failureMessage,
  runDetails,
  runRecord,
  runGenerationId = 0,
}: GenerationRunStatusProps) {
  const [disclosureState, setDisclosureState] = useState<RunDetailsDisclosureState>(
    createRunDetailsDisclosureState,
  );
  const previousRunIdRef = useRef<number | null>(null);
  const stageSnapshotRef = useRef<StageCompletionSnapshot>(
    createStageCompletionSnapshot(),
  );

  useEffect(() => {
    if (
      runGenerationId > 0 &&
      previousRunIdRef.current !== null &&
      runGenerationId !== previousRunIdRef.current
    ) {
      setDisclosureState(createRunDetailsDisclosureState());
      stageSnapshotRef.current = createStageCompletionSnapshot();
    }

    previousRunIdRef.current = runGenerationId;
  }, [runGenerationId]);

  useEffect(() => {
    if (!runRecord || runGenerationId <= 0) {
      return;
    }

    setDisclosureState((current) => {
      const transition = applyRunRecordTransition({
        state: current,
        previousSnapshot: stageSnapshotRef.current,
        runId: runGenerationId,
        record: runRecord,
      });
      stageSnapshotRef.current = transition.snapshot;
      return transition.state;
    });
  }, [runGenerationId, runRecord]);

  const hasLiveStatus = Boolean(liveStatusMessage);
  const hasFailure = Boolean(failureMessage);
  const hasRunDetails = Boolean(runDetails && runDetails.length > 0 && runRecord);

  if (!hasLiveStatus && !hasFailure && !hasRunDetails) {
    return null;
  }

  const collapsedSummary = runRecord
    ? formatRunDetailsCollapsedSummary(runRecord)
    : "";

  return (
    <div
      aria-live="polite"
      className="flex min-h-0 min-w-0 flex-col border-t border-slate-200 bg-white px-5 py-3 text-sm text-slate-700 [@media(max-height:30rem)]:py-1"
      role="status"
    >
      {hasLiveStatus ? <p>{liveStatusMessage}</p> : null}
      {hasFailure ? (
        <p className={hasLiveStatus ? "mt-2 text-red-700" : "text-red-700"}>
          {failureMessage}
        </p>
      ) : null}
      {hasRunDetails ? (
        <div className={`flex min-h-0 flex-col${hasLiveStatus || hasFailure ? " mt-2" : ""}`}>
          <button
            aria-controls="generation-run-details-panel"
            aria-expanded={disclosureState.expanded}
            className="flex w-full shrink-0 items-center gap-2 rounded border border-slate-200 bg-slate-50 px-3 py-2 text-left text-xs text-slate-700 transition hover:bg-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-neutral-950/10"
            onClick={() =>
              setDisclosureState((current) =>
                runDetailsDisclosureReducer(current, {
                  type: "toggle",
                  runId: runGenerationId,
                  expanded: !current.expanded,
                }),
              )
            }
            type="button"
          >
            <DisclosureChevron open={disclosureState.expanded} />
            <span className="min-w-0 flex-1">
              <span className="font-semibold uppercase tracking-wide text-slate-500">
                Run Details
              </span>
              {!disclosureState.expanded ? (
                <span className="text-slate-600">{` · ${collapsedSummary}`}</span>
              ) : null}
            </span>
          </button>
          {disclosureState.expanded ? (
            <RunDetailsPanel lines={runDetails ?? []} />
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
