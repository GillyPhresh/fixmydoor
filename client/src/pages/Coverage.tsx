import { useEffect, useState, type FormEvent } from "react";
import { PublicHeader, PublicFooter } from "@/components/PublicChrome";
import { useDesignLanguage } from "@/components/language";
import { provinces } from "../../../shared/regions";
import "./commercial.css";
import "./coverage.css";

const staffApi = "/api/admin/commercial/delivery/coverage";
type Rule = {
  province: string;
  city: string;
  fsa: string;
  category: string;
  active: boolean;
};
export default function Coverage({ staff = false }: { staff?: boolean }) {
  const { local } = useDesignLanguage();
  const [demand, setDemand] = useState<
    {
      province: string;
      city: string;
      requests: number;
      applicants: number;
      technicians: number;
    }[]
  >([]);
  const [rules, setRules] = useState<Rule[]>([]);
  const [state, setState] = useState("idle");
  const [revision, refresh] = useState(0);
  useEffect(() => {
    if (!staff) return;
    const controller = new AbortController();
    fetch("/api/admin/commercial/delivery/expansion-demand", {
      signal: controller.signal,
    })
      .then(async r => {
        if (r.ok) setDemand(await r.json());
      })
      .catch(() => {});
    fetch(staffApi, { signal: controller.signal })
      .then(async r => {
        if (!r.ok) throw Error();
        setRules(await r.json());
      })
      .catch(() => {
        if (!controller.signal.aborted) setState("error");
      });
    return () => controller.abort();
  }, [staff, revision]);
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const fields = new FormData(e.currentTarget);
    const scope = Object.fromEntries(
      ["province", "city", "fsa", "category"].map(k => [
        k,
        String(fields.get(k) || "").trim(),
      ])
    );
    setState("loading");
    try {
      const response = staff
        ? await fetch(staffApi, {
            method: "PUT",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              ...scope,
              active: fields.get("status") === "active",
              verified: fields.has("verified"),
              evidence: fields.get("evidence"),
            }),
          })
        : await fetch("/api/coverage?" + new URLSearchParams(scope));
      if (!response.ok) throw Error();
      if (staff) {
        setState("saved");
        refresh(n => n + 1);
      } else
        setState(
          (await response.json()).available ? "available" : "unavailable"
        );
    } catch {
      setState("error");
    }
  }
  return (
    <>
      <PublicHeader />
      <main className="cm-shell fd-coverage">
        <h1>
          {staff
            ? local("Regional service controls", "Gestion des secteurs")
            : local(
                "Check on-site service coverage",
                "Vérifier le service sur place"
              )}
        </h1>
        <p>
          {local(
            "Our first operating market is Greater Montréal. On-site requests depend on local coverage and qualified technicians.",
            "Le Grand Montréal est notre premier marché. Les demandes sur place dépendent de la couverture locale et des techniciens qualifiés."
          )}
        </p>
        <form
          className="cm-panel"
          onSubmit={submit}
          onChange={() => setState("idle")}
        >
          <fieldset disabled={state === "loading"}>
            <label>
              Province / {local("Territory", "Territoire")}
              <select name="province" defaultValue="QC">
                {provinces.map(p => (
                  <option key={p}>{p}</option>
                ))}
              </select>
            </label>
            <label>
              {local("City", "Ville")}
              <input required={!staff} maxLength={100} name="city" />
            </label>
            <label>
              {local(
                "First three postal code characters (optional)",
                "Trois premiers caractères du code postal (facultatif)"
              )}
              <input name="fsa" maxLength={3} pattern="[A-Za-z][0-9][A-Za-z]" />
            </label>
            <label>
              {local("Service category", "Catégorie de service")}
              <select name="category">
                <option value="MAINTENANCE">
                  {local("General maintenance", "Entretien général")}
                </option>
                <option value="ASSEMBLY">
                  {local("Furniture assembly", "Montage de meubles")}
                </option>
              </select>
            </label>
            {staff && (
              <>
                <p>
                  {local(
                    "Leave the city blank for a province-wide rule. Suspensions take precedence.",
                    "Laissez la ville vide pour une règle provinciale. Les suspensions sont prioritaires."
                  )}
                </p>
                <label>
                  {local("Decision", "Décision")}
                  <select name="status">
                    <option value="suspended">
                      {local("Suspend", "Suspendre")}
                    </option>
                    <option value="active">
                      {local("Activate", "Activer")}
                    </option>
                  </select>
                </label>
                <label>
                  {local(
                    "Reason and verification reference",
                    "Motif et référence de vérification"
                  )}
                  <input required maxLength={500} name="evidence" />
                </label>
                <label>
                  <input type="checkbox" name="verified" />
                  {local(
                    "I verified licensing, insurance, technician availability and operating coverage.",
                    "J’ai vérifié les permis, les assurances, la disponibilité des techniciens et la couverture opérationnelle."
                  )}
                </label>
              </>
            )}
            <button>
              {staff
                ? local("Save decision", "Enregistrer")
                : local("Check availability", "Vérifier la disponibilité")}
            </button>
          </fieldset>
        </form>
        <div role="status">
          {state === "saved" &&
            local("Decision saved.", "Décision enregistrée.")}
          {state === "error" &&
            local(
              "Unable to complete this request. Check the fields and your access.",
              "Impossible de traiter la demande. Vérifiez les champs et votre accès."
            )}
          {state === "available" && (
            <p>
              {local(
                "Local coverage is available. Staff will confirm the appointment.",
                "Ce secteur est desservi. Notre équipe confirmera le rendez-vous."
              )}{" "}
              <a href="/request-a-repair">
                {local("Request a repair", "Demander une réparation")}
              </a>
            </p>
          )}
          {state === "unavailable" && (
            <p>
              {local(
                "On-site availability is unconfirmed for this request.",
                "La disponibilité sur place reste à confirmer pour cette demande."
              )}{" "}
              <a href="/request-a-repair?visit=remote">
                {local(
                  "Request a remote consultation",
                  "Demander une consultation à distance"
                )}
              </a>{" "}
              ·{" "}
              <a href="/contact">
                {local("Enquire about service", "Contacter notre équipe")}
              </a>
            </p>
          )}
        </div>
        {staff && (
          <section>
            <h2>
              {local(
                "Regional demand and recruiting",
                "Demandes et recrutement par région"
              )}
            </h2>
            <ul>
              {demand.map(d => (
                <li key={d.province + d.city}>
                  {d.city}, {d.province} · {d.requests}{" "}
                  {local("requests", "demandes")} · {d.applicants}{" "}
                  {local("applicants", "candidatures")} · {d.technicians}{" "}
                  {local("eligible technicians", "techniciens admissibles")}
                </li>
              ))}
            </ul>
          </section>
        )}
        {staff && (
          <ul>
            {rules.map(r => (
              <li key={[r.province, r.city, r.fsa, r.category].join("/")}>
                {[r.province, r.city, r.fsa, r.category]
                  .filter(Boolean)
                  .join(" · ")}{" "}
                —{" "}
                {r.active
                  ? local("Active", "Actif")
                  : local("Suspended", "Suspendu")}
              </li>
            ))}
          </ul>
        )}
      </main>
      {!staff && <PublicFooter/>}
    </>
  );
}
