const { test, expect } = require('@playwright/test');

test.use({ hasTouch: true, isMobile: true });

for (const viewport of [{ width: 320, height: 520 }, { width: 390, height: 760 }]) {
    test(`portrait keeps the map and console fixed through a trading day at ${viewport.width}px`, async ({ page }) => {
        await page.setViewportSize(viewport);
        await page.goto('/?layout=portrait');
        await expect(page.locator('#app:not([inert])')).toBeVisible();
        await expect(page.locator('#export-save')).toBeHidden();
        await expect(page.locator('#import-save')).toBeHidden();
        const map = page.locator('.world-column');
        const consolePanel = page.locator('.management-column');
        const initialMap = await map.boundingBox();
        const consoleBox = await consolePanel.boundingBox();
        expect(initialMap.y + initialMap.height).toBeLessThanOrEqual(consoleBox.y);
        const assertViewport = async () => {
            expect(await map.boundingBox()).toEqual(initialMap);
            expect(await consolePanel.boundingBox()).toEqual(consoleBox);
            expect(await page.evaluate(() => {
                const root = document.scrollingElement;
                return [root.scrollWidth - root.clientWidth, root.scrollHeight - root.clientHeight];
            })).toEqual([0, 0]);
        };

        const content = page.locator('.console-content');
        const preparation = page.locator('[data-portrait-page="recipe"]');
        await expect(content).toBeVisible();
        expect(await page.locator('.recipe-row').evaluateAll(rows =>
            rows.every(row => row.scrollWidth <= row.clientWidth),
        )).toBe(true);
        await preparation.tap();
        await expect(preparation).toHaveAttribute('aria-pressed', 'true');
        await expect(preparation).toHaveAccessibleName('Recipe');
        await expect(page.locator('[data-page="recipe"]')).toBeHidden();
        await expect(page.locator('[data-page="staff"]')).toBeHidden();
        await expect(page.locator('#recipe-page #price')).toBeVisible();
        await expect(page.locator('[data-page="marketing"]')).toBeHidden();
        await page.locator('[data-portrait-page="upgrades"]').tap();
        await expect(page.locator('[data-page="staff"]')).toBeVisible();
        await expect(page.locator('[data-page="recipe"]')).toBeHidden();
        await page.getByRole('button', { name: 'Advertising', exact: true }).tap();
        await expect(page.locator('[data-advertising="radio"]')).toBeVisible();
        await expect(page.locator('#price')).toBeHidden();
        await preparation.tap();
        await preparation.tap();
        await expect(content).toBeVisible();
        await assertViewport();
        await preparation.tap();
        await expect(page.locator('[data-page="supplies"]')).toBeHidden();
        await expect(page.locator('#unit-cost')).toBeVisible();
        await expect(page.locator('#open')).toBeInViewport();
        await assertViewport();
        await page.locator('#open').tap();
        await expect(page.locator('#skip')).toBeVisible();
        await expect(content).toBeVisible();
        await assertViewport();

        await page.locator('#skip').tap();
        const briefing = page.locator('#portrait-briefing:modal');
        await expect(briefing).toBeVisible();
        await expect(briefing.locator('h2')).toHaveText('Day 1 complete');
        await expect(briefing.locator('#portrait-totals')).toContainText('Cups sold');
        await expect(briefing.locator('h3')).toHaveText("Tomorrow's forecast");
        const outlook = await briefing.locator('#portrait-outlook-weather').innerText();
        expect(outlook).toMatch(/°C/);
        const news = briefing.locator('#portrait-outlook-news');
        await expect(news).toHaveText('A school break brings families to the Park and Magic Gardens.');
        await assertViewport();
        await page.locator('#portrait-briefing-done').tap();
        await expect(briefing).toBeHidden();
        await expect(page.locator('#open')).toBeFocused();
        await expect(content).toBeVisible();
        await expect(page.locator('.portrait-date')).toHaveText('Day 2');
        await assertViewport();
        const records = page.locator('[data-portrait-page="results"]');
        await records.tap();
        await expect(page.locator('#result-intro')).toContainText('Day 1');
        await records.tap();

        await page.locator('#portrait-weather').tap();
        await expect(briefing.locator('#portrait-outlook-weather')).toHaveText(outlook);
        await expect(news).toHaveText('A school break brings families to the Park and Magic Gardens.');
        await page.locator('#portrait-briefing-done').tap();
        const save = () => page.evaluate(() => localStorage.getItem('lemonade-tycoon.reboot.save'));
        const before = await save();
        await page.reload();
        await expect(page.locator('#app:not([inert])')).toBeVisible();
        await expect(page.locator('.portrait-date')).toHaveText('Day 2');
        expect(await save()).toBe(before);
        const result = JSON.parse(before).history[0];
        expect(result.business.supplyModel).toBe('on-demand-v1');
        expect(result.daily.purchases).toBe(result.daily.cost);
        expect(result.daily.sold).toBeGreaterThan(0);
        expect(result.stock).toEqual({ lemon: 0, sugar: 0, ice: 0, cup: 0 });
    });
}

