import { useEffect, useRef, useState } from "react";
import type { EntranceState, mountEntrance } from "./renderer";
import type { SceneView } from "./architecture";

type Viewer = ReturnType<typeof mountEntrance>;
export default function EntranceViewer({
  open,
  view,
  description,
  onDoor,
}: {
  open: boolean;
  view: SceneView;
  description: string;
  onDoor: () => void;
}) {
  const host = useRef<HTMLDivElement>(null);
  const state = useRef<EntranceState>({
    open,
    view,
    orbit: 0,
    tilt: 0,
    scroll: 0,
  });
  const viewer = useRef<Viewer | null>(null);
  const activate = useRef<() => void>(() => {});
  const doorAction = useRef(onDoor);
  useEffect(() => {
    doorAction.current = onDoor;
  }, [onDoor]);
  const [mode, setMode] = useState<"ready" | "live" | "still">("ready");
  useEffect(() => {
    state.current.open = open;
    state.current.view = view;
    if (open || view !== "entry") activate.current();
    viewer.current?.update(state.current);
  }, [open, view]);
  useEffect(() => {
    const el = host.current!;
    const reduce = matchMedia("(prefers-reduced-motion: reduce)");
    const narrow = matchMedia("(max-width: 700px)");
    const network = (
      navigator as Navigator & { connection?: { saveData?: boolean } }
    ).connection;
    let disposed = false,
      pending = false,
      failed = false,
      version = 0,
      touchStart = 0;
    function drop() {
      version++;
      viewer.current?.dispose();
      viewer.current = null;
      setMode("still");
    }
    async function start() {
      if (
        disposed ||
        pending ||
        failed ||
        viewer.current ||
        reduce.matches ||
        network?.saveData
      )
        return;
      pending = true;
      const attempt = version;
      try {
        // A tap must paint its selected state before shader compilation can occupy the main thread.
        await new Promise<void>(resolve =>
          requestAnimationFrame(() => requestAnimationFrame(() => resolve()))
        );
        if (disposed || attempt !== version || reduce.matches) return;
        const module = await import("./renderer");
        if (!disposed && attempt === version && !reduce.matches) {
          viewer.current = module.mountEntrance(el, () => {
            failed = true;
            drop();
          });
          viewer.current.update(state.current);
          setMode("live");
        }
      } catch {
        if (!disposed) {
          failed = true;
          drop();
          el.replaceChildren();
        }
      } finally {
        pending = false;
      }
    }
    activate.current = start;
    if (reduce.matches || network?.saveData) setMode("still");
    const onScroll = () => {
      const rect = el.closest("section")!.getBoundingClientRect();
      state.current.scroll = Math.max(
        0,
        Math.min(1, -rect.top / Math.max(1, rect.height * 0.72))
      );
      viewer.current?.update(state.current);
    };
    function pointer(event: PointerEvent) {
      if (
        event.pointerType === "touch" &&
        !el.hasPointerCapture(event.pointerId)
      )
        return;
      const rect = el.getBoundingClientRect();
      const x =
        event.pointerType === "touch"
          ? (event.clientX - touchStart) / Math.max(rect.width * 0.3, 1)
          : (2 * (event.clientX - rect.left)) / rect.width - 1;
      state.current.orbit = Math.max(-1, Math.min(1, x));
      state.current.tilt = 1 - (2 * (event.clientY - rect.top)) / rect.height;
      if (event.pointerType !== "touch" || Math.abs(x) > 0.15) void start();
      viewer.current?.update(state.current);
    }
    let downX = 0,
      downY = 0;
    const down = (e: PointerEvent) => {
      downX = e.clientX;
      downY = e.clientY;
      if (e.pointerType === "touch") {
        touchStart = e.clientX;
        el.setPointerCapture(e.pointerId);
      }
    };
    const up = (e: PointerEvent) => {
      if (
        e.button !== 0 ||
        Math.hypot(e.clientX - downX, e.clientY - downY) > 8
      )
        return;
      const rect = el.getBoundingClientRect();
      if (
        viewer.current?.hitsDoor(
          (2 * (e.clientX - rect.left)) / rect.width - 1,
          1 - (2 * (e.clientY - rect.top)) / rect.height
        )
      )
        doorAction.current();
    };
    const center = () => {
      state.current.orbit = state.current.tilt = 0;
      viewer.current?.update(state.current);
    };
    const preference = () => {
      if (reduce.matches) drop();
      else if (!narrow.matches) void start();
    };
    // First paint and touch scrolling use the lightweight scene plate. A deliberate touch enables depth.
    const timer = window.setTimeout(() => {
      if (!narrow.matches) void start();
    }, 700);
    reduce.addEventListener("change", preference);
    window.addEventListener("scroll", onScroll, { passive: true });
    el.addEventListener("pointermove", pointer);
    el.addEventListener("pointerdown", down);
    el.addEventListener("pointerup", up);
    el.addEventListener("pointerleave", center);
    el.addEventListener("lostpointercapture", center);
    onScroll();
    return () => {
      disposed = true;
      clearTimeout(timer);
      reduce.removeEventListener("change", preference);
      window.removeEventListener("scroll", onScroll);
      el.removeEventListener("pointermove", pointer);
      el.removeEventListener("pointerdown", down);
      el.removeEventListener("pointerup", up);
      el.removeEventListener("pointerleave", center);
      el.removeEventListener("lostpointercapture", center);
      viewer.current?.dispose();
      viewer.current = null;
      activate.current = () => {};
    };
  }, []);
  const plate = mode === "ready" ? "entry" : view === "entry" && open ? "open" : view;
  return (
    <div
      className="ax-stage"
      role="img"
      aria-label={description}
      data-live={mode === "live"}
    >
      <picture>
        <source
          media="(max-width: 700px)"
          srcSet={"/apex/m-" + plate + ".webp"}
        />
        <img src={"/apex/" + plate + ".webp"} alt="" fetchPriority="high" />
      </picture>
      <div className="ax-canvas" ref={host} />
    </div>
  );
}
