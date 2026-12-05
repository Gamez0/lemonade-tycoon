import { defineConfig } from "vite";

export default defineConfig({
    base: "./",
    build: {
        rolldownOptions: {
            output: {
                codeSplitting: {
                    groups: [{ name: "phaser", test: /node_modules[\\/]phaser[\\/]/ }],
                },
            },
        },
    },
    server: {
        port: 8080,
    },
});
