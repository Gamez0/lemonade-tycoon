const { execFileSync } = require('node:child_process');
const { appendFileSync } = require('node:fs');

function scope(paths) {
    let simulation = false;
    let windows = false;
    for (const file of paths) {
        if (file.endsWith('.md') || file.startsWith('docs/')) continue;
        if (file.startsWith('android/') || file === 'tests/android-smoke.cjs' ||
            file === '.github/workflows/android-debug.yml') continue;
        if (file.startsWith('tests/browser/') || file === 'playwright.config.cjs') simulation = true;
        else if (/^tests\/desktop(?:-[^/]+)?\.cjs$/.test(file)) windows = true;
        else return { simulation: true, windows: true };
    }
    return { simulation, windows };
}

function changedPaths(base) {
    // Compare the PR merge tree with its base, or the entire push with its previous tip.
    // Keep deletions for renames from code to documentation.
    if (!/^[0-9a-f]{40}$/.test(base) || /^0+$/.test(base)) return null;
    try {
        return execFileSync('git', ['diff', '--no-renames', '--name-only', '-z', base, 'HEAD'],
            { encoding: 'utf8' }).split('\0').filter(Boolean);
    } catch {
        console.warn('Unable to compare revisions. Running both suites.');
        return null;
    }
}

if (require.main === module) {
    const paths = changedPaths(process.env.BASE_SHA);
    const result = paths?.length ? scope(paths) : { simulation: true, windows: true };
    for (const [job, enabled] of Object.entries(result)) {
        appendFileSync(process.env.GITHUB_OUTPUT, job + '=' + enabled + '\n');
        appendFileSync(process.env.GITHUB_STEP_SUMMARY, '- ' + job + (enabled ? ' requested' : ' skipped') + '\n');
    }
}
module.exports = { scope };
