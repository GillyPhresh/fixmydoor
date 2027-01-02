import {Desk} from "../components/ServiceDesk";
import {PasswordInput} from "@/components/Interface";
import {PhoneAlerts,RequestActions} from "../components/RequestActions";
import AccountTools from "../components/AccountTools";
import { useSearch, useLocation } from "wouter";
import { lazy, Suspense, useEffect, useState, useRef, type ReactNode } from "react";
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
const ServicePrices=lazy(()=>import("../components/ServicePrices"));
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
  ["Service prices","/admin?tab=service-prices",Receipt],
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
  ["Payment settings","/admin?tab=recovery&settings=1",Receipt],
  ["Change password","/admin?tab=overview&action=password",KeyRound],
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
type DeviceSummary={role:string;current:number;stale:number;checked:number;posted:number;pending:number;unconfirmed:number;at:string|null};
function ExecutiveDelivery(){
  const [data,setData]=useState<{enabled:boolean;roles:DeviceSummary[]}>();
  const [failed,setFailed]=useState(false);
  const [loading,setLoading]=useState(false);
  const pending=useRef(false);
  async function refresh(){
    if(pending.current)return;
    pending.current=true;
    setLoading(true);
    try{
      const result=await axios.get("/api/admin/devices/status",{timeout:10000});
      setData(result.data);
      setFailed(false);
    }catch{setFailed(true)}
    finally{pending.current=false;setLoading(false)}
  }
  useEffect(()=>{
    void refresh();
    const check=()=>{if(!document.hidden)void refresh()};
    const timer=setInterval(check,30000);
    window.addEventListener("focus",check);
    window.addEventListener("fmd-device-changed",check);
    return ()=>{clearInterval(timer);window.removeEventListener("focus",check);window.removeEventListener("fmd-device-changed",check)};
  },[]);
  return <section className="my-4 rounded-2xl border bg-white p-4" aria-label="Executive delivery">
    <header className="flex flex-wrap items-center justify-between gap-2">
      <h2>Executive delivery</h2>
      <button type="button" disabled={loading} onClick={refresh} className="min-h-11 rounded-xl border px-3 text-sm font-semibold">{loading?"Checking…":"Refresh"}</button>
    </header>
    {failed?<p role="alert">Delivery status unavailable. Try refreshing.</p>:data&&<>
      {!data.enabled&&<p className="text-sm">Live delivery is disabled in this environment.</p>}
      <div className="my-3 grid gap-3 sm:grid-cols-2">
        {data.roles.map(d=><article key={d.role} className="rounded-xl border bg-orange-50/60 p-3 text-sm">
          <div className="flex flex-wrap items-center justify-between gap-2"><strong className="text-lg">{d.role}</strong>
          <b>{d.current} registered {d.current===1?"device":"devices"}</b></div>
          {!d.current?<p>Enable alerts on this manager’s phone.</p>:<>
            <p className="font-semibold">{d.checked?d.posted+" of "+d.checked+" devices confirmed display":"No recent alert to verify"}</p>
            {d.pending>0&&<p>{d.pending} awaiting confirmation</p>}
            {d.unconfirmed>0&&<p>{d.unconfirmed} without confirmation. Test or reconnect the affected device.</p>}
            {d.checked<d.current&&<p>{d.current-d.checked} with no recent delivery attempt</p>}
            {d.at&&<small>Latest alert · {new Date(d.at).toLocaleString()}</small>}
          </>}
          {d.stale>0&&<p>{d.stale} outdated registrations. Reconnect any affected phone.</p>}
        </article>)}
      </div>
      <p className="text-xs leading-relaxed">Latest booking or management alert per device from the last 7 days, up to 500 attempts. A browser receipt confirms display. It cannot tell whether the person read it.</p>
    </>}
  </section>
}
function BookingAlerts(){
  const [rows,update]=useState<Counts["recentBookings"]>();
  useEffect(()=>{
    const refresh=()=>axios.get("/api/stats").then(r=>update(r.data.recentBookings)).catch(()=>update(undefined));
    void refresh();
    const timer=setInterval(()=>{if(!document.hidden)void refresh()},30000);
    return ()=>clearInterval(timer);
  },[]);
  return <><h1>Notifications</h1><PhoneAlerts/><ExecutiveDelivery/><UpdateList/><section className="mg-lists"><div><header><h2>Latest requests</h2><a href="/admin?tab=jobs&flow=REMINDERS">Reminders</a></header>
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
              ["Consultations", "/admin/commercial#remote", Video],
              ["Payment recovery", "/admin?tab=recovery", Receipt],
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
  const [, navigate] = useLocation();
  const search = useSearch();
  const section = location.pathname + "?" + search;
  const [user, setUser] = useState<Manager | null>(),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [, refreshHash] = useState(0);
  const hash = location.hash;
  const drawer = useRef<HTMLDialogElement>(null);
  const [filter,setFilter]=useState("");
  const [leaving,setLeaving]=useState(false);
  const rail = useRef<HTMLElement>(null);
  useEffect(() => {
    drawer.current?.close();
    setFilter("");
  }, [section]);
  useEffect(()=>{
    const current=rail.current?.querySelector<HTMLElement>('[aria-current="page"]');
    if(current && rail.current) rail.current.scrollTop=Math.max(0,current.offsetTop-rail.current.clientHeight/2);
  },[user,hash,section]);
  useEffect(() => {
    const update = () => {
      refreshHash(n => n + 1);
      drawer.current?.close();
      window.scrollTo(0, 0);
    };
    window.addEventListener("hashchange", update);
    return () => window.removeEventListener("hashchange", update);
  }, []);
  useEffect(() => {
    const controller = new AbortController();
    axios
      .get("/api/auth/status", { timeout: 12000, signal: controller.signal })
      .then(r => setUser(r.data.manager || null))
      .catch(() => {
        if (controller.signal.aborted) return;
        setUser(null);
        setError("Connection failed. Please try signing in again.");
      });
    return () => controller.abort();
  }, [section]);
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
  const canViewServicePrices = ["CEO", "CTO"].includes(user.title.trim().toUpperCase());
  const path = location.pathname,
    tab = new URLSearchParams(location.search).get("tab");
  const params = new URLSearchParams(location.search);
  const url =
    path === "/admin/commercial"
      ? path + (hash.split("/")[0] || "#overview")
      : tab==="business" && hash==="#Insights" ? "/admin?tab=business#Insights"
      : tab==="jobs" && params.get("flow")==="REMINDERS" ? "/admin?tab=jobs&flow=REMINDERS"
      : tab==="recovery" && params.get("settings")==="1" ? "/admin?tab=recovery&settings=1"
      : tab==="overview" && params.get("action")==="password" ? "/admin?tab=overview&action=password"
      : path + (tab ? "?tab=" + tab : "");
  const visibleLinks = links.filter(([label]) => label !== "Service prices" || canViewServicePrices);
  const items = visibleLinks.map(([label, href, Icon]) => (
    <a key={href} href={href} aria-current={url === href ? "page" : undefined} onClick={()=>{drawer.current?.close();setFilter("")}}>
      <Icon size={19} />
      {label}
    </a>
  ));
  const groups: Record<string,string[]> = {
    Operations:["Home","Requests","Visit planner","Bookings","Dispatch","Consultations","Reminders","Work queue"],
    "Clients & billing":["Customers","Properties","Quotations","Quote pipeline","Invoices","Payment review","Payment recovery","Benefit requests","Earnings & payouts","Service prices"],
    "Team & coverage":["Applications","Service areas","Account review","Portal access"],
    Communication:["Booking alerts","Service desk","SMS","Opportunities","Reviews"],
    Business:["Business centre","Executive insights","Service overview","Website"],
    Settings:["Payment settings","Change password","Settings"],
  };
  const sections=Object.entries(groups).flatMap(([heading,names])=>{
    const entries=names.filter(name=>(heading+" "+name).toLowerCase().includes(filter.trim().toLowerCase()));
    return entries.length ? [<small key={heading}>{heading}</small>,...entries.map(name=>items[visibleLinks.findIndex(([label])=>label===name)])] : [];
  });
  const nav = (
    <>
      <a className="mg-brand" href="/admin" onClick={()=>{drawer.current?.close();setFilter("")}}>
        <Wordmark />
      </a>
      <label className="mg-find"><Search size={17}/><input type="search" aria-label="Find a section" placeholder="Find a section" value={filter}
        onChange={e=>setFilter(e.target.value)} onKeyDown={e=>{
          if(e.key==="Enter" && filter.trim()) e.currentTarget.closest("nav")?.querySelector<HTMLAnchorElement>("a:not(.mg-brand)")?.click();
        }}/></label>
      {sections}
      {!sections.length&&<p role="status">No matching sections.</p>}
      <button
        disabled={leaving}
        onClick={async () => {
          setLeaving(true);
          try {
            await axios.post("/api/auth/logout",{}, {timeout:12000});
            location.replace("/admin");
          } catch {
            setLeaving(false);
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
      <nav className="mg-rail" aria-label="Management" ref={rail}>{nav}</nav>
      <dialog ref={drawer} aria-label="Management menu" onClose={()=>setFilter("")}>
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
        <form action="/admin" onSubmit={event=>{
          event.preventDefault();
          const q = String(new FormData(event.currentTarget).get("q") || "");
          navigate("/admin?" + new URLSearchParams({tab:"jobs",q}));
          window.scrollTo({top:0,behavior:"instant"});
        }}>
          <Search size={18} />
          <input type="hidden" name="tab" value="jobs" />
          <input
            key={section}
            name="q"
            defaultValue={params.get("q") || ""}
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
        <Suspense key={section} fallback={<div role="status" className="p-6">Loading…</div>}>
        {path==="/admin"&&tab==="service-prices"?(canViewServicePrices?<ServicePrices/>:<p role="alert" className="m-4 rounded-xl border p-4">This section is available to the CEO and CTO.</p>):path==="/admin"&&tab==="rewards"?<RewardDesk/>:path==="/admin"&&tab==="earnings"?<Payouts/>:path==="/admin"&&tab==="recovery"?<Recovery/>:path==="/admin"&&tab==="payments"?<PaymentReview/>:path==="/admin"&&tab==="accounts"?<AccountReview/>:path==="/admin"&&tab==="visits"?<Visits/>:path==="/admin"&&tab==="pipeline"?<WorkQueue pipeline/>:path==="/admin"&&tab==="queue"?<WorkQueue/>:path==="/admin"&&tab==="desk"?<Desk/>:path==="/admin"&&tab==="business"?<Operations/>:path==="/admin/notify"||tab==="alerts"?<BookingAlerts/>:path==="/admin"&&new URLSearchParams(location.search).get("booking")?<RequestActions id={new URLSearchParams(location.search).get("booking")!}/>:children ??
          (path === "/admin/commercial" ? (
            <Commercial />
          ) : tab || path === "/admin/notify" ? (
            <Admin />
          ) : (
            <Dashboard manager={user} />
          ))}
        </Suspense>
      </div>
      <nav className="mg-bottom" aria-label="Quick navigation">
        {items.slice(0, 4)}
        <button onClick={() => drawer.current?.showModal()}>
          <Menu size={19} />
          More
        </button>
      </nav>
    </div>
  );
}
