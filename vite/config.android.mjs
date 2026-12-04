import { defineConfig } from "vite";
import desktop from "./config.desktop.mjs";

// Package only the offline reboot assets already audited for the desktop build.
export default defineConfig({
    ...desktop,
    build: { ...desktop.build, outDir: "android-dist" },
});
