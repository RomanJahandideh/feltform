import { Canvas, useFrame, useThree, type ThreeEvent } from '@react-three/fiber';
import { Edges, Html, Line, OrbitControls } from '@react-three/drei';
import { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import type { OrbitControls as OrbitControlsImpl } from 'three-stdlib';
import { useStore } from '../../lib/state/store';
import { resolveBuildings } from '../../lib/scenarios';
import { drawResult } from '../../lib/simulation/colors';
import { sampleLayer } from '../../lib/simulation/engine';
import { sunVector } from '../../lib/simulation/sun';
import { COEFFS } from '../../lib/simulation/config';
import type { Canopy, Design, MaterialId, Tree } from '../../lib/schemas';
import { registerRenderer } from './xr';

export const EYE_HEIGHT = 1.65;
const PPC = 8;

const MATERIAL_COLORS: Record<MaterialId, string> = {
  dark_paving: '#2c3038',
  standard_concrete: '#8e9090',
  light_permeable: '#cbc2aa',
  planted_ground: '#4d7a44',
};

/** Seeded PRNG so particle layouts are reproducible. */
function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

interface Drag {
  id: string;
  kind: 'tree' | 'canopy';
  dx: number;
  dz: number;
  x: number;
  z: number;
  startX: number;
  startZ: number;
}

function GroundOverlay() {
  const scenario = useStore((s) => s.scenario)!;
  const current = useStore((s) => s.current);
  const comparisonResult = useStore((s) => s.comparisonResult);
  const layer = useStore((s) => s.layer);
  const mode = useStore((s) => s.mode);
  const diffView = useStore((s) => s.diffView);
  const pattern = useStore((s) => s.prefs.patternOverlay);
  const n = scenario.gridResolution;

  const { canvas, texture } = useMemo(() => {
    const c = document.createElement('canvas');
    c.width = n * PPC;
    c.height = n * PPC;
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    t.magFilter = THREE.NearestFilter;
    return { canvas: c, texture: t };
  }, [n]);

  useEffect(() => () => texture.dispose(), [texture]);

  useEffect(() => {
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    if (current && layer !== 'none') {
      if (mode === 'compare' && comparisonResult) {
        drawResult(
          ctx,
          current,
          { kind: 'diff', layer, view: diffView, base: comparisonResult },
          { ppc: PPC, pattern },
        );
      } else {
        drawResult(ctx, current, { kind: 'layer', layer }, { ppc: PPC, pattern });
      }
    }
    texture.needsUpdate = true;
  }, [canvas, texture, current, comparisonResult, layer, mode, diffView, pattern]);

  const b = scenario.bounds;
  if (layer === 'none') return null;
  return (
    <mesh
      rotation-x={-Math.PI / 2}
      position={[(b.minX + b.maxX) / 2, 0.04, (b.minZ + b.maxZ) / 2]}
      renderOrder={2}
      raycast={() => null}
    >
      <planeGeometry args={[b.maxX - b.minX, b.maxZ - b.minZ]} />
      <meshBasicMaterial map={texture} transparent opacity={0.78} depthWrite={false} />
    </mesh>
  );
}

function Ground({
  onClickGround,
  onDragMove,
  onDragEnd,
}: {
  onClickGround: (x: number, z: number) => void;
  onDragMove: (x: number, z: number) => void;
  onDragEnd: () => void;
}) {
  const scenario = useStore((s) => s.scenario)!;
  const design = useStore((s) => s.design)!;
  const b = scenario.bounds;
  const cx = (b.minX + b.maxX) / 2;
  const cz = (b.minZ + b.maxZ) / 2;
  return (
    <group>
      <mesh rotation-x={-Math.PI / 2} position={[cx, -0.05, cz]} receiveShadow>
        <planeGeometry args={[220, 220]} />
        <meshStandardMaterial color="#1a2330" />
      </mesh>
      <mesh rotation-x={-Math.PI / 2} position={[cx, 0, cz]} receiveShadow>
        <planeGeometry args={[b.maxX - b.minX, b.maxZ - b.minZ]} />
        <meshStandardMaterial color={MATERIAL_COLORS[scenario.defaultMaterial]} />
      </mesh>
      {scenario.surfaces.map((sf, i) => {
        const m = design.surfaces.find((d) => d.id === sf.id)?.material ?? sf.material;
        return (
          <mesh
            key={sf.id}
            rotation-x={-Math.PI / 2}
            position={[
              (sf.rect.minX + sf.rect.maxX) / 2,
              0.01 + i * 0.003,
              (sf.rect.minZ + sf.rect.maxZ) / 2,
            ]}
            receiveShadow
          >
            <planeGeometry args={[sf.rect.maxX - sf.rect.minX, sf.rect.maxZ - sf.rect.minZ]} />
            <meshStandardMaterial color={MATERIAL_COLORS[m]} />
          </mesh>
        );
      })}
      {/* Invisible interaction plane: clicks and drag movement on the ground. */}
      <mesh
        rotation-x={-Math.PI / 2}
        position={[cx, 0.06, cz]}
        onClick={(e: ThreeEvent<MouseEvent>) => {
          if (e.delta > 4) return;
          onClickGround(e.point.x, e.point.z);
        }}
        onPointerMove={(e: ThreeEvent<PointerEvent>) => onDragMove(e.point.x, e.point.z)}
        onPointerUp={() => onDragEnd()}
      >
        <planeGeometry args={[220, 220]} />
        <meshBasicMaterial visible={false} />
      </mesh>
    </group>
  );
}

function Zones() {
  const scenario = useStore((s) => s.scenario)!;
  const mode = useStore((s) => s.mode);
  return (
    <group>
      {scenario.zones
        .filter((z) => z.kind !== 'plaza')
        .map((z) => {
          const r = z.rect;
          const y = 0.08;
          const pts: [number, number, number][] = [
            [r.minX, y, r.minZ],
            [r.maxX, y, r.minZ],
            [r.maxX, y, r.maxZ],
            [r.minX, y, r.maxZ],
            [r.minX, y, r.minZ],
          ];
          return (
            <group key={z.id}>
              <Line
                points={pts}
                color="#efe9de"
                lineWidth={1}
                dashed
                dashSize={1}
                gapSize={0.7}
                transparent
                opacity={0.7}
              />
              {mode !== 'experience' && (
                <Html
                  position={[r.minX + 0.5, 0.2, r.minZ + 0.5]}
                  className="zone-label"
                  zIndexRange={[5, 0]}
                >
                  <span
                    style={{
                      fontSize: 11,
                      color: '#efe9de',
                      background: 'rgba(13,21,32,.75)',
                      padding: '1px 5px',
                      borderRadius: 4,
                      whiteSpace: 'nowrap',
                      pointerEvents: 'none',
                    }}
                  >
                    {z.label}
                  </span>
                </Html>
              )}
            </group>
          );
        })}
    </group>
  );
}

function TreeMesh({
  t,
  selected,
  ghost,
  onDown,
}: {
  t: Tree;
  selected?: boolean;
  ghost?: 'preview' | 'baseline';
  onDown?: (e: ThreeEvent<PointerEvent>) => void;
}) {
  const r = t.canopyDiameter / 2;
  const cy = COEFFS.tree.trunkHeight + r;
  const color = ghost === 'preview' ? '#45c9c1' : ghost === 'baseline' ? '#f2b552' : '#5f9b5a';
  return (
    <group position={[t.x, 0, t.z]} onPointerDown={onDown} name={`tree:${t.id}`}>
      {!ghost && (
        <mesh position={[0, cy / 2, 0]} castShadow>
          <cylinderGeometry args={[0.16, 0.22, cy, 8]} />
          <meshStandardMaterial color="#6b4f3a" />
        </mesh>
      )}
      <mesh position={[0, cy, 0]} castShadow={!ghost}>
        <sphereGeometry args={[r, 20, 14]} />
        <meshStandardMaterial
          color={color}
          transparent
          opacity={ghost ? 0.35 : 0.45 + 0.45 * t.density}
          wireframe={!!ghost}
          emissive={selected ? '#45c9c1' : '#000000'}
          emissiveIntensity={selected ? 0.35 : 0}
        />
      </mesh>
      {selected && (
        <mesh rotation-x={-Math.PI / 2} position={[0, 0.1, 0]}>
          <ringGeometry args={[r + 0.2, r + 0.5, 40]} />
          <meshBasicMaterial color="#45c9c1" />
        </mesh>
      )}
    </group>
  );
}

function CanopyMesh({
  c,
  selected,
  ghost,
  onDown,
}: {
  c: Canopy;
  selected?: boolean;
  ghost?: 'preview' | 'baseline';
  onDown?: (e: ThreeEvent<PointerEvent>) => void;
}) {
  // Rendering rotation is -theta so that it matches the engine's local-to-world mapping.
  const rot = (-c.rotationDeg * Math.PI) / 180;
  const color = ghost === 'preview' ? '#45c9c1' : ghost === 'baseline' ? '#f2b552' : '#ece4d0';
  const posts: [number, number][] = [
    [-c.width / 2, -c.depth / 2],
    [c.width / 2, -c.depth / 2],
    [-c.width / 2, c.depth / 2],
    [c.width / 2, c.depth / 2],
  ];
  return (
    <group position={[c.x, 0, c.z]} rotation-y={rot} onPointerDown={onDown} name={`canopy:${c.id}`}>
      <mesh position={[0, c.height, 0]} castShadow={!ghost}>
        <boxGeometry args={[c.width, 0.12, c.depth]} />
        <meshStandardMaterial
          color={color}
          transparent
          opacity={ghost ? 0.4 : 1 - c.transmittance * 0.7}
          wireframe={!!ghost}
          emissive={selected ? '#45c9c1' : '#000000'}
          emissiveIntensity={selected ? 0.3 : 0}
        />
      </mesh>
      {!ghost &&
        posts.map(([px, pz], i) => (
          <mesh key={i} position={[px, c.height / 2, pz]} castShadow>
            <cylinderGeometry args={[0.06, 0.06, c.height, 6]} />
            <meshStandardMaterial color="#9aa3ad" />
          </mesh>
        ))}
    </group>
  );
}

function Buildings({ onSelect }: { onSelect: (id: string) => void }) {
  const scenario = useStore((s) => s.scenario)!;
  const design = useStore((s) => s.design)!;
  const selectedId = useStore((s) => s.selectedId);
  const mode = useStore((s) => s.mode);
  const blds = resolveBuildings(scenario, design);
  return (
    <group>
      {blds.map((b) => {
        const w = b.rect.maxX - b.rect.minX;
        const d = b.rect.maxZ - b.rect.minZ;
        return (
          <mesh
            key={b.id}
            name={`building:${b.id}`}
            position={[(b.rect.minX + b.rect.maxX) / 2, b.height / 2, (b.rect.minZ + b.rect.maxZ) / 2]}
            castShadow
            receiveShadow
            onPointerDown={(e) => {
              if (mode === 'experience') return;
              e.stopPropagation();
              onSelect(b.id);
            }}
          >
            <boxGeometry args={[w, b.height, d]} />
            <meshStandardMaterial color={b.editable ? '#c3bdb2' : '#a9a49b'} />
            <Edges color={selectedId === b.id ? '#45c9c1' : '#4b5666'} />
          </mesh>
        );
      })}
    </group>
  );
}

function Sun() {
  const current = useStore((s) => s.current);
  const lowQuality = useStore((s) => s.prefs.lowQuality);
  const light = useRef<THREE.DirectionalLight>(null);
  const sun = current?.sun ?? { azimuthDeg: 220, elevationDeg: 45 };
  const v = sunVector(sun);
  const up = sun.elevationDeg > 0.5;
  useEffect(() => {
    if (light.current) light.current.target.position.set(0, 0, 0);
  }, []);
  return (
    <>
      <hemisphereLight args={['#cfe3ff', '#2a2f36', up ? 0.55 : 0.35]} />
      <directionalLight
        ref={light}
        position={[v[0] * 120, Math.max(v[1], 0.02) * 120, v[2] * 120]}
        intensity={up ? 2.2 : 0}
        castShadow={!lowQuality}
        shadow-mapSize-width={lowQuality ? 512 : 2048}
        shadow-mapSize-height={lowQuality ? 512 : 2048}
        shadow-camera-left={-70}
        shadow-camera-right={70}
        shadow-camera-top={70}
        shadow-camera-bottom={-70}
        shadow-camera-near={1}
        shadow-camera-far={300}
        shadow-bias={-0.0005}
      />
    </>
  );
}

function ProbeMarker() {
  const point = useStore((s) => s.inspectedCell);
  const mode = useStore((s) => s.mode);
  if (!point || mode === 'experience') return null;
  return (
    <mesh rotation-x={-Math.PI / 2} position={[point.x, 0.12, point.z]}>
      <ringGeometry args={[0.5, 0.9, 32]} />
      <meshBasicMaterial color="#ffd66b" />
    </mesh>
  );
}

function CameraController() {
  const nonce = useStore((s) => s.cameraNonce);
  const mode = useStore((s) => s.mode);
  const controls = useRef<OrbitControlsImpl>(null);
  const { camera } = useThree();
  useEffect(() => {
    if (mode === 'experience') return;
    camera.position.set(52, 62, 78);
    if ('fov' in camera) {
      (camera as THREE.PerspectiveCamera).fov = 45;
      camera.updateProjectionMatrix();
    }
    controls.current?.target.set(0, 0, 0);
    controls.current?.update();
  }, [nonce, mode, camera]);
  if (mode === 'experience') return null;
  return (
    <OrbitControls
      ref={controls}
      makeDefault
      enableDamping
      maxPolarAngle={Math.PI / 2.08}
      minDistance={12}
      maxDistance={220}
    />
  );
}

function FirstPersonRig() {
  const scenario = useStore((s) => s.scenario)!;
  const design = useStore((s) => s.design)!;
  const probe = useStore((s) => s.probe);
  const setProbe = useStore((s) => s.setProbe);
  const sensitive = useStore((s) => s.prefs.motionSensitive);
  const { camera, gl } = useThree();
  const keys = useRef(new Set<string>());
  // Start a few metres south of the probe, facing north into the plaza.
  const yaw = useRef(0);
  const pitch = useRef(0);
  const pos = useRef({ x: probe.x, z: probe.z + 6 });
  const lastProbe = useRef(0);
  const blds = useMemo(() => resolveBuildings(scenario, design), [scenario, design]);

  useEffect(() => {
    const pressed = keys.current;
    camera.position.set(pos.current.x, EYE_HEIGHT, pos.current.z);
    if ('fov' in camera) {
      (camera as THREE.PerspectiveCamera).fov = 70;
      camera.updateProjectionMatrix();
    }
    const isTyping = () => {
      const el = document.activeElement;
      return !!el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT');
    };
    const down = (e: KeyboardEvent) => {
      if (isTyping()) return;
      const k = e.key.toLowerCase();
      if (['w', 'a', 's', 'd', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright'].includes(k))
        e.preventDefault();
      if (sensitive && (k === 'q' || k === 'e')) yaw.current += k === 'q' ? Math.PI / 6 : -Math.PI / 6;
      pressed.add(k);
    };
    const up = (e: KeyboardEvent) => pressed.delete(e.key.toLowerCase());
    let dragging = false;
    let lx = 0;
    let ly = 0;
    const el = gl.domElement;
    const pd = (e: PointerEvent) => {
      dragging = true;
      lx = e.clientX;
      ly = e.clientY;
    };
    const pm = (e: PointerEvent) => {
      if (!dragging) return;
      const k = sensitive ? 0.0018 : 0.0035;
      yaw.current -= (e.clientX - lx) * k;
      pitch.current = Math.max(-1.1, Math.min(1.1, pitch.current - (e.clientY - ly) * k));
      lx = e.clientX;
      ly = e.clientY;
    };
    const pu = () => (dragging = false);
    window.addEventListener('keydown', down);
    window.addEventListener('keyup', up);
    el.addEventListener('pointerdown', pd);
    window.addEventListener('pointermove', pm);
    window.addEventListener('pointerup', pu);
    return () => {
      window.removeEventListener('keydown', down);
      window.removeEventListener('keyup', up);
      el.removeEventListener('pointerdown', pd);
      window.removeEventListener('pointermove', pm);
      window.removeEventListener('pointerup', pu);
      pressed.clear();
    };
  }, [camera, gl, sensitive]);

  useFrame((_, dtRaw) => {
    const dt = Math.min(0.1, dtRaw);
    const k = keys.current;
    const speed = sensitive ? 1.8 : 3.5;
    if (!sensitive) {
      if (k.has('arrowleft')) yaw.current += 1.6 * dt;
      if (k.has('arrowright')) yaw.current -= 1.6 * dt;
    }
    let f = 0;
    let s = 0;
    if (k.has('w') || k.has('arrowup')) f += 1;
    if (k.has('s') || k.has('arrowdown')) f -= 1;
    if (k.has('a')) s -= 1;
    if (k.has('d')) s += 1;
    if (f || s) {
      // Forward and right vectors on the ground plane for the current yaw.
      const fx = -Math.sin(yaw.current);
      const fz = -Math.cos(yaw.current);
      const rx = Math.cos(yaw.current);
      const rz = -Math.sin(yaw.current);
      const nx = pos.current.x + (fx * f + rx * s) * speed * dt;
      const nz = pos.current.z + (fz * f + rz * s) * speed * dt;
      const b = scenario.bounds;
      const inside = blds.some(
        (bl) =>
          nx > bl.rect.minX - 0.4 &&
          nx < bl.rect.maxX + 0.4 &&
          nz > bl.rect.minZ - 0.4 &&
          nz < bl.rect.maxZ + 0.4,
      );
      if (!inside && nx > b.minX + 0.5 && nx < b.maxX - 0.5 && nz > b.minZ + 0.5 && nz < b.maxZ - 0.5) {
        pos.current = { x: nx, z: nz };
      }
    }
    camera.position.set(pos.current.x, EYE_HEIGHT, pos.current.z);
    camera.rotation.set(pitch.current, yaw.current, 0, 'YXZ');
    const now = performance.now();
    if (now - lastProbe.current > 150) {
      lastProbe.current = now;
      if (Math.abs(probe.x - pos.current.x) > 0.05 || Math.abs(probe.z - pos.current.z) > 0.05)
        setProbe(pos.current.x, pos.current.z);
    }
  });
  return null;
}

function WindParticles() {
  const current = useStore((s) => s.current);
  const scenario = useStore((s) => s.scenario)!;
  const low = useStore((s) => s.prefs.lowQuality);
  const count = low ? 160 : 420;
  const b = scenario.bounds;
  const rnd = useMemo(() => mulberry32(42), []);
  const positions = useMemo(() => {
    const p = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      p[i * 3] = b.minX + rnd() * (b.maxX - b.minX);
      p[i * 3 + 1] = 0.4 + rnd() * 2.6;
      p[i * 3 + 2] = b.minZ + rnd() * (b.maxZ - b.minZ);
    }
    return p;
  }, [count, b, rnd]);
  const geom = useRef<THREE.BufferGeometry>(null);
  useFrame((_, dtRaw) => {
    if (!current || !geom.current) return;
    const dt = Math.min(0.1, dtRaw);
    const to = (current.windToDeg * Math.PI) / 180;
    const fx = Math.sin(to);
    const fz = -Math.cos(to);
    for (let i = 0; i < count; i++) {
      const x = positions[i * 3]!;
      const z = positions[i * 3 + 2]!;
      const w = sampleLayer(current, 'wind', x, z);
      if (w === null) {
        positions[i * 3] = b.minX + rnd() * (b.maxX - b.minX);
        positions[i * 3 + 2] = b.minZ + rnd() * (b.maxZ - b.minZ);
        continue;
      }
      // Visual speed is a representational cue scaled from the 0-1 heuristic, not a wind speed.
      const v = 0.6 + 7 * w;
      positions[i * 3] = x + fx * v * dt;
      positions[i * 3 + 2] = z + fz * v * dt;
    }
    geom.current.attributes.position!.needsUpdate = true;
  });
  return (
    <points>
      <bufferGeometry ref={geom}>
        <bufferAttribute attach="attributes-position" args={[positions, 3]} />
      </bufferGeometry>
      <pointsMaterial color="#9fd0ff" size={0.07} transparent opacity={0.6} depthWrite={false} />
    </points>
  );
}

function SceneContent() {
  const design = useStore((s) => s.design) as Design;
  const comparison = useStore((s) => s.comparison) as Design;
  const preview = useStore((s) => s.preview);
  const mode = useStore((s) => s.mode);
  const selectedId = useStore((s) => s.selectedId);
  const select = useStore((s) => s.select);
  const dispatch = useStore((s) => s.dispatch);
  const setNotice = useStore((s) => s.setNotice);
  const setInspectedCell = useStore((s) => s.setInspectedCell);
  const setProbe = useStore((s) => s.setProbe);
  const log = useStore((s) => s.log);
  const prefs = useStore((s) => s.prefs);
  const controls = useThree((s) => s.controls) as OrbitControlsImpl | null;
  const [drag, setDrag] = useState<Drag | null>(null);

  const startDrag =
    (kind: 'tree' | 'canopy', obj: { id: string; x: number; z: number }) => (e: ThreeEvent<PointerEvent>) => {
      if (mode === 'experience') return;
      e.stopPropagation();
      select(obj.id);
      if (preview || mode !== 'explore') return;
      if (controls) controls.enabled = false;
      setDrag({
        id: obj.id,
        kind,
        dx: e.point.x - obj.x,
        dz: e.point.z - obj.z,
        x: obj.x,
        z: obj.z,
        startX: obj.x,
        startZ: obj.z,
      });
    };

  const endDrag = () => {
    if (!drag) return;
    if (controls) controls.enabled = true;
    const moved = Math.hypot(drag.x - drag.startX, drag.z - drag.startZ) > 0.05;
    if (moved) {
      const patch = { x: Math.round(drag.x * 10) / 10, z: Math.round(drag.z * 10) / 10 };
      const r =
        drag.kind === 'tree'
          ? dispatch({ type: 'update_tree', id: drag.id, patch })
          : dispatch({ type: 'update_canopy', id: drag.id, patch });
      if (!r.ok) setNotice(r.reason);
    }
    setDrag(null);
  };

  useEffect(() => {
    if (!drag) return;
    window.addEventListener('pointerup', endDrag);
    return () => window.removeEventListener('pointerup', endDrag);
  });

  const withDrag = <T extends { id: string; x: number; z: number }>(o: T): T =>
    drag && drag.id === o.id ? { ...o, x: drag.x, z: drag.z } : o;

  const ghostsFrom = (other: Design | null | undefined): { trees: Tree[]; canopies: Canopy[] } => {
    if (!other) return { trees: [], canopies: [] };
    const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
    return {
      trees: other.trees.filter(
        (t) =>
          !same(
            t,
            design.trees.find((x) => x.id === t.id),
          ),
      ),
      canopies: other.canopies.filter(
        (c) =>
          !same(
            c,
            design.canopies.find((x) => x.id === c.id),
          ),
      ),
    };
  };
  const previewGhosts = ghostsFrom(preview?.design);
  const baselineGhosts = mode === 'compare' ? ghostsFrom(comparison) : { trees: [], canopies: [] };

  return (
    <>
      <Sun />
      <CameraController />
      {mode === 'experience' && <FirstPersonRig />}
      <Ground
        onClickGround={(x, z) => {
          if (mode === 'experience') return;
          setInspectedCell({ x, z });
          setProbe(x, z);
          log('probe_read', { x: Math.round(x * 10) / 10, z: Math.round(z * 10) / 10, via: 'click' });
          if (!drag) select(null);
        }}
        onDragMove={(x, z) => {
          if (!drag) return;
          setDrag({
            ...drag,
            x: Math.max(-39, Math.min(39, x - drag.dx)),
            z: Math.max(-39, Math.min(39, z - drag.dz)),
          });
        }}
        onDragEnd={endDrag}
      />
      <GroundOverlay />
      <Zones />
      <Buildings onSelect={(id) => select(id)} />
      {design.trees.map((t) => (
        <TreeMesh key={t.id} t={withDrag(t)} selected={selectedId === t.id} onDown={startDrag('tree', t)} />
      ))}
      {design.canopies.map((c) => (
        <CanopyMesh
          key={c.id}
          c={withDrag(c)}
          selected={selectedId === c.id}
          onDown={startDrag('canopy', c)}
        />
      ))}
      {previewGhosts.trees.map((t) => (
        <TreeMesh key={`pg-${t.id}`} t={t} ghost="preview" />
      ))}
      {previewGhosts.canopies.map((c) => (
        <CanopyMesh key={`pg-${c.id}`} c={c} ghost="preview" />
      ))}
      {baselineGhosts.trees.map((t) => (
        <TreeMesh key={`bg-${t.id}`} t={t} ghost="baseline" />
      ))}
      {baselineGhosts.canopies.map((c) => (
        <CanopyMesh key={`bg-${c.id}`} c={c} ghost="baseline" />
      ))}
      <ProbeMarker />
      {mode === 'experience' && prefs.particles && !prefs.reducedMotion && <WindParticles />}
    </>
  );
}

export default function SceneCanvas() {
  const lowQuality = useStore((s) => s.prefs.lowQuality);
  return (
    <Canvas
      shadows={!lowQuality}
      dpr={lowQuality ? 1 : [1, 1.75]}
      camera={{ position: [52, 62, 78], fov: 45, near: 0.1, far: 600 }}
      gl={{ antialias: !lowQuality, preserveDrawingBuffer: true }}
      onCreated={({ gl }) => registerRenderer(gl)}
      aria-hidden="true"
      style={{ background: '#0d1520' }}
    >
      <fog attach="fog" args={['#0d1520', 120, 320]} />
      <SceneContent />
    </Canvas>
  );
}
