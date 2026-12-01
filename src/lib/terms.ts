import type { LayerId } from './schemas';

export type Lang = 'public' | 'research';

const LAYER_TERMS: Record<LayerId, { public: string; research: string }> = {
  shade: { public: 'Shade', research: 'Shade coverage (proxy)' },
  solar: { public: 'Direct sun', research: 'Direct solar-exposure proxy' },
  surfaceTemp: { public: 'How warm the ground gets (relative)', research: 'Surface-temperature proxy' },
  heatStress: { public: 'How hot it may feel (relative)', research: 'Human heat-stress proxy' },
  wind: { public: 'How exposed to wind (rough guess)', research: 'Wind-exposure heuristic' },
  treeRisk: { public: 'How hard it is for trees here', research: 'Tree heat-stress risk proxy' },
  uncertainty: { public: 'How unsure the model is', research: 'Uncertainty heuristic' },
};

export function layerTerm(layer: LayerId, lang: Lang): string {
  return LAYER_TERMS[layer][lang];
}

export const NOTICE =
  'Illustrative research prototype — environmental values are comparative proxies, not engineering predictions.';
export const NOTICE_PUBLIC =
  'A research demo: the colours compare designs roughly. They are not real temperatures or measurements.';
