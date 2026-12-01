import { describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen } from '@testing-library/react';
import CriticCard from '../src/components/critic/CriticCard';
import ExhibitPage, { KIOSK_TIMEOUT_MS } from '../src/components/exhibit/ExhibitPage';
import type { CriticResponse } from '../src/lib/schemas';
import { loadTestScenario } from './helpers';

const response: CriticResponse = {
  observedEvidence: [
    {
      metricId: 'shade_cover.seating',
      label: 'Shade coverage, seating zone',
      before: 0,
      after: 51,
      delta: 51,
      unit: '%',
      confidence: 'high',
      evidenceIds: ['E:aaaa:shade_cover.seating', 'E:bbbb:shade_cover.seating'],
    },
  ],
  interpretation: 'Gains in seating shade.',
  question: 'Which matters more for this iteration?',
  suggestions: [
    {
      id: 's1',
      label: 'Preview a canopy',
      rationale: 'Because the seats are unshaded.',
      action: { type: 'set_material', surfaceId: 'seating-terrace', material: 'light_permeable' },
      expectedDirection: [{ metricId: 'surface_temp.seating', direction: 'decrease' }],
      requiresSimulation: true,
    },
  ],
  uncertainty: 'The wind layer is heuristic and cannot determine pedestrian wind safety.',
  unsupportedClaims: ['The proxy model cannot establish safety.'],
};

describe('CriticCard', () => {
  it('keeps evidence, interpretation, question, suggestions and uncertainty visibly separate', () => {
    render(
      <CriticCard
        response={response}
        actor="Local Critic"
        reason="You pressed compare."
        renderEvidenceId={(id) => <code>{id}</code>}
      />,
    );
    expect(screen.getByText('Observed evidence')).toBeInTheDocument();
    expect(screen.getByText('Interpretation (not an observation)')).toBeInTheDocument();
    expect(screen.getByTestId('critic-question')).toHaveTextContent('Which matters more for this iteration?');
    expect(screen.getByText('Uncertainty')).toBeInTheDocument();
    expect(screen.getByText('Not supported by this model')).toBeInTheDocument();
    expect(screen.getByText('E:aaaa:shade_cover.seating')).toBeInTheDocument();
    expect(screen.getByText(/Why did the AI speak now/)).toBeInTheDocument();
  });

  it('suggestions only offer a preview; the card itself never applies anything', () => {
    const onPreview = vi.fn();
    render(<CriticCard response={response} actor="Local Critic" onPreview={onPreview} />);
    expect(screen.queryByRole('button', { name: /accept/i })).toBeNull();
    fireEvent.click(screen.getByTestId('preview-s1'));
    expect(onPreview).toHaveBeenCalledWith(response.suggestions[0]);
  });
});

describe('Exhibition mode', () => {
  it('runs the three steps without storing or sending anything, and resets after inactivity', () => {
    vi.useFakeTimers();
    const fetchSpy = vi.spyOn(globalThis, 'fetch');
    const setItem = vi.spyOn(Storage.prototype, 'setItem');
    render(<ExhibitPage scenario={loadTestScenario()} />);
    fireEvent.click(screen.getByRole('button', { name: 'Try a change' }));
    fireEvent.click(screen.getByRole('button', { name: /shade sail/i }));
    expect(screen.getByText(/Shade on the seats: 0% →/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Think about it' }));
    fireEvent.click(screen.getByRole('button', { name: 'Keep my change' }));
    expect(screen.getByTestId('exhibit-receipt')).toBeInTheDocument();
    expect(fetchSpy).not.toHaveBeenCalled();
    expect(setItem).not.toHaveBeenCalled();
    act(() => {
      vi.advanceTimersByTime(KIOSK_TIMEOUT_MS + 5000);
    });
    expect(screen.getByText(/Step 1 of 3/)).toBeInTheDocument();
    vi.useRealTimers();
  });
});
