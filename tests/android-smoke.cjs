const { execFileSync } = require("node:child_process");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const { chromium, expect: playwrightExpect } = require("@playwright/test");
const expect = playwrightExpect.configure({ timeout: 30000 });

const app = "com.gamez0.lemonade";
const activity = app + "/.MainActivity";
const gameUrl = "https://appassets.androidplatform.net/game/index.html";
const evidence = "test-results/android";
const mode = process.argv[3] || "baseline";

function adb(...args) {
    return execFileSync("adb", args, { encoding: "utf8", timeout: 20000 }).trim();
}

function screenshot(name) {
    const output = fs.openSync(`${evidence}/${name}.png`, "w");
    try {
        execFileSync("adb", ["exec-out", "screencap", "-p"], {
            timeout: 20000, stdio: ["ignore", output, "pipe"],
        });
    } finally {
        fs.closeSync(output);
    }
}

async function openGame() {
    let pid;
    await expect.poll(() => {
        try {
            pid = adb("shell", "pidof", app);
            return adb("shell", "cat", "/proc/net/unix").includes("@webview_devtools_remote_" + pid);
        } catch {
            return false;
        }
    }, { timeout: 30000 }).toBe(true);
    const port = adb("forward", "tcp:0", "localabstract:webview_devtools_remote_" + pid);
    // Android WebView exposes CDP but does not implement browser-context overrides.
    let browser;
    try {
        browser = await chromium.connectOverCDP("http://127.0.0.1:" + port, {
            noDefaults: true, timeout: 10000,
        });
        const context = browser.contexts()[0];
        assert(context, "WebView browser context missing");
        const page = context.pages().find(candidate => !candidate.isClosed())
            || await context.waitForEvent("page", { timeout: 10000 });
        return { browser, context, page, port };
    } catch (error) {
        await browser?.close();
        adb("forward", "--remove", "tcp:" + port);
        throw error;
    }
}

async function readyGame() {
    adb("shell", "am", "start", "-W", "-n", activity);
    const deadline = Date.now() + 45000;
    for (;;) {
        const game = await openGame();
        const { browser, page, port } = game;
        page.on("pageerror", error => console.error("WebView page error:", error.message));
        page.on("requestfailed", request => console.error("WebView request failed:", request.url(), request.failure()));
        try {
            await page.waitForURL(gameUrl, { timeout: 10000 });
            await expect(page.locator("#app:not([hidden]):not([inert]), #start-menu:not([hidden]) #menu-continue:enabled").first())
                .toBeVisible({ timeout: Math.max(1000, deadline - Date.now()) });
            return game;
        } catch (error) {
            const replaced = page.isClosed() || !browser.isConnected();
            if (!replaced) {
                screenshot("startup-failure");
                console.error("Startup status:", await page.locator("#menu-status").textContent({ timeout: 2000 }).catch(() => "Unavailable"));
            }
            await browser.close();
            adb("forward", "--remove", "tcp:" + port);
            if (!replaced || Date.now() >= deadline) throw error;
            // Android can recreate the Activity at launch. Follow its new page
            // without relaunching or resetting the app.
            console.log("WebView target replaced during startup; reconnecting.");
        }
    }
}

async function play(verify) {
    const launchedAt = performance.now();
    const { browser, context, page, port } = await readyGame();
    const menuReadyMs = Math.round(performance.now() - launchedAt);
    try {
        const session = await context.newCDPSession(page);
        await verify(page, async selector => {
            const control = page.locator(selector);
            await expect(control, selector).toBeVisible();
            await expect(control, selector).toBeEnabled();

            // Keep the native WebView defaults and allow layout to settle after
            // screen changes. A visible element can still be offscreen or covered.
            let point;
            await expect.poll(async () => {
                point = await control.evaluate(async element => {
                    element.scrollIntoView({ block: "center", inline: "center", behavior: "instant" });
                    await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
                    const rect = element.getBoundingClientRect();
                    const x = rect.left + rect.width / 2;
                    const y = rect.top + rect.height / 2;
                    if (!element.contains(document.elementFromPoint(x, y))) return null;
                    const viewport = window.visualViewport;
                    return {
                        x: x - (viewport?.offsetLeft ?? 0),
                        y: y - (viewport?.offsetTop ?? 0),
                    };
                }, { timeout: 2000 });
                return point !== null;
            }, { message: `Touch target clipped or obstructed: ${selector}` }).toBe(true);

            await session.send("Input.dispatchTouchEvent", {
                type: "touchStart", touchPoints: [point],
            });
            await session.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
        }, session, menuReadyMs);
    } catch (error) {
        screenshot("play-failure");
        throw error;
    } finally {
        await browser.close();
        adb("forward", "--remove", "tcp:" + port);
    }
}

