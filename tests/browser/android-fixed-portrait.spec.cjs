const { test, expect } = require('@playwright/test');

test.use({ hasTouch: true, isMobile: true });

for (const viewport of [{ width: 320, height: 520 }, { width: 390, height: 760 }]) {
    test(`portrait keeps the map and console fixed through a trading day at ${viewport.width}px`, async ({ page }) => {
        await page.setViewportSize(viewport);
        await page.goto('/?layout=portrait');
        await page.locator('#menu-continue').tap();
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

        await page.locator('[data-page="supplies"]').tap();
        const content = page.locator('.console-content');
        await expect.poll(() => content.evaluate(node => node.scrollHeight > node.clientHeight)).toBe(true);
        for (const item of ['lemon', 'sugar', 'ice', 'cup']) {
            await page.locator(`[data-supply="${item}"]`).tap();
            await page.locator('[data-bundle="0"][data-delta="1"]').tap();
        }
        await page.locator('#buy-order').tap();
        await expect(page.locator('#open')).toBeInViewport();
        await assertViewport();
        await page.locator('#open').tap();
        await expect(page.locator('#skip')).toBeVisible();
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
        await expect(page.locator('.portrait-date')).toHaveText('Day 2');
        await assertViewport();

        await page.locator('#portrait-weather').tap();
        await expect(briefing.locator('#portrait-outlook-weather')).toHaveText(outlook);
        await expect(news).toHaveText('A school break brings families to the Park and Magic Gardens.');
        await page.locator('#portrait-briefing-done').tap();
        const save = () => page.evaluate(() => localStorage.getItem('lemonade-tycoon.reboot.save'));
        const before = await save();
        await page.reload();
        await page.locator('#menu-continue').tap();
        await expect(page.locator('.portrait-date')).toHaveText('Day 2');
        expect(await save()).toBe(before);
    });
}
