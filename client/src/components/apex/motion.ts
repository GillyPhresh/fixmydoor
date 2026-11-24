// Both the live model and the phone's rendered frames travel along this same rail.
export const LAST_FRAME = 96;
export const DETAIL = 24 / LAST_FRAME;
export const OPEN = 64 / LAST_FRAME;

export type SceneView = "entry" | "hardware" | "interior";
export interface EntranceState {
  open: boolean;
  view: SceneView;
  orbit: number;
  tilt: number;
  scroll: number;
  scrub: number | null;
}
export const clamp = (n: number, min = 0, max = 1) =>
  Math.min(max, Math.max(min, n));
const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const ease = (t: number) => t * t * t * (10 + t * (-15 + 6 * t));
const segment = (t: number, start: number, end: number) =>
  ease(clamp((t - start) / (end - start)));

export function destination(s: EntranceState) {
  if (s.scrub !== null) return clamp(s.scrub);
  if (s.view === "interior") return 1;
  if (s.open) return OPEN;
  if (s.view === "hardware") return DETAIL;
  return Math.min(OPEN, s.scroll * 1.65);
}

export function angleAt(t: number) {
  return mix(0.035, 1.39, segment(t, DETAIL, OPEN));
}

// Project a tap through the photographed camera and intersect the finite door leaf.
export function hitsLeaf(
  x: number,
  y: number,
  viewportAspect: number,
  t: number,
  phone: boolean
) {
  const p = poseAt(t, phone);
  const aspect = phone ? 480 / 460 : 736 / 512;
  x *= Math.min(1, viewportAspect / aspect);
  y *= Math.min(1, aspect / viewportAspect);
  const dx = p.aimX - p.eyeX,
    dy = p.aimY - p.eyeY,
    dz = p.aimZ - p.eyeZ;
  const length = Math.hypot(dx, dy, dz);
  const flat = Math.hypot(dx, dz);
  const rightX = -dz / flat,
    rightZ = dx / flat;
  const projection = Math.tan((p.fov * Math.PI) / 360);
  const rx =
    dx / length +
    projection * (x * aspect * rightX - (y * rightZ * dy) / length);
  const ry = dy / length + (projection * y * flat) / length;
  const rz =
    dz / length +
    projection * (x * aspect * rightZ + (y * rightX * dy) / length);
  const nx = Math.sin(p.angle),
    nz = Math.cos(p.angle);
  const denom = rx * nx + rz * nz;
  if (Math.abs(denom) < 0.0001) return false;
  const k = (0.063 - (p.eyeX + 0.94) * nx - (p.eyeZ - 0.025) * nz) / denom;
  const localX = (p.eyeX + k * rx + 0.94) * nz - (p.eyeZ + k * rz - 0.025) * nx;
  const worldY = p.eyeY + k * ry;
  return (
    k > 0 && localX >= 0 && localX <= 1.72 && worldY >= 0.445 && worldY <= 3.625
  );
}

// Exact solution of a critically damped spring. Carry velocity across reversals.
// Limit how far ahead the virtual target travels to cap the camera's cruising speed.
export function advance(
  m: { t: number; velocity: number },
  goal: number,
  elapsed: number
) {
  const dt = clamp(elapsed, 0, 0.1);
  const offset = clamp(m.t - goal, -0.085, 0.085);
  const decay = Math.exp(-8 * dt);
  const c = m.velocity + 8 * offset;
  m.t = clamp(m.t - offset + (offset + c * dt) * decay);
  m.velocity = (m.velocity - 8 * c * dt) * decay;
  if (Math.abs(goal - m.t) < 0.0008 && Math.abs(m.velocity) < 0.007) {
    m.t = goal;
    m.velocity = 0;
  }
}

export function poseAt(t: number, phone: boolean) {
  const approach = segment(t, 0, DETAIL);
  const swing = segment(t, DETAIL, OPEN);
  const passage = segment(t, OPEN, 1);
  const arc = Math.sin(Math.PI * swing);
  const angle = angleAt(t);
  // The pull is fixed to the walnut leaf. Follow its real arc before shifting
  // attention from the moving hardware to the room behind the threshold.
  const pullX = -0.94 + 1.505 * Math.cos(angle) + 0.194 * Math.sin(angle);
  const pullZ = 0.025 - 1.505 * Math.sin(angle) + 0.194 * Math.cos(angle);
  const reveal = segment(t, DETAIL + 0.1, OPEN);
  return {
    angle,
    eyeX: mix(
      mix(mix(phone ? 2.64 : 3.24, 1.18, approach), 0.44, swing) + 0.35 * arc,
      0.1,
      passage
    ),
    eyeY: mix(mix(mix(2.17, 2.04, approach), 1.93, swing), 1.76, passage),
    eyeZ: mix(
      mix(mix(phone ? 7.2 : 7.8, phone ? 1.92 : 1.75, approach), 3.48, swing) +
        0.22 * arc,
      -0.32,
      passage
    ),
    aimX: mix(mix(phone ? 0.56 : 0.32, pullX, approach), 0.08, reveal),
    aimY: mix(mix(1.85, 2.04, approach), mix(1.65, 1.69, passage), reveal),
    aimZ: mix(mix(-0.05, pullZ, approach), mix(-2.15, -2.84, passage), reveal),
    fov: mix(
      mix(phone ? 40 : 35, phone ? 37 : 34, approach),
      phone ? 46 : 43,
      reveal
    ),
  };
}