async function resumeGame(page, tap) {
    if (await page.locator("#menu-continue").isVisible()) await tap("#menu-continue");
    await expect(page.locator("#app:not([inert])")).toBeVisible();
}

async function observeAudio(page, tap, observations) {
    // Observe the real Web Audio context even on the headless emulator.
    await page.evaluate(() => {
        const createOscillator = AudioContext.prototype.createOscillator;
        window.androidSmokeAudio = { notes: 0 };
        AudioContext.prototype.createOscillator = function () {
            const oscillator = createOscillator.call(this);
            window.androidSmokeAudio.context = this;
            window.androidSmokeAudio.notes += 1;
            return oscillator;
        };
    });
    const audio = () => page.evaluate(() => ({
        state: window.androidSmokeAudio.context?.state,
        notes: window.androidSmokeAudio.notes,
        hidden: document.hidden,
        focused: document.hasFocus(),
    }));
    await resumeGame(page, tap);
    if (await page.locator('[data-portrait-page="recipe"]').isVisible()) {
        await tap('[data-portrait-page="recipe"]');
    } else {
        await tap('[data-page="recipe"]');
    }
    await expect.poll(audio).toMatchObject({ state: "running", hidden: false, focused: true });
    observations.audioStarted = await audio();

    adb("shell", "input", "keyevent", "KEYCODE_HOME");
    try {
        await expect.poll(audio).toMatchObject({ state: "suspended", hidden: true });
        observations.audioBackgrounded = await audio();
    } finally {
        adb("shell", "am", "start", "-W", "-n", activity);
    }
    await expect.poll(async () => {
        const current = await audio();
        return current.state === "running" && !current.hidden && current.focused
            && current.notes > observations.audioBackgrounded.notes;
    }, { message: "Music must resume after returning without another tap" }).toBe(true);
    observations.audioResumed = await audio();
}

async function openPortraitConsole(page, tap, group) {
    const section = page.locator(`[data-portrait-page="${group}"]`);
    if (await section.isVisible() && await section.getAttribute("aria-pressed") !== "true") {
        await tap(`[data-portrait-page="${group}"]`);
    }
}

async function openResults(page, tap) {
    if (await page.locator('[data-portrait-page="results"]').isVisible()) {
        await openPortraitConsole(page, tap, "results");
    } else {
        await tap('[data-page="results"]');
    }
}

async function finishPortraitSettlement(page, tap) {
    if (await page.locator("html").evaluate(root => root.classList.contains("portrait-game"))) {
        await expect(page.locator("#portrait-briefing")).toBeVisible();
        await tap("#portrait-briefing-done");
        await openResults(page, tap);
    }
}

async function helpLabelHeight(page) {
    return page.locator("#help-open").evaluate(button => {
        const range = document.createRange();
        range.selectNodeContents(button);
        return range.getBoundingClientRect().height;
    });
}

async function verifyKoreanControls(page, tap) {
    await openPortraitConsole(page, tap, "recipe");
    await tap("#help-open");
    await page.locator("#language").selectOption("ko");
    await expect(page.locator("html")).toHaveAttribute("lang", "ko");
    await tap("#help-close");
    await tap('[data-page="supplies"]');

    const add = page.locator('[data-bundle="0"][data-delta="1"]');
    const remove = page.locator('[data-bundle="0"][data-delta="-1"]');
    await expect(add).toHaveAccessibleName(/^레몬 \d+개 묶음 추가$/);
    await expect(remove).toHaveAccessibleName(/^레몬 \d+개 묶음 빼기$/);
    await expect(remove).toBeDisabled();
    await tap('[data-bundle="0"][data-delta="1"]');
    await expect(remove).toBeEnabled();
    await tap('[data-bundle="0"][data-delta="-1"]');
    await expect(remove).toBeDisabled();
    for (const item of ["lemon", "sugar", "ice", "cup"]) {
        await tap(`[data-supply="${item}"]`);
        await tap('[data-bundle="0"][data-delta="1"]');
    }
    await tap("#buy-order");
    await expect(page.locator("#order-summary")).toHaveText("주문이 비어 있어요.");
    await expect(page.locator("#open")).toHaveAccessibleName(/^영업 시작/);
    screenshot("06-korean-large-text");
    await tap("#open");
    await expect(page.locator("#selling"), "Day 2 must enter sales before checking Skip").toBeVisible();
    await expect(page.locator("#skip")).toHaveAccessibleName("바로 정산");
    await tap("#skip");
    await finishPortraitSettlement(page, tap);
    await expect(page.locator("#result-intro")).toContainText("2일차");
    screenshot("07-korean-large-text-report");
}

