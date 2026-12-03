import { startTunnel } from 'untun';

async function main() {
  const tunnel = await startTunnel({ port: 5173 });
  const url = await tunnel.getURL();
  console.log('====================================');
  console.log('PUBLIC CLOUDFLARE URL:', url);
  console.log('====================================');
}

main().catch(console.error);