test('mobile resumes and replaces only the active save', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 760 });
    await page.goto('/');
    await page.locator('#menu-new').tap();
    await page.locator('#menu-name').fill('Second Stand');
    await page.locator('#menu-create button[type="submit"]').tap();
    await expect(page.locator('#start-menu')).toBeHidden();

    await page.goto('/?layout=portrait');
    await expect(page.locator('#app:not([inert])')).toBeVisible();
    await expect(page.locator('#start-menu')).toBeHidden();
    await page.locator('#main-menu').tap();
    await expect(page.locator('[data-company]')).toHaveCount(0);
    await expect(page.locator('.menu-company-name')).toHaveText('Second Stand');
    await page.locator('#menu-new').tap();
    await page.locator('#menu-name').fill('Replacement Stand');
    await page.locator('#menu-create button[type="submit"]').tap();
    await expect(page.locator('#menu-status')).toHaveText('Confirm replacement to start a new game.');
    await page.locator('#menu-replace').check();
    await page.locator('#menu-create button[type="submit"]').tap();
    await expect(page.locator('#start-menu')).toBeHidden();

    await page.reload();
    await expect(page.locator('#app:not([inert])')).toBeVisible();
    await expect(page.locator('#start-menu')).toBeHidden();
    await page.goto('/');
    await expect(page.locator('#menu-import')).toBeVisible();
    await expect(page.locator('[data-company="0"] .company-name')).toHaveText('Company 1');
    await expect(page.locator('[data-company="1"] .company-name')).toHaveText('Replacement Stand');
});

test('mobile shows recovery instead of starting over when the save is damaged', async ({ page }) => {
    await page.addInitScript(() => localStorage.setItem('lemonade-tycoon.reboot.save', '{damaged'));
    await page.goto('/?layout=portrait');
    await expect(page.locator('#start-menu')).toBeVisible();
    await expect(page.locator('#menu-import')).toBeHidden();
    await expect(page.locator('#menu-retry')).toBeVisible();
    await expect(page.locator('#menu-continue')).toBeDisabled();
    await expect(page.locator('#app')).toHaveAttribute('inert', '');
    expect(await page.evaluate(() => localStorage.getItem('lemonade-tycoon.reboot.save'))).toBe('{damaged');
});

test('mobile switches the map when choosing an unlocked location and charges at opening', async ({ page }) => {
    const { campaign, stock } = require('../helpers/business.cjs');
    const { encodeSave } = require('../../.test-build/simulation/save.js');
    const campaignSave = campaign();
    const state = stock(campaignSave.state);
    const key = 'lemonade-tycoon.reboot.save';
    await page.addInitScript(({ key, raw }) => {
        if (!localStorage.getItem(key)) localStorage.setItem(key, raw);
    }, { key, raw: encodeSave(state, campaignSave.history) });
    await page.setViewportSize({ width: 390, height: 760 });
    await page.goto('/?layout=portrait');

    const openRent = async () => {
        await page.locator('[data-portrait-page="upgrades"]').tap();
        await page.locator('[data-page="rent"]').tap();
    };
    const saved = () => page.evaluate(key => JSON.parse(localStorage.getItem(key)).state, key);
    const map = page.locator('canvas');
    const choose = page.locator('#confirm-rent');
    await openRent();
    await expect(page.locator('#cancel-rent')).toBeHidden();
    await page.locator('[data-location="park"]').tap();
    await expect(map).not.toHaveAttribute('aria-label', /Park Walk/);
    await expect(choose).toHaveAccessibleName('Choose this location');
    await choose.tap();
    await expect(map).toHaveAttribute('aria-label', /Park Walk/);
    await expect(choose).toBeDisabled();
    expect(await saved()).toMatchObject({ pendingLocation: 'park', cash: state.cash });

    await page.reload();
    await expect(map).toHaveAttribute('aria-label', /Park Walk/);
    await openRent();
    await page.locator('[data-location="neighborhood"]').tap();
    await choose.tap();
    await expect(map).not.toHaveAttribute('aria-label', /Park Walk/);
    expect(await saved()).toMatchObject({ pendingLocation: null, cash: state.cash });

    await page.locator('[data-location="park"]').tap();
    await choose.tap();
    await page.locator('#open').tap();
    await expect(page.locator('#selling')).toBeVisible();
    await expect(map).toHaveAttribute('aria-label', /Park Walk/);
    expect(await saved()).toMatchObject({ location: 'park', daily: { rent: 200, moveFee: 100 } });
});
