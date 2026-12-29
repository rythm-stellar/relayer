import { describe, expect, it } from "vitest";
import { createApp } from "./app.js";
import { JobQueue, type RelayFn } from "./jobs.js";

const HASH = `0x${"ab".repeat(32)}` as const;
const tick = () => new Promise((r) => setTimeout(r, 0));

function setup(relay: RelayFn) {
  const jobs = new JobQueue(relay, 2);
  const app = createApp({ jobs, network: "testnet", relayerAccount: "GTEST", allowedOrigins: ["*"] });
  const post = (body: unknown) =>
    app.request("/relays", { method: "POST", body: JSON.stringify(body), headers: { "content-type": "application/json" } });
  return { app, post };
}

describe("relayer API", () => {
  it("relays a burn and reports completion", async () => {
    const { app, post } = setup(async () => ({ status: "complete", mintTx: "m1", mintSkipped: false, amount: 5_000_000n }));
    const res = await post({ burnTxHash: HASH, sourceDomain: 3 });
    expect(res.status).toBe(202);
    await tick();
    const job = await (await app.request(`/relays/${HASH}`)).json();
    expect(job).toMatchObject({ status: "complete", mintTx: "m1", amount: "5000000" });
  });

  it("doesn't start a second relay for the same burn", async () => {
    let calls = 0;
    const { post } = setup(async () => {
      calls++;
      return { status: "complete", mintSkipped: false, amount: 1n };
    });
    await post({ burnTxHash: HASH, sourceDomain: 3 });
    await post({ burnTxHash: HASH.toUpperCase().replace("0X", "0x"), sourceDomain: 3 });
    await tick();
    expect(calls).toBe(1);
  });

  it("records the failed step and retries on resubmit", async () => {
    let calls = 0;
    const { app, post } = setup(async () => {
      calls++;
      throw Object.assign(new Error("attestation not ready"), { step: "attestation" });
    });
    await post({ burnTxHash: HASH, sourceDomain: 3 });
    await tick();
    expect(await (await app.request(`/relays/${HASH}`)).json()).toMatchObject({ status: "failed", failedStep: "attestation" });
    await post({ burnTxHash: HASH, sourceDomain: 3 });
    await tick();
    expect(calls).toBe(2);
  });

  it("rejects bad input", async () => {
    const { post } = setup(async () => ({ status: "complete", mintSkipped: false, amount: 1n }));
    expect((await post({ burnTxHash: "0x123", sourceDomain: 3 })).status).toBe(400);
    expect((await post({ burnTxHash: HASH, sourceDomain: 27 })).status).toBe(400);
    expect((await post(null)).status).toBe(400);
  });
});
