import { z } from "zod";
import { STELLAR_MAINNET, STELLAR_TESTNET, IRIS_MAINNET, IRIS_SANDBOX, type StellarCctpNetwork } from "@cctp-sdk/stellar";

const Env = z.object({
  NETWORK: z.enum(["testnet", "mainnet"]).default("testnet"),
  /** Secret key of the Stellar account that pays relay fees. Fund it with XLM. */
  STELLAR_SECRET: z.string().startsWith("S", "STELLAR_SECRET must be a Stellar secret key (S...)"),
  STELLAR_RPC_URL: z.string().url().optional(),
  /** Required on mainnet: the SDK doesn't ship a verified mainnet MessageTransmitter yet. */
  MESSAGE_TRANSMITTER: z.string().optional(),
  PORT: z.coerce.number().int().positive().default(8787),
  /** Comma-separated origins allowed to call the API (the app's URL). */
  ALLOWED_ORIGINS: z.string().default("http://localhost:3000"),
  /** Relays running at once. Each one can wait minutes for Circle's attestation. */
  MAX_CONCURRENT: z.coerce.number().int().positive().default(4),
});

export interface Config {
  network: StellarCctpNetwork;
  networkName: "testnet" | "mainnet";
  secret: string;
  rpcUrl: string;
  irisUrl: string;
  port: number;
  allowedOrigins: string[];
  maxConcurrent: number;
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const e = Env.parse(env);
  const isMainnet = e.NETWORK === "mainnet";
  const base = isMainnet ? STELLAR_MAINNET : STELLAR_TESTNET;
  const network: StellarCctpNetwork = {
    ...base,
    ...(e.MESSAGE_TRANSMITTER ? { messageTransmitter: e.MESSAGE_TRANSMITTER } : {}),
  };
  if (!network.messageTransmitter) {
    throw new Error(`MESSAGE_TRANSMITTER is required on ${e.NETWORK}: the SDK has no verified address for it`);
  }
  return {
    network,
    networkName: e.NETWORK,
    secret: e.STELLAR_SECRET,
    rpcUrl: e.STELLAR_RPC_URL ?? (isMainnet ? "https://mainnet.sorobanrpc.com" : "https://soroban-testnet.stellar.org"),
    irisUrl: isMainnet ? IRIS_MAINNET : IRIS_SANDBOX,
    port: e.PORT,
    allowedOrigins: e.ALLOWED_ORIGINS.split(",").map((s) => s.trim()).filter(Boolean),
    maxConcurrent: e.MAX_CONCURRENT,
  };
}
