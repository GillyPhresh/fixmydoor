import { useEffect, useState } from "react";
import { Bell } from "lucide-react";
import { useDesignLanguage } from "@/components/language";
import axios from "axios";
const path = "/api/admin/outreach/updates";
type Item = {
  title: string;
  fr: string;
  url: string;
  count: number;
  unread: boolean;
  at: string;
};
function useUpdates() {
  const [rows, set] = useState<Item[]>([]),
    [failed, error] = useState(false);
  useEffect(() => {
    let current = true;
    const refresh = async () => {
      try {
        const r = await axios.get(path, { timeout: 12000 });
        if (current) {
          set(r.data.rows || []);
          error(false);
        }
      } catch {
        if (current) error(true);
      }
    };
    const read = () => {
      set(r => r.map(i => ({ ...i, unread: false })));
      void refresh();
    };
    void refresh();
    const timer = setInterval(() => {
      if (!document.hidden) void refresh();
    }, 60000);
    window.addEventListener("focus", refresh);
    window.addEventListener("fmd-read", read);
    return () => {
      current = false;
      clearInterval(timer);
      window.removeEventListener("focus", refresh);
      window.removeEventListener("fmd-read", read);
    };
  }, []);
  return { rows, failed };
}
export function UpdateBell() {
  const { rows } = useUpdates();
  const count = rows.filter(i => i.unread).length;
  return (
    <a
      href="/admin/notify"
      style={{ position: "relative" }}
      aria-label={"Notifications · " + count}
    >
      <Bell size={21} />
      {count > 0 && (
        <span
          style={{
            position: "absolute",
            right: -3,
            top: -3,
            borderRadius: 12,
            background: "#a52b04",
            color: "white",
            fontSize: 12,
            padding: "1px 6px",
          }}
        >
          {count}
        </span>
      )}
    </a>
  );
}
export function UpdateList() {
  const { rows, failed } = useUpdates();
  const { language, local: t } = useDesignLanguage();
  const [error, set] = useState(false);
  async function read() {
    try {
      await axios.post(path, { through: rows[0].at });
      set(false);
      window.dispatchEvent(new Event("fmd-read"));
    } catch {
      set(true);
    }
  }
  return (
    <section className="my-4 space-y-2 rounded-2xl border bg-white p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2>{t("Needs attention", "À surveiller")}</h2>
        {rows.some(r => r.unread) && (
          <button onClick={read} className="min-h-11 rounded-lg border px-3">
            {t("Mark all read", "Tout marquer comme lu")}
          </button>
        )}
      </div>
      {failed || error ? (
        <p role="alert">
          {t("Unable to update alerts", "Actualisation impossible")}
        </p>
      ) : (
        !rows.length && <p>{t("No active alerts", "Aucune alerte active")}</p>
      )}
      {rows.map(r => (
        <a
          className="flex min-h-12 items-center justify-between gap-2 border-t py-3"
          key={r.title}
          href={r.url}
        >
          <span>
            {r.unread ? "🟠 " : ""}
            {language === "fr" ? r.fr : r.title}
            <small className="block">
              {new Date(r.at).toLocaleString(language + "-CA")}
            </small>
          </span>
          <b>{r.count} →</b>
        </a>
      ))}
    </section>
  );
}
