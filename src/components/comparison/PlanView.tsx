import { useEffect, useRef, useState } from 'react';
import type { Design, LayerId, ReferenceDataset, Scenario, SimResult } from '../../lib/schemas';
import { drawResult, rampColor } from '../../lib/simulation/colors';
import { resolveBuildings } from '../../lib/scenarios';

export interface PlanViewProps {
  scenario: Scenario;
  design: Design;
  result: SimResult | null;
  /** Comparison side for swipe / difference. */
  baseDesign?: Design | null;
  baseResult?: SimResult | null;
  layer: LayerId | 'none';
  view: 'single' | 'swipe' | 'diff';
  diffView?: 'gain' | 'burden' | 'uncertainty';
  pattern: boolean;
  reference?: { dataset: ReferenceDataset; layerId: string } | null;
  marker?: { x: number; z: number } | null;
  pins?: Array<{ x: number; z: number; label: string }>;
  onPick?: (x: number, z: number) => void;
  ariaLabel: string;
}

function drawObjects(
  ctx: CanvasRenderingContext2D,
  s: Scenario,
  d: Design,
  px: (v: number) => number,
  color: string,
  dashed: boolean,
) {
  ctx.save();
  ctx.strokeStyle = color;
  ctx.lineWidth = 1.5;
  if (dashed) ctx.setLineDash([4, 3]);
  for (const b of resolveBuildings(s, d)) {
    ctx.fillStyle = dashed ? 'transparent' : 'rgba(195,189,178,0.9)';
    const x = px(b.rect.minX);
    const y = px(b.rect.minZ);
    const w = px(b.rect.maxX) - x;
    const h = px(b.rect.maxZ) - y;
    if (!dashed) ctx.fillRect(x, y, w, h);
    ctx.strokeRect(x, y, w, h);
  }
  for (const t of d.trees) {
    ctx.beginPath();
    ctx.arc(px(t.x), px(t.z), Math.max(2, px(t.canopyDiameter / 2) - px(0)), 0, Math.PI * 2);
    ctx.stroke();
  }
  for (const c of d.canopies) {
    const th = (c.rotationDeg * Math.PI) / 180;
    const corners: Array<[number, number]> = [
      [-c.width / 2, -c.depth / 2],
      [c.width / 2, -c.depth / 2],
      [c.width / 2, c.depth / 2],
      [-c.width / 2, c.depth / 2],
    ];
    ctx.beginPath();
    corners.forEach(([u, v], i) => {
      const x = c.x + u * Math.cos(th) - v * Math.sin(th);
      const z = c.z + u * Math.sin(th) + v * Math.cos(th);
      if (i === 0) ctx.moveTo(px(x), px(z));
      else ctx.lineTo(px(x), px(z));
    });
    ctx.closePath();
    ctx.stroke();
  }
  ctx.restore();
}

