import * as NodePath from "node:path";
import * as NodeURL from "node:url";
import { defineConfig } from "vite";

const directory = NodePath.dirname(NodeURL.fileURLToPath(import.meta.url));

export default defineConfig({
  root: NodePath.join(directory, "src"),
  publicDir: false,
  build: {
    outDir: NodePath.join(directory, "dist"),
    emptyOutDir: true,
    modulePreload: false,
    sourcemap: false,
    rollupOptions: {
      input: {
        popup: NodePath.join(directory, "src/popup.html"),
        options: NodePath.join(directory, "src/options.html"),
        "service-worker": NodePath.join(directory, "src/service-worker.ts"),
      },
      output: {
        entryFileNames(chunk) {
          return chunk.name === "service-worker" ? "service-worker.js" : "assets/[name]-[hash].js";
        },
        chunkFileNames: "assets/[name]-[hash].js",
        assetFileNames: "assets/[name]-[hash][extname]",
      },
    },
  },
});
