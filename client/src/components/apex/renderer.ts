import * as THREE from "three";
import { buildEntrance } from "./architecture";
import {
  advance,
  clamp,
  destination,
  poseAt,
  type EntranceState,
} from "./motion";
export type { EntranceState } from "./motion";

// One renderer per mounted study. It runs only while a value is changing.
export function mountEntrance(
  host: HTMLElement,
  lost: () => void,
  progress?: (t: number) => void,
  context?: WebGL2RenderingContext
) {
  const renderer = new THREE.WebGLRenderer({
    ...(context
      ? { canvas: context.canvas as HTMLCanvasElement, context }
      : {}),
    antialias: true,
    alpha: false,
    powerPreference: "low-power",
  });
  const mobile = () => window.matchMedia("(max-width: 700px)").matches;
  let ratio = Math.min(window.devicePixelRatio, mobile() ? 1.1 : 1.45);
  renderer.setPixelRatio(ratio);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.autoUpdate = false;
  renderer.shadowMap.needsUpdate = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 0.94;
  const canvas = renderer.domElement;
  canvas.setAttribute("aria-hidden", "true");
  host.appendChild(canvas);
  canvas.addEventListener("webglcontextlost", lost);
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x92877a);
  const camera = new THREE.PerspectiveCamera(35, 1, 0.07, 65);
  const aim = new THREE.Vector3();
  const motion = { t: 0, velocity: 0 };
  let visible = true,
    disposed = false,
    frame = 0,
    lastTime = 0,
    slow = 0;
  let orbit = 0,
    tilt = 0;
  let state: EntranceState = {
    open: false,
    view: "entry",
    orbit: 0,
    tilt: 0,
    scroll: 0,
    scrub: null,
  };
  const model = buildEntrance(scene, invalidate);
  model.sun.shadow.mapSize.setScalar(mobile() ? 512 : 1024);
  const pmrem = new THREE.PMREMGenerator(renderer);
  const environment = pmrem.fromScene(model.envScene, 0.035, 0.1, 30, {
    size: 64,
  });
  scene.environment = environment.texture;
  scene.environmentIntensity = 0.67;
  pmrem.dispose();
  const resize = new ResizeObserver(() => resizeScene());
  resize.observe(host);
  const visibility = new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    if (visible) invalidate();
  });
  visibility.observe(host);
  function resizeScene() {
    const w = Math.max(1, host.clientWidth),
      h = Math.max(1, host.clientHeight);
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.fov = mobile() ? 40 : 35;
    camera.updateProjectionMatrix();
    invalidate();
  }
  function invalidate() {
    if (!disposed && visible && !frame) frame = requestAnimationFrame(draw);
  }
  function renderPose(t: number, side: number, up: number) {
    const pose = poseAt(t, mobile());
    camera.position.set(
      pose.eyeX + side * 0.18,
      pose.eyeY + up * 0.08,
      pose.eyeZ
    );
    aim.set(pose.aimX, pose.aimY, pose.aimZ);
    camera.lookAt(aim);
    camera.fov = pose.fov;
    camera.updateProjectionMatrix();
    if (Math.abs(model.door.rotation.y - pose.angle) > 0.0001)
      renderer.shadowMap.needsUpdate = true;
    model.door.rotation.y = pose.angle;
    renderer.render(scene, camera);
    host.dataset.angle = pose.angle.toFixed(4);
    host.dataset.progress = t.toFixed(5);
    host.dataset.view = state.view;
    progress?.(t);
  }
  function draw(now: number) {
    frame = 0;
    if (disposed || !visible || document.hidden) {
      lastTime = 0;
      return;
    }
    const dt = lastTime ? (now - lastTime) / 1000 : 1 / 60;
    const goal = destination(state);
    if (state.scrub !== null) {
      motion.t = goal;
      motion.velocity = 0;
    } else advance(motion, goal, dt);
    const blend = 1 - Math.exp(-8 * clamp(dt, 0, 0.1));
    orbit += (state.orbit - orbit) * blend;
    tilt += (state.tilt - tilt) * blend;
    renderPose(motion.t, orbit, tilt);
    const moving =
      motion.t !== goal ||
      Math.abs(orbit - state.orbit) + Math.abs(tilt - state.tilt) > 0.008;
    if (moving && lastTime && dt > 0.045 && ++slow >= 4 && ratio > 0.72) {
      ratio = Math.max(0.72, ratio * 0.8);
      renderer.setPixelRatio(ratio);
      slow = 0;
    }
    lastTime = moving ? now : 0;
    if (moving) invalidate();
  }
  const wake = () => {
    if (!document.hidden) invalidate();
  };
  document.addEventListener("visibilitychange", wake);
  resizeScene();
  const ray = new THREE.Raycaster();
  return {
    // The offline frame exporter uses the same lights, projection, rail and textures as the live viewer.
    capturePose(t: number) {
      cancelAnimationFrame(frame);
      frame = 0;
      renderPose(clamp(t), 0, 0);
      return canvas.toDataURL("image/png");
    },
    hitsDoor(x: number, y: number) {
      ray.setFromCamera(new THREE.Vector2(x, y), camera);
      return ray.intersectObjects(model.door.children, false).length > 0;
    },
    update(next: EntranceState) {
      state = next;
      invalidate();
    },
    dispose() {
      disposed = true;
      cancelAnimationFrame(frame);
      resize.disconnect();
      visibility.disconnect();
      document.removeEventListener("visibilitychange", wake);
      canvas.removeEventListener("webglcontextlost", lost);
      model.dispose();
      environment.dispose();
      renderer.dispose();
      renderer.forceContextLoss();
      canvas.remove();
    },
  };
}
