import { useEffect, useMemo, useState } from 'react';
import type { DesignAction, Scenario } from '../../lib/schemas';
import { designFromScenario, rectCenter } from '../../lib/scenarios';
import { applyAction } from '../../lib/state/actions';
import { runSimulation } from '../../lib/simulation/engine';
import { conflictZones, exampleStakeholders, lensMatrix } from '../../lib/stakeholders';
import { metricEvidenceId } from '../../lib/evidence/ledger';
import { NOTICE, NOTICE_PUBLIC, type Lang } from '../../lib/terms';
import PlanView from '../comparison/PlanView';
import { sunPosition, sunwardOffset } from '../../lib/simulation/sun';

export const KIOSK_TIMEOUT_MS = 90_000;

const CHOICES: Array<{
  id: string;
  public: string;
  research: string;
  action: (s: Scenario) => DesignAction;
}> = [
  {
    id: 'canopy',
    public: 'Put up a shade sail over the seats',
    research: 'Add a fabric canopy over the seating zone',
    action: (s) => {
      const c = rectCenter(s.zones.find((z) => z.kind === 'seating')!.rect);
      const p = s.presets.find((x) => x.id === 'summer-afternoon') ?? s.presets[0]!;
      const off = sunwardOffset(sunPosition(s.latitudeDeg, p.dayOfYear, p.hour), 3.4, 6);
      return {
        type: 'add_canopy',
        canopy: {
          id: 'exhibit-canopy',
          label: 'Shade sail',
          x: Math.round((c.x + off.dx) * 10) / 10,
          z: Math.round((c.z + off.dz) * 10) / 10,
          width: 8,
          depth: 6,
          rotationDeg: 0,
          height: 3.5,
          transmittance: 0.15,
        },
      };
    },
  },
  {
    id: 'paving',
    public: 'Use lighter, softer paving under the seats',
    research: 'Change the seating terrace to light permeable paving',
    action: () => ({ type: 'set_material', surfaceId: 'seating-terrace', material: 'light_permeable' }),
  },
  {
    id: 'tree',
    public: 'Plant a big tree next to the seats',
    research: 'Add a large-canopy tree south-west of the seating zone',
    action: (s) => {
      const c = rectCenter(s.zones.find((z) => z.kind === 'seating')!.rect);
      return {
        type: 'add_tree',
        tree: {
          id: 'exhibit-tree',
          label: 'New tree',
          x: c.x - 5,
          z: c.z + 4,
          canopyDiameter: 9,
          density: 0.8,
          existing: false,
        },
      };
    },
  },
];

/**
 * Public / exhibition mode. No external AI, no logging, no storage: state lives in this component
 * only and resets after inactivity.
 */
