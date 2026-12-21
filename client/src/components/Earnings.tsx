import { dayKey } from "../../../shared/workday";
import { useState } from "react";

import type { EarningsRow } from "../../../server/earnings";

const cad = (cents: number) =>
  new Intl.NumberFormat("en-CA", { currency: "CAD", style: "currency" }).format(
    cents / 100
  );

export function MonthlyMargin({ rows }: { rows: EarningsRow[] }) {
  const monthOf = (date: Date) => dayKey(date, "America/Toronto").slice(0, 7);
  const [month, setMonth] = useState(monthOf(new Date()));
  const [costs, setCosts] = useState("");
  const selected = rows.filter(
    r => r.approved && r.approvedOn && monthOf(new Date(r.approvedOn)) === month
  );
  const fees = selected.reduce((n, r) => n + r.approved!.fee, 0);
  const authorized = selected.reduce(
    (n, r) => n + (r.payoutApproved ? r.approved!.technician : 0),
    0
  );
  return (
    <details className="portal-job">
      <summary>Monthly commission & expenses</summary>
      <div className="portal-form">
        <label>
          Allocation month · Toronto time
          <input
            type="month"
            value={month}
            onChange={e => {
              setMonth(e.target.value);
              setCosts("");
            }}
          />
        </label>
        <p>
          {selected.length} current allocations · Commission {cad(fees)} ·
          Approved for payout {cad(authorized)}
        </p>
        <label>
          Estimated operating costs (CAD)
          <input
            type="text"
            inputMode="decimal"
            value={costs}
            onChange={e => setCosts(e.target.value)}
            placeholder="0.00"
          />
        </label>
        <output>
          {/^\d{1,9}([.]\d{1,2})?$/.test(costs)
            ? "Estimated commission after costs " +
              cad(fees - Math.round(Number(costs) * 100))
            : "Enter costs to estimate margin."}
        </output>
        <small>
          Excludes allocations under review. Costs are temporary. This estimate
          covers commission only.
        </small>
      </div>
    </details>
  );
}

export default function Earnings(){return <a href="/admin?tab=earnings">Technician earnings & payouts →</a>}
