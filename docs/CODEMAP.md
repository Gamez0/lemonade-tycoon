# Reboot code map

Start with the matching symbol or file. Paths are relative to the repository root. The reboot entry point is `src/reboot.ts`. The Android wrapper loads the same web game.

| Change | Start here | Related checks |
|---|---|---|
| Screen layout and touch | `src/game/presentation/layout.ts`, `style.css`, then `render` in `src/reboot.ts` | `tests/browser/`, `tests/android-smoke.cjs` |
| Rent and reports | `renderRent`, `renderReport` in `src/reboot.ts` | `tests/browser/` |
| Sales and pedestrians | `src/game/simulation/street-day.ts`, `src/game/presentation/street-scene.ts` | `tests/street-day.cjs` |
| Inventory and purchases | `src/game/simulation/game.ts`, `inventory-costs.ts`, `equipment-costs.ts` | `tests/bulk-purchases.cjs` |
| Saves and company slots | `src/game/simulation/save.ts`, `async-save.ts`, `company-book.ts` | `tests/save.cjs`, `tests/async-save.cjs`, `tests/company-book.cjs` |
| Closing the desktop app | `queueDesktopSave` in `src/reboot.ts`, `src/desktop/` | `tests/close-checkpoint.cjs` |

See [current handoff](cloud-work.md) for recent checkpoints. Search the [archive](archive/cloud-work-through-2026-11-04.md) only for relevant historical evidence.
