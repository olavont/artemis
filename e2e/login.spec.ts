import { test, expect } from '@playwright/test';

test('login page renders correctly', async ({ page }) => {
    // Wait for the webServer to be up and go to login page (adjusting to / or login based on auth redirect)
    await page.goto('/', { waitUntil: 'networkidle' });

    // Verify the page title/header is around
    await expect(page.getByText('Acesso ao Sistema')).toBeVisible({ timeout: 15000 });
});
