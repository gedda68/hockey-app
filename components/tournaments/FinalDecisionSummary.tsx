// How a final was settled: decided-by, full time, each extra-time period, shootout, declared-draw reason.
import { DECIDED_BY_LABEL, type FinalDecision } from "@/lib/competitions/finalOutcome";

export default function FinalDecisionSummary({ decision, className = "" }: { decision: FinalDecision; className?: string }) {
  return (
    <div className={`space-y-1 text-sm ${className}`}>
      <p className="font-bold">Decided by: {DECIDED_BY_LABEL[decision.decidedBy]}</p>
      {decision.declaredDraw ? <p>Declared a draw: {decision.declaredDraw.reason}. Both teams share the higher position.</p> : null}
      <p>Full time: {decision.regulation.home}–{decision.regulation.away}</p>
      {decision.periods.length > 0 ? (
        <ol className="space-y-0.5">
          {decision.periods.map((p, i) => (
            <li key={i}>{p.label}{p.players ? ` (${p.players} v ${p.players})` : ""}: {p.homeGoals}–{p.awayGoals}</li>
          ))}
        </ol>
      ) : null}
      {decision.shootout ? <p>Shootout: {decision.shootout.home}–{decision.shootout.away}{decision.shootout.suddenDeath.length ? ` (sudden death after ${decision.shootout.takers} each)` : ""}</p> : null}
    </div>
  );
}
