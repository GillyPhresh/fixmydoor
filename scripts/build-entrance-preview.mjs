// Opt-in local review entry. The normal deployment build never emits entrance.html.
import { resolve } from "node:path";
import { cp } from "node:fs/promises";
import { createElement } from "react";
import { renderToString } from "react-dom/server";
import { createServer, build } from "vite";
import react from "@vitejs/plugin-react";

// Vite's temporary SSR compiler and its client transform must select the same JSX runtime.
process.env.NODE_ENV = "production";
const root = resolve("client");
await cp(
  resolve(root, "entrance-media"),
  resolve("dist/public/entrance-media"),
  { recursive: true }
);
await cp(resolve(root, "public/apex"), resolve("dist/public/apex"), {
  recursive: true,
});
const config = {
  configFile: false,
  root,
  publicDir: resolve(root, "public"),
  resolve: { alias: { "@": resolve("client/src") } },
};
const compiler = await createServer({
  ...config,
  server: { middlewareMode: true, hmr: false, watch: null },
  appType: "custom",
  optimizeDeps: { noDiscovery: true },
  esbuild: { jsx: "automatic" },
});
let markup;
try {
  const { default: Apex } = await compiler.ssrLoadModule("/src/pages/Apex.tsx");
  markup = renderToString(createElement(Apex));
} finally {
  await compiler.close();
}
await build({
  ...config,
  define: { "process.env.NODE_ENV": JSON.stringify("production") },
  plugins: [
    react(),
    {
      name: "entrance-first-paint",
      transformIndexHtml(html) {
        return html.replace("<!--entrance-preview-->", () => markup);
      },
    },
  ],
  build: {
    outDir: resolve("dist/public"),
    copyPublicDir: false,
    emptyOutDir: false,
    rollupOptions: {
      input: resolve(root, "entrance.html"),
      output: {
        assetFileNames: "entrance-assets/[name]-[hash][extname]",
        chunkFileNames: "entrance-assets/[name]-[hash].js",
        entryFileNames: "entrance-assets/[name]-[hash].js",
      },
    },
  },
});
