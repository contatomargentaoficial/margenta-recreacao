import { test, expect } from '@playwright/test';

test.describe('Vitrine no site principal', () => {
  test('menu da landing leva à página explicativa "Em breve"', async ({ page }) => {
    await page.goto('/');
    await page.getByTestId('nav-vitrine').click();
    await expect(page).toHaveURL(/\/vitrine$/);
    await expect(page.getByRole('heading', { name: /Vitrine/ })).toBeVisible();
    await expect(page.getByText('Em breve').first()).toBeVisible();
    await expect(page.getByText('Nada é publicado hoje')).toBeVisible();
  });

  test('item Vitrine aparece no menu também no celular', async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 700 });
    await page.goto('/');
    await expect(page.getByTestId('nav-vitrine')).toBeVisible();
  });
});
