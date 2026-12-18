import InstallApp from "../components/InstallApp";
import {Visit} from "./Visit";
import {VisitActions} from "./VisitActions";
import {PaymentNotice} from "./Policies";
import {
  Children,
  isValidElement,
  useEffect,
  useState,
  type ReactNode,
} from "react";
import {
  House,
  CalendarDays,
  ClipboardList,
  FileText,
  Receipt,
  History,
  MapPin,
  UserRound,
  Headphones,
  LogOut,
  Menu,
  Search,
  Wrench,
  Video,
  Zap,
  ChevronRight,
  Bell,
  Wallet,
  Phone,
} from "lucide-react";
import { Wordmark } from "@/components/PublicChrome";
import type { Account, Dashboard, printRecordedPayment } from "./Portal";
import "./customer-workspace.css";

type Props = {
  data: Dashboard;
  account: Account;
  panels: ReactNode;
  locale: string;
  setLanguage: (locale: "fr" | "en") => void;
  logout: () => void;
  switchOrganization: (id: string) => void;
  notice: string;
  error: string;
  translate: (s: string) => string;
  printReceipt: typeof printRecordedPayment;
};
const destinations = [
  ["home", "Dashboard", "Tableau de bord", House],
  ["bookings", "My requests", "Mes demandes", ClipboardList],
  ["appointments", "Bookings", "Rendez-vous", CalendarDays],
  ["quotes", "Quotations", "Devis", FileText],
  ["invoices", "Invoices & payments", "Factures et paiements", Wallet],
  ["receipts", "Receipts", "Reçus", Receipt],
  ["history", "Service history", "Historique", History],
  ["properties", "Saved addresses", "Adresses", MapPin],
  ["contact-profile", "My profile", "Mon profil", UserRound],
  ["support", "Help & support", "Assistance", Headphones],
] as const;
const target = (id: string) => "#portal-" + id;
const section = () => window.location.hash.replace(/^#portal-/, "") || "home";

export default function CustomerWorkspace({
  data,
  account,
  panels,
  locale,
  setLanguage,
  logout,
  switchOrganization,
  notice,
  error,
  translate,
  printReceipt,
}: Props) {
  const [page, setPage] = useState(section);
  const [menu, setMenu] = useState(false);
  const [query, setQuery] = useState("");
  useEffect(() => {
    const change = () => {
      setPage(section());
      setMenu(false);
      setQuery("");
      window.scrollTo(0, 0);
    };
    window.addEventListener("hashchange", change);
    return () => window.removeEventListener("hashchange", change);
  }, []);
  const l = (en: string, fr: string) => (locale === "fr" ? fr : en);
  const name = data.customer?.name || account.name;
  const bookings = data.bookings ?? [],
    jobs = data.jobs ?? [],
    quotes = data.quotations ?? [],
    invoices = data.invoices ?? [];
  const upcoming = jobs
    .filter(
      j =>
        j.startsAt &&
        Date.parse(j.startsAt) >= Date.now() &&
        ["SCHEDULED", "ASSIGNED"].includes(j.status)
    )
    .sort((a, b) => Date.parse(a.startsAt!) - Date.parse(b.startsAt!));
  const active = jobs.find(j => j.status === "IN_PROGRESS") || upcoming[0];
  const due = invoices.filter(i => i.balanceCents > 0 && i.status !== "VOIDED");
  const payments = invoices
    .flatMap(i => i.payments.map(p => ({ invoice: i, payment: p })))
    .sort((a, b) => b.payment.createdAt.localeCompare(a.payment.createdAt));
  const money = (c: number, currency = "CAD") =>
    new Intl.NumberFormat(l("en-CA", "fr-CA"), {
      style: "currency",
      currency,
      currencyDisplay: "code",
    }).format(c / 100);
  const date = (s: string) =>
    new Date(s).toLocaleDateString(l("en-CA", "fr-CA"), {
      month: "short",
      day: "numeric",
      year: "numeric",
    });
  const repair = data.properties?.length
    ? target("requests")
    : "/request-a-repair";
  const actions = [
    [repair, l("Request a New Repair", "Demander une réparation"), Wrench],
    [
      "/services/remote",
      l("Book a Consultation", "Réserver une consultation"),
      Video,
    ],
    [
      "/request-a-repair?intent=quote",
      l("Get a Quote", "Demander un devis"),
      FileText,
    ],
    [target("invoices"), l("View My Invoices", "Mes factures"), Wallet],
    [target("receipts"), l("Download Receipts", "Mes reçus"), Receipt],
  ] as const;
  const metrics = [
    [
      "bookings",
      l("Active Requests", "Demandes actives"),
      bookings.filter(b => !["COMPLETED", "CANCELLED"].includes(b.status))
        .length,
      ClipboardList,
    ],
    [
      "appointments",
      l("Upcoming Bookings", "Rendez-vous à venir"),
      upcoming.length,
      CalendarDays,
    ],
    [
      "quotes",
      l("Pending Quotations", "Devis en attente"),
      quotes.filter(q => q.status === "SENT").length,
      FileText,
    ],
    ["invoices", l("Unpaid Invoices", "Factures à payer"), due.length, Wallet],
    ["receipts", l("Receipts", "Reçus"), payments.length, Receipt],
  ] as const;
  const entries = [
    ...destinations.map(([id, en, fr]) => ({ id, label: l(en, fr) })),
    ...bookings.map(b => ({ id: "booking/" + b.id, label: b.repairType })),
    ...invoices.map(i => ({ id: "invoices", label: i.number })),
    ...quotes.map(q => ({ id: "quotes", label: q.description })),
  ];
  const overview = ["home", "overview"].includes(page);
  const selectedJob = jobs.find(j => page === "job/" + j.id);
  const selected = bookings.find(b => page === "booking/" + b.id);
  const panel = Children.toArray(panels).find(
    el =>
      isValidElement<{ id?: string }>(el) && el.props.id === "portal-" + page
  );
  const recent = bookings.slice(0, 3);
  const help = (
    <>
      <h2>
        <Headphones />
        {l("Need Help?", "Besoin d’aide?")}
      </h2>
      <p>
        {l(
          "Questions about your booking, invoice or service? Our team can help.",
          "Une question sur un rendez-vous ou une facture? Notre équipe peut vous aider."
        )}
      </p>
      <a className="cw-button" href="/contact">
        {l("Contact Support", "Nous contacter")}
      </a>{" "}
      <a className="cw-button" href="tel:+14383471823">
        <Phone />
        438 347-1823
      </a>
    </>
  );
  return (
    <main className="portal-page cw" lang={locale}>
      <header className="cw-header">
        <button
          className="cw-menu"
          onClick={() => setMenu(!menu)}
          aria-expanded={menu}
          aria-label={l("Menu", "Menu")}
        >
          <Menu />
        </button>
        <a href="/">
          <Wordmark />
        </a>
        <div className="cw-heading">
          <strong>{l("Customer Portal", "Portail client")}</strong>
          <small>
            {l(
              "Manage your repair requests, bookings, quotes and payments",
              "Gérez vos demandes, rendez-vous, devis et paiements"
            )}
          </small>
        </div>
        <div className="cw-search">
          <Search />
          <input
            type="search"
            aria-label={l("Search portal", "Rechercher")}
            placeholder={l(
              "Search services, bookings, invoices…",
              "Rechercher un service, une facture…"
            )}
            value={query}
            onChange={e => setQuery(e.target.value)}
          />
          {query.trim() && (
            <div>
              {entries
                .filter(e =>
                  e.label.toLowerCase().includes(query.trim().toLowerCase())
                )
                .slice(0, 6)
                .map((e, i) => (
                  <a key={i} href={target(e.id)} onClick={() => setQuery("")}>
                    {e.label}
                  </a>
                ))}
              {!entries.some(e =>
                e.label.toLowerCase().includes(query.trim().toLowerCase())
              ) && l("No matches", "Aucun résultat")}
            </div>
          )}
        </div>
        <button
          onClick={() => setLanguage(locale === "fr" ? "en" : "fr")}
          aria-label={l("Switch to French", "Passer en anglais")}
        >
          {locale === "fr" ? "FR  |  EN" : "EN  |  FR"}
        </button>
        <a
          aria-label={l("Account updates", "Activité du compte")}
          href={target("updates")}
        >
          <Bell />
        </a>
        <a className="cw-identity" href={target("contact-profile")}>
          <b>
            {name
              .split(/\s+/)
              .slice(0, 2)
              .map(n => n[0])
              .join("")}
          </b>
          <span>
            {name}
            <small>{l("Customer Account", "Compte client")}</small>
          </span>
        </a>
      </header>
      <aside className={"cw-side" + (menu ? " open" : "")}>
        <nav>
          {destinations.map(([id, en, fr, Icon]) => (
            <a
              key={id}
              href={target(id)}
              aria-current={
                id === page || (id === "home" && overview) ? "page" : undefined
              }
              onClick={() => setMenu(false)}
            >
              <Icon />
              {l(en, fr)}
            </a>
          ))}
        </nav>
        {account.organizations.map(o => (
          <button key={o.id} onClick={() => switchOrganization(o.id)}>
            {o.name}
          </button>
        ))}
        <InstallApp fr={locale==="fr"}/>{data.referral&&<details><summary>{l("Refer a friend","Recommander à un proche")}</summary><label>{l("Share this booking link","Partagez ce lien")}<input style={{width:"100%",color:"#44210c",background:"white",padding:10}} readOnly onFocus={e=>e.target.select()} value={location.origin+"/request-a-repair?ref="+data.referral+(locale==="fr"?"&lang=fr":"")}/></label></details>}
        <button onClick={logout}>
          <LogOut />
          {translate("Sign out")}
        </button>
      </aside>
      <div className="cw-body">
        {notice && <p role="status">{notice}</p>}
        {error && <p role="alert">{error}</p>}
        {overview ? (
          <>
            {quotes.some(q=>q.status==="SENT"&&q.createdAt&&Date.parse(q.createdAt)<=Date.now()-72*3600000&&q.expiresOn>=new Date().toLocaleDateString("sv-SE",{timeZone:"America/Toronto"}))&&<a className="cw-button" href={target("quotes")}>{l("A quote is waiting for your reply","Un devis attend votre réponse")} →</a>}
            {jobs.filter(j=>j.status==="COMPLETED"&&!data.receipts?.includes(j.id)).slice(0,1).map(j=><a className="cw-button" key={j.id} href={target("job/"+j.id)}>{l("Rate your completed service","Évaluez le service terminé")} · {j.reference} →</a>)}
            <section className="cw-hero portal-hero">
              <div>
                <strong>{l("Welcome back,", "Bon retour,")}</strong>
                <h1>{name} 👋</h1>
                <p>
                  {l(
                    "Manage your home repair and maintenance services with FixMyDoor Services.",
                    "Gérez vos réparations et votre entretien avec FixMyDoor Services."
                  )}
                </p>
              </div>
            </section>
            <div className="cw-mobile-actions">
              {[
                [repair, l("Request a Repair", "Réparation"), Wrench],
                [
                  target("appointments"),
                  l("My Bookings", "Rendez-vous"),
                  CalendarDays,
                ],
                [target("quotes"), l("Quotes", "Devis"), FileText],
                [target("invoices"), l("Invoices", "Factures"), Wallet],
              ].map(([href, label, I]) => {
                const Icon = I as typeof House;
                return (
                  <a key={String(label)} href={String(href)}>
                    <Icon />
                    {String(label)}
                  </a>
                );
              })}
            </div>
            <section className="cw-metrics">
              {metrics.map(([id, label, value, Icon]) => (
                <a key={id} href={target(id)}>
                  <Icon />
                  <span>
                    <b>{value}</b>
                    {label}
                  </span>
                </a>
              ))}
            </section>
            <section className="cw-grid">
              <article className="cw-panel">
                <h2>
                  <CalendarDays />
                  {l("My Active Booking", "Mon rendez-vous actif")}
                  {active && <span className="cw-pill">{translate(active.status)}</span>}
                </h2>
                <div className="cw-book">
                  <img src="/brand-scenes/booking-door.webp" alt="" />
                  <div>
                    <h3>
                      {active?.category ||
                        l("No active booking", "Aucun rendez-vous actif")}
                    </h3>
                    <p>
                      {active?.startsAt
                        ? new Date(active.startsAt).toLocaleString(l("en-CA","fr-CA"),{dateStyle:"medium",timeStyle:"short"})
                        : l(
                            "Your next confirmed appointment will appear here.",
                            "Votre prochain rendez-vous confirmé apparaîtra ici."
                          )}
                    </p>
                    {active && (
                      <>
                        <ol
                          className="cw-timeline"
                          aria-label={l("Job progress", "Progression")}
                        >
                          {[
                            l("Scheduled", "Planifié"),
                            l("In progress", "En cours"),
                            l("Completed", "Terminé"),
                          ].map((step, index) => (
                            <li
                              key={step}
                              aria-current={index===(active.status==="IN_PROGRESS"?1:0)?"step":undefined}
                              data-done={
                                index === 0 ||
                                (index === 1 && active.status === "IN_PROGRESS")
                              }
                            >
                              {step}
                            </li>
                          ))}
                        </ol>

                      </>
                    )}
                  </div>
                  {active && <nav className="cw-book-actions">
                    <a className="cw-button" href={target("job/" + active.id)}>{l("View details", "Voir les détails")} →</a>
                    <a className="cw-button" href="/contact">{l("Message support","Nous écrire")}</a>
                  </nav>}
                </div>
              </article>
              <article className="cw-panel cw-quick">
                <h2>
                  <Zap />
                  {l("Quick Actions", "Actions rapides")}
                </h2>
                <div>
                  {actions.map(([href, label, Icon]) => (
                    <a className="cw-button" href={href} key={label}>
                      <Icon />
                      {label}
                    </a>
                  ))}
                </div>
              </article>
              <article className="cw-panel">
                <h2>
                  <ClipboardList />
                  {l("Recent Requests", "Demandes récentes")}
                  <a href={target("bookings")}>
                    {l("View all", "Tout voir")} →
                  </a>
                </h2>
                {recent.length ? (
                  <div className="cw-table">
                    <table>
                      <thead>
                        <tr>
                          {[
                            l("Reference", "Référence"),
                            "Service",
                            "Date",
                            l("Status", "Statut"), "Action",
                          ].map(x => (
                            <th key={x}>{x}</th>
                          ))}
                        </tr>
                      </thead>
                      <tbody>
                        {recent.map(b => (
                          <tr key={b.id}>
                            <td>
                              <a href={target("booking/" + b.id)}>{b.id}</a>
                            </td>
                            <td>{b.repairType}</td>
                            <td>{date(b.createdAt)}</td>
                            <td>
                              <span className="cw-pill">
                                {translate(b.status)}
                              </span>
                            </td>
                            <td><a className="cw-button" href={target("booking/" + b.id)}>{l("View","Voir")} →</a></td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                ) : (
                  <p>{translate("No requests yet.")}</p>
                )}
              </article>
              <article className="cw-panel cw-help">{help}</article>
            </section>
            <PaymentNotice/><section className="cw-bottom">
              {[
                [
                  l("Latest Quotation", "Dernier devis"),
                  quotes[0]?.description ||
                    translate("No quotations to display."),
                  quotes[0] && money(quotes[0].totalCents, quotes[0].currency),
                  "quotes",
                  FileText,
                ],
                [
                  l("Invoice & Payment", "Facture et paiement"),
                  due[0]?.number ||
                    invoices[0]?.number ||
                    translate("No invoices to display."),
                  due[0] && money(due[0].balanceCents, due[0].currency),
                  "invoices",
                  Wallet,
                ],
                [
                  translate("Service history"),
                  l(
                    "Review completed work and past bookings.",
                    "Consultez vos travaux et rendez-vous passés."
                  ),
                  "",
                  "history",
                  History,
                ],
              ].map(([title, desc, amount, id, I]) => {
                const Icon = I as typeof House;
                return (
                  <article key={String(id)} className="cw-panel">
                    <h2>
                      <Icon />
                      {String(title)}
                    </h2>
                    <p>{String(desc)}</p>
                    <strong>{amount as string}</strong>
                    <a className="cw-button" href={target(String(id))}>
                      {l("View details", "Voir les détails")} →
                    </a>
                  </article>
                );
              })}
            </section>
          </>
        ) : (
          <section className="cw-detail">
            <a href={target("home")}>← {l("Dashboard", "Tableau de bord")}</a>
            {selectedJob ? (
              <article>
                <h1>{selectedJob.category}</h1>
                <p>{selectedJob.reference}</p>
                <span className="cw-pill">{translate(selectedJob.status)}</span>
                <p>
                  {selectedJob.startsAt &&
                    new Date(selectedJob.startsAt).toLocaleString(
                      l("en-CA", "fr-CA")
                    )}
                </p>
                <Visit job={selectedJob} fr={locale==="fr"}/>
                <p>{selectedJob.customerSummary}</p>
                {selectedJob.status==="COMPLETED"&&(data.receipts?.includes(selectedJob.id)?<p>{l("Completion confirmed","Travaux confirmés")}</p>:<VisitActions key={selectedJob.id} complete id={selectedJob.id} fr={locale==="fr"}/> )}
                <a className="cw-button" href="/contact">
                  {l("Contact Support", "Nous contacter")}
                </a>
              </article>
            ) : selected ? (
              <article>
                <h1>{selected.repairType}</h1>
                {["PENDING","CONFIRMED"].includes(selected.status)&&<VisitActions key={selected.id} id={selected.id} fr={locale==="fr"}/>}

                <p>
                  {date(selected.createdAt)} · {translate(selected.status)}
                </p>
                <p>
                  {
                    data.properties?.find(p => p.id === selected.propertyId)
                      ?.address
                  }
                </p>
                <a href="/contact">{l("Contact Support", "Nous contacter")}</a>
              </article>
            ) : (
              panel || (
                <article>
                  <h1>
                    {page === "updates"
                      ? l("Account updates", "Activité du compte")
                      : destinations.find(d => d[0] === page)?.[
                          locale === "fr" ? 2 : 1
                        ]}
                  </h1>
                  {page === "support" ? (
                    help
                  ) : page === "receipts" ? (
                    payments.length ? (
                      payments.map(({ invoice, payment }) => (
                        <p key={payment.id}>
                          {date(payment.createdAt)} · {invoice.number} ·{" "}
                          {money(payment.cents, invoice.currency)}{" "}
                          <button
                            onClick={() =>
                              printReceipt(invoice, payment, name, translate)
                            }
                          >
                            {translate("Print receipt")}
                          </button>
                        </p>
                      ))
                    ) : (
                      <p>
                        {l(
                          "No recorded payments yet.",
                          "Aucun paiement enregistré."
                        )}
                      </p>
                    )
                  ) : page === "appointments" ? (
                    upcoming.length ? (
                      upcoming.map(j => (
                        <p key={j.id}>
                          <a href={target("job/" + j.id)}>{j.category}</a> ·{" "}
                          {date(j.startsAt!)} · {translate(j.status)}
                        </p>
                      ))
                    ) : (
                      <p>
                        {l(
                          "No upcoming appointments.",
                          "Aucun rendez-vous à venir."
                        )}
                      </p>
                    )
                  ) : page === "updates" ? (
                    recent.length ? (
                      recent.map(b => (
                        <p key={b.id}>
                          <a href={target("booking/" + b.id)}>
                            {b.repairType} · {translate(b.status)}
                          </a>
                        </p>
                      ))
                    ) : (
                      <p>
                        {l("No recent requests.", "Aucune demande récente.")}
                      </p>
                    )
                  ) : (
                    <a href={target("home")}>
                      {l("Return to dashboard", "Retour au tableau de bord")}
                    </a>
                  )}
                </article>
              )
            )}
          </section>
        )}
      </div>
      <nav className="cw-dock">
        {[0, 2, 3, 4, 8].map(i => {
          const [id, en, fr, Icon] = destinations[i];
          return (
            <a
              key={id}
              href={target(id)}
              aria-current={page === id ? "page" : undefined}
            >
              <Icon />
              {i === 0
                ? l("Home", "Accueil")
                : i === 3
                  ? l("Quotes", "Devis")
                  : i === 4
                    ? l("Invoices", "Factures")
                    : l(en, fr)}
            </a>
          );
        })}
      </nav>
    </main>
  );
}
