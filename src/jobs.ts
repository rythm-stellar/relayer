import type { RelayResult } from "@cctp-sdk/stellar";

export type JobStatus = "queued" | "relaying" | "complete" | "failed";

export interface Job {
  burnTxHash: `0x${string}`;
  sourceDomain: number;
  status: JobStatus;
  createdAt: number;
  updatedAt: number;
  mintTx?: string;
  consumerTx?: string;
  /** Amount in the message, 6-decimal USDC base units, as a string. */
  amount?: string;
  error?: string;
  /** Step that failed: validate, attestation, mint or consumer. */
  failedStep?: string;
}

/** Runs one relay to completion. `StellarRelayer.relay` in production, a fake in tests. */
export type RelayFn = (burnTxHash: `0x${string}`, sourceDomain: number) => Promise<RelayResult>;

/**
 * Tracks relay jobs and runs at most `maxConcurrent` at once.
 *
 * Jobs are kept in memory, so a restart forgets them. That is safe: the relay
 * itself is idempotent (it checks Circle's nonce before minting), so the app
 * can simply submit the burn again. A persistent store is a tracked issue.
 */
export class JobQueue {
  private jobs = new Map<string, Job>();
  private waiting: string[] = [];
  private running = 0;

  constructor(private relay: RelayFn, private maxConcurrent = 4) {}

  /** Start a relay, or return the existing job. A failed job is retried. */
  submit(burnTxHash: `0x${string}`, sourceDomain: number): Job {
    const key = burnTxHash.toLowerCase();
    const existing = this.jobs.get(key);
    if (existing && existing.status !== "failed") return existing;

    const now = Date.now();
    const job: Job = { burnTxHash: key as `0x${string}`, sourceDomain, status: "queued", createdAt: now, updatedAt: now };
    this.jobs.set(key, job);
    this.waiting.push(key);
    this.pump();
    return job;
  }

  get(burnTxHash: string): Job | undefined {
    return this.jobs.get(burnTxHash.toLowerCase());
  }

  private pump() {
    while (this.running < this.maxConcurrent && this.waiting.length > 0) {
      const key = this.waiting.shift()!;
      const job = this.jobs.get(key);
      if (!job) continue;
      this.running++;
      this.run(job).finally(() => {
        this.running--;
        this.pump();
      });
    }
  }

  private async run(job: Job) {
    this.update(job, { status: "relaying" });
    try {
      const r = await this.relay(job.burnTxHash, job.sourceDomain);
      this.update(job, { status: "complete", mintTx: r.mintTx, consumerTx: r.consumerTx, amount: r.amount.toString() });
    } catch (err) {
      const e = err as Error & { step?: string };
      this.update(job, { status: "failed", error: e.message?.slice(0, 500) ?? "unknown error", failedStep: e.step });
    }
  }

  private update(job: Job, patch: Partial<Job>) {
    Object.assign(job, patch, { updatedAt: Date.now() });
  }
}
