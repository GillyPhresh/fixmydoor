import "./design.css";
import "./responsive.css";
import { Toaster } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { lazy, Suspense, useEffect, useSyncExternalStore } from "react";
import NotFound from "@/pages/NotFound";
import { Route, Switch, useLocation } from "wouter";
import ErrorBoundary from "./components/ErrorBoundary";
import { ThemeProvider } from "./contexts/ThemeContext";

declare global {
  interface Window {
    dataLayer?: unknown[];
    gtag?: (...args: unknown[]) => void;
  }
}

const GA_MEASUREMENT_ID = import.meta.env.VITE_GA_MEASUREMENT_ID;
const ANALYTICS_DISABLED = import.meta.env.VITE_DISABLE_ANALYTICS === "true";

const RestrictedPage = lazy(()=>import("./pages/Policies").then(m=>({default:m.RestrictedPage})));
const PolicyPage = lazy(()=>import("./pages/Policies").then(m=>({default:m.PolicyPage})));
const ReportPage = lazy(()=>import("./pages/Policies").then(m=>({default:m.ReportPage})));
const RecruitmentReviewPage = lazy(() => import("./pages/Recruitment").then(module => ({ default: module.RecruitmentReviewPage })));
const WorkConfirmationPage = lazy(() => import("./pages/WorkConfirmation"));
const TechnicianApplicationPage = lazy(() => import("./pages/Recruitment").then(module => ({ default: module.TechnicianApplicationPage })));
const ServiceDivisions = lazy(() => import("./pages/ServiceDivisions"));
const Home = lazy(() => import("./pages/Home"));
const Admin = lazy(() => import("./pages/Management"));
const TrackBooking = lazy(() => import("./pages/TrackBooking"));
const ServicePage = lazy(() => import("./pages/ServicePage"));
const PrivacyPolicy = lazy(() => import("./pages/PrivacyPolicy"));
const TermsConditions = lazy(() => import("./pages/TermsConditions"));
const GhanaBranch = lazy(() => import("./pages/GhanaBranch"));
const Portal = lazy(() => import("./pages/Portal"));
const PortalAdmin = lazy(() => import("./pages/PortalAdmin"));
const MaterialApprovalPage = lazy(() => import("./pages/MaterialApproval"));

const CanadianHome = lazy(() => import("./pages/CanadianHome"));

function subscribeToHash(update: () => void) {
  window.addEventListener("hashchange", update);
  return () => window.removeEventListener("hashchange", update);
}

const Coverage = lazy(() => import("./pages/Coverage"));
const Opportunities = lazy(() => import("./pages/Opportunities"));
const Projects = lazy(() => import("./pages/Projects"));
const CompanyPage = lazy(() => import("./pages/CompanyPage"));

function HomeRoute() {
  const hash = useSyncExternalStore(subscribeToHash, () => window.location.hash);
  if (hash === "#before-after") return <Projects />;
  const params = new URLSearchParams(window.location.search);
  return (hash && hash !== "#google-reviews") || ["book", "service", "repairType"].some(key => params.has(key)) ? <Home /> : <CanadianHome />;
}

function AdminRoute() {
  const [path] = useLocation();
  return <Admin>
    {path === "/admin/portals" ? <PortalAdmin/> :
     path === "/admin/coverage" ? <Coverage staff/> :
     path === "/admin/opportunities" ? <Opportunities/> :
     path === "/admin/recruitment" ? <RecruitmentReviewPage/> : undefined}
  </Admin>;
}

const publicPages = /^\/(?:services(?:\/[\w-]+)?|projects|about|contact|faq|privacy-policy|terms-and-conditions|technician-policy|service-report|coverage(?:\/[A-Za-z]+)?|request-a-repair|technician-application)?$/;
const staffPages = /^\/admin(?:\/(?:commercial|notify|portals|coverage|opportunities|recruitment))?$/;

