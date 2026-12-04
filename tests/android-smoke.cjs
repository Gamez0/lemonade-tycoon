const { execFileSync } = require("node:child_process");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const { chromium, expect: playwrightExpect } = require("@playwright/test");
const expect = playwrightExpect.configure({ timeout: 30000 });

const app = "com.gamez0.lemonade";
const activity = app + "/.MainActivity";
const gameUrl = "https://appassets.androidplatform.net/game/index.html";
const evidence = "test-results/android";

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
            await expect(page.locator("#menu-continue")).toBeEnabled({ timeout: Math.max(1000, deadline - Date.now()) });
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
                point = await control.evaluate(element => {
                    element.scrollIntoView({ block: "center", inline: "center", behavior: "instant" });
                    const rect = element.getBoundingClientRect();
                    const x = rect.left + rect.width / 2;
                    const y = rect.top + rect.height / 2;
                    return element.contains(document.elementFromPoint(x, y)) ? { x, y } : null;
                }, { timeout: 2000 });
                return point !== null;
            }, { message: `Touch target clipped or obstructed: ${selector}` }).toBe(true);

            await session.send("Input.dispatchTouchEvent", {
                type: "touchStart", touchPoints: [point],
            });
            await session.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
        });
    } catch (error) {
        screenshot("play-failure");
        throw error;
    } finally {
        await browser.close();
        adb("forward", "--remove", "tcp:" + port);
    }
}

async function main() {
    fs.mkdirSync(evidence, { recursive: true });
    adb("install", "-r", process.argv[2]);
    adb("shell", "pm", "clear", app);
    adb("shell", "svc", "wifi", "disable");
    adb("shell", "svc", "data", "disable");
    let cash;
    let report;
    try {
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
        adb("shell", "svc", "wifi", "enable");
        adb("shell", "svc", "data", "enable");
    }
}

main().catch(error => {
    console.error(error);
    process.exitCode = 1;
});
