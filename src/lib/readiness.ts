import { checklistFor } from "./checklist";
import type { ProjectTypeT, ReviewItem } from "./schema";

/** A blocking gap is a Blocking topic that is Missing, or only Unclear. */
export function readiness(items: ReviewItem[], unresolved: number, projectType: ProjectTypeT) {
  const gaps = new Set<string>(items.filter((i) => i.status === "missing" && i.priority === "Blocking").map((i) => i.category));
  const must: string[] = checklistFor(projectType).filter((e) => e.priority === "Blocking").map((e) => e.category);
  if (items.some((i) => i.category === "online_ordering" && i.status === "confirmed" && !i.negated)) must.push("payment");
  for (const category of must) {
    const found = items.filter((i) => i.category === category && i.status !== "missing");
    if (found.length && !found.some((i) => i.status === "confirmed")) gaps.add(category);
  }
  const blocking = gaps.size;
  const parts = [
    blocking ? `${blocking} Blocking gap${blocking > 1 ? "s" : ""}` : "",
    unresolved ? `${unresolved} unresolved contradiction${unresolved > 1 ? "s" : ""}` : "",
  ].filter(Boolean);
  const ready = parts.length === 0;

  // Important topics that are Missing, or only Unclear. They do not block a rough figure, but a final price needs them.
  const outstanding = items.filter((i) => i.status === "missing" && i.priority === "Important").map((i) => i.label);
  for (const e of checklistFor(projectType)) {
    if (e.priority !== "Important") continue;
    const found = items.filter((i) => i.category === e.category && i.status !== "missing");
    if (found.length && !found.some((i) => i.status === "confirmed")) outstanding.push(e.label);
  }
  const tracked = checklistFor(projectType).filter((e) => e.priority === "Blocking" || e.priority === "Important").map((e) => e.category);
  if (items.some((i) => i.category === "online_ordering" && i.status === "confirmed" && !i.negated) && !tracked.includes("payment")) tracked.push("payment");
  const requiredTotal = tracked.length;
  const requiredConfirmed = tracked.filter((category) => items.some((i) => i.category === category && i.status === "confirmed")).length;

  const label = !ready
    ? `Not ready to quote — ${parts.join(", ")}`
    : outstanding.length
      ? "Ready for preliminary estimate"
      : "Ready for final quote";
  return { ready, final: ready && outstanding.length === 0, blocking, contradictions: unresolved, outstanding, requiredConfirmed, requiredTotal, label };
}
