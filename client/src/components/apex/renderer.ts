import * as THREE from "three";
import { buildEntrance, type SceneView } from "./architecture";

export interface EntranceState {
  open: boolean;
  view: SceneView;
  orbit: number;
  tilt: number;
  scroll: number;
}

// One renderer per mounted study. It runs only while a value is changing.
export function mountEntrance(host: HTMLElement, lost: () => void) {
  const renderer = new THREE.WebGLRenderer({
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
  const aim = new THREE.Vector3(),
    desiredAim = new THREE.Vector3(),
    desiredEye = new THREE.Vector3();
  let visible = true,
    disposed = false,
    frame = 0,
    lastTime = 0,
    slow = 0,
    first = true;
  let arrival = mobile() ? 0 : 1;
  let state: EntranceState = {
    open: false,
    view: "entry",
    orbit: 0,
    tilt: 0,
    scroll: 0,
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
  function draw(now: number) {
    frame = 0;
    if (disposed || !visible || document.hidden) return;
    const dt = Math.min((now - lastTime) / 1000, 0.16);
    const blend = first ? 1 : 1 - Math.exp(-dt * 5.5);
    if (!first) arrival *= Math.exp(-dt * 3.6);
    const compact = mobile();
    if (state.view === "hardware") {
      desiredEye.set(1.61, 2.03, 2.35);
      desiredAim.set(0.34, 2.03, 0);
    } else if (state.view === "interior") {
      desiredEye.set(0.4, 1.77, 2.72);
      desiredAim.set(-0.08, 1.62, -2.5);
    } else {
      desiredEye.set(compact ? 2.64 : 3.24, 2.17, compact ? 7.2 : 7.8);
      desiredAim.set(compact ? 0.56 : 0.32, 1.85, -0.05);
      desiredEye.z -= state.scroll * 0.98;
      desiredAim.y += state.scroll * 0.1;
      desiredEye.z += arrival * 0.34;
      desiredEye.x += arrival * 0.18;
    }
    desiredEye.x += state.orbit * (compact ? 0.22 : 0.38);
    desiredEye.y += state.tilt * 0.12;
    const goal =
      state.open || state.view === "interior"
        ? 1.39
        : 0.035 + (state.view === "entry" ? state.scroll * 0.77 : 0);
    camera.position.lerp(desiredEye, blend);
    aim.lerp(desiredAim, blend);
    camera.lookAt(aim);
    if (Math.abs(goal - model.door.rotation.y) > 0.001)
      renderer.shadowMap.needsUpdate = true;
    // A phone's first tap loads the renderer. Begin that first swing at the closed poster pose.
    model.door.rotation.y = first ? 0.035 : model.door.rotation.y + (goal - model.door.rotation.y) * blend;
    renderer.render(scene, camera);
    host.dataset.angle = model.door.rotation.y.toFixed(3);
    host.dataset.view = state.view;
    const moving =
      Math.abs(model.door.rotation.y - goal) > 0.002 ||
      camera.position.distanceToSquared(desiredEye) > 0.00001 ||
      aim.distanceToSquared(desiredAim) > 0.00001;
    if (!first && now - lastTime > 80 && now - lastTime < 250 && moving) {
      if (++slow >= 5 && ratio > 0.73) {
        ratio = Math.max(0.72, ratio * 0.8);
        renderer.setPixelRatio(ratio);
        slow = 0;
      }
    }
    lastTime = now;
    first = false;
    if (moving || arrival > 0.006) invalidate();
  }
  const wake = () => {
    if (!document.hidden) invalidate();
  };
  document.addEventListener("visibilitychange", wake);
  resizeScene();
  const ray = new THREE.Raycaster();
  return {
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
