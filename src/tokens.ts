interface Base {
  symbol: string
  name: string
  /** Pinned, because lookalike tokens share these symbols. Checked against Jupiter's verified list. */
  mint: string
  decimals: number
}

export interface Stock extends Base {
  kind: 'stock'
  /** Ticker of the listed stock or fund the token tracks. */
  underlying: string
}

export interface Crypto extends Base {
  kind: 'crypto'
  /** What the token stands for, as the subtitle says it. */
  about: string
  /** The coin's name in running text. */
  coin: string
  /** Kraken's US dollar market for the coin itself. */
  krakenPair: string
}

export type Token = Stock | Crypto

export const USDC = { mint: 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v', decimals: 6 }

/** The six xStocks with the most liquidity on 2026-12-19: each had over $1.3M, and the next one $0.8M. */
export const STOCKS: Stock[] = [
  { kind: 'stock', symbol: 'SPYx', name: 'SP500 xStock', underlying: 'SPY', mint: 'XsoCS1TfEyfFhfvj8EtZ528L3CaKBDBRqRapnBbDF2W', decimals: 8 },
  { kind: 'stock', symbol: 'NVDAx', name: 'NVIDIA xStock', underlying: 'NVDA', mint: 'Xsc9qvGR1efVDFGLrVsmkzv3qi45LTBjeUKSPmx9qEh', decimals: 8 },
  { kind: 'stock', symbol: 'CRCLx', name: 'Circle xStock', underlying: 'CRCL', mint: 'XsueG8BtpquVJX9LVLLEGuViXUungE6WmK5YZ3p3bd1', decimals: 8 },
  { kind: 'stock', symbol: 'SPCXx', name: 'SpaceX xStock', underlying: 'SPCX', mint: 'Xs3oZwbHvqis4NYcf4YKWmEia2eC84wSiVrcYcTqpH8', decimals: 8 },
  { kind: 'stock', symbol: 'QQQx', name: 'Nasdaq xStock', underlying: 'QQQ', mint: 'Xs8S1uUs1zvS2p7iwtsG3b6fkhpvmwz4GYU3gWAmWHZ', decimals: 8 },
  { kind: 'stock', symbol: 'TSLAx', name: 'Tesla xStock', underlying: 'TSLA', mint: 'XsDoVfqeBukxuZHWhdvWHBhgEHjGNst4MLodqsJHzoB', decimals: 8 },
]

/**
 * Bitcoin is cbBTC rather than Portal WBTC: on 2026-12-19 WBTC had more liquidity listed, but
 * cbBTC was cheaper at $500k and $1M on both sides. Ether is the Portal (Wormhole) token.
 */
export const CRYPTO: Crypto[] = [
  { kind: 'crypto', symbol: 'cbBTC', name: 'Coinbase Wrapped BTC', about: 'bitcoin on Solana', coin: 'bitcoin', krakenPair: 'XBTUSD', mint: 'cbbtcf3aa214zXHbiAZQwf4122FBYbraNdFqgw4iMij', decimals: 8 },
  { kind: 'crypto', symbol: 'SOL', name: 'Solana', about: 'native token', coin: 'SOL', krakenPair: 'SOLUSD', mint: 'So11111111111111111111111111111111111111112', decimals: 9 },
  { kind: 'crypto', symbol: 'HYPE', name: 'Hyperliquid', about: 'HYPE on Solana', coin: 'HYPE', krakenPair: 'HYPEUSD', mint: '98sMhvDwXj1RQi5c5Mndm3vPe9cBqPrbLaufMXFNMh5g', decimals: 9 },
  { kind: 'crypto', symbol: 'ETH', name: 'Ether (Portal)', about: 'ether on Solana', coin: 'ether', krakenPair: 'ETHUSD', mint: '7vfCXTUXx5WJV5JADk17DUJ4ksgau7utNKj4b963voxs', decimals: 8 },
]

export const TOKENS: Token[] = [...STOCKS, ...CRYPTO]
