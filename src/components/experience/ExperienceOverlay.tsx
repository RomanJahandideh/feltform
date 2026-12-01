import { useEffect, useRef, useState } from 'react';
import { useStore } from '../../lib/state/store';
import { LayerInfo, type LayerId } from '../../lib/schemas';
import { sampleLayer } from '../../lib/simulation/engine';
import { confidenceFromUncertainty } from '../../lib/simulation/config';
import { layerTerm } from '../../lib/terms';
import { enterXR, xrSupported } from '../scene/xr';

/**
 * Wind audio: filtered noise whose loudness follows the local wind-exposure HEURISTIC.
 * A representational cue, not a sound recording or a measurement. Off by default.
 */
function useWindAudio(enabled: boolean, level: number) {
  const ctxRef = useRef<AudioContext | null>(null);
  const gainRef = useRef<GainNode | null>(null);
  useEffect(() => {
    if (!enabled) return;
    const AC =
      window.AudioContext ??
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AC) return;
    const ctx = new AC();
    const len = ctx.sampleRate * 2;
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    let last = 0;
    let seed = 7;
    for (let i = 0; i < len; i++) {
      seed = (seed * 16807) % 2147483647;
      const white = (seed / 2147483647) * 2 - 1;
      last = (last + 0.02 * white) / 1.02; // brown-ish noise
      data[i] = last * 3.5;
    }
    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.loop = true;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 700;
    const gain = ctx.createGain();
    gain.gain.value = 0;
    src.connect(filter).connect(gain).connect(ctx.destination);
    src.start();
    ctxRef.current = ctx;
    gainRef.current = gain;
    return () => {
      void ctx.close();
      ctxRef.current = null;
      gainRef.current = null;
    };
  }, [enabled]);
  useEffect(() => {
    const g = gainRef.current;
    const c = ctxRef.current;
    if (g && c) g.gain.setTargetAtTime(Math.min(0.5, level * 0.5), c.currentTime, 0.3);
  }, [level]);
}

export default function ExperienceOverlay() {
  const probe = useStore((s) => s.probe);
  const current = useStore((s) => s.current);
  const layer = useStore((s) => s.layer);
  const hour = useStore((s) => s.hour);
  const prefs = useStore((s) => s.prefs);
  const setPrefs = useStore((s) => s.setPrefs);
  const setMode = useStore((s) => s.setMode);
  const log = useStore((s) => s.log);
  const lang = useStore((s) => s.lang);
  const [xr, setXr] = useState(false);
  const [xrActive, setXrActive] = useState(false);
  useEffect(() => {
    void xrSupported().then(setXr);
  }, []);
  const shown: LayerId = layer === 'none' ? 'heatStress' : layer;
  const v = current ? sampleLayer(current, shown, probe.x, probe.z) : null;
  const u = current ? sampleLayer(current, 'uncertainty', probe.x, probe.z) : null;
  const wind = current ? (sampleLayer(current, 'wind', probe.x, probe.z) ?? 0) : 0;
  useWindAudio(prefs.audio, wind);
  const hh = Math.floor(hour);
  const mm = Math.round((hour - hh) * 60);

  return (
    <>
      <div className="overlay tr" role="region" aria-label="Probe at your position">
        <strong>Probe</strong> at ({probe.x.toFixed(1)}, {probe.z.toFixed(1)}) m · eye height 1.65 m
        <div>
          {layerTerm(shown, lang)}: <span className="val">{v === null ? 'n/a' : v.toFixed(2)}</span>{' '}
          <span className="unit">{LayerInfo[shown].unit}</span>
        </div>
        <div>
          Confidence:{' '}
          <span className={u !== null && u >= 0.5 ? 'uncert' : ''}>
            {u === null ? 'n/a' : confidenceFromUncertainty(u)}
          </span>{' '}
          · time {String(hh).padStart(2, '0')}:{String(mm).padStart(2, '0')}
        </div>
        <button
          className="btn small"
          style={{ marginTop: 4 }}
          onClick={() =>
            log('probe_read', {
              x: Math.round(probe.x * 10) / 10,
              z: Math.round(probe.z * 10) / 10,
              layer: shown,
              value: v === null ? null : Math.round(v * 1000) / 1000,
              via: 'experience',
            })
          }
        >
          Record probe reading
        </button>
        <div className="field-hint" style={{ maxWidth: 260 }}>
          Colours, particles and sound are representational cues of proxy values, not physical sensations.
        </div>
      </div>
      <div className="overlay tl" role="region" aria-label="Experience controls" style={{ maxWidth: 300 }}>
        <button className="btn primary" onClick={() => setMode('explore')} autoFocus>
          Exit walkthrough
        </button>
        <p className="field-hint">
          {prefs.motionSensitive
            ? 'W/S move · Q/E snap-turn 30° · drag to look slowly'
            : 'W/A/S/D or arrows move/turn · drag to look'}
        </p>
        <label className="inline">
          <input
            type="checkbox"
            checked={prefs.motionSensitive}
            onChange={(e) => setPrefs({ motionSensitive: e.target.checked })}
          />{' '}
          Motion-sensitive
        </label>
        <label className="inline">
          <input
            type="checkbox"
            checked={prefs.particles && !prefs.reducedMotion}
            disabled={prefs.reducedMotion}
            onChange={(e) => setPrefs({ particles: e.target.checked })}
          />{' '}
          Wind particles
        </label>
        <label className="inline">
          <input
            type="checkbox"
            checked={prefs.audio}
            onChange={(e) => setPrefs({ audio: e.target.checked })}
          />{' '}
          Wind sound (mute when off)
        </label>
        {xr && (
          <button
            className="btn"
            disabled={xrActive}
            onClick={() => {
              setXrActive(true);
              enterXR(probe, () => setXrActive(false)).catch(() => setXrActive(false));
            }}
          >
            Enter VR (experimental)
          </button>
        )}
      </div>
    </>
  );
}
