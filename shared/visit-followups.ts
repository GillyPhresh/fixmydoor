import { local } from "./appointment";

export const reasons = ["parts", "access", "return"] as const;
export type Reason = (typeof reasons)[number];
export type Followups = Partial<
  Record<Reason, { owner: "CEO" | "CTO"; due: string; detail: string }>
>;

export function visitWarnings(
  row: {
    status: string;
    staff: string | null;
    wall: string | null;
    zone: string;
    start: number | null;
    checks: Record<string, boolean>;
    followups: Followups;
  },
  now: Date
) {
  const today = local(now, row.zone).slice(0, 10);
  const warnings: string[] = [];
  const tasks = Object.values(row.followups);
  if (tasks.some(x => x.due < today)) warnings.push("late");
  if (tasks.some(x => x.due === today)) warnings.push("due");
  if (row.status !== "COMPLETED") {
    if (!row.staff) warnings.push("staff");
    if (!row.wall || row.start === null) warnings.push("time");
    else if (row.status === "CONFIRMED") {
      const remaining = row.start - now.getTime();
      if (remaining < 0) warnings.push("past");
      else if (
        remaining <= 86400000 &&
        ["materials", "access", "briefed"].some(k => !row.checks[k])
      )
        warnings.push("prep");
    }
  }
  return warnings;
}