export default function PlanView(p: PlanViewProps) {
  const wrap = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const [size, setSize] = useState(400);
  const [split, setSplit] = useState(0.5);

  useEffect(() => {
    const el = wrap.current;
    if (!el) return;
    const ro = new ResizeObserver(() =>
      setSize(
        Math.max(200, Math.floor(Math.min(el.clientWidth, el.clientHeight - (p.view === 'swipe' ? 36 : 0)))),
      ),
    );
    ro.observe(el);
    return () => ro.disconnect();
  }, [p.view]);

  useEffect(() => {
    const cv = canvas.current;
    if (!cv) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    cv.width = size * dpr;
    cv.height = size * dpr;
    const ctx = cv.getContext('2d');
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = '#1a2330';
    ctx.fillRect(0, 0, size, size);
    const b = p.scenario.bounds;
    const scale = size / (b.maxX - b.minX);
    const px = (v: number) => (v - b.minX) * scale;
    const n = p.scenario.gridResolution;
    const ppc = size / n;

    if (p.reference) {
      // Imported reference grid: own colour treatment and hatched frame so it is never mistaken for the proxy.
      const d = p.reference.dataset;
      const l = d.layers.find((x) => x.id === p.reference!.layerId);
      if (l) {
        const cw = size / d.grid.nx;
        const ch = size / d.grid.nz;
        const vals = l.values.filter((v): v is number => v !== null);
        const lo = Math.min(...vals);
        const hi = Math.max(...vals);
        l.values.forEach((v, k) => {
          const i = k % d.grid.nx;
          const j = Math.floor(k / d.grid.nx);
          if (v === null) {
            ctx.fillStyle = '#000';
          } else {
            const c = rampColor('cividis', hi > lo ? (v - lo) / (hi - lo) : 0.5);
            ctx.fillStyle = `rgb(${c[0] | 0},${c[1] | 0},${c[2] | 0})`;
          }
          ctx.fillRect(i * cw, j * ch, cw + 0.5, ch + 0.5);
        });
      }
      ctx.save();
      ctx.strokeStyle = '#f2b552';
      ctx.lineWidth = 6;
      ctx.setLineDash([10, 6]);
      ctx.strokeRect(3, 3, size - 6, size - 6);
      ctx.restore();
    } else if (p.result && p.layer !== 'none') {
      if (p.view === 'diff' && p.baseResult) {
        drawResult(
          ctx,
          p.result,
          { kind: 'diff', layer: p.layer, view: p.diffView ?? 'gain', base: p.baseResult },
          { ppc, pattern: p.pattern },
        );
      } else if (p.view === 'swipe' && p.baseResult) {
        const cut = split * size;
        drawResult(
          ctx,
          p.baseResult,
          { kind: 'layer', layer: p.layer },
          { ppc, pattern: p.pattern, clipX: [0, cut] },
        );
        drawResult(
          ctx,
          p.result,
          { kind: 'layer', layer: p.layer },
          { ppc, pattern: p.pattern, clipX: [cut, size] },
        );
      } else {
        drawResult(ctx, p.result, { kind: 'layer', layer: p.layer }, { ppc, pattern: p.pattern });
      }
    }
    if (p.view === 'swipe' && p.baseDesign) {
      ctx.save();
      ctx.beginPath();
      ctx.rect(0, 0, split * size, size);
      ctx.clip();
      drawObjects(ctx, p.scenario, p.baseDesign, px, '#f2b552', false);
      ctx.restore();
      ctx.save();
      ctx.beginPath();
      ctx.rect(split * size, 0, size, size);
      ctx.clip();
      drawObjects(ctx, p.scenario, p.design, px, '#efe9de', false);
      ctx.restore();
      ctx.fillStyle = '#ffd66b';
      ctx.fillRect(split * size - 1, 0, 2, size);
      ctx.font = '12px system-ui';
      ctx.fillStyle = '#efe9de';
      ctx.fillText('Comparison', 8, 18);
      ctx.fillText('Current', size - 60, 18);
    } else {
      drawObjects(ctx, p.scenario, p.design, px, '#efe9de', false);
      if (p.view === 'diff' && p.baseDesign) drawObjects(ctx, p.scenario, p.baseDesign, px, '#f2b552', true);
    }
    // Analysis zones as dashed outlines with labels.
    ctx.save();
    ctx.setLineDash([5, 4]);
    ctx.strokeStyle = 'rgba(239,233,222,0.8)';
    ctx.lineWidth = 1;
    ctx.font = '11px system-ui';
    for (const zn of p.scenario.zones) {
      if (zn.kind === 'plaza') continue;
      const x = px(zn.rect.minX);
      const y = px(zn.rect.minZ);
      ctx.strokeRect(x, y, px(zn.rect.maxX) - x, px(zn.rect.maxZ) - y);
      if (size >= 320) {
        // Long, narrow zones (paths) are labelled at their far end to avoid colliding with edge zones.
        const ly = zn.kind === 'path' ? px(zn.rect.maxZ) - 19 : y + 2;
        ctx.fillStyle = 'rgba(13,21,32,0.75)';
        const w = ctx.measureText(zn.label).width + 8;
        ctx.fillRect(x + 2, ly, w, 15);
        ctx.fillStyle = '#efe9de';
        ctx.fillText(zn.label, x + 6, ly + 11);
      }
    }
    ctx.restore();
    for (const pin of p.pins ?? []) {
      ctx.fillStyle = '#f07f69';
      ctx.beginPath();
      ctx.arc(px(pin.x), px(pin.z), 7, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#0d1520';
      ctx.font = 'bold 11px system-ui';
      ctx.fillText('!', px(pin.x) - 2, px(pin.z) + 4);
      ctx.fillStyle = '#efe9de';
      ctx.font = '11px system-ui';
      ctx.fillText(pin.label, px(pin.x) + 10, px(pin.z) + 4);
    }
    if (p.marker) {
      ctx.strokeStyle = '#ffd66b';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(px(p.marker.x), px(p.marker.z), 6, 0, Math.PI * 2);
      ctx.stroke();
    }
  }, [p, size, split]);

  return (
    <div
      ref={wrap}
      style={{
        width: '100%',
        height: '100%',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      <canvas
        ref={canvas}
        role="img"
        aria-label={p.ariaLabel}
        style={{ width: size, height: size, cursor: p.onPick ? 'crosshair' : 'default' }}
        onClick={(e) => {
          if (!p.onPick) return;
          const r = e.currentTarget.getBoundingClientRect();
          const b = p.scenario.bounds;
          const x = b.minX + ((e.clientX - r.left) / r.width) * (b.maxX - b.minX);
          const z = b.minZ + ((e.clientY - r.top) / r.height) * (b.maxZ - b.minZ);
          p.onPick(x, z);
        }}
      />
      {p.view === 'swipe' && (
        <label className="inline" style={{ width: size }}>
          <span className="unit">Comparison</span>
          <input
            type="range"
            min={0}
            max={1}
            step={0.01}
            value={split}
            onChange={(e) => setSplit(Number(e.target.value))}
            style={{ flex: 1 }}
            aria-label="Comparison slider: drag to reveal comparison (left) or current (right)"
          />
          <span className="unit">Current</span>
        </label>
      )}
    </div>
  );
}
