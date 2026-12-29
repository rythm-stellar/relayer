# relayer

The backend for [Rythm](https://github.com/rythm-stellar/app): it completes cross-chain USDC transfers in both
directions between Stellar and other chains, and pays the network fees so users don't need gas tokens.

| Direction | What the relayer does | Status |
|---|---|---|
| **Into Stellar** (EVM chain to Stellar) | Waits for Circle's attestation, then calls `mint_and_forward` on Circle's Stellar forwarder, paying the XLM fee | Implemented, tested against fakes |
| **Out of Stellar** (Stellar to EVM chain) | Waits for Circle's attestation, then calls `receiveMessage` on the destination chain, paying its gas | Planned |
| **Fee sponsorship on Stellar** | Wraps a user's signed burn in a fee-bump transaction; sponsors trustline reserves for new users | Planned |

The rest of this README describes the part that exists today, delivery into Stellar.

When someone sends USDC to Stellar with Circle's CCTP V2, the burn on the source chain is only half the
transfer. Someone must then wait for Circle's attestation and call `mint_and_forward` on Circle's Stellar
`CctpForwarder`. That call costs XLM, which a user arriving from Base or Arbitrum usually doesn't have. This
service makes that call for them. It is built on [`@cctp-sdk/stellar`](https://github.com/rythm-stellar/cctp_sdk/tree/main/packages/stellar).

The relayer can't redirect funds. Circle attests the recipient as part of the message, and the relayer refuses
any message that isn't addressed to Stellar through Circle's forwarder before it spends a fee. Relaying is also
permissionless: if this service is down, anyone can deliver the same message.

**Status: pre-alpha, testnet only.** `RpcInvoker`, the SDK's live Soroban path, has not yet completed a real transfer.

## API

| Method | Path | Body / result |
|---|---|---|
| `GET` | `/health` | `{ ok, network, relayerAccount }` |
| `POST` | `/relays` | Body `{ burnTxHash, sourceDomain }`. Returns the job (`202`). Submitting the same burn again returns the existing job; a failed job is retried. |
| `GET` | `/relays/:burnTxHash` | The job: `status` (`queued`, `relaying`, `complete`, `failed`), `mintTx`, `amount`, `error`, `failedStep` |

`sourceDomain` is the CCTP domain of the source chain (Ethereum 0, Avalanche 1, Optimism 2, Arbitrum 3,
Base 6, Polygon 7).

## Run it

```bash
pnpm install
cp .env.example .env   # set STELLAR_SECRET
pnpm dev
```

The fee-paying account needs XLM. On testnet, fund it with friendbot:
`curl "https://friendbot.stellar.org?addr=<G...>"`. `pnpm dev` and `pnpm start` read `.env` if it exists.

## How it works

- [`src/index.ts`](src/index.ts) builds a `StellarRelayer` from the SDK: an `IrisClient` for attestations, an
  `RpcInvoker` and a `KeypairSigner` for the fee account.
- [`src/jobs.ts`](src/jobs.ts) runs relays in the background, a few at a time.
- [`src/app.ts`](src/app.ts) is the HTTP API ([Hono](https://hono.dev)).

Jobs are kept in memory. A restart forgets them, which is safe because the relay checks Circle's nonce before
minting, so submitting the burn again finishes it without minting twice.

## Known gaps

- Jobs and relay progress are in memory only; they need a persistent store.
- The fee account's key is read from the environment. Real funds need a KMS-backed `Signer`.
- No rate limiting, so anyone who can reach the API can make it relay valid Stellar-bound burns (which only
  costs it fees).
- Delivery out of Stellar to EVM chains, fee-bump sponsorship and sponsored reserves are not built yet.
- Plain USDC delivery only. Delivery through the `cctp-receiver` contract (swap or deposit on arrival) is not wired up.

## Develop

```bash
pnpm typecheck
pnpm test
```

## License

MIT
