import * as THREE from 'three';
import { GLTFExporter } from 'three/examples/jsm/exporters/GLTFExporter.js';
import type { Design, Scenario } from '../schemas';
import { resolveBuildings } from '../scenarios';
import { COEFFS } from '../simulation/config';

/** Build a plain three.js scene of the current geometry (no analysis layers) with FeltForm ids. */
export function buildExportScene(s: Scenario, d: Design): THREE.Scene {
  const scene = new THREE.Scene();
  scene.name = `${s.id}@${s.version}`;
  const mat = (color: string) => new THREE.MeshStandardMaterial({ color });
  for (const b of resolveBuildings(s, d)) {
    const m = new THREE.Mesh(
      new THREE.BoxGeometry(b.rect.maxX - b.rect.minX, b.height, b.rect.maxZ - b.rect.minZ),
      mat('#c3bdb2'),
    );
    m.position.set((b.rect.minX + b.rect.maxX) / 2, b.height / 2, (b.rect.minZ + b.rect.maxZ) / 2);
    m.name = b.id;
    m.userData = { feltformId: b.id, kind: 'building', height: b.height };
    scene.add(m);
  }
  for (const t of d.trees) {
    const r = t.canopyDiameter / 2;
    const m = new THREE.Mesh(new THREE.SphereGeometry(r, 16, 12), mat('#5f9b5a'));
    m.position.set(t.x, COEFFS.tree.trunkHeight + r, t.z);
    m.name = t.id;
    m.userData = { feltformId: t.id, kind: 'tree', canopyDiameter: t.canopyDiameter, density: t.density };
    scene.add(m);
  }
  for (const c of d.canopies) {
    const m = new THREE.Mesh(new THREE.BoxGeometry(c.width, 0.12, c.depth), mat('#ece4d0'));
    m.position.set(c.x, c.height, c.z);
    m.rotation.y = (-c.rotationDeg * Math.PI) / 180;
    m.name = c.id;
    m.userData = { feltformId: c.id, kind: 'canopy', transmittance: c.transmittance };
    scene.add(m);
  }
  return scene;
}

export function exportGltf(s: Scenario, d: Design): Promise<string> {
  const scene = buildExportScene(s, d);
  return new Promise((resolve, reject) => {
    new GLTFExporter().parse(
      scene,
      (out) => resolve(JSON.stringify(out)),
      (err) => reject(err instanceof Error ? err : new Error(String(err))),
      { binary: false },
    );
  });
}