async function inspectSupport() {
    const observations = {
        mode,
        android: adb("shell", "getprop", "ro.build.version.release"),
        api: adb("shell", "getprop", "ro.build.version.sdk"),
        webview: adb("shell", "dumpsys", "webviewupdate"),
        daysCompleted: [],
    };
    const landscape = mode === "landscape";
    const readViewport = page => page.evaluate(() => ({
        width: innerWidth, height: innerHeight, dpr: devicePixelRatio,
        scale: visualViewport ? visualViewport.scale : null,
        scroll: scrollY, userAgent: navigator.userAgent,
    }));
    try {
        adb("shell", "wm", "size", "640x1120");
        adb("shell", "wm", "density", "320");
        adb("shell", "settings", "put", "system", "accelerometer_rotation", "0");
        adb("shell", "settings", "put", "system", "user_rotation", landscape ? "1" : "0");
        const missingWebView = observations.webview.includes("Current WebView package is null");
        const version = observations.webview.match(/Current WebView package \(name, version\): \([^,]+, (\d+)\./);
        const outdatedWebView = version && Number(version[1]) < 92;
        if (missingWebView || outdatedWebView) {
            const expected = missingWebView ? "Android System WebView is required." : "Update Android System WebView or Chrome";
            adb("shell", "am", "start", "-W", "-n", activity);
            await expect.poll(() => {
                adb("shell", "uiautomator", "dump", "/sdcard/lemonade-window.xml");
                return adb("shell", "cat", "/sdcard/lemonade-window.xml").includes(expected);
            }).toBe(true);
            observations.webViewMessage = missingWebView ? "missing" : "outdated";
            screenshot("webview-required");
            return;
        }

        let savedDayFour;
        await play(async (page, tap, session) => {
            await expect.poll(async () => {
                const { width, height } = await readViewport(page);
                return width > height;
            }).toBe(landscape);
            observations.viewport = await readViewport(page);
            screenshot("01-launch");
            if (!await page.locator("#menu-new").isVisible()) {
                await openPortraitConsole(page, tap, "recipe");
                await tap("#main-menu");
            }
            await tap("#menu-new");
            await expect(page.locator("#menu-name")).toBeFocused();
            const keyboardShown = () => /(?:mInputShown|mImeWindowVis)=true|mImeWindowVis=3/.test(
                adb("shell", "dumpsys", "input_method"),
            );
            observations.keyboard = { shown: keyboardShown() };
            adb("shell", "input", "text", "Matrix");
            observations.keyboard.acceptsText = (await page.locator("#menu-name").inputValue()).includes("Matrix");
            screenshot("02-keyboard");
            adb("shell", "input", "keyevent", "4");
            observations.keyboard.shownAfterBack = keyboardShown();
            observations.keyboard.formAfterBack = await page.locator("#menu-create").isVisible().catch(() => false);
            await tap("#menu-replace-label");
            await tap("#menu-create button[type=submit]");
            await expect(page.locator("#day")).toHaveText("01");
            const before = (await readViewport(page)).scroll;
            adb("shell", "input", "swipe", landscape ? "540" : "320", landscape ? "480" : "820",
                landscape ? "540" : "320", landscape ? "230" : "330", "350");
            observations.scroll = { before, after: (await readViewport(page)).scroll };
            try {
                for (let day = 1; day <= 3; day++) {
                    await expect(page.locator("#day")).toHaveText(String(day).padStart(2, "0"));
                    await openPortraitConsole(page, tap, "recipe");
                    await tap('[data-page="supplies"]');
                    const items = day === 1 ? ["lemon", "sugar", "ice", "cup"] : ["lemon", "ice"];
                    for (const item of items) {
                        const supply = `[data-supply="${item}"]`;
                        await tap(supply);
                        await expect(page.locator(supply)).toHaveAttribute("aria-pressed", "true");
                        await tap('[data-bundle="0"][data-delta="1"]');
                        await expect(page.locator("#bundle-count-0"), `${item} bundle quantity on day ${day}`).toHaveText("1");
                    }
                    const text = selector => page.locator(selector).textContent({ timeout: 3000 });
                    observations.order = { day, pending: await text("#order-summary") };
                    await tap("#buy-order");
                    observations.order.afterBuy = await text("#message");
                    observations.order.capacity = await text("#capacity");
                    observations.order.pendingAfterBuy = await text("#order-summary");
                    observations.order.scale = (await readViewport(page)).scale;
                    await expect(page.locator("#order-summary"), `Buy supplies on day ${day}`).toHaveText("Your order is empty.");
                    await expect(page.locator("#capacity")).not.toHaveText("0 cups");
                    await tap("#open");
                    observations.order.afterOpen = await text("#message");
                    await expect(page.locator("#selling")).toBeVisible();
                    await tap("#skip");
                    await finishPortraitSettlement(page, tap);
                    await expect(page.locator("#result-intro")).toContainText(`Day ${day} ·`);
                    observations.daysCompleted.push(day);
                    screenshot(`report-day-${day}`);
                    await openPortraitConsole(page, tap, "recipe");
                    await tap('[data-page="recipe"]');
                }
                await expect(page.locator("#day")).toHaveText("04");
                await expect.poll(async () => {
                    savedDayFour = JSON.parse(await saveOnDevice(page));
                    return savedDayFour?.state.day;
                }).toBe(4);
            } finally {
                try {
                    const { width, height } = await readViewport(page);
                    const x = width / 2, y = height / 2;
                    const touchPoints = gap => [{ x: x - gap, y }, { x: x + gap, y }];
                    await session.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: touchPoints(25) });
                    for (const gap of [40, 55, 70, 85]) {
                        await session.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: touchPoints(gap) });
                    }
                    await session.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
                    observations.pinchScale = (await readViewport(page)).scale;
                    screenshot("after-pinch");

                    adb("shell", "input", "keyevent", "4");
                    observations.activityAfterBack = adb("shell", "dumpsys", "activity", "activities")
                        .split("\n").filter(line => /mResumedActivity|topResumedActivity/.test(line)).map(line => line.trim());
                    screenshot("04-after-back");
                } catch (error) {
                    observations.pinchOrBackFailure = error.message;
                }
            }
        });

        stopGame();
        await play(async (page, tap) => {
            await resumeGame(page, tap);
            await verifyBusiness(page, savedDayFour);
            assert.deepEqual(JSON.parse(await saveOnDevice(page)), savedDayFour);
            await openResults(page, tap);
            await expect(page.locator("#result-intro")).toContainText("Day 3 ·");
            observations.restoredAfterForceStop = { day: 4, reportDay: 3 };
            screenshot("day-four-restored-report");
        });
    } catch (error) {
        observations.failure = error.message;
        throw error;
    } finally {
        const report = JSON.stringify(observations, null, 2);
        fs.writeFileSync(`${evidence}/support-report.json`, report + "\n");
        console.log(report);
    }
}