// Only intercept ordinary internal links. Keep private tokens, downloads,
// same-page anchors, form submissions and external checkout browser-native.
const initialPath = window.location.pathname;
function FastNavigation() {
  const [path, navigate] = useLocation();
  useEffect(() => {
    if (!publicPages.test(path) || path === initialPath) return;
    const previous = document.title;
    const canonical = document.querySelector<HTMLLinkElement>('link[rel="canonical"]');
    const old = canonical?.href;
    if (canonical) canonical.href = location.origin + path;
    if (path === "/") document.title = "FixMyDoor Services";
    else document.title = path.split("/").pop()!.replace(/-/g, " ").replace(/\b\w/g, c => c.toUpperCase()) + " | FixMyDoor Services";
    return () => {
      document.title = previous;
      if (canonical && old) canonical.href = old;
    };
  }, [path]);
  useEffect(() => {
    function follow(event: MouseEvent) {
      if (event.defaultPrevented || event.button || event.metaKey || event.ctrlKey ||
          event.shiftKey || event.altKey || !(event.target instanceof Element)) return;
      const link = event.target.closest<HTMLAnchorElement>("a[href]");
      if (!link || link.target || link.hasAttribute("download") || link.origin !== location.origin) return;
      const staff = staffPages.test(location.pathname) && staffPages.test(link.pathname);
      if (!staff && !(publicPages.test(location.pathname) && publicPages.test(link.pathname) && !link.hash)) return;
      if (link.pathname === location.pathname && (!staff || link.search === location.search)) return;
      event.preventDefault();
      navigate(link.pathname + link.search + link.hash);
      window.scrollTo({top:0,behavior:"instant"});
    }
    function warm(event: Event) {
      if (!(event.target instanceof Element)) return;
      const a = event.target.closest<HTMLAnchorElement>("a[href]");
      if (!a || a.origin !== location.origin || a.target || a.hasAttribute("download")) return;
      if (a.pathname === "/admin" && staffPages.test(location.pathname)) {
        const tab = new URLSearchParams(a.search).get("tab");
        if (tab === "jobs") void import("./pages/Admin").catch(() => {});
        if (tab === "recovery") void import("./pages/Recovery").catch(() => {});
        if (tab === "visits") void import("./pages/Visits").catch(() => {});
        if (tab === "business") void import("./pages/Operations").catch(() => {});
      }
      if (a.pathname === location.pathname) return;
      if (a.pathname === "/technician-application") void import("./pages/Recruitment").catch(() => {});
      if (a.pathname === "/projects") void import("./pages/Projects").catch(() => {});
      if (a.pathname === "/coverage") void import("./pages/Coverage").catch(() => {});
      if (["/about","/contact","/faq"].includes(a.pathname)) void import("./pages/CompanyPage").catch(() => {});
      if (a.pathname === "/request-a-repair") void import("./pages/Home").catch(() => {});
      if (a.pathname.startsWith("/services")) void import("./pages/ServiceDivisions").catch(() => {});
      if (a.pathname === "/admin/commercial") void import("./pages/Commercial").catch(() => {});
    }
    document.addEventListener("pointerdown", warm, {passive:true});
    document.addEventListener("pointerover", warm);
    document.addEventListener("focusin", warm);
    document.addEventListener("click", follow);
    return () => {
      document.removeEventListener("click", follow);
      document.removeEventListener("pointerdown", warm);
      document.removeEventListener("pointerover", warm);
      document.removeEventListener("focusin", warm);
    };
  }, [navigate]);
  return null;
}

function TrackBookingRoute() {
  return <TrackBooking />;
}

function ServicePageRoute() {
  return <ServicePage />;
}

function PrivacyPolicyRoute() {
  return <PrivacyPolicy />;
}

function TermsConditionsRoute() {
  return <TermsConditions />;
}

function GhanaBranchRoute() {
  return <GhanaBranch />;
}

function GoogleAnalytics() {
  const [location] = useLocation();
  const isPrivatePath = /^\/(?:track\/|portal(?:\/|$)|work-confirmation(?:\/|$)|material-approval(?:\/|$)|admin(?:\/|$))/.test(location);

  useEffect(() => {
    if (ANALYTICS_DISABLED || isPrivatePath || !GA_MEASUREMENT_ID || !/^G-[A-Z0-9]+$/i.test(GA_MEASUREMENT_ID)) {
      return;
    }

    if (!document.querySelector(`script[src*="googletagmanager.com/gtag/js?id=${GA_MEASUREMENT_ID}"]`)) {
      const script = document.createElement("script");
      script.async = true;
      script.src = `https://www.googletagmanager.com/gtag/js?id=${GA_MEASUREMENT_ID}`;
      document.head.appendChild(script);
    }

    window.dataLayer = window.dataLayer || [];
    window.gtag = window.gtag || function gtag(...args: unknown[]) {
      window.dataLayer?.push(args);
    };
    window.gtag("js", new Date());
    window.gtag("config", GA_MEASUREMENT_ID, { send_page_view: false });
  }, [isPrivatePath]);

  useEffect(() => {
    if (ANALYTICS_DISABLED || isPrivatePath || !GA_MEASUREMENT_ID || !window.gtag) {
      return;
    }

    window.gtag("event", "page_view", {
      page_path: location.startsWith("/track/") ? "/track/:token" : location,
      page_title: document.title,
    });
  }, [location, isPrivatePath]);

  return null;
}

