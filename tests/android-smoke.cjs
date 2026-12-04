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
    return execFileSync("adb", args, { encoding: "utf8", timeout: args[0] === "install" ? 90000 : 20000 }).trim();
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
            await expect(page.locator(mode === "baseline" ? "#menu-continue" : "#menu-new"))
                .toBeEnabled({ timeout: Math.max(1000, deadline - Date.now()) });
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
    const { browser, context, page, port } = await readyGame();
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
        }, session);
    } catch (error) {
        screenshot("play-failure");
        throw error;
    } finally {
        await browser.close();
        adb("forward", "--remove", "tcp:" + port);
    }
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

        await play(async (page, tap, session) => {
            await expect.poll(async () => {
                const { width, height } = await readViewport(page);
                return width > height;
            }).toBe(landscape);
            observations.viewport = await readViewport(page);
            screenshot("01-launch");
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
            await tap("#menu-create button[type=submit]");
            await expect(page.locator("#day")).toHaveText("01");
            const before = (await readViewport(page)).scroll;
            adb("shell", "input", "swipe", landscape ? "540" : "320", landscape ? "480" : "820",
                landscape ? "540" : "320", landscape ? "230" : "330", "350");
            observations.scroll = { before, after: (await readViewport(page)).scroll };
            try {
                for (let day = 1; day <= 3; day++) {
                    await expect(page.locator("#day")).toHaveText(String(day).padStart(2, "0"));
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
                    await expect(page.locator("#result-intro")).toContainText(`Day ${day} ·`);
                    observations.daysCompleted.push(day);
                    screenshot(`report-day-${day}`);
                    await tap('[data-page="recipe"]');
                }
                await expect(page.locator("#day")).toHaveText("04");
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
    } catch (error) {
        observations.failure = error.message;
        throw error;
    } finally {
        const report = JSON.stringify(observations, null, 2);
        fs.writeFileSync(`${evidence}/support-report.json`, report + "\n");
        console.log(report);
    }
}

async function main() {
    fs.mkdirSync(evidence, { recursive: true });
    let cash;
    let report;
    try {
        adb("install", "-r", process.argv[2]);
        adb("shell", "pm", "clear", app);
        if (mode !== "baseline") {
            await inspectSupport();
            return;
        }
        adb("shell", "svc", "wifi", "disable");
        adb("shell", "svc", "data", "disable");
        await play(async (page, tap) => {
            await tap("#menu-continue");
            await expect(page.locator("#day")).toHaveText("01");
            await expect(page.locator("canvas")).toBeVisible();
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
            screenshot("02-selling");
            await tap("#skip");
            await expect(page.locator("#results")).toBeVisible();
            await expect(page.locator("#result-intro")).toContainText("Day 1");
            const values = page.locator("#result-values dd");
            await expect(values.first()).not.toHaveText("0");
            report = await values.allTextContents();
            screenshot("03-report");
            await tap('[data-page="recipe"]');
            await expect(page.locator("#day")).toHaveText("02");
            cash = await page.locator("#cash").textContent();
            screenshot("04-next-day");
        });

        adb("shell", "am", "force-stop", app);
        assert.throws(() => adb("shell", "pidof", app), "App process survived force-stop");
        await play(async (page, tap) => {
            await tap("#menu-continue");
            await expect(page.locator("#day")).toHaveText("02");
            await expect(page.locator("#cash")).toHaveText(cash);
            await tap('[data-page="results"]');
            await expect(page.locator("#result-intro")).toContainText("Day 1");
            await expect(page.locator("#result-values dd")).toHaveText(report);
            screenshot("05-restored-report");
        });
        console.log("Offline touch flow passed: preparation, sale, report, day 2, force-stop and restore.");
    } finally {
        const log = adb("logcat", "-d", "-t", "2000");
        fs.writeFileSync(`${evidence}/logcat.txt`, log);
        for (const line of log.split("\n").filter(line => /CONSOLE|FATAL EXCEPTION|lmkd|am_kill|RenderProcessGone|chromium.*ERROR/i.test(line))) {
            console.log(line);
        }
        if (mode === "baseline") {
            adb("shell", "svc", "wifi", "enable");
            adb("shell", "svc", "data", "enable");
        }
    }
}

main().catch(error => {
    console.error(error);
    process.exitCode = 1;
});
