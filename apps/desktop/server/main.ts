import * as path from 'node:path';
import { startWebServer } from './web-server.js';

// Standalone server, used by the Docker image.
const env = process.env;
const port = Number(env.PORT || 8080);
const host = env.HOST || '0.0.0.0';
const root = path.resolve(env.WEB_ROOT || path.join(__dirname, '..', 'public'));
const dataDir = path.resolve(env.DATA_DIR || '/data');
const imagePackDir = path.resolve(env.IMAGE_PACK_DIR || path.join(dataDir, 'image-pack'));
const allowedPorts = (env.VIDEOHUB_PORTS || '9990').split(',').map(Number).filter(Boolean);
const requireLogin = env.REQUIRE_LOGIN !== 'false';

startWebServer({
  root,
  host,
  port,
  imagePackDirs: [imagePackDir],
  allowedPorts,
  dataDir,
  requireLogin,
  defaultPassword: env.ADMIN_PASSWORD || 'admin',
  discovery: env.DISCOVERY !== 'false',
  log: (msg) => console.log(`[bridge] ${msg}`),
})
  .then(() => {
    console.log(`Macros for Videohub on http://${host}:${port}`);
    console.log(`Data: ${dataDir}. Login ${requireLogin ? 'required' : 'off'}.`);
  })
  .catch((err: Error) => {
    console.error(err.message);
    process.exit(1);
  });

for (const sig of ['SIGINT', 'SIGTERM'] as const) process.on(sig, () => process.exit(0));