function Router() {
  return (
    <Suspense fallback={<div className="min-h-screen bg-background p-8 text-center font-semibold text-secondary">Loading FixMyDoor Services...</div>}>
      <GoogleAnalytics />
      <Switch>
        <Route path={"/"} component={HomeRoute} />
        <Route path="/request-a-repair"><Home bookingOnly /></Route>
        <Route path="/projects"><Projects /></Route>
        <Route path="/about"><CompanyPage page="about"/></Route>
        <Route path="/contact"><CompanyPage page="contact"/></Route>
        <Route path="/faq"><CompanyPage page="faq"/></Route>
        <Route path="/services"><ServiceDivisions /></Route>
        <Route path="/services/:slug">{params => <ServiceDivisions slug={params.slug} />}</Route>
        <Route path={"/door-repair"} component={ServicePageRoute} />
        <Route path={"/lock-rekeying"} component={RestrictedPage} />
        <Route path={"/furniture-repair"} component={ServicePageRoute} />
        <Route path={"/furniture-installation"} component={ServicePageRoute} />
        <Route path={"/furniture-setup"} component={ServicePageRoute} />
        <Route path={"/entry-door-installation"} component={ServicePageRoute} />
        <Route path={"/door-installation"} component={ServicePageRoute} />
        <Route path={"/door-alignment"} component={ServicePageRoute} />
        <Route path={"/door-purchase"} component={ServicePageRoute} />
        <Route path={"/buy-doors"} component={ServicePageRoute} />
        <Route path={"/buy-door-hardware"} component={ServicePageRoute} />
        <Route path={"/door-hardware-purchase"} component={ServicePageRoute} />
        <Route path={"/door-equipment"} component={ServicePageRoute} />
        <Route path={"/furniture-hardware-purchase"} component={ServicePageRoute} />
        <Route path={"/buy-furniture-hardware"} component={ServicePageRoute} />
        <Route path={"/furniture-parts"} component={ServicePageRoute} />
        <Route path={"/door-hardware"} component={ServicePageRoute} />
        <Route path={"/hardware-sourcing"} component={ServicePageRoute} />
        <Route path={"/international-requests"} component={ServicePageRoute} />
        <Route path={"/ghana-branch"} component={GhanaBranchRoute} />
        <Route path={"/privacy-policy"} component={PrivacyPolicyRoute} />
        <Route path={"/terms-and-conditions"} component={TermsConditionsRoute} />
        <Route path={staffPages} component={AdminRoute} />
        <Route path={"/track/:token"} component={TrackBookingRoute} />
        <Route path={"/portal/register"} component={Portal} />
        <Route path={"/portal/invite"} component={Portal} />
        <Route path={"/portal/recover"} component={Portal} />
        <Route path={"/portal/login"} component={Portal} />
        <Route path={"/portal"} component={Portal} />
        <Route path="/work-confirmation" component={WorkConfirmationPage} />
        <Route path="/material-approval" component={MaterialApprovalPage} />
        <Route path="/technician-policy" component={PolicyPage}/>
        <Route path="/service-report" component={ReportPage}/>
        <Route path="/technician-application" component={TechnicianApplicationPage} />
        <Route path="/coverage"><Coverage/></Route>
        <Route path="/coverage/:code">{params=><Coverage key={params.code} code={params.code}/>}</Route>
        <Route path={"/404"} component={NotFound} />
        {/* Final fallback route */}
        <Route component={NotFound} />
      </Switch>
    </Suspense>
  );
}

// NOTE: About Theme
// - First choose a default theme according to your design style (dark or light bg), than change color palette in index.css
//   to keep consistent foreground/background color across components
// - If you want to make theme switchable, pass `switchable` ThemeProvider and use `useTheme` hook

function App() {
  return (
    <ErrorBoundary>
      <ThemeProvider
        defaultTheme="light"
        // switchable
      >
        <TooltipProvider>
          <Toaster />
          <FastNavigation />
          <Router />
        </TooltipProvider>
      </ThemeProvider>
    </ErrorBoundary>
  );
}

export default App;
