// Deployment settings. The container entrypoint (docker-entrypoint.sh)
// overwrites this file at startup. In `vite dev` it stays empty and the app
// uses Vite's build-time env instead (src/lib/runtimeEnv.ts).
window.__ENV__ = {};
