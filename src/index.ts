import { serve } from "@hono/node-server";
import { IrisClient, KeypairSigner, RpcInvoker, StellarRelayer } from "@cctp-sdk/stellar";
import { loadConfig } from "./config.js";
import { JobQueue } from "./jobs.js";
import { createApp } from "./app.js";

const config = loadConfig();
const signer = new KeypairSigner(config.secret);

const relayer = new StellarRelayer({
  network: config.network,
  invoker: new RpcInvoker({ rpcUrl: config.rpcUrl, passphrase: config.network.passphrase, signer }),
  attestations: new IrisClient(config.irisUrl),
  // Fast transfers attest in seconds, standard ones can take ~20 minutes.
  pollIntervalMs: 5000,
  pollMaxAttempts: 360,
});

const jobs = new JobQueue((hash, domain) => relayer.relay(hash, domain), config.maxConcurrent);
const app = createApp({
  jobs,
  network: config.networkName,
  relayerAccount: signer.publicKey(),
  allowedOrigins: config.allowedOrigins,
});

serve({ fetch: app.fetch, port: config.port }, ({ port }) => {
  console.log(`relayer on :${port} (${config.networkName}), paying fees from ${signer.publicKey()}`);
});
