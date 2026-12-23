import {Desk} from "../components/ServiceDesk";
import {PasswordInput} from "@/components/Interface";
import {PhoneAlerts,RequestActions} from "../components/RequestActions";
import AccountTools from "../components/AccountTools";
import { lazy, useEffect, useState, useRef, type ReactNode } from "react";
import axios from "axios";
import {
  House,
  Users,
  HardHat,
  CalendarDays,
  Receipt,
  Menu,
  LogOut,
  MapPin,
  Building2,
  Video,
  FileText,
  ClipboardList,
  KeyRound,
  Search,
  X,
  Bell,
  Settings,
  Star,
  MessageSquare,
  Newspaper,
  Plus,
  Clock,
  ChevronRight,
  ArrowRight,
  ChartColumn,
  RefreshCw,
  ShieldCheck,
  UserPlus,
  BriefcaseBusiness,
  TriangleAlert,
  CheckCircle2,
} from "lucide-react";
import { Wordmark } from "@/components/PublicChrome";
import "./management.css";
import "./operations.css";
const Operations = lazy(() => import("./Operations"));
const RewardDesk=lazy(()=>import("../components/Rewards").then(m=>({default:m.RewardDesk})));
const Payouts=lazy(()=>import("../components/Payouts"));
const Recovery = lazy(()=>import("./Recovery"));
const PaymentReview = lazy(()=>import("./PaymentReview"));
const AccountReview = lazy(()=>import("./AccountReview"));
const Visits = lazy(()=>import("./Visits"));
const WorkQueue = lazy(()=>import("./WorkQueue"));
const Commercial = lazy(() => import("./Commercial"));
const Admin = lazy(() => import("./Admin"));
const links = [
  ["Home", "/admin", House],
  ["Requests", "/admin?tab=jobs", ClipboardList],
  ["Visit planner","/admin?tab=visits",Clock],
  ["Bookings", "/admin/commercial#bookings", CalendarDays],
  ["Dispatch", "/admin/commercial#delivery", HardHat],
  ["Executive insights", "/admin?tab=business#Insights", ChartColumn],
  ["Business centre", "/admin?tab=business", ChartColumn],
  ["Account review","/admin?tab=accounts",Users],
  ["Customers", "/admin/commercial#customers", Users],
  ["Properties", "/admin/commercial#properties", Building2],
  ["Quotations", "/admin/commercial#quotes", FileText],
  ["Benefit requests","/admin?tab=rewards",Star],
  ["Earnings & payouts","/admin?tab=earnings",BriefcaseBusiness],
  ["Payment recovery","/admin?tab=recovery",Receipt],
  ["Payment review","/admin?tab=payments",Receipt],
  ["Invoices", "/admin/commercial#invoices", Receipt],
  ["Consultations", "/admin/commercial#remote", Video],
  ["Service overview", "/admin/commercial#overview", ChartColumn],
  ["Applications", "/admin/recruitment", UserPlus],
  ["Service areas", "/admin/coverage", MapPin],
  ["Portal access", "/admin/portals", KeyRound],
  ["Opportunities", "/admin/opportunities", BriefcaseBusiness],
  ["Reviews", "/admin?tab=reviews", Star],
  ["Website", "/admin?tab=content", Newspaper],
  ["SMS", "/admin?tab=sms", MessageSquare],
  ["Reminders", "/admin?tab=jobs&flow=REMINDERS", Bell],
  ["Service desk","/admin?tab=desk",Bell],
  ["Quote pipeline","/admin?tab=pipeline",FileText],
  ["Work queue","/admin?tab=queue",ClipboardList],
  ["Booking alerts", "/admin/notify", Bell],
  ["Settings", "/admin?tab=overview", Settings],
] as const;
type Manager = { name: string; title: string };
type Entry = {
  id: string;
  name: string;
  repairType: string;
  status: string;
  createdAt: string;
  reminderAt?: string;
};
type Counts = {
  recentBookings: Entry[];
  recentReminderBookings: Entry[];
} & Record<string, number>;
import {UpdateBell,UpdateList} from "./UpdateBell";
function BookingAlerts(){
  const [rows,update]=useState<Counts["recentBookings"]>();
  useEffect(()=>{
    const refresh=()=>axios.get("/api/stats").then(r=>update(r.data.recentBookings)).catch(()=>update(undefined));
    void refresh();
    const timer=setInterval(()=>{if(!document.hidden)void refresh()},30000);
    return ()=>clearInterval(timer);
  },[]);
  return <><h1>Notifications</h1><UpdateList/><PhoneAlerts/><section className="mg-lists"><div><header><h2>Latest requests</h2><a href="/admin?tab=jobs&flow=REMINDERS">Reminders</a></header>
    {rows?.map(b=><a className="mg-line" key={b.id} href={"/admin?tab=jobs&booking="+encodeURIComponent(b.id)}><b>{b.name[0]}</b><span>{b.name}<small>{b.repairType} · {new Date(b.createdAt).toLocaleString()}</small></span><em>{b.status}</em></a>)}
    {rows?.length===0&&<p>No requests yet.</p>}<a href="/admin?tab=jobs">All requests →</a>
  </div></section></>
}
function Dashboard({ manager }: { manager: Manager }) {
  const [tenderCount,setTenderCount]=useState(0);
  useEffect(()=>{
    const controller=new AbortController();
    let timer:number;
    async function check(){
      let delay=300000;
      try{
        const {data}=await axios.get("/api/admin/outreach/alerts",{signal:controller.signal,timeout:12000});
        const seen=JSON.parse(localStorage.getItem("fmd-seen-tenders")||"[]");
        setTenderCount(data.ids.filter((id:string)=>!seen.includes(id)).length);
        if(data.loading)delay=15000;
      }catch{}
      if(!controller.signal.aborted)timer=window.setTimeout(check,delay);
    }
    void check();
    return ()=>{controller.abort();clearTimeout(timer)};
  },[]);
  const [data, setData] = useState<Counts>(),
    [error, setError] = useState(false),
    [busy, setBusy] = useState(true);
  function refresh() {
    setBusy(true);
    setError(false);
    axios
      .get("/api/stats", { timeout: 12000 })
      .then(r => setData(r.data))
      .catch(() => setError(true))
      .finally(() => setBusy(false));
  }
  useEffect(refresh, []);
  useEffect(()=>{const at=data?.recentReminderBookings[0]?.reminderAt;if(!at)return;const id=setTimeout(refresh,Math.min(2147483647,Math.max(500,Date.parse(at)-Date.now()+50)));return ()=>clearTimeout(id)},[data]);
  return (
    <>
      <div className="mg-intro">
        <div>
          <small>
            {new Date().toLocaleDateString("en-CA", {
              weekday: "long",
              month: "long",
              day: "numeric",
            })}
          </small>
          <h1>Welcome, {manager.name.split(" ")[0]}</h1>
        </div>
        <button
          disabled={busy}
          onClick={refresh}
          aria-label="Refresh dashboard"
        >
          <RefreshCw size={19} />
        </button>
      </div>
      {error && (
        <p role="alert">
          Couldn’t refresh requests.{" "}
          <button onClick={refresh}>Try again</button>
        </p>
      )}
      {tenderCount>0&&<a href="/admin/opportunities" className="flex items-center gap-2 rounded-xl border border-orange-200 bg-orange-50 px-4 py-3 font-semibold text-orange-950"><Bell size={18}/>{tenderCount} new tender{tenderCount===1?"":"s"} to review →</a>}
      <div className="mg-counts">
        {(
          [
            ["Requests", "totalBookings", "", ClipboardList],
            ["Pending", "pendingBookings", "status=PENDING", Clock],
            ["Urgent", "urgentBookings", "flow=URGENT", TriangleAlert],
            ["This week", "thisWeekBookings", "flow=THIS_WEEK", CalendarDays],
            ["Reminders", "dueReminderBookings", "flow=REMINDERS", Bell],
            [
              "Completed",
              "completedBookings",
              "status=COMPLETED",
              CheckCircle2,
            ],
          ] as const
        ).map(([title, key, q, Icon]) => (
          <a key={key} href={"/admin?tab=jobs&" + q}>
            <Icon />
            <span>
              {title}
              <strong>{data?.[key] ?? "—"}</strong>
            </span>
          </a>
        ))}
      </div>
      <a className="ops-entry" href="/admin?tab=business"><ChartColumn size={22}/><span>Business centre<small>Money · Messages · Schedule · Tasks</small></span><ArrowRight size={18}/></a>
      <section className="mg-actions">
        <h2>Quick actions</h2>
        <div>
          {(
            [
              ["New request", "/admin?tab=overview&add=1", Plus],
              ["Assign job", "/admin/commercial#delivery", HardHat],
              ["Quotations", "/admin/commercial#quotes", FileText],
              ["Add customer", "/admin/commercial#newCustomer", UserPlus],
              ["Invoices", "/admin/commercial#invoices", Receipt],
              ["Visit planner","/admin?tab=visits",Clock],
              ["Work queue", "/admin?tab=queue", ClipboardList],
            ] as const
          ).map(([title, path, Icon]) => (
            <a key={title} href={path}>
              <Icon />
              {title}
            </a>
          ))}
        </div>
      </section>
      <div className="mg-lists">
        {(["recentBookings", "recentReminderBookings"] as const).map(
          (key, i) => (
            <section key={key}>
              <header>
                <h2>{i ? "Upcoming reminders" : "Recent requests"}</h2>
                <a href={"/admin?tab=jobs" + (i ? "&flow=REMINDERS" : "")}>
                  View all <ArrowRight size={15} />
                </a>
              </header>
              {!data ? (
                <p role="status">{busy ? "Updating…" : "Unavailable"}</p>
              ) : !data[key].length ? (
                <p>{i ? "No upcoming reminders." : "No requests yet."}</p>
              ) : (
                data[key].map(b => (
                  <a
                    className="mg-line"
                    key={b.id}
                    href={"/admin?tab=jobs&booking=" + encodeURIComponent(b.id)}
                  >
                    <b>{b.name.slice(0, 1)}</b>
                    <span>
                      {b.name}
                      <small>
                        {b.repairType.replaceAll("-", " ")} ·{" "}
                        {new Date(
                          b.reminderAt || b.createdAt
                        ).toLocaleDateString("en-CA", {
                          month: "short",
                          day: "numeric",
                        })}
                      </small>
                    </span>
                    <em>{b.status.replaceAll("_", " ").toLowerCase()}</em>
                    <ChevronRight size={16} />
                  </a>
                ))
              )}
            </section>
          )
        )}
      </div>
    </>
  );
}
export default function Management({ children }: { children?: ReactNode }) {
  const [user, setUser] = useState<Manager | null>(),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [hash, setHash] = useState(location.hash);
  const drawer = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const update = () => {
      setHash(location.hash);
      drawer.current?.close();
      window.scrollTo(0, 0);
    };
    window.addEventListener("hashchange", update);
    axios
      .get("/api/auth/status", { timeout: 12000 })
      .then(r => setUser(r.data.manager || null))
      .catch(() => {
        setUser(null);
        setError("Connection failed. Please try signing in again.");
      });
    return () => window.removeEventListener("hashchange", update);
  }, []);
  if (user === undefined)
    return (
      <div className="mg-wait" role="status">
        Opening management…
      </div>
    );
  if (!user)
    return (
      <main className="mg-login">
        <form
          onSubmit={async e => {
            e.preventDefault();
            const data = new FormData(e.currentTarget);
            setBusy(true);
            setError("");
            try {
              await axios.post("/api/auth/login", Object.fromEntries(data), {
                timeout: 15000,
              });
              location.reload();
            } catch (e) {
              setError(
                axios.isAxiosError(e) && e.response?.status === 429
                  ? "Too many attempts. Please wait 15 minutes."
                  : "Sign-in failed. Check your email, password and security code."
              );
              setBusy(false);
            }
          }}
        >
          <div className="ux-login-photo"><a href="/" aria-label="FixMyDoor Services"><Wordmark /></a></div>
          <h1>Management sign-in</h1>
          <p>Access your FixMyDoor operations.</p>
          <label>
            Email address
            <input
              required
              name="username"
              type="email"
              autoComplete="username"
            />
          </label>
          <label>
            Password
            <PasswordInput/></label><label>Authenticator or recovery code (if enabled)<input name="code" autoComplete="one-time-code" autoCapitalize="none" maxLength={20}/>
          </label>
          {error && <p role="alert">{error}</p>}
          <button disabled={busy}>
            {busy ? "Signing in…" : "Sign in"} <ArrowRight size={18} />
          </button>
        </form>
      </main>
    );
  const path = location.pathname,
    tab = new URLSearchParams(location.search).get("tab");
  const url =
    path === "/admin/commercial"
      ? path + (hash.split("/")[0] || "#overview")
      : path + (tab ? "?tab=" + tab : "");
  const items = links.map(([label, href, Icon]) => (
    <a key={href} href={href} aria-current={url === href ? "page" : undefined}>
      <Icon size={19} />
      {label}
    </a>
  ));
  const nav = (
    <>
      <a className="mg-brand" href="/admin">
        <Wordmark />
      </a>
      <small>Operations</small>
      {items.slice(0,4)}
      <small>Clients & billing</small>
      {items.slice(4,10)}
      <small>Network</small>
      {items.slice(10,14)}
      <small>Communication</small>
      {items.slice(14,-1)}
      <small>Settings</small>
      <a href="/admin?tab=recovery&settings=1"><Receipt size={18} /> Payment settings</a>
      <a href="/admin?tab=overview&action=password"><KeyRound size={18} /> Change password</a>
      {items.slice(-1)}
      <button
        onClick={async () => {
          try {
            await axios.post("/api/auth/logout");
            location.assign("/admin");
          } catch {
            window.alert("Unable to sign out. Please retry.");
          }
        }}
      >
        <LogOut size={18} />
        Sign out
      </button>
    </>
  );
  return (
    <div className="mg">
      <nav className="mg-rail">{nav}</nav>
      <dialog ref={drawer}>
        <button onClick={() => drawer.current?.close()} aria-label="Close menu">
          <X />
        </button>
        <nav>{nav}</nav>
      </dialog>
      <header className="mg-bar">
        <button
          aria-label="Open menu"
          onClick={() => drawer.current?.showModal()}
        >
          <Menu />
        </button>
        <a href="/admin">
          <Wordmark />
        </a>
        <form action="/admin">
          <Search size={18} />
          <input type="hidden" name="tab" value="jobs" />
          <input
            name="q"
            placeholder="Search service requests"
            aria-label="Search service requests"
          />
        </form>
        <AccountTools staff/>
        <UpdateBell/>
        <button
          onClick={() => drawer.current?.showModal()}
          aria-label="Account menu"
        >
          <b>
            {user.name
              .split(" ")
              .map(x => x[0])
              .slice(0, 2)}
          </b>
          <span>
            {user.name}
            <small>{user.title}</small>
          </span>
        </button>
      </header>
      <div className="mg-body">
        {path==="/admin"&&tab==="rewards"?<RewardDesk/>:path==="/admin"&&tab==="earnings"?<Payouts/>:path==="/admin"&&tab==="recovery"?<Recovery/>:path==="/admin"&&tab==="payments"?<PaymentReview/>:path==="/admin"&&tab==="accounts"?<AccountReview/>:path==="/admin"&&tab==="visits"?<Visits/>:path==="/admin"&&tab==="pipeline"?<WorkQueue pipeline/>:path==="/admin"&&tab==="queue"?<WorkQueue/>:path==="/admin"&&tab==="desk"?<Desk/>:path==="/admin"&&tab==="business"?<Operations/>:path==="/admin/notify"||tab==="alerts"?<BookingAlerts/>:path==="/admin"&&new URLSearchParams(location.search).get("booking")?<RequestActions id={new URLSearchParams(location.search).get("booking")!}/>:children ??
          (path === "/admin/commercial" ? (
            <Commercial />
          ) : tab || path === "/admin/notify" ? (
            <Admin />
          ) : (
            <Dashboard manager={user} />
          ))}
      </div>
      <nav className="mg-bottom">
        {items.slice(0, 4)}
        <button onClick={() => drawer.current?.showModal()}>
          <Menu size={19} />
          More
        </button>
      </nav>
    </div>
  );
}
