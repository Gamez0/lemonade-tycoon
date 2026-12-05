const { test, expect } = require('@playwright/test');

test('the legacy game starts with its bundled Phaser modules', async ({ page }) => {
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.goto('/legacy.html');
    await expect(page.locator('#game-container canvas')).toBeVisible();
    expect(errors).toEqual([]);
});