const saveKey = "lemonade-tycoon.reboot.save";
const backupKey = "lemonade-tycoon.reboot.backup";
const saveOnDevice = page => page.evaluate(key => (window.androidSave || localStorage).getItem(key), saveKey);

async function verifyBusiness(page, document) {
    await expect(page.locator("#day")).toHaveText(String(document.state.day).padStart(2, "0"));
    await expect(page.locator("#cash")).toHaveText(new Intl.NumberFormat("en-US", {
        style: "currency", currency: "USD",
    }).format(document.state.cash / 100));
    for (const [item, amount] of Object.entries(document.state.stock)) {
        await expect(page.locator(`#inventory-${item}`)).toHaveText(String(amount));
    }
}

function stopGame() {
    adb("shell", "am", "force-stop", app);
    assert.throws(() => adb("shell", "pidof", app), "App process survived force-stop");
}

function pickerNodes() {
    adb("shell", "uiautomator", "dump", "/sdcard/lemonade-picker.xml");
    return adb("shell", "cat", "/sdcard/lemonade-picker.xml").match(/<node [^>]+>/g) || [];
}

function tapPickerNode(node) {
    const bounds = node.match(/bounds="\[(\d+),(\d+)\]\[(\d+),(\d+)\]"/);
    assert(bounds, node);
    const [, x1, y1, x2, y2] = bounds.map(Number);
    adb("shell", "input", "tap", String(Math.floor((x1 + x2) / 2)), String(Math.floor((y1 + y2) / 2)));
}

