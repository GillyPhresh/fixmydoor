import {preferred,submitted} from "./bookingDates";
import { provinces } from "../../../shared/regions";
import { useEffect, useState } from "react";
import axios from "axios";
import {
  BellRing,
  CalendarDays,
  ArrowLeft,
  Mail,
  Phone,
  MapPin,
} from "lucide-react";
import "./request-actions.css";

export function PhoneAlerts() {
  const [state, set] = useState("Checking"),
    [note, say] = useState(""),
    [busy, lock] = useState(false);
  const [received,confirmReceipt]=useState(false);
  useEffect(()=>{
    const message=(event:MessageEvent)=>{
      if(event.origin===location.origin && event.data?.type==="FMD_TEST_RECEIVED")confirmReceipt(true);
    };
    navigator.serviceWorker?.addEventListener("message",message);
    return ()=>navigator.serviceWorker?.removeEventListener("message",message);
  },[]);
  const [key, store] = useState("");
  const ios =
    /iPhone|iPad|iPod/.test(navigator.userAgent) ||
    (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  const standalone =
    window.matchMedia("(display-mode: standalone)").matches ||
    (navigator as any).standalone;
  const url = "/api/admin/devices";
  useEffect(() => {
    (async () => {
      if (ios && !standalone) {
        set("Install");
        return;
      }
      if (
        !(
          "PushManager" in window &&
          "Notification" in window &&
          "serviceWorker" in navigator
        )
      ) {
        set("Unsupported");
        return;
      }
      const { data } = await axios.get(url);
      if (!data.publicKey) {
        set("Unavailable");
        return;
      }
      store(data.publicKey);
      const registration = await navigator.serviceWorker.register("/sw.js", {
        updateViaCache: "none",
      });
      await navigator.serviceWorker.ready;
      const sub = await registration.pushManager.getSubscription();
      const actual=sub?.options.applicationServerKey;
      const expected=Uint8Array.from(atob(data.publicKey.replace(/-/g,"+").replace(/_/g,"/")),c=>c.charCodeAt(0));
      if(sub && actual && String(new Uint8Array(actual))!==String(expected)){
        set("Off");say("Your saved subscription needs updating. Enable alerts again.");return;
      }
      if(!sub||Notification.permission!=="granted"){set("Off");return}
      const check=(await axios.post(url,{...sub.toJSON(),action:"check"})).data;
      set(check.enabled?"On":"Off");
      if(check.enabled&&check.latest){
        const state=check.latest.state;
        const result=state==="received"?"Notification posted on this device":state==="awaiting"||state==="queued"?"Delivery pending":"Device receipt unavailable. Send a test or reconnect alerts.";
        say("Last management alert · "+new Date(check.latest.at).toLocaleString()+" · "+result);
      }
    })().catch(() => set("Unavailable"));
  }, []);
  async function action(mode: string) {
    confirmReceipt(false);
    lock(true);
    say("");
    try {
      if (
        mode === "enable" &&
        (await Notification.requestPermission()) !== "granted"
      ) {
        say("Allow notifications in your phone settings and try again.");
        return;
      }
      const reg = await Promise.race([
        navigator.serviceWorker.ready,
        new Promise<never>((_, reject) => setTimeout(reject, 12000)),
      ]);
      let sub = await reg.pushManager.getSubscription();
      if (mode === "repair" && sub) {
        await axios.post(url,{endpoint:sub.endpoint,action:"remove"});
        if(!await sub.unsubscribe())throw Error("Subscription reset failed");
        sub=null;
      }
      if (mode === "enable"||mode==="repair") {
        const bytes = Uint8Array.from(
          atob(key.replace(/-/g, "+").replace(/_/g, "/")),
          c => c.charCodeAt(0)
        );
        if (
          sub &&
          String(
            new Uint8Array(
              sub.options.applicationServerKey || new ArrayBuffer(0)
            )
          ) !== String(bytes)
        ) {
          await sub.unsubscribe();
          sub = null;
        }
        sub ??= await reg.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: bytes,
        });
      }
      if (!sub) {
        set("Off");
        return;
      }
      await axios.post(
        url,
        { ...sub.toJSON(), action: mode==="repair"?"enable":mode },
        { timeout: 35000 }
      );
      window.dispatchEvent(new Event("fmd-device-changed"));
      if (mode === "remove") {
        // The same browser may still receive portal and guest alerts.
        set("Off");
      }
      if (mode === "enable"||mode==="repair") {
        set("On");
        await axios.post(url,{endpoint:sub.endpoint,action:"test"},{timeout:36000});
        say("Test accepted. Waiting for confirmation from this device.");
      }
      if (mode === "test")
        say("Waiting for this phone to confirm. If no banner appears, reconnect alerts.");
    } catch (error: any) {
      if (error.response?.status === 404 || mode==="repair") set("Off");
      say(
        error.response?.status===502?"The push provider rejected the test. Reconnect alerts and retry.":"Check phone notification permission and internet access, then retry."
      );
    } finally {
      lock(false);
    }
  }
  return (
    <section className="phone-alerts">
      <BellRing />
      <div>
        <strong>{state==="Off"?"Management alerts are off on this device":state==="Install"?"Install FixMyDoor for iPhone alerts":"Management alerts · "+state}</strong>
        <small>
          {state === "Install"
            ? "In Safari, tap Share → Add to Home Screen. Open the installed app and sign in to enable alerts."
            : state === "Unsupported"
              ? "Use a browser that supports Web Push."
              : state === "Unavailable"
                ? "Push is unavailable here. Check the live management app."
                : state==="Off"?"Select Enable alerts, allow notifications, then send a test. Repeat on each executive phone.":"Bookings, payments, messages and work updates arrive here. Tap an alert to open the relevant item. Enable alerts on each device."}
        </small>
        {(received||note) && <small role="status">{received?"Test received on this device. If silent, check Focus and system notification settings.":note}</small>}
      </div>
      {state === "Off" && (
        <button disabled={busy} onClick={() => action("enable")}>
          Enable alerts
        </button>
      )}
      {state === "On" && (
        <>
          <button disabled={busy} onClick={() => action("test")}>
            Test alert
          </button>
          <button disabled={busy} onClick={() => action("repair")}>Reconnect alerts</button>
          <button disabled={busy} onClick={() => action("remove")}>
            Turn off
          </button>
        </>
      )}
    </section>
  );
}

