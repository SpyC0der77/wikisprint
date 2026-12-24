import { formatTime, outcomeLabel, plural, runEnds, rulesLabel, runRules, type Run } from "./model";
import { ArrowRightIcon } from "./ui";

/** The result shown after a run: summary, mode/daily tags, and copy action. */
export function ResultCard({ run, decimals, onCopy }: { run: Run; decimals: number; onCopy: () => void }) {
  const { from, to } = runEnds(run);
  const finished = run.outcome === "finished";
  const clicks = Math.max(0, run.steps.length - 1);
  return <section class="result-card" aria-label="Run result">
    <div class="result-card-head">
      <span class="result-card-kicker">{finished ? "route complete" : "run ended"}</span>
      <div class="result-card-tags">
        {run.daily && <span class="chip">daily {run.daily}</span>}
        <span class="chip">{rulesLabel(runRules(run))}</span>
      </div>
    </div>
    <p class="result-card-route"><strong>{from}</strong><ArrowRightIcon class="result-card-arrow" /><em>{to}</em></p>
    <p class="result-card-stats">
      <strong>{plural(clicks, "click")}</strong>
      <span aria-hidden="true">·</span>
      <strong>{finished ? `${formatTime(run.timeMs, decimals)}s` : outcomeLabel(run.outcome)}</strong>
      {!finished && <><span aria-hidden="true">·</span><span>{formatTime(run.timeMs, decimals)}s</span></>}
    </p>
    <div class="result-card-foot">
      <span class="result-card-hint">Copy the summary and challenge link.</span>
      <button type="button" class="plain-button result-card-copy" onClick={onCopy}>Copy result</button>
    </div>
  </section>;
}
