import { dayKey } from "../../../shared/workday";
import { useEffect, useState } from "react";
import axios from "axios";
import type { EarningsRow } from "../../../server/earnings";
const url = "/api/admin/earnings";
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

function Allocation({ row, reload }: { row: EarningsRow; reload: () => void }) {
  const [amount, setAmount] = useState(row.cap?(row.cap/100).toFixed(2):""),
    [percent, setPercent] = useState("20"),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(false);
  const labour = Math.round(Number(amount) * 100),
    fee = Math.round((labour * Number(percent)) / 100);
  const valid =
    /^\d+(\.\d{1,2})?$/.test(amount) &&
    labour > 0 &&
    labour <= row.cap &&
    /^\d+$/.test(percent) &&
    Number(percent) <= 100;
  return (
    <article>
      <a href={"/admin/commercial#invoice/" + row.invoiceId}>
        <span>
          {row.name}
          <small>
            {row.job} · {row.invoice}
          </small>
        </span>
        <b>{cad(row.cap)} eligible labour</b>
      </a>
      {row.approved &&
        row.approved.technician > 0 &&
        (row.payoutApproved ? (
          row.reconciled?<p>Stripe transfer verified</p>:<><p>Approved for payout · No transfer initiated</p>{row.connect&&<form onSubmit={async e=>{
 e.preventDefault();setBusy(true);try{await axios.post(url+"/reconcile",{id:row.id,transfer:new FormData(e.currentTarget).get("transfer")});reload()}catch{setError(true)}finally{setBusy(false)}
 }}><label>Existing Stripe transfer ID<input name="transfer" required placeholder="tr_…" /></label><button disabled={busy}>Verify transfer</button></form>}</>
        ) : (
          <form
            onSubmit={async e => {
              e.preventDefault();
              if (busy) return;
              setBusy(true);
              setError(false);
              try {
                await axios.post(url + "/approval", {
                  id: row.id,
                  token: row.token,
                  confirmed: true,
                });
                reload();
              } catch {
                setError(true);
              } finally {
                setBusy(false);
              }
            }}
          >
            <label>
              <input type="checkbox" required /> I verified the technician and
              amount. Internal approval only, no transfer.
            </label>
            <button disabled={busy}>
              Approve payout · {cad(row.approved.technician)}
            </button>
            {error && (
              <p role="alert">
                Approval failed. Refresh and verify the invoice.
              </p>
            )}
          </form>
        ))}
      {row.review && (
        <p role="status">
          The payment or assignment changed. The previous split is excluded from
          totals. Review the invoice and agreement.
        </p>
      )}
      {row.approved ? (
        <p>
          Approved · {row.approved.percent}% FixMyDoor {cad(row.approved.fee)} ·
          Technician {cad(row.approved.technician)}
        </p>
      ) : (
        row.eligible && (
          <form
            onSubmit={async e => {
              e.preventDefault();
              if (!valid || busy) return;
              setBusy(true);
              try {
                await axios.post(url, {
                  id: row.id,
                  token: row.token,
                  labour,
                  percent: Number(percent),
                  agreed: true,
                });
                reload();
              } catch {
                setError(true);
                setBusy(false);
              }
            }}
          >
            <label>
              Collected labour only (CAD)
              <input
                inputMode="decimal"
                required
                placeholder="0.00"
                value={amount}
                onChange={e => setAmount(e.target.value)}
              />
            </label>
            <label>
              FixMyDoor share (%)
              <input
                type="number"
                min="0"
                max="100"
                required
                value={percent}
                onChange={e => setPercent(e.target.value)}
              />
            </label>
            <output>
              {valid
                ? "FixMyDoor " + cad(fee) + " · Technician " + cad(labour - fee)
                : "Enter labour up to " +
                  cad(row.cap) +
                  " and a whole percentage."}
            </output>
            <label>
              <input
                type="checkbox"
                required
                style={{
                  width: 20,
                  minHeight: 20,
                  verticalAlign: "middle",
                  marginRight: 8,
                }}
              />
              I verified the technician agreement and excluded parts, taxes and
              expenses.
            </label>
            <button disabled={!valid || busy}>
              Approve for reporting only
            </button>
            {error && (
              <p role="alert">
                Could not record the split. Refresh and check for changes.
              </p>
            )}
          </form>
        )
      )}
    </article>
  );
}

export default function Earnings() {
  const [rows, setRows] = useState<EarningsRow[]>(),
    [error, fail] = useState(false),
    [rev, change] = useState(0);
  useEffect(() => {
    const abort = new AbortController();
    axios
      .get<EarningsRow[]>(url, { signal: abort.signal })
      .then(r => {
        if (Array.isArray(r.data)) setRows(r.data);
        else fail(true);
      })
      .catch(() => {
        if (!abort.signal.aborted) fail(true);
      });
    return () => abort.abort();
  }, [rev]);
  return (
    <section style={{ marginTop: 16 }}>
      <details>
        <summary
          style={{ cursor: "pointer", fontWeight: 750, paddingBlock: 10 }}
        >
          Technician earnings · All time
        </summary>
        <p>
          Completed, fully paid jobs only. Use the agreed labour amount and
          percentage. Approval records a split and sends no funds.
        </p>
        {error ? (
          <p>Could not load earnings. Refresh the page.</p>
        ) : !rows ? (
          <p>Loading…</p>
        ) : (
          <>
            <MonthlyMargin rows={rows} />
            <div className="ops-totals">
              <div>
                FixMyDoor share
                <strong>
                  {cad(rows.reduce((n, r) => n + (r.approved?.fee || 0), 0))}
                </strong>
              </div>
              <div>
                Technicians
                <strong>
                  {cad(
                    rows.reduce((n, r) => n + (r.approved?.technician || 0), 0)
                  )}
                </strong>
              </div>
              <div>
                Awaiting approval
                <strong>
                  {rows.filter(r => r.eligible && !r.approved).length}
                </strong>
              </div>
              <div>
                Changed records
                <strong>{rows.filter(r => r.review).length}</strong>
              </div>
            </div>
            {!rows.length && <small>No eligible jobs yet.</small>}
            {rows.map(r => (
              <Allocation
                key={r.token}
                row={r}
                reload={() => change(n => n + 1)}
              />
            ))}
          </>
        )}
      </details>
    </section>
  );
}
