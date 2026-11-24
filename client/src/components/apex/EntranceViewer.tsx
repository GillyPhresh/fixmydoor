import { useEffect, useRef, useState } from "react";
import type { EntranceState, mountEntrance } from "./renderer";
import {
  DETAIL,
  OPEN,
  LAST_FRAME,
  clamp,
  destination,
  hitsLeaf,
} from "./motion";
import type { SceneView } from "./architecture";

type Viewer = Pick<
  ReturnType<typeof mountEntrance>,
  "hitsDoor" | "update" | "dispose"
>;
export default function EntranceViewer({
  open,
  view,
  description,
  onDoor,
  scrub,
  onScrub,
  controlLabel,
}: {
  open: boolean;
  view: SceneView;
  description: string;
  onDoor: () => void;
  scrub: number | null;
  onScrub: (t: number) => void;
  controlLabel: string;
}) {
  const host = useRef<HTMLDivElement>(null);
  const slider = useRef<HTMLInputElement>(null);
  const scrubAction = useRef(onScrub);
  const state = useRef<EntranceState>({
    open,
    view,
    orbit: 0,
    tilt: 0,
    scroll: 0,
    scrub,
  });
  const viewer = useRef<Viewer | null>(null);
  const activate = useRef<() => void>(() => {});
  const doorAction = useRef(onDoor);
  useEffect(() => {
    doorAction.current = onDoor;
    scrubAction.current = onScrub;
  }, [onDoor, onScrub]);
  const [mode, setMode] = useState<"ready" | "live" | "still">("ready");
  useEffect(() => {
    state.current.open = open;
    state.current.view = view;
    state.current.scrub = scrub;
    state.current.scroll = 0;
    if (open || view !== "entry" || scrub !== null) activate.current();
    if ((!viewer.current || scrub !== null) && slider.current)
      slider.current.value = String(
        Math.round(destination(state.current) * LAST_FRAME)
      );
    viewer.current?.update(state.current);
  }, [open, view, scrub]);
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
      touchStart = 0,
      startProgress = 0;
    const progress = (t: number) => {
      if (slider.current && state.current.scrub === null)
        slider.current.value = String(Math.round(t * LAST_FRAME));
    };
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
        const phone = narrow.matches;
        let context: WebGL2RenderingContext | null = null;
        if (!phone) {
          context = document
            .createElement("canvas")
            .getContext("webgl2", {
              antialias: true,
              alpha: false,
              powerPreference: "low-power",
            });
          if (!context) throw Error("WebGL unavailable");
          // A software rasterizer cannot guarantee interactive frame times.
          // This capability decision stays on the device.
          const info = context.getExtension("WEBGL_debug_renderer_info");
          if (
            info &&
            /swiftshader|llvmpipe|software|basic render/i.test(
              String(context.getParameter(info.UNMASKED_RENDERER_WEBGL))
            )
          ) {
            context.getExtension("WEBGL_lose_context")?.loseContext();
            context = null;
          }
        }
        const fail = () => {
          failed = true;
          drop();
        };
        const create = context
          ? (await import("./renderer")).mountEntrance.bind(
              null,
              el,
              fail,
              progress,
              context
            )
          : (await import("./frameRail")).mountFrameRail.bind(
              null,
              el,
              fail,
              progress,
              phone
            );
        if (!disposed && attempt === version && !reduce.matches) {
          viewer.current = create();
          el.dataset.renderer = context ? "webgl" : "frames";
          viewer.current.update(state.current);
          setMode("live");
        } else context?.getExtension("WEBGL_lose_context")?.loseContext();
      } catch {
        if (!disposed) {
          failed = true;
          drop();
          el.replaceChildren();
        }
      } finally {
        pending = false;
        if (!disposed && !failed && attempt !== version && !reduce.matches)
          void start();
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
      if (event.pointerType === "touch") {
        const dx = event.clientX - touchStart;
        if (
          Math.abs(dx) > 9 &&
          Math.abs(dx) > Math.abs(event.clientY - downY)
        ) {
          scrubAction.current(
            clamp(startProgress + dx / Math.max(rect.width * 0.75, 1))
          );
        }
        return;
      }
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
        startProgress = Number(el.dataset.progress || 0);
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
      const x = (2 * (e.clientX - rect.left)) / rect.width - 1;
      const y = 1 - (2 * (e.clientY - rect.top)) / rect.height;
      if (
        viewer.current?.hitsDoor(x, y) ??
        hitsLeaf(
          x,
          y,
          rect.width / rect.height,
          destination(state.current),
          narrow.matches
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
      else void start();
    };
    const layoutChange = () => {
      failed = false;
      drop();
      if (!reduce.matches) void start();
    };
    // Hydrate after first paint; phones decode a small sheet instead of compiling shaders.
    const timer = window.setTimeout(() => {
      void start();
    }, 700);
    reduce.addEventListener("change", preference);
    narrow.addEventListener("change", layoutChange);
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
      narrow.removeEventListener("change", layoutChange);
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
  const plate =
    scrub !== null && mode === "still"
      ? scrub < DETAIL / 2
        ? "entry"
        : scrub < (DETAIL + OPEN) / 2
          ? "hardware"
          : scrub < (OPEN + 1) / 2
            ? "open"
            : "interior"
      : mode !== "still"
        ? "entry"
        : view === "entry" && open
          ? "open"
          : view;
  return (
    <>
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
      <label className="ax-film-control">
        <span>{controlLabel}</span>
        <input
          ref={slider}
          type="range"
          min="0"
          max={LAST_FRAME}
          defaultValue="0"
          onChange={e => onScrub(Number(e.currentTarget.value) / LAST_FRAME)}
        />
      </label>
    </>
  );
}