export default function ExhibitPage({ scenario }: { scenario: Scenario }) {
  const presetId = 'summer-afternoon';
  const preset = scenario.presets.find((p) => p.id === presetId) ?? scenario.presets[0]!;
  const base = useMemo(() => designFromScenario(scenario), [scenario]);
  const before = useMemo(
    () => runSimulation({ scenario, design: base, presetId: preset.id, hour: preset.hour }),
    [scenario, base, preset],
  );
  const [step, setStep] = useState(1);
  const [choice, setChoice] = useState<string | null>(null);
  const [decision, setDecision] = useState<'keep' | 'undo' | null>(null);
  const [lang, setLang] = useState<Lang>('public');
  const [lastActive, setLastActive] = useState(Date.now());

  const design = useMemo(() => {
    const c = CHOICES.find((x) => x.id === choice);
    return c ? applyAction(base, c.action(scenario), 'exhibit') : base;
  }, [choice, base, scenario]);
  const after = useMemo(
    () => (choice ? runSimulation({ scenario, design, presetId: preset.id, hour: preset.hour }) : before),
    [choice, scenario, design, preset, before],
  );

  const reset = () => {
    setStep(1);
    setChoice(null);
    setDecision(null);
  };
  useEffect(() => {
    const bump = () => setLastActive(Date.now());
    window.addEventListener('pointerdown', bump);
    window.addEventListener('keydown', bump);
    const t = setInterval(() => {
      if (Date.now() - lastActive > KIOSK_TIMEOUT_MS) {
        reset();
        setLastActive(Date.now());
      }
    }, 2000);
    return () => {
      window.removeEventListener('pointerdown', bump);
      window.removeEventListener('keydown', bump);
      clearInterval(t);
    };
  }, [lastActive]);

  const m = (r: typeof before, id: string) => r.metrics.find((x) => x.id === id)!.value;
  const shadeB = m(before, 'shade_cover.seating');
  const shadeA = m(after, 'shade_cover.seating');
  const hotB = m(before, 'heat_stress.seating');
  const hotA = m(after, 'heat_stress.seating');
  const P = lang === 'public';

  const tradeoff = useMemo(() => {
    if (!choice) return null;
    const metrics = after.metrics.map((x) => {
      const b = before.metrics.find((y) => y.id === x.id)!.value;
      return {
        ...x,
        baseline: b,
        current: x.value,
        delta: x.value - b,
        baselineEvidenceId: metricEvidenceId(before.inputHash, x.id),
        currentEvidenceId: metricEvidenceId(after.inputHash, x.id),
      };
    });
    const roles = exampleStakeholders();
    const cells = lensMatrix(roles, {
      metrics,
      zones: scenario.zones.map((z) => ({ id: z.id, label: z.label, rect: z.rect })),
    });
    const c = conflictZones(cells)[0];
    const name = (id: string) => roles.find((r) => r.stakeholderId === id)!.label.toLowerCase();
    const zone = (id: string) => scenario.zones.find((z) => z.id === id)!.label.toLowerCase();
    if (c)
      return `In the ${zone(c.zoneId)}, this helps the ${name(c.gainers[0]!)} but works against what the example ${name(c.burdened[0]!)} asked for.`;
    const burdened = cells.find((x) => x.direction === 'burden');
    if (burdened)
      return `This works against what the example ${name(burdened.stakeholderId)} asked for in the ${zone(burdened.zoneId)}.`;
    return 'With these example priorities, nobody loses out on the measures we track, but we only track a few things.';
  }, [choice, after, before, scenario]);

  return (
    <div className="study-page" style={{ maxWidth: 1100 }} onPointerDown={() => setLastActive(Date.now())}>
      <div className="inline" style={{ justifyContent: 'space-between' }}>
        <h1 style={{ margin: 0 }}>{P ? 'How might this plaza feel?' : 'FeltForm exhibition mode'}</h1>
        <div className="segmented" role="group" aria-label="Terminology">
          <button className="tab" aria-pressed={P} onClick={() => setLang('public')}>
            Public language
          </button>
          <button className="tab" aria-pressed={!P} onClick={() => setLang('research')}>
            Research language
          </button>
        </div>
      </div>
      <p className="template-banner">
        {P ? NOTICE_PUBLIC : NOTICE}{' '}
        {P
          ? 'Nothing you do here is saved or sent anywhere.'
          : 'No logging, no storage, no external AI in this mode.'}
      </p>
      <p className="unit">Step {step} of 3 · resets after 90 seconds without a touch</p>
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 380px', gap: 20 }}>
        <div style={{ height: 520 }}>
          <PlanView
            scenario={scenario}
            design={design}
            result={after}
            baseDesign={base}
            baseResult={before}
            layer="heatStress"
            view={choice ? 'swipe' : 'single'}
            pattern
            ariaLabel={
              P
                ? 'Map of the plaza. Brighter colours mean it may feel hotter.'
                : 'Plan, human heat-stress proxy'
            }
          />
        </div>
        <div>
          {step === 1 && (
            <>
              <h2>{P ? '1. A hot afternoon' : '1. Summer afternoon baseline'}</h2>
              <p>
                {P
                  ? `It is a summer afternoon in an invented campus plaza. The seats have ${shadeB.toFixed(0)}% shade. On our rough 0 to 1 scale they score ${hotB.toFixed(2)} for how hot they may feel.`
                  : `Seating zone: shade coverage ${shadeB.toFixed(0)}% (grid proportion); human heat-stress proxy ${hotB.toFixed(2)} (normalized 0-1).`}
              </p>
              <button className="btn primary" onClick={() => setStep(2)}>
                {P ? 'Try a change' : 'Next'}
              </button>
            </>
          )}
          {step === 2 && (
            <>
              <h2>{P ? '2. Make one change' : '2. One constrained intervention'}</h2>
              {CHOICES.map((c) => (
                <button
                  key={c.id}
                  className="btn"
                  style={{ display: 'block', width: '100%', margin: '6px 0', textAlign: 'left' }}
                  aria-pressed={choice === c.id}
                  onClick={() => setChoice(c.id)}
                >
                  {P ? c.public : c.research}
                </button>
              ))}
              {choice && (
                <>
                  <p>
                    {P
                      ? `Shade on the seats: ${shadeB.toFixed(0)}% → ${shadeA.toFixed(0)}%. How hot it may feel: ${hotB.toFixed(2)} → ${hotA.toFixed(2)}.`
                      : `Shade coverage ${shadeB.toFixed(0)}% → ${shadeA.toFixed(0)}%; heat-stress proxy ${hotB.toFixed(2)} → ${hotA.toFixed(2)}.`}
                  </p>
                  <p className="field-hint">
                    {P
                      ? 'Drag the slider under the map to compare before (left) and after (right).'
                      : 'Swipe: comparison left, current right.'}
                  </p>
                  <button className="btn primary" onClick={() => setStep(3)}>
                    {P ? 'Think about it' : 'Next'}
                  </button>
                </>
              )}
            </>
          )}
          {step === 3 && choice && (
            <>
              <h2>{P ? '3. Think about it' : '3. Reflection and trade-off'}</h2>
              <p className="critic-question">
                {P
                  ? 'If the seats get cooler, what else might change for the people and trees around them?'
                  : 'Which consequence beyond the seating zone matters most for this decision?'}
              </p>
              <p>
                <strong>{P ? 'One trade-off:' : 'Stakeholder lens (example roles):'}</strong> {tradeoff}
              </p>
              <p className="field-hint">
                {P
                  ? 'These people are examples, not real groups. We do not judge what is fair.'
                  : 'Example declared priorities; exposes trade-offs, does not calculate fairness.'}
              </p>
              {!decision ? (
                <div className="inline">
                  <button className="btn primary" onClick={() => setDecision('keep')}>
                    {P ? 'Keep my change' : 'Accept'}
                  </button>
                  <button className="btn" onClick={() => setDecision('undo')}>
                    {P ? 'Undo it' : 'Reject'}
                  </button>
                </div>
              ) : (
                <div className="card" role="status" data-testid="exhibit-receipt">
                  <h3>{P ? 'Your decision' : 'Decision receipt'}</h3>
                  <p>
                    {decision === 'keep'
                      ? P
                        ? 'You kept: '
                        : 'Accepted: '
                      : P
                        ? 'You undid: '
                        : 'Rejected: '}
                    {P
                      ? CHOICES.find((c) => c.id === choice)!.public
                      : CHOICES.find((c) => c.id === choice)!.research}
                    .
                  </p>
                  <p className="field-hint">
                    {P
                      ? 'This receipt is not saved anywhere. Thank you!'
                      : 'Anonymous; not stored or transmitted.'}
                  </p>
                  <button className="btn primary" onClick={reset}>
                    {P ? 'Start again' : 'Reset'}
                  </button>
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