async function pickerElement(matches) {
    let node;
    await expect.poll(() => {
        node = pickerNodes().find(matches);
        return Boolean(node);
    }).toBe(true);
    return node;
}

async function pickDownload(name) {
    const nodes = pickerNodes();
    const file = node => node.includes(`text="${name}"`);
    if (!nodes.some(file)) {
        tapPickerNode(await pickerElement(node => node.includes('content-desc="Show roots"')));
        tapPickerNode(await pickerElement(node => node.includes('text="Downloads"')));
    }
    tapPickerNode(await pickerElement(file));
}

async function lifecycle() {
    const completed = [];
    let opening;
    let settled;
    const restore = async (page, tap, raw) => {
        await resumeGame(page, tap);
        const document = JSON.parse(raw);
        await verifyBusiness(page, document);
        assert.deepEqual(JSON.parse(await saveOnDevice(page)), document);
    };
    try {
        assert.match(adb("shell", "dumpsys", "package", app), /versionCode=1\b/);
        await play(async (page, tap) => {
            await resumeGame(page, tap);
            await openPortraitConsole(page, tap, "recipe");
            await tap('[data-page="supplies"]');
            for (const item of ["lemon", "sugar", "ice", "cup"]) {
                await tap(`[data-supply="${item}"]`);
                await tap('[data-bundle="0"][data-delta="1"]');
            }
            await tap("#buy-order");
            await expect(page.locator("#inventory-lemon")).toHaveText("40");
            await tap("#open");
            await expect(page.locator("#selling")).toBeVisible();
            opening = await saveOnDevice(page);

            adb("shell", "input", "keyevent", "223");
            await expect.poll(() => page.evaluate(() => document.visibilityState)).toBe("hidden");
            adb("shell", "input", "keyevent", "224");
            adb("shell", "wm", "dismiss-keyguard");
            await expect.poll(() => page.evaluate(() => document.visibilityState)).toBe("visible");
            await expect(page.locator("#selling")).toBeVisible();
            adb("shell", "input", "keyevent", "3");
            await expect.poll(() => page.evaluate(() => document.visibilityState)).toBe("hidden");
            adb("shell", "am", "start", "-W", "-n", activity);
            await expect(page.locator("#selling")).toBeVisible();
            assert.deepEqual(JSON.parse(await saveOnDevice(page)), JSON.parse(opening));
            completed.push("lock and background keep the opening checkpoint");
        });
        stopGame();
        await play(async (page, tap) => {
            await restore(page, tap, opening);
            await tap("#open");
            await expect(page.locator("#selling")).toBeVisible();
            await tap("#skip");
            await finishPortraitSettlement(page, tap);
            await expect(page.locator("#result-intro")).toContainText("Day 1");
            settled = await saveOnDevice(page);
            assert.equal(JSON.parse(settled).history.length, 1);
            completed.push("force stop during sale restores the opening checkpoint");
            // The previous APK uses WebView's buffered DOM storage. Allow its
            // settled save to reach disk before testing the installed upgrade.
            await new Promise(resolve => setTimeout(resolve, 7000));
        });
        stopGame();
        adb("install", "-r", process.argv[2]);
        assert.match(adb("shell", "dumpsys", "package", app), /versionCode=2\b/);
        await play(async (page, tap) => {
            await restore(page, tap, settled);
            await openResults(page, tap);
            await expect(page.locator("#result-intro")).toContainText("Day 1");
            completed.push("upgrade from versionCode 1 to 2 preserves the business");
            await openPortraitConsole(page, tap, "recipe");
            await tap('[data-page="supplies"]');
            for (const item of ["lemon", "ice"]) {
                await tap(`[data-supply="${item}"]`);
                await tap('[data-bundle="0"][data-delta="1"]');
            }
            await tap("#buy-order");
            await tap("#open");
            await expect(page.locator("#selling")).toBeVisible();
            await tap("#skip");
            await finishPortraitSettlement(page, tap);
            await expect(page.locator("#result-intro")).toContainText("Day 2");
            settled = await saveOnDevice(page);
            assert.equal(JSON.parse(settled).history.length, 2);
        });
        stopGame();
        const exportName = "lemonade-tycoon-day-3.json";
        const download = `/sdcard/Download/${exportName}`;
        const fixture = require("./fixtures/alpha24-v13-economy.json").cases[0].document;
        fs.writeFileSync(`${evidence}/legacy-v13.json`, JSON.stringify(fixture));
        fs.writeFileSync(`${evidence}/damaged.json`, "{");
        adb("push", `${evidence}/legacy-v13.json`, "/sdcard/Download/legacy-v13.json");
        adb("push", `${evidence}/damaged.json`, "/sdcard/Download/damaged.json");

        await play(async (page, tap) => {
            await restore(page, tap, settled);
            await openResults(page, tap);
            await expect(page.locator("#result-intro")).toContainText("Day 2");
            completed.push("immediate force stop after settlement restores next day and the ledger");
            await openPortraitConsole(page, tap, "recipe");
            await tap("#export-save");
            tapPickerNode(await pickerElement(node => /text="save"/i.test(node)));
            await expect(page.locator("#save-status")).toHaveText("Save exported");
            assert.deepEqual(JSON.parse(adb("shell", "cat", download)), JSON.parse(settled));
            completed.push("native JSON export contains the saved state and ledger");
            screenshot("backup-exported");

            await openPortraitConsole(page, tap, "recipe");
            await tap("#import-save");
            await pickDownload("damaged.json");
            await expect(page.locator("#save-status")).toHaveText("Save file is not valid JSON.");
            assert.deepEqual(JSON.parse(await saveOnDevice(page)), JSON.parse(settled));
            completed.push("damaged import leaves the live save unchanged");

            await openPortraitConsole(page, tap, "recipe");
            await tap("#import-save");
            await pickDownload("legacy-v13.json");
            await expect(page.locator("#save-status")).toContainText("Imported save");
            const migrated = JSON.parse(await saveOnDevice(page));
            assert.equal(migrated.version, 14);
            assert.equal(migrated.state.day, fixture.state.day);
            assert.equal(migrated.state.cash, fixture.state.cash);
            assert.deepEqual(migrated.state.stock, fixture.state.stock);
            await verifyBusiness(page, migrated);
            completed.push("native legacy import migrates schema 13 to 14");

            await openPortraitConsole(page, tap, "recipe");
            await tap("#import-save");
            await pickDownload(exportName);
            await expect(page.locator("#save-status")).toContainText("Imported save");
            await verifyBusiness(page, JSON.parse(settled));
            assert.deepEqual(JSON.parse(await saveOnDevice(page)), JSON.parse(settled));
            completed.push("native JSON round trip restores the exported business");

            await page.evaluate(({ key, backup, raw }) => {
                window.androidSave.setItem(backup, raw);
                window.androidSave.setItem(key, "{");
            }, { key: saveKey, backup: backupKey, raw: settled });
        });
        stopGame();
        await play(async (page, tap) => {
            await restore(page, tap, settled);
            await expect(page.locator("#save-status")).toHaveText("Recovered from backup");
            completed.push("damaged primary recovers from the on-device backup");
            screenshot("backup-recovered");
        });
    } finally {
        fs.writeFileSync(`${evidence}/lifecycle.json`, JSON.stringify(completed, null, 2));
        console.log("Lifecycle checks:", completed);
    }
}

