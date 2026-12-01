import { useEffect, useState } from 'react';
import { ONBOARDING_KEY, readJson, writeJson } from '../../lib/state/persistence';

const STEPS = [
  {
    title: 'A fictional plaza, illustrative numbers',
    body: 'North Campus Commons is invented. Every colour and number is a comparative proxy from a simplified, deterministic model: useful for comparing your own design moves, never an engineering prediction.',
  },
  {
    title: 'Edit, then see the consequence',
    body: 'Add a tree or canopy from the left panel, drag objects in the 3D view, or change a paving material. The analysis recalculates in the background. Ctrl+Z undoes any step.',
  },
  {
    title: 'Ask why, here',
    body: 'Click a spot on the ground to open "Why here?" in the Evidence tab: the actual terms of the model at that point, what changed it, and a small "What if?" you can preview without applying.',
  },
  {
    title: 'You decide what the AI may do',
    body: 'The AI Role tab sets the AI initiative. By default it asks one question after each recalculated edit and never proposes geometry unless you switch to "Suggest on request". Every suggestion is a preview you accept, edit or reject.',
  },
];

export default function Onboarding() {
  const [step, setStep] = useState<number | null>(() => (readJson<boolean>(ONBOARDING_KEY) ? null : 0));
  useEffect(() => {
    if (step === null) return;
    const on = (e: KeyboardEvent) => e.key === 'Escape' && close();
    window.addEventListener('keydown', on);
    return () => window.removeEventListener('keydown', on);
  });
  const close = () => {
    writeJson(ONBOARDING_KEY, true);
    setStep(null);
  };
  if (step === null) return null;
  const s = STEPS[step]!;
  return (
    <div className="dialog-backdrop" role="dialog" aria-modal="true" aria-labelledby="tour-title">
      <div className="dialog">
        <p className="unit">
          Step {step + 1} of {STEPS.length}
        </p>
        <h2 id="tour-title">{s.title}</h2>
        <p>{s.body}</p>
        <div className="inline">
          <button className="btn" onClick={close}>
            Skip tour
          </button>
          <span style={{ flex: 1 }} />
          {step > 0 && (
            <button className="btn" onClick={() => setStep(step - 1)}>
              Back
            </button>
          )}
          <button
            className="btn primary"
            autoFocus
            onClick={() => (step === STEPS.length - 1 ? close() : setStep(step + 1))}
          >
            {step === STEPS.length - 1 ? 'Start' : 'Next'}
          </button>
        </div>
      </div>
    </div>
  );
}
