import { useEffect, useRef } from 'react';
import { useStore } from '../../lib/state/store';

export default function PreferencesDialog({ onClose }: { onClose: () => void }) {
  const prefs = useStore((s) => s.prefs);
  const setPrefs = useStore((s) => s.setPrefs);
  const ref = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    ref.current?.focus();
    const on = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', on);
    return () => window.removeEventListener('keydown', on);
  }, [onClose]);
  const row = (key: keyof typeof prefs, label: string, hint: string) => (
    <label className="inline" style={{ alignItems: 'flex-start', margin: '10px 0' }}>
      <input type="checkbox" checked={prefs[key]} onChange={(e) => setPrefs({ [key]: e.target.checked })} />
      <span>
        {label}
        <br />
        <span className="field-hint">{hint}</span>
      </span>
    </label>
  );
  return (
    <div className="dialog-backdrop" role="dialog" aria-modal="true" aria-labelledby="prefs-title">
      <div className="dialog">
        <h2 id="prefs-title">Accessibility and display</h2>
        {row(
          'patternOverlay',
          'Patterned overlay',
          'Adds dots and hatching to value bands so nothing depends on colour alone.',
        )}
        {row('reducedMotion', 'Reduce motion', 'Disables wind particles and animated transitions.')}
        {row(
          'motionSensitive',
          'Motion-sensitive navigation',
          'Slower walking, snap turns (Q/E) instead of smooth turning in Experience mode.',
        )}
        {row(
          'lowQuality',
          'Low-quality 3D',
          'No shadows, fewer particles, lower resolution. Use on limited graphics hardware.',
        )}
        {row(
          'particles',
          'Wind particles in Experience mode',
          'A representational cue of the wind heuristic, not measured wind.',
        )}
        <button ref={ref} className="btn primary" onClick={onClose}>
          Done
        </button>
      </div>
    </div>
  );
}
