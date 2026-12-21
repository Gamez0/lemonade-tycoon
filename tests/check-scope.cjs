const { test } = require('node:test');
const assert = require('node:assert/strict');
const { scope } = require('../scripts/check-scope.cjs');

test('documents and Android-only changes need no desktop or browser run', () => {
    for (const paths of [['AGENTS.md', 'docs/guide.md', 'README.ko.md'], ['android/app/build.gradle', 'tests/android-smoke.cjs']]) {
        assert.deepEqual(scope(paths), { simulation: false, windows: false });
    }
});

test('test-only changes select their own suite', () => {
    assert.deepEqual(scope(['tests/browser/shop.spec.ts', 'README.md']), { simulation: true, windows: false });
    assert.deepEqual(scope(['tests/desktop-ui.cjs']), { simulation: false, windows: true });
});

test('mixed suites, shared game files and unknown inputs keep full checks', () => {
    for (const paths of [['tests/browser/a.ts', 'tests/desktop.cjs'], ['docs/guide.md', 'src/reboot.ts'],
        ['tests/helpers/a.cjs'], ['package-lock.json'], ['.github/workflows/checks.yml'], ['new-input']]) {
        assert.deepEqual(scope(paths), { simulation: true, windows: true });
    }
});
