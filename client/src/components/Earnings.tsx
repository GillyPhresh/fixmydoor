import { useEffect, useState } from "react";
import axios from "axios";
import type { EarningsRow } from "../../../server/earnings";
const url = "/api/admin/earnings";
const cad = (cents: number) =>
  new Intl.NumberFormat("en-CA", { currency: "CAD", style: "currency" }).format(
    cents / 100
  );

function Allocation({ row, reload }: { row: EarningsRow; reload: () => void }) {
  const [amount, setAmount] = useState(""),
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
        <b>{cad(row.cap)} before tax</b>
      </a>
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
