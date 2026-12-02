#!/usr/bin/env node
import { MockVideohubServer } from './server.js';

const port = process.env.PORT ? parseInt(process.env.PORT, 10) : 9990;
const uniqueId = process.env.MOCK_UNIQUE_ID || 'LOCAL-MOCK-SIMULATOR-001';
const server = new MockVideohubServer({ port, uniqueId });

async function main() {
  try {
    const boundPort = await server.start();
    console.log(`[mock-videohub] Listening on port ${boundPort}`);
    console.log(`[mock-videohub] Streaming 40x40 12G prelude on connect.`);
    console.log(`[mock-videohub] Press Ctrl+C to terminate.`);

    process.on('SIGINT', async () => {
      console.log('\n[mock-videohub] Shutting down...');
      await server.stop();
      process.exit(0);
    });
  } catch (err) {
    console.error('[mock-videohub] Failed to start:', err);
    process.exit(1);
  }
}

main();
