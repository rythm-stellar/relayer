import { Hono } from "hono";
import { cors } from "hono/cors";
import { z } from "zod";
import { STELLAR_CCTP_DOMAIN } from "@cctp-sdk/stellar";
import type { JobQueue } from "./jobs.js";

const TxHash = z.string().regex(/^0x[0-9a-fA-F]{64}$/, "burnTxHash must be a 32-byte hex transaction hash");

const RelayRequest = z.object({
  burnTxHash: TxHash,
  // CCTP domains are small integers. Stellar itself is never a source here.
  sourceDomain: z.number().int().min(0).max(1000).refine((d) => d !== STELLAR_CCTP_DOMAIN, "source can't be Stellar"),
});

export interface AppDeps {
  jobs: JobQueue;
  network: "testnet" | "mainnet";
  /** Public key of the account paying fees, shown on /health. */
  relayerAccount: string;
  allowedOrigins: string[];
}

export function createApp({ jobs, network, relayerAccount, allowedOrigins }: AppDeps) {
  const app = new Hono();
  app.use("*", cors({ origin: allowedOrigins }));

  app.get("/health", (c) => c.json({ ok: true, network, relayerAccount }));

  /** Ask the relayer to deliver a burn to Stellar. Safe to call more than once. */
  app.post("/relays", async (c) => {
    const body = RelayRequest.safeParse(await c.req.json().catch(() => null));
    if (!body.success) return c.json({ error: body.error.issues.map((i) => i.message).join("; ") }, 400);
    const job = jobs.submit(body.data.burnTxHash as `0x${string}`, body.data.sourceDomain);
    return c.json(job, 202);
  });

  app.get("/relays/:burnTxHash", (c) => {
    const hash = TxHash.safeParse(c.req.param("burnTxHash"));
    if (!hash.success) return c.json({ error: hash.error.issues[0].message }, 400);
    const job = jobs.get(hash.data);
    return job ? c.json(job) : c.json({ error: "not found" }, 404);
  });

  return app;
}
