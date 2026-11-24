import * as THREE from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";

type Surface = THREE.Material;
export type { SceneView } from "./motion";

export function buildEntrance(scene: THREE.Scene, redraw: () => void) {
  const loader = new THREE.TextureLoader();
  const textures: THREE.Texture[] = [];
  const materials: Surface[] = [];
  const geometries: THREE.BufferGeometry[] = [];
  function standard(color: number, roughness = 0.75, metalness = 0) {
    const material = new THREE.MeshStandardMaterial({
      color,
      roughness,
      metalness,
    });
    materials.push(material);
    return material;
  }
  function stoneOrWood(
    name: string,
    tint: number,
    roughness: number,
    repeats = 1
  ) {
    const texture = loader.load(
      "/apex/" + name + ".webp",
      redraw,
      undefined,
      redraw
    );
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
    texture.repeat.set(repeats, 1);
    texture.anisotropy = 4;
    textures.push(texture);
    const surface = standard(tint, roughness);
    surface.map = texture;
    return surface;
  }
  function lit(color: number) {
    const material = new THREE.MeshBasicMaterial({ color, toneMapped: false });
    materials.push(material);
    return material;
  }
  const unit = new THREE.BoxGeometry(1, 1, 1);
  geometries.push(unit);
  function box(
    parent: THREE.Object3D,
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    m: Surface
  ) {
    const mesh = new THREE.Mesh(unit, m);
    mesh.position.set(x, y, z);
    mesh.scale.set(w, h, d);
    mesh.castShadow = mesh.receiveShadow = true;
    parent.add(mesh);
    return mesh;
  }
  function mesh(
    geometry: THREE.BufferGeometry,
    material: Surface,
    x: number,
    y: number,
    z: number
  ) {
    geometries.push(geometry);
    const obj = new THREE.Mesh(geometry, material);
    obj.castShadow = obj.receiveShadow = true;
    obj.position.set(x, y, z);
    scene.add(obj);
    return obj;
  }
  const walnut = stoneOrWood("walnut", 0xcac4ba, 0.5);
  const darkWood = stoneOrWood("walnut", 0x9a9995, 0.67);
  const travertine = stoneOrWood("travertine", 0xc5c4be, 0.84);
  const basalt = stoneOrWood("basalt", 0xd3d3d2, 0.81, 2);
  const frame = standard(0x343536, 0.44, 0.28),
    bronze = standard(0xe0b478, 0.24, 0.83);
  const pale = standard(0xe3cba9, 0.92),
    terracotta = standard(0x915138);
  const ink = standard(0x272522),
    glow = lit(0xffd49b),
    glass = standard(0x69706a, 0.21, 0.55);
  const root = scene;
  const floor = 0.42,
    bottom = floor + 0.025,
    height = 3.18,
    top = bottom + height;
  const left = -0.94,
    width = 1.72,
    right = left + width;
  // The recess is a real room. Its jambs, daylight slot and furniture remain visible as the leaf swings inward.
  box(root, 0, -0.32, 2, 26, 0.4, 24, basalt);
  box(root, 0, 0.02, 0.3, 8, 0.22, 4.8, basalt);
  box(root, 0, 0.18, -0.02, 7.6, 0.18, 4.5, travertine);
  box(root, 0, 0.33, -0.32, 7.25, 0.18, 4.3, travertine);
  box(root, 0, 0.15, 2.235, 7.52, 0.011, 0.014, glow);
  box(root, 0, 0.305, 1.835, 7.18, 0.012, 0.014, glow);
  box(root, -4.63, 2.62, -0.62, 7.2, 5.1, 1.02, basalt);
  box(root, 4.95, 2.62, -0.6, 6.0, 5.1, 1.05, travertine);
  // Split stone panels with narrow shadow joints.
  for (let i = 0; i < 4; i++)
    for (let j = 0; j < 3; j++) {
      box(
        root,
        2.68 + i * 1.42,
        0.79 + j * 1.57,
        -0.035,
        1.405,
        1.555,
        0.24,
        travertine
      );
    }
  box(root, 0.45, 4.35, -0.36, 3.05, 1.43, 0.85, basalt);
  box(root, 0.48, 3.76, 0.41, 5.65, 0.26, 1.85, basalt);
  box(root, 0.49, 3.616, 0.44, 5.53, 0.027, 1.73, darkWood);
  box(root, 0.48, 3.604, 1.19, 5.42, 0.014, 0.022, glow);
  // Sidelights and a slatted screen filter the light across the threshold.
  box(root, 1.38, 2.03, -0.23, 1.04, 3.18, 0.055, glass);
  for (let i = 0; i < 12; i++) {
    box(root, 0.94 + i * 0.087, 2.032, 0.015, 0.037, 3.17, 0.14, darkWood);
  }
  for (const x of [left - 0.042, right + 0.042, 1.95])
    box(root, x, floor + 1.62, 0.06, 0.083, 3.25, 0.25, frame);
  box(root, -0.08, top + 0.036, 0.06, 1.9, 0.072, 0.25, frame);
  box(root, left - 0.11, 2.03, 0.115, 0.019, 3.24, 0.019, glow);
  box(root, 0.454, top + 0.085, 0.09, 3.03, 0.018, 0.024, glow);
  const door = new THREE.Group();
  door.position.set(left, bottom, 0.025);
  root.add(door);
  box(door, width / 2, height / 2, 0, width, height, 0.126, walnut);
  // Inlaid boards, a flush bronze stile and standoffs on a tall pull, all attached to the same hinge.
  for (let i = 1; i < 8; i++)
    box(
      door,
      (width * i) / 8,
      height / 2,
      0.064,
      0.007,
      height - 0.012,
      0.003,
      ink
    );
  box(
    door,
    width - 0.3,
    height / 2,
    0.067,
    0.016,
    height - 0.004,
    0.011,
    bronze
  );
  const pullX = width - 0.215;
  // Round mounting roses and a radiused pull catch the light as the leaf turns.
  // The two milled collars break the reflection at the ends of the grip.
  const collarMaterial = standard(0xb78950, 0.34, 0.81);
  function fitting(
    radius: number,
    length: number,
    y: number,
    z: number,
    upright: boolean
  ) {
    const g = new THREE.CylinderGeometry(radius, radius, length, 28);
    geometries.push(g);
    const part = new THREE.Mesh(g, collarMaterial);
    part.position.set(pullX, y, z);
    if (!upright) part.rotation.x = Math.PI / 2;
    part.castShadow = true;
    door.add(part);
  }
  for (const y of [1.03, 2.2]) {
    fitting(0.057, 0.014, y, 0.074, false);
    fitting(0.026, 0.113, y, 0.131, false);
    fitting(0.045, 0.025, y, 0.191, true);
  }
  const bar = new RoundedBoxGeometry(0.074, 1.39, 0.071, 4, 0.024);
  geometries.push(bar);
  const handle = new THREE.Mesh(bar, bronze);
  handle.position.set(pullX, 1.615, 0.194);
  handle.castShadow = true;
  door.add(handle);
  for (const y of [0.94, 2.29]) fitting(0.039, 0.012, y, 0.194, true);
  box(door, pullX, 0.83, 0.072, 0.069, 0.12, 0.018, bronze);
  box(door, pullX, 0.829, 0.083, 0.008, 0.034, 0.003, ink);
  for (const y of [0.3, 1.57, 2.91])
    box(door, 0.013, y, 0.065, 0.025, 0.15, 0.036, bronze);
  box(root, 0, 1.94, -3.1, 5.8, 3.88, 0.2, pale);
  box(root, -1.22, 1.91, -1.62, 0.2, 3.85, 3.08, terracotta);
  box(root, 1.83, 1.91, -1.62, 0.2, 3.85, 3.08, pale);
  box(root, 0, 0.365, -1.64, 4.0, 0.13, 3.45, darkWood);
  box(root, 0.06, 1.79, -2.92, 1.02, 1.38, 0.07, frame);
  box(root, 0.06, 1.79, -2.87, 0.954, 1.31, 0.025, travertine);
  const art = mesh(
    new THREE.CircleGeometry(0.325, 48),
    terracotta,
    0.04,
    1.9,
    -2.849
  );
  art.scale.set(0.85, 1.38, 1);
  box(root, 0.12, 1.55, -2.83, 0.49, 0.53, 0.018, ink);
  box(root, 0.12, 0.93, -2.5, 1.75, 0.1, 0.4, walnut);
  for (const x of [-0.53, 0.77])
    box(root, x, 0.66, -2.5, 0.07, 0.48, 0.31, frame);
  // An outdoor luminaire, a real lathed planter and a branching olive silhouette give the entrance human scale.
  box(root, 2.22, 2.24, 0.14, 0.13, 0.54, 0.13, frame);
  box(root, 2.22, 2.24, 0.21, 0.052, 0.43, 0.015, glow);
  const potX = 2.57,
    potZ = 0.71;
  const pot = mesh(
    new THREE.LatheGeometry(
      [
        [0.19, 0],
        [0.25, 0.04],
        [0.32, 0.42],
        [0.32, 0.5],
        [0.3, 0.53],
        [0.28, 0.51],
        [0.28, 0.46],
      ].map(([x, y]) => new THREE.Vector2(x, y)),
      48
    ),
    basalt,
    potX,
    floor,
    potZ
  );
  mesh(
    new THREE.CylinderGeometry(0.278, 0.278, 0.025, 40),
    ink,
    potX,
    floor + 0.47,
    potZ
  );
  let seed = 103;
  const rand = () =>
    (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
  const start = new THREE.Vector3(potX, pot.position.y + 0.45, potZ);
  const bark = standard(0x5c4633);
  const twigs: THREE.Matrix4[] = [],
    leaves: THREE.Matrix4[] = [];
  const leafColors: THREE.Color[] = [];
  const dummy = new THREE.Object3D();
  function branch(
    a: THREE.Vector3,
    direction: THREE.Vector3,
    length: number,
    radius: number,
    depth: number
  ) {
    const end = a.clone().addScaledVector(direction, length);
    dummy.position.copy(a).lerp(end, 0.5);
    dummy.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), direction);
    dummy.scale.set(radius, length, radius);
    dummy.updateMatrix();
    twigs.push(dummy.matrix.clone());
    if (depth <= 2) {
      for (let i = 0; i < 9; i++) {
        dummy.position.copy(a).lerp(end, (i + 1) / 10);
        const angle = rand() * Math.PI * 2;
        dummy.position.x += Math.cos(angle) * 0.028;
        dummy.position.z += Math.sin(angle) * 0.028;
        dummy.rotation.set(rand() * 1.8, angle, 0.4 + rand());
        dummy.scale.set(0.021 + rand() * 0.011, 0.052 + rand() * 0.025, 0.007);
        dummy.updateMatrix();
        leaves.push(dummy.matrix.clone());
        leafColors.push(
          new THREE.Color().setHSL(
            0.18 + rand() * 0.04,
            0.22 + rand() * 0.17,
            0.052 + rand() * 0.095
          )
        );
      }
    }
    if (depth === 0) return;
    for (let i = 0; i < (depth === 4 ? 4 : 3); i++) {
      const angle = rand() * Math.PI * 2;
      const child = direction
        .clone()
        .multiplyScalar(0.65)
        .add(
          new THREE.Vector3(
            Math.cos(angle) * 0.85,
            0.18 + rand() * 0.49,
            Math.sin(angle) * 0.85
          )
        )
        .normalize();
      const joint = end.clone().lerp(a, 0.03 + rand() * 0.37);
      branch(
        joint,
        child,
        length * (0.62 + rand() * 0.24),
        radius * 0.55,
        depth - 1
      );
    }
  }
  branch(start, new THREE.Vector3(-0.22, 1, 0.09).normalize(), 0.77, 0.039, 4);
  function instance(
    geometry: THREE.BufferGeometry,
    material: Surface,
    matrices: THREE.Matrix4[],
    colors?: THREE.Color[]
  ) {
    geometries.push(geometry);
    const inst = new THREE.InstancedMesh(geometry, material, matrices.length);
    matrices.forEach((m, i) => {
      inst.setMatrixAt(i, m);
      if (colors) inst.setColorAt(i, colors[i]);
    });
    inst.castShadow = inst.receiveShadow = true;
    scene.add(inst);
    return inst;
  }
  const branches = instance(
    new THREE.CylinderGeometry(0.65, 1, 1, 6),
    bark,
    twigs
  );
  const foliage = instance(
    new THREE.SphereGeometry(1, 5, 3),
    standard(0xffffff),
    leaves,
    leafColors
  );

  // Batch the masonry and timber in each material into one static draw. The leaf has its own moving batches.
  for (const parent of [root, door]) {
    const batches = new Map<Surface, THREE.Mesh[]>();
    for (const child of parent.children) {
      if (
        !(child instanceof THREE.Mesh) ||
        child.geometry !== unit ||
        Array.isArray(child.material)
      )
        continue;
      const group = batches.get(child.material) || [];
      group.push(child);
      batches.set(child.material, group);
    }
    for (const [material, parts] of batches) {
      if (parts.length < 2) continue;
      const transformed = parts.map(part => {
        part.updateMatrix();
        return unit.clone().applyMatrix4(part.matrix);
      });
      const merged = mergeGeometries(transformed);
      transformed.forEach(g => g.dispose());
      if (!merged) continue;
      geometries.push(merged);
      const batch = new THREE.Mesh(merged, material);
      batch.castShadow = batch.receiveShadow = true;
      parent.remove(...parts);
      parent.add(batch);
    }
  }

  const skylight = new THREE.HemisphereLight(0xe4e9f1, 0x635850, 0.92);
  scene.add(skylight);
  const sun = new THREE.DirectionalLight(0xffe0b7, 2.0);
  sun.position.set(-4.6, 3.8, 3.7);
  sun.castShadow = true;
  Object.assign(sun.shadow.camera, {
    left: -5,
    right: 5,
    top: 5,
    bottom: -5,
    near: 0.2,
    far: 17,
  });
  sun.shadow.normalBias = 0.012;
  sun.shadow.bias = -0.0003;
  scene.add(sun);
  const fill = new THREE.PointLight(0xffb96d, 12, 7, 2);
  fill.position.set(-0.3, 2.8, -1.4);
  scene.add(fill);
  const porch = new THREE.PointLight(0xffc995, 4.3, 4.5, 2);
  porch.position.set(-0.27, 3.48, 0.63);
  scene.add(porch);
  // Wall-wash and contact gradients stay legible even on the lower-resolution mobile shadow map.
  function gradient(width: number, height: number, base: string) {
    const surface = document.createElement("canvas");
    surface.width = 128;
    surface.height = 128;
    const ctx = surface.getContext("2d")!;
    const g = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
    g.addColorStop(0, base);
    g.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 128, 128);
    const map = new THREE.CanvasTexture(surface);
    map.colorSpace = THREE.SRGBColorSpace;
    textures.push(map);
    const m = new THREE.MeshBasicMaterial({
      map,
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
    });
    materials.push(m);
    const geometry = new THREE.PlaneGeometry(width, height);
    geometries.push(geometry);
    const plane = new THREE.Mesh(geometry, m);
    root.add(plane);
    return plane;
  }
  const contact = gradient(1.24, 0.81, "rgba(25,16,11,0.8)");
  contact.rotation.x = -Math.PI / 2;
  contact.position.set(potX, floor + 0.004, potZ);
  const wallLight = gradient(0.82, 1.45, "rgba(255,205,137,0.85)");
  wallLight.position.set(2.22, 2.24, 0.092);
  const bottomShadow = gradient(2.55, 0.5, "rgba(25,17,10,0.62)");
  bottomShadow.rotation.x = -Math.PI / 2;
  bottomShadow.position.set(0, floor + 0.006, 0.1);
  // A quiet reflection rig is visible in the brass and glass only.
  const envScene = new THREE.Scene();
  envScene.background = new THREE.Color(0x827d76);
  const envPanel = new THREE.MeshBasicMaterial({
    color: new THREE.Color(3.6, 3, 2.3),
    side: THREE.DoubleSide,
  });
  materials.push(envPanel);
  const panelGeo = new THREE.PlaneGeometry(9, 4);
  geometries.push(panelGeo);
  const panel = new THREE.Mesh(panelGeo, envPanel);
  panel.position.set(-3, 4, 4);
  panel.lookAt(0, 0, 0);
  envScene.add(panel);
  return {
    door,
    sun,
    envScene,
    dispose() {
      branches.dispose();
      foliage.dispose();
      sun.shadow.dispose();
      geometries.forEach(g => g.dispose());
      materials.forEach(m => m.dispose());
      textures.forEach(t => t.dispose());
    },
  };
}
