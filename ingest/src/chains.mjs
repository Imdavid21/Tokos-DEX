/**
 * Chain configuration and RPC selection.
 *
 * Every endpoint here is free and keyless. Probe results (2026-11-30) decided the
 * ordering: publicnode and drpc answered; llamarpc returned 403, ankr now demands
 * an API key, and cloudflare-eth refused the request. Ordering is preference, and
 * `rpcClient` falls through the list on failure so one provider going away does
 * not stop a run.
 */

import { createPublicClient, http, fallback } from "viem";

/** Multicall3 is deployed at this address on every chain listed below. */
export const MULTICALL3 = "0xcA11bde05977b3631167028862bE2a173976CA11";

export const CHAINS = {
  1: { name: "Ethereum", slug: "ethereum", llamaKey: "ethereum", rpcs: ["https://ethereum-rpc.publicnode.com", "https://eth.drpc.org", "https://rpc.flashbots.net"] },
  10: { name: "Optimism", slug: "optimism", llamaKey: "optimism", rpcs: ["https://optimism-rpc.publicnode.com", "https://optimism.drpc.org", "https://mainnet.optimism.io"] },
  56: { name: "BNB Chain", slug: "bsc", llamaKey: "bsc", rpcs: ["https://bsc-rpc.publicnode.com", "https://bsc.drpc.org"] },
  100: { name: "Gnosis", slug: "gnosis", llamaKey: "xdai", rpcs: ["https://gnosis-rpc.publicnode.com", "https://gnosis.drpc.org"] },
  130: { name: "Unichain", slug: "unichain", llamaKey: "unichain", rpcs: ["https://unichain-rpc.publicnode.com", "https://unichain.drpc.org"] },
  137: { name: "Polygon", slug: "polygon", llamaKey: "polygon", rpcs: ["https://polygon-bor-rpc.publicnode.com", "https://polygon.drpc.org"] },
  146: { name: "Sonic", slug: "sonic", llamaKey: "sonic", rpcs: ["https://sonic-rpc.publicnode.com", "https://sonic.drpc.org"] },
  8453: { name: "Base", slug: "base", llamaKey: "base", rpcs: ["https://base-rpc.publicnode.com", "https://mainnet.base.org", "https://base.drpc.org"] },
  42161: { name: "Arbitrum", slug: "arbitrum", llamaKey: "arbitrum", rpcs: ["https://arbitrum-one-rpc.publicnode.com", "https://arbitrum.drpc.org"] },
  43114: { name: "Avalanche", slug: "avalanche", llamaKey: "avax", rpcs: ["https://avalanche-c-chain-rpc.publicnode.com", "https://avalanche.drpc.org"] },
  59144: { name: "Linea", slug: "linea", llamaKey: "linea", rpcs: ["https://linea-rpc.publicnode.com", "https://linea.drpc.org"] },
  534352: { name: "Scroll", slug: "scroll", llamaKey: "scroll", rpcs: ["https://scroll-rpc.publicnode.com", "https://scroll.drpc.org"] },
  747474: { name: "Katana", slug: "katana", llamaKey: "katana", rpcs: ["https://rpc.katana.network"] },
  999: { name: "HyperEVM", slug: "hyperevm", llamaKey: "hyperliquid", rpcs: ["https://rpc.hyperliquid.xyz/evm"] },
  9745: { name: "Plasma", slug: "plasma", llamaKey: "plasma", rpcs: ["https://rpc.plasma.to"] },
};

const clients = new Map();

/**
 * A viem client for a chain, with every known free RPC as a fallback and
 * multicall batching on. Batching is what makes thousands of reserve reads
 * cost a handful of requests instead of thousands.
 */
export function rpcClient(chainId) {
  if (clients.has(chainId)) return clients.get(chainId);
  const cfg = CHAINS[chainId];
  if (!cfg) throw new Error(`no chain config for ${chainId}`);
  const client = createPublicClient({
    transport: fallback(
      cfg.rpcs.map((url) => http(url, { timeout: 30_000, retryCount: 2, retryDelay: 400 })),
      { rank: false },
    ),
    // batchSize is calldata bytes per multicall. The default is small, which on a
    // chain with thousands of markets turns into thousands of round trips: Base
    // took 132s at 1KB. Free RPCs accept far larger batches than this.
    batch: { multicall: { batchSize: 80_000, wait: 24 } },
    chain: {
      id: chainId,
      name: cfg.name,
      nativeCurrency: { name: "Ether", symbol: "ETH", decimals: 18 },
      rpcUrls: { default: { http: cfg.rpcs } },
      contracts: { multicall3: { address: MULTICALL3 } },
    },
  });
  clients.set(chainId, client);
  return client;
}

export const chainName = (id) => CHAINS[id]?.name ?? `chain-${id}`;
export const chainSlug = (id) => CHAINS[id]?.slug ?? `chain-${id}`;
export const llamaKey = (id) => CHAINS[id]?.llamaKey ?? null;
