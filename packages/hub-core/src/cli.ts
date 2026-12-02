#!/usr/bin/env node
import { HubSession } from './hub-session.js';
import { NodeTcpTransport } from './transport.js';

const targetHost = process.argv[2] || '127.0.0.1';
const targetPort = parseInt(process.argv[3] || '9990', 10);

console.log(`[hub-cli] Connecting to ${targetHost}:${targetPort}...`);

const session = new HubSession({ transport: new NodeTcpTransport() });

session.onStateChange((state) => {
  console.log(`[hub-cli] State changed: -> ${state}`);
  if (state === 'READY') {
    const hubState = session.getHubState();
    console.log(`[hub-cli] === CONNECTED VIDEHUB ===`);
    console.log(`  Model: ${hubState.device.modelName}`);
    console.log(`  Unique ID: ${hubState.device.uniqueId}`);
    console.log(`  Inputs: ${hubState.device.videoInputs}`);
    console.log(`  Outputs: ${hubState.device.videoOutputs}`);
    console.log(`  Take Mode: ${hubState.takeModeGlobal}`);
    console.log(`=================================`);
  }
});

session.onHubStateUpdate((state) => {
  if (state.ready) {
    console.log(
      `[hub-cli] State update: ${state.routing.filter((r) => r !== null).length} active routes`
    );
  }
});

session.connect(targetHost, targetPort).catch((err) => {
  console.error(`[hub-cli] Fatal connection failure:`, err.message);
  process.exit(1);
});

process.on('SIGINT', async () => {
  console.log('\n[hub-cli] Disconnecting...');
  await session.disconnect();
  process.exit(0);
});
