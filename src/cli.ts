// mnemos CLI
//   npm run cli -- verify <action_id>          check one receipt end to end
//   npm run cli -- replay <action_id> [--drop m3,m4]
//   npm run cli -- chain                       verify the whole hash chain
//   npm run cli -- seal                        seal closed periods now (and retry anchors)
//   npm run cli -- shred <action_id>           delete the args (crypto-shred); hashes stay
//   npm run cli -- deploy-local                deploy SealAnchor to a local Hardhat node and wire it up
// verify/chain/seal/shred work on the data directory directly; replay needs the server running.
import { readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { createPublicClient, createWalletClient, http, defineChain, type Hex } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { DATA, shredBlob } from "./store.ts";
import { verifyChain } from "./recorder.ts";
import { verifyReceipt } from "./verifier.ts";
import { sealDue, retryAnchors, ANCHOR_ABI, workspaceId } from "./sealer.ts";
import { argsRef } from "./gateway.ts";

const [cmd, arg, ...rest] = process.argv.slice(2);
const URL_ = process.env.MNEMOS_URL || "http://localhost:5940";
const mark = { ok: "✓", fail: "✗", pending: "…", skipped: "-" } as const;

switch (cmd) {
  case "verify": {
    if (!arg) throw new Error("usage: verify <action_id>");
    const r = await verifyReceipt(arg);
    for (const c of r.checks) console.log(`${mark[c.status]} ${c.name.padEnd(16)} ${c.detail}`);
    console.log(r.valid ? "\nVALID" : "\nNOT VALID");
    process.exit(r.valid ? 0 : 1);
  }
  case "replay": {
    if (!arg) throw new Error("usage: replay <action_id> [--drop m3,m4]");
    const i = rest.indexOf("--drop"), drop = i >= 0 ? rest[i + 1].split(",") : [];
    const r = await fetch(`${URL_}/api/replay/${arg}`, { method: "POST", body: JSON.stringify({ drop }) });
    const out: any = await r.json();
    if (!r.ok) { console.error(out.error); process.exit(1); }
    console.log(`mode: ${out.mode} (${out.note})`);
    if (drop.length) console.log(`dropped: ${drop.join(", ")}`);
    console.log(`original: ${JSON.stringify(out.original.decision)}`);
    console.log(`replay:   ${JSON.stringify(out.replay.decision)}`);
    console.log(out.summary);
    break;
  }
  case "chain": {
    const r = verifyChain();
    console.log(r.ok ? `✓ chain intact, ${r.count} receipts` : `✗ broken at seq ${r.broken_at}: ${r.reason}`);
    process.exit(r.ok ? 0 : 1);
  }
  case "seal": {
    console.log(JSON.stringify({ sealed: await sealDue(), anchored: await retryAnchors() }, null, 2));
    break;
  }
  case "shred": {
    if (!arg) throw new Error("usage: shred <action_id>");
    console.log(shredBlob(argsRef(arg)) ? "args shredded; the receipt hash still verifies" : "nothing to shred");
    break;
  }
  case "deploy-local": {
    // Hardhat's first default account. It is a public test key: never use it on a real network.
    const KEY = "0xac0974bec39a17e36ba4a6b4d238ff944bacb478cbed5efcae784d7bf4f2ff80" as Hex;
    const rpc = arg || "http://127.0.0.1:8545";
    const art = JSON.parse(readFileSync(resolve("contracts/artifacts/contracts/SealAnchor.sol/SealAnchor.json"), "utf8"));
    const chain = defineChain({ id: 31337, name: "hardhat", nativeCurrency: { name: "ETH", symbol: "ETH", decimals: 18 }, rpcUrls: { default: { http: [rpc] } } });
    const account = privateKeyToAccount(KEY);
    const wc = createWalletClient({ account, chain, transport: http(rpc) }), pc = createPublicClient({ chain, transport: http(rpc) });
    const hash = await wc.deployContract({ abi: art.abi, bytecode: art.bytecode });
    const address = (await pc.waitForTransactionReceipt({ hash })).contractAddress!;
    await pc.waitForTransactionReceipt({ hash: await wc.writeContract({ address, abi: ANCHOR_ABI, functionName: "registerWorkspace", args: [workspaceId, account.address] }) });
    writeFileSync(join(DATA, "anchor.json"), JSON.stringify({ rpc, address, key: KEY, chainId: 31337, note: "local Hardhat node only" }, null, 2), { mode: 0o600 });
    console.log(`SealAnchor deployed at ${address}, workspace registered, data/anchor.json written. The running server uses it from the next seal.`);
    break;
  }
  default:
    console.log(readFileSync(new URL(import.meta.url), "utf8").split("\n").slice(0, 9).join("\n"));
}
