import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { designFromScenario, parseScenario } from '../src/lib/scenarios';
import type { Design, Scenario } from '../src/lib/schemas';

export function loadTestScenario(): Scenario {
  const raw = JSON.parse(
    readFileSync(resolve(__dirname, '../public/scenarios/north-campus-commons.json'), 'utf8'),
  );
  return parseScenario(raw);
}

export function baseline(): { scenario: Scenario; design: Design } {
  const scenario = loadTestScenario();
  return { scenario, design: designFromScenario(scenario) };
}
