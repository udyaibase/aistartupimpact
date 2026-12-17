import { test, expect } from '@playwright/test';

test.describe('Tool directory', () => {
  test('search page loads', async ({ page }) => {
    const response = await page.goto('/search', { waitUntil: 'domcontentloaded' });
    expect(response?.status()).toBeLessThan(500);
  });

  test('startups page loads', async ({ page }) => {
    const response = await page.goto('/startups', { waitUntil: 'domcontentloaded' });
    expect(response?.status()).toBeLessThan(500);
  });

  test('search page has search input', async ({ page }) => {
    await page.goto('/search', { waitUntil: 'domcontentloaded' });
    // The page's own search box is drawn by the browser after the page loads, so wait for it. (This test used to
    // look once, at once, and passed only because the header had a search box of its own, which is gone now.)
    await expect(page.getByPlaceholder(/search/i).first()).toBeVisible({ timeout: 15_000 });
  });
});
