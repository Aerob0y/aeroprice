/** Run scripts/demo-results.ts through Vite (it uses the app's own modules), with no extra dependency. */
import { createServer } from "vite";
const server = await createServer({ configFile: false, logLevel: "warn", server: { middlewareMode: true, hmr: false, watch: null }, appType: "custom", optimizeDeps: { noDiscovery: true, include: [] } });
try {
  await server.ssrLoadModule("/scripts/demo-results.ts");
} finally {
  await server.close();
}
