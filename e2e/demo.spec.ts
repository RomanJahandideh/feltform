import { expect, test, type Page } from '@playwright/test';

async function open(page: Page) {
  await page.goto('./');
  await page.getByRole('button', { name: 'Skip tour' }).click();
  await expect(page.getByText(/Up to date/)).toBeVisible({ timeout: 30_000 });
}

test('the revised 90-second professor-facing demonstration', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await open(page);

  // The required notice is always visible.
  await expect(
    page.getByText(
      'Illustrative research prototype — environmental values are comparative proxies, not engineering predictions.',
    ),
  ).toBeVisible();

  // 1. Two protected intentions.
  for (const text of [
    'Keep the seating zone usable on summer afternoons',
    'Do not worsen conditions for the existing west-edge trees',
  ]) {
    await page.getByTestId('brief-text').fill(text);
    await page.getByTestId('brief-add').click();
    await expect(page.getByText(text)).toBeVisible();
  }

  // 2. Inspect the seating zone at eye level.
  await page.getByRole('tab', { name: 'Experience' }).click();
  await expect(page.getByRole('region', { name: 'Probe at your position' })).toContainText(
    'eye height 1.65 m',
  );
  await page.getByRole('button', { name: 'Record probe reading' }).click();
  await page.getByRole('button', { name: 'Exit walkthrough' }).click();

  // 3. "Why here?" from actual proxy factors.
  await page
    .getByRole('list', { name: 'Design objects' })
    .getByRole('button', { name: /Seating terrace paving/ })
    .click();
  const inspector = page.getByTestId('causal-inspector');
  await expect(inspector).toContainText('Why here?');
  await expect(inspector).toContainText('Direct solar exposure');
  await expect(inspector).toContainText('How certain?');

  // 4. Predict before recalculating, then modify.
  await page.getByTestId('predict-mode').check();
  await page.getByRole('button', { name: '+ Shade canopy' }).click();
  await page.getByTestId('save-prediction').click();
  await expect(page.getByText(/model result:/)).toBeVisible();
  await page.getByTestId('predict-mode').uncheck();

  // 5. Differences across time slices.
  await page.getByTestId('run-timeslices').click();
  await expect(page.getByTestId('timeslice-table')).toContainText('Summer Morning');
  await expect(page.getByText(/Do not choose a design only by its best-performing time slice/)).toBeVisible();

  // 6. Stakeholder lens.
  await page.getByRole('tab', { name: 'People' }).click();
  await expect(
    page.getByText('This view exposes trade-offs; it does not calculate fairness.', { exact: false }),
  ).toBeVisible();
  await expect(page.getByTestId('tradeoff-matrix')).toBeVisible();

  // 7. Question-first AI with evidence IDs.
  await page.getByRole('tab', { name: 'AI Role' }).click();
  await page.getByTestId('critic-mode-question').click();
  await expect(page.getByTestId('critic-question')).toBeVisible();
  await expect(
    page
      .getByTestId('critic-card')
      .getByRole('button', { name: /Evidence record E:/ })
      .first(),
  ).toBeVisible();
  await page.getByTestId('critic-answer').fill('Seating comfort first, without hurting the west-edge trees.');
  await page.getByRole('button', { name: 'Answer', exact: true }).click();

  // 8. Request suggestions, preview, edit, accept.
  await page.getByTestId('request-suggestions').click();
  await page.getByTestId('critic-mode-suggest').click();
  const preview = page.locator('[data-testid^="preview-sg-"]').first();
  await preview.click();
  await expect(page.getByTestId('preview-bar')).toContainText('Nothing is applied until you decide');
  await page.getByTestId('edit-preview').click();
  await page.getByTestId('apply-edited').click();
  await expect(page.getByTestId('preview-bar')).toHaveCount(0);

  // 9. Decision trail separates human and AI contributions.
  await page.getByRole('tab', { name: 'History' }).click();
  const trail = page.getByTestId('decision-trail');
  await expect(trail).toContainText('revised');
  await expect(trail).toContainText('Local Critic');
  await trail.getByRole('button').first().click();
  await expect(page.getByTestId('provenance-view')).toContainText('What consequence followed?');

  // 10. Export and open in replay.
  await page.getByRole('button', { name: 'File ▾' }).click();
  const dl = page.waitForEvent('download');
  await page.getByRole('menuitem', { name: 'Export session (JSON)' }).click();
  expect((await dl).suggestedFilename()).toMatch(/^feltform-session-.*\.json$/);
  await page.getByTestId('open-replay').click();
  await expect(page.getByRole('heading', { name: /session replay/ })).toBeVisible();
  await expect(page.getByTestId('integrity-ok')).toBeVisible();
  await page.getByTestId('replay-forward').click();
  await expect(page.getByTestId('replay-state')).toContainText('question-first');

  expect(errors).toEqual([]);
});

test('works with no API key: the external provider is marked unavailable', async ({ page }) => {
  await open(page);
  await page.getByRole('tab', { name: 'AI Role' }).click();
  const ext = page.locator('option[value="external"]');
  await expect(ext).toHaveAttribute('disabled', '');
  await expect(ext).toHaveText(/not configured here/);
  // The local critic still answers.
  await page.getByTestId('critic-mode-compare').click();
  await expect(page.getByTestId('critic-card')).toContainText('Local Critic');
});

test('keyboard: undo/redo shortcuts and tab navigation', async ({ page }) => {
  await open(page);
  await page.getByRole('button', { name: '+ Medium canopy tree' }).click();
  await expect(page.getByRole('list', { name: 'Design objects' })).toContainText('New tree (medium canopy)');
  await page.locator('body').click({ position: { x: 5, y: 5 } });
  await page.keyboard.press('Control+z');
  await expect(page.getByRole('list', { name: 'Design objects' })).not.toContainText(
    'New tree (medium canopy)',
  );
  await page.keyboard.press('Control+y');
  await expect(page.getByRole('list', { name: 'Design objects' })).toContainText('New tree (medium canopy)');
  await page.getByRole('tab', { name: 'Evidence' }).focus();
  await page.keyboard.press('ArrowRight');
  await expect(page.getByRole('tab', { name: 'AI Role' })).toHaveAttribute('aria-selected', 'true');
});