async function main() {
    fs.mkdirSync(evidence, { recursive: true });
    let cash;
    let report;
    let originalFontScale;
    const observations = {};
    try {
        adb("install", "-r", process.argv[mode === "lifecycle" ? 4 : 2]);
        adb("shell", "pm", "clear", app);
        if (mode === "lifecycle") {
            await lifecycle();
            return;
        }
        if (mode !== "baseline") {
            await inspectSupport();
            return;
        }
        adb("shell", "svc", "wifi", "disable");
        adb("shell", "svc", "data", "disable");
        originalFontScale = adb("shell", "settings", "get", "system", "font_scale");
        await play(async (page, tap, _session, menuReadyMs) => {
            observations.menuReadyMs = menuReadyMs;
            await observeAudio(page, tap, observations);
            await expect(page.locator("#day")).toHaveText("01");
            await expect(page.locator("canvas")).toBeVisible();
            await openPortraitConsole(page, tap, "recipe");
            await tap('[data-page="supplies"]');
            for (const item of ["lemon", "sugar", "ice", "cup"]) {
                await tap(`[data-supply="${item}"]`);
                await tap('[data-bundle="0"][data-delta="1"]');
            }
            await tap("#buy-order");
            await expect(page.locator("#inventory-lemon")).toHaveText("40");
            screenshot("01-preparation");
            await tap("#open");
            await expect(page.locator("#selling")).toBeVisible();
            observations.sellingFrames = await page.evaluate(() => new Promise(resolve => {
                const intervals = [];
                let previous;
                let frame;
                const timeout = setTimeout(() => {
                    cancelAnimationFrame(frame);
                    resolve({ count: intervals.length, timedOut: true });
                }, 10000);
                const sample = now => {
                    if (previous !== undefined) intervals.push(now - previous);
                    previous = now;
                    if (intervals.length === 120) {
                        clearTimeout(timeout);
                        intervals.sort((a, b) => a - b);
                        resolve({ count: intervals.length, p95Ms: intervals[113], maxMs: intervals[119] });
                    } else {
                        frame = requestAnimationFrame(sample);
                    }
                };
                frame = requestAnimationFrame(sample);
            }));
            screenshot("02-selling");
            await tap("#skip");
            await finishPortraitSettlement(page, tap);
            await expect(page.locator("#results")).toBeVisible();
            await expect(page.locator("#result-intro")).toContainText("Day 1");
            const values = page.locator("#result-values dd");
            await expect(values.first()).not.toHaveText("0");
            report = await values.allTextContents();
            screenshot("03-report");
            await openPortraitConsole(page, tap, "recipe");
            await tap('[data-page="recipe"]');
            await expect(page.locator("#day")).toHaveText("02");
            cash = await page.locator("#cash").textContent();
            observations.defaultTextHeight = await helpLabelHeight(page);
            screenshot("04-next-day");
        });

        adb("shell", "settings", "put", "system", "font_scale", "1.3");
        adb("shell", "am", "force-stop", app);
        assert.throws(() => adb("shell", "pidof", app), "App process survived force-stop");
        await play(async (page, tap) => {
            await resumeGame(page, tap);
            await expect(page.locator("#day")).toHaveText("02");
            await expect(page.locator("#cash")).toHaveText(cash);
            await openResults(page, tap);
            await expect(page.locator("#result-intro")).toContainText("Day 1");
            await expect(page.locator("#result-values dd")).toHaveText(report);
            screenshot("05-restored-report");
            observations.enlargedTextHeight = await helpLabelHeight(page);
            assert(observations.enlargedTextHeight > observations.defaultTextHeight,
                "Android font scaling did not enlarge the visible Help label");
            await openPortraitConsole(page, tap, "recipe");
            await tap('[data-page="supplies"]');
            await expect(page.locator('[data-bundle="0"][data-delta="1"]'))
                .toHaveAccessibleName(/^Add bundle of \d+ Lemon units$/);
            await verifyKoreanControls(page, tap);
        });
        console.log("Offline touch flow passed: sale, restore, and bilingual controls at 130% system text.");
    } finally {
        const log = adb("logcat", "-d", "-t", "2000");
        fs.writeFileSync(`${evidence}/logcat.txt`, log);
        for (const line of log.split("\n").filter(line => /CONSOLE|FATAL EXCEPTION|lmkd|am_kill|RenderProcessGone|chromium.*ERROR/i.test(line))) {
            console.log(line);
        }
        if (mode === "baseline") {
            if (originalFontScale === "null") adb("shell", "settings", "delete", "system", "font_scale");
            else if (originalFontScale !== undefined) adb("shell", "settings", "put", "system", "font_scale", originalFontScale);
            const measurements = JSON.stringify(observations, null, 2);
            fs.writeFileSync(`${evidence}/startup-audio-frames.json`, measurements);
            console.log("Android startup, audio and selling observations:", measurements);
            adb("shell", "svc", "wifi", "enable");
            adb("shell", "svc", "data", "enable");
        }
    }
}

main().catch(error => {
    console.error(error);
    process.exitCode = 1;
});
