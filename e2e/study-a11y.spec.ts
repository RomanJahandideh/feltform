import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';

async function startCondition(page: Page, c: 'A' | 'B' | 'C' | 'D') {
  await page.goto('./#/study');
  await page.evaluate(() => localStorage.removeItem('feltform:study:v1'));
  await page.reload();
  await page.getByTestId('participant-code').fill(`P-${c}`);
  await page.getByTestId('condition-override').selectOption(c);
  await page.getByTestId('start-study').click();
  await page.getByTestId('consent-check').check();
  await page.getByTestId('consent-continue').click();
  await page.getByTestId('begin-task').click();
  await expect(page.getByText(/Up to date/)).toBeVisible({ timeout: 30_000 });
}

test('condition A exposes neither the walkthrough nor any AI', async ({ page }) => {
  await startCondition(page, 'A');
  await expect(page.getByRole('tab', { name: 'Experience' })).toHaveCount(0);
  await expect(page.getByRole('tab', { name: 'AI Role' })).toHaveCount(0);
});

test('condition B adds the walkthrough but no AI', async ({ page }) => {
  await startCondition(page, 'B');
  await expect(page.getByRole('tab', { name: 'Experience' })).toBeVisible();
  await expect(page.getByRole('tab', { name: 'AI Role' })).toHaveCount(0);
});

test('condition C is model-led with a visible objective and no reflective dialogue', async ({ page }) => {
  await startCondition(page, 'C');
  await page.getByRole('tab', { name: 'AI Role' }).click();
  await expect(page.getByTestId('agency-dial').getByRole('radio')).toHaveCount(1);
  await expect(
    page.getByText('Experimental comparison condition (study baseline), not the preferred interface.'),
  ).toBeVisible();
  await page.getByTestId('generate-alternatives').click();
  await expect(page.getByText(/Recommended \(highest score under these weights\)/)).toBeVisible();
  await expect(page.getByText('Not considered by the score')).toBeVisible();
});

test('condition D starts question-first and can only switch to suggest-on-request', async ({ page }) => {
  await startCondition(page, 'D');
  await page.getByRole('tab', { name: 'AI Role' }).click();
  const dial = page.getByTestId('agency-dial');
  await expect(dial.getByRole('radio')).toHaveCount(2);
  await expect(dial.getByRole('radio', { name: /Question first/ })).toBeChecked();
  await expect(page.getByTestId('critic-mode-suggest')).toHaveCount(0);
});

test('a full study session completes and exports locally', async ({ page }) => {
  await startCondition(page, 'D');
  for (let t = 0; t < 2; t++) {
    if (t === 1) {
      await page.getByTestId('begin-task').click();
      await expect(page.getByText(/Up to date/)).toBeVisible({ timeout: 30_000 });
    }
    await page.getByRole('button', { name: 'Finish task' }).click();
    await page.getByTestId('rationale').fill('Used shade coverage evidence.');
    await page.getByTestId('submit-post-task').click();
  }
  await page.getByTestId('submit-final').click();
  const dl = page.waitForEvent('download');
  await page.getByTestId('export-study').click();
  expect((await dl).suggestedFilename()).toBe('feltform-study-P-D.json');
});

for (const route of ['', '#/study', '#/researcher', '#/exhibit']) {
  test(`accessibility (axe): ${route || 'workspace'}`, async ({ page }) => {
    await page.goto(`./${route}`);
    if (!route) {
      await page.getByRole('button', { name: 'Skip tour' }).click();
      await expect(page.getByText(/Up to date/)).toBeVisible({ timeout: 30_000 });
    } else {
      await page.waitForTimeout(800);
    }
    const res = await new AxeBuilder({ page: page as never })
      .exclude('canvas')
      .withTags(['wcag2a', 'wcag2aa'])
      .analyze();
    const serious = res.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical');
    expect(
      serious.map(
        (v) =>
          `${v.id}: ${v.nodes
            .map((n) => n.target.join(' '))
            .slice(0, 3)
            .join(' | ')}`,
      ),
    ).toEqual([]);
  });
}
