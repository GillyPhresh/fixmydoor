import {
  LAST_FRAME,
  advance,
  angleAt,
  clamp,
  destination,
  hitsLeaf,
  type EntranceState,
} from "./motion";

// A single sheet holds eight views of the same 3D model. Only adjacent sheets
// are needed to start moving. Decoding happens outside the animation callback.
export function mountFrameRail(
  host: HTMLElement,
  failed: () => void,
  progress: (t: number) => void,
  phone: boolean
) {
  const canvas = document.createElement("canvas");
  const context = canvas.getContext("2d", { alpha: false });
  if (!context) throw Error("2D canvas unavailable");
  const width = phone ? 480 : 736,
    height = phone ? 460 : 512;
  canvas.width = width;
  canvas.height = height;
  canvas.style.objectFit = "cover";
  if (!phone) canvas.style.transition = "transform 180ms ease-out";
  canvas.setAttribute("aria-hidden", "true");
  const sheets = new Map<number, HTMLImageElement | null>();
  const motion = { t: 0, velocity: 0 };
  let state: EntranceState = {
    open: false,
    view: "entry",
    orbit: 0,
    tilt: 0,
    scroll: 0,
    scrub: null,
  };
  let frame = 0,
    last = 0,
    drawn = -1,
    visible = true,
    disposed = false;
  function load(sheet: number) {
    if (sheet < 0 || sheet > Math.floor(LAST_FRAME / 8) || sheets.has(sheet))
      return;
    sheets.set(sheet, null);
    const img = new Image();
    img.src =
      "/entrance-media/" + (phone ? "rail-" : "wide-") + sheet + ".webp";
    img
      .decode()
      .then(() => {
        if (disposed) return;
        sheets.set(sheet, img);
        wake();
      })
      .catch(() => {
        if (!disposed) failed();
      });
  }
  function wake() {
    if (!frame && !disposed && visible && !document.hidden)
      frame = requestAnimationFrame(draw);
  }
  function draw(now: number) {
    frame = 0;
    if (!visible || document.hidden || disposed) {
      last = 0;
      return;
    }
    const target = destination(state);
    const next = { ...motion };
    if (state.scrub !== null) {
      next.t = target;
      next.velocity = 0;
    } else advance(next, target, last ? (now - last) / 1000 : 1 / 60);
    const index = Math.round(next.t * LAST_FRAME);
    const sheet = Math.floor(index / 8);
    const direction = Math.sign(target - motion.t);
    load(sheet);
    if (direction) {
      load(sheet + direction);
      load(sheet + 2 * direction);
    }
    const image = sheets.get(sheet);
    if (!image) {
      last = 0;
      return;
    }
    if (drawn !== index) {
      const k = index % 8;
      context!.drawImage(
        image,
        (k % 4) * width,
        Math.floor(k / 4) * height,
        width,
        height,
        0,
        0,
        width,
        height
      );
      if (!canvas.isConnected) host.appendChild(canvas);
      drawn = index;
      // Keep a bounded neighborhood of decoded pixels during long inspections.
      for (const [n, cached] of sheets) {
        if (cached && Math.abs(n - sheet) > 2) sheets.delete(n);
      }
    }
    Object.assign(motion, next);
    host.dataset.angle = angleAt(index / LAST_FRAME).toFixed(4);
    host.dataset.progress = motion.t.toFixed(5);
    host.dataset.view = state.view;
    progress(motion.t);
    const moving = motion.t !== target;
    last = moving ? now : 0;
    if (moving) wake();
  }
  const observer = new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    last = 0;
    if (visible) wake();
  });
  observer.observe(host);
  document.addEventListener("visibilitychange", wake);
  wake();
  return {
    hitsDoor(x: number, y: number) {
      return hitsLeaf(
        x,
        y,
        host.clientWidth / host.clientHeight,
        clamp(drawn / LAST_FRAME),
        phone
      );
    },
    update(next: EntranceState) {
      state = next;
      if (!phone)
        canvas.style.transform =
          "scale(1.024) translate(" +
          next.orbit * 0.7 +
          "%," +
          next.tilt * 0.45 +
          "%)";
      wake();
    },
    dispose() {
      disposed = true;
      cancelAnimationFrame(frame);
      observer.disconnect();
      document.removeEventListener("visibilitychange", wake);
      sheets.clear();
      canvas.remove();
    },
  };
}