const options = {
  PENDING: "Pending",
  CONFIRMED: "Confirmed",
  IN_PROGRESS: "In progress",
  COMPLETED: "Completed",
  CANCELLED: "Cancelled",
};
import { instant, local, zones, zoneFor } from "../../../shared/appointment";
export function RequestActions({ id }: { id: string }) {
  const [row, save] = useState<any>(),
    [error, fail] = useState(""),
    [busy, lock] = useState(false),
    [status, setStatus] = useState(""),
    [time, setTime] = useState(""),
    [success, notify] = useState("");
  const [zone, setZone] = useState("America/Toronto");
  const url = "/api/admin/requests/" + encodeURIComponent(id);
  useEffect(()=>{
    const refresh=(event:MessageEvent)=>{
      if(event.data?.type==="FMD_REFRESH_BOOKING"&&event.data.booking===id)
        notify("This request was opened from an alert. Refresh before acting if your booking details have changed.");
    };
    navigator.serviceWorker?.addEventListener("message",refresh);
    return ()=>navigator.serviceWorker?.removeEventListener("message",refresh);
  },[id]);
  function apply(data: any) {
    save(data);
    setStatus(data.status);
    const selected = zoneFor(data.serviceProvince, data.timeZone);
    setZone(selected);
    setTime(
      data.appointmentTime && Number.isFinite(Date.parse(data.appointmentTime))
        ? local(new Date(data.appointmentTime), selected)
        : ""
    );
  }
  useEffect(() => {
    axios
      .get(url)
      .then(({ data }) => {
        apply(data);
        const initial = new URLSearchParams(location.search).get("next");
        if (initial && Object.prototype.hasOwnProperty.call(options, initial))
          setStatus(initial);
      })
      .catch(() =>
        fail("Booking unavailable. Sign in again or open the requests list.")
      );
  }, [url]);
  useEffect(() => {
    if (row?.notification !== "queued") return;
    const timer = setInterval(
      () =>
        axios
          .get(url)
          .then(({ data }) => {
            if (
              data.status === row.status &&
              data.appointmentTime === row.appointmentTime
            )
              save(data);
            else fail("This booking changed. Refresh before continuing.");
          })
          .catch(() => {}),
      12000
    );
    return () => clearInterval(timer);
  }, [row, url]);
  useEffect(() => {
    if (error || success) document.querySelector(error ? '.request-review [role="alert"]' : '.request-review [role="status"]')?.scrollIntoView({block:"center"});
  }, [error, success]);
  const confirm = status === "CONFIRMED";
  const changed =
    row &&
    (status !== row.status || (confirm && zone !== zoneFor(row.serviceProvince,row.timeZone)) ||
      (confirm &&
        time !==
          (row.appointmentTime &&
          Number.isFinite(Date.parse(row.appointmentTime))
            ? local(new Date(row.appointmentTime), zone)
            : "")));
  const needsArea =
    row &&
    !row.propertyId &&
    row.visitMode !== "REMOTE" &&
    (confirm || status === "IN_PROGRESS") &&
    (!row.city || !row.serviceProvince || !row.serviceFsa);
  const disabled = row?.emailOptOut || !row?.email;
  return (
    <div className="request-review">
      <a href="/admin?tab=jobs">
        <ArrowLeft size={18} /> Service requests
      </a>
      {row && (
        <>
          <section>
            <small>
              {row.repairType.replaceAll("-", " ")} ·{" "}
              {row.status.replace("_", " ")}
            </small>
            <h1>{row.name}</h1>
            {row.staffAssigned && <strong>Assigned staff · {row.staffAssigned==="Richard"?"Richard Ampofo":row.staffAssigned}</strong>}
            <p>
              <MapPin size={17} />
              {[row.address, row.city, row.serviceProvince, row.serviceFsa]
                .filter(Boolean)
                .join(", ")}
            </p>
            <a href={"tel:" + row.phone}>
              <Phone size={17} />
              {row.phone}
            </a>
            {row.email && (
              <a href={"mailto:" + row.email}>
                <Mail size={17} />
                {row.email}
              </a>
            )}
            <p>{row.message}</p>
            <small>Submitted · {submitted(row.createdAt)}</small>
            <small>Preferred visit · {preferred(row.preferredDate)}</small>
            {row.appointmentTime && (
              <p>
                Appointment ·{" "}
                {new Date(row.appointmentTime).toLocaleString("en-CA", {
                  timeZone: zoneFor(row.serviceProvince,row.timeZone),
                })}{" "}
                ({zoneFor(row.serviceProvince,row.timeZone)})
              </p>
            )}
            <a href={"/admin/commercial#booking/" + encodeURIComponent(id)}>
              {row.visitMode === "REMOTE" ? "Manage video consultation →" : "Full booking details →"}
            </a>
          </section>
          {row.visitMode === "REMOTE" ? (
            <section>
              <h2><CalendarDays /> Video assessment</h2>
              <p>Open the consultation to verify Stripe payment, confirm the customer’s local time and add the Google Meet link.</p>
              <a href={"/admin/commercial#booking/" + encodeURIComponent(id)}>Open consultation →</a>
            </section>
          ) : <form
            onSubmit={async e => {
              e.preventDefault();
              fail("");
              notify("");
              if (!changed || busy) return;
              const fields = new FormData(e.currentTarget);
              const date = instant(time, zone);
              if (
                confirm &&
                (!(date.getTime() > Date.now()) || local(date, zone) !== time)
              ) {
                fail(
                  "Select a future time outside skipped or repeated daylight-saving hours."
                );
                return;
              }
              lock(true);
              try {
                const { data } = await axios.patch(
                  "/api/bookings/" + encodeURIComponent(id),
                  {
                    status,
                    ...(needsArea
                      ? {
                          location: {
                            province: fields.get("province"),
                            city: fields.get("city"),
                            fsa: fields.get("fsa"),
                          },
                        }
                      : {}),
                    assignRichard: confirm && fields.get("assignment")==="Richard",
                    expectedStatus: row.status,
                    expectedAppointment: row.appointmentTime || null,
                    ...(confirm
                      ? { appointmentTime: date.toISOString(), timeZone: zone }
                      : {}),
                  }, {timeout:15000}
                );
                apply(data);
                notify(confirm ? "Appointment confirmed." : "Booking updated.");
                history.replaceState(
                  null,
                  "",
                  "/admin?tab=jobs&booking=" + encodeURIComponent(id)
                );
              } catch (e: any) {
                if (!e.response || e.response.status>=500) {
                  const check=await axios.get(url,{timeout:6000}).catch(()=>null);
                  if(check?.data.status===status && (!confirm || (check.data.appointmentTime===date.toISOString() && check.data.timeZone===zone))){
                    apply(check.data);
                    notify(confirm ? "Appointment confirmed." : "Booking updated.");
                    history.replaceState(null,"","/admin?tab=jobs&booking="+encodeURIComponent(id));
                    return;
                  }
                }
                fail(
                  e.response?.data?.error ||
                    "Unable to verify this update. Refresh before trying again."
                );
              } finally {
                lock(false);
              }
            }}
          >
            <h2>
              <CalendarDays /> Manage appointment
            </h2>
            <label>
              Booking status
              <select
                value={status}
                disabled={busy}
                onChange={e => {
                  setStatus(e.target.value);
                  fail("");
                  notify("");
                }}
              >
                {Object.entries(options).map(([v, k]) => (
                  <option key={v} value={v}>
                    {k}
                  </option>
                ))}
              </select>
            </label>
            {needsArea && (
              <>
                <p>
                  Complete the service area from the verified customer address.
                </p>
                <label>
                  Province or territory
                  <select
                    name="province"
                    required
                    defaultValue={row.serviceProvince || ""}
                  >
                    <option value="">Select province</option>
                    {provinces.map(p => (
                      <option key={p}>{p}</option>
                    ))}
                  </select>
                </label>
                <label>
                  City
                  <input
                    name="city"
                    defaultValue={row.city}
                    required
                    maxLength={100}
                  />
                </label>
                <label>
                  First three postal code characters
                  <input
                    autoCapitalize="characters"
                    required
                    name="fsa"
                    maxLength={3}
                    minLength={3}
                    defaultValue={row.serviceFsa}
                  />
                </label>
              </>
            )}
            {confirm && row.offerRichard && (
              <label>
                Who will attend this visit?
                <select required name="assignment" onChange={()=>fail("")} disabled={busy} defaultValue="">
                  <option value="">Select an assignment</option>
                  <option value="Richard">Richard Ampofo</option>
                  <option value="network">Check technician network</option>
                </select>
                <small>Choose Richard only if he can travel to {row.city} for this appointment.</small>
              </label>
            )}
            {confirm && (
              <>
                <label>
                  Appointment date and time
                  <input
                    required
                    disabled={busy}
                    type="datetime-local"
                    value={time}
                    onChange={e => {
                      setTime(e.target.value); notify("");
                      fail("");
                    }}
                  />
                </label>
                <label>
                  Service time zone
                  <select
                    disabled={busy}
                    value={zone}
                    onChange={e => {setZone(e.target.value); fail(""); notify("");}}
                  >
                    {zones.map(z => (
                      <option key={z} value={z}>
                        {z.slice(8).replaceAll("_", " ")}
                      </option>
                    ))}
                  </select>
                  <small>Use service-local time. Phone reminders follow the saved appointment automatically.</small>
                </label>
              </>
            )}
            <p>
              {disabled
                ? "Customer email is unavailable or turned off."
                : confirm
                  ? "Saving queues a confirmation email with the service, date, time and time zone."
                  : "Changing status sends an email update to the client."}
            </p>
            {error && <div role="alert"><strong>Check booking status</strong><p>{error}</p>
              <button type="button" onClick={()=>location.reload()}>Refresh booking</button>
            </div>}
            <button disabled={busy || !changed}>
              {busy
                ? "Saving…"
                : confirm
                  ? disabled
                    ? "Confirm appointment"
                    : "Confirm & email client"
                  : "Save status"}
            </button>
            <div role="status">
              {success}{" "}
              {!changed && row.notification &&
                (
                  {
                    accepted: "Email accepted by the provider.",
                    queued: "Email queued. Delivery will retry automatically.",
                    skipped: "No email sent.",
                    failed:
                      "Email failed after retries. Contact the customer directly.",
                  } as Record<string, string>
                )[row.notification]}
            </div>
          </form>}
        </>
      )}
      {!row && !error && <p>Loading request…</p>}
      {!row && error && (
        <section role="alert">
          {error}

          <button onClick={() => location.reload()}>Refresh booking</button>
        </section>
      )}
    </div>
  );
}
