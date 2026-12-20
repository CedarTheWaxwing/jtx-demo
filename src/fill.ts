import { decode58, programAddress } from './pda.ts'
import { USDC } from './tokens.ts'

export const SOL = 'So11111111111111111111111111111111111111112'
export const USDT = 'Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB'

const JTX = 'JTXJTXfr1wVRMEzqiPhXUr69zJtfGuLh5qEiXG772Zj'
/** Runs JTX's automated orders. It has the same upgrade authority as the main program. */
const JTX_ORDERS = '22ERjZdE7ayKt9cYdrmiFLDgyjd5hYSULiRwxK3NFTqN'
/** Accounts every limit order and every fee collection names. */
const LIMIT_CONFIG = 'G4Uox13YoTfEmwXXREaQcVrd9ynHukebpog1Ec7FbTP9'
const FEE_CONFIG = 'FGXcb31VnfQPa7PVoy1UUdsmY1W3Y44Drhrn8MENo3a9'

const ROUTERS: Record<string, string> = {
  JUP6LkbZbjS1jKKwapdHNy74zcZ3tLUZoi5QNyVTaV4: 'Jupiter',
  T1TANpTeScyeqVzzgNViGDNrkQ6qHz9KrSBS4aNXvGT: 'Titan',
  DF1ow4tspfHX9JwWJsAb9epbkA8hmpSEAtxXy1V27QBH: 'DFlow',
}

const VENUES: Record<string, string> = {
  whirLbMiicVdio4qvUfM5KAg6Ct8VwpYzGff3uctyCc: 'Orca',
  CAMMCzo5YL8w4VFF8KVHrK22GGUsp5VTaW7grrKgrWqK: 'Raydium',
  '675kPX9MHTjS2zt1qfr1NYHuzeLXfQM9H24wFSUt1Mp8': 'Raydium',
  CPMMoo8L3F4NbTegBCKVNunggL7H1ZpdTHKxQB5qKP1C: 'Raydium',
  LBUZKhRxPF3XUpBCjp4YzTKgLccjZhTSDM9YuVaPwxo: 'Meteora',
  cpamdpZCGKUy5JxQXB4dcpGPiikHawvSWAd6mEn1sGG: 'Meteora',
  MNFSTqtC93rEfYHB6hF82sKdZpUDFWkViLByLd1k1Ms: 'Manifest',
  pAMMBay6oceH9fJKBRHGP5D4bD4sWpmSwMn52FMfXEA: 'PumpSwap',
}

/** Wallets that only take Jito tips. */
const TIP_ACCOUNTS = new Set([
  '96gYZGLnJYVFmbjzopPSU6QiEV5fGqZNyN9nmNhvrZU5',
  'HFqU5x63VTqvQss8hp11i4wVV8bD44PvwucfZ2bU7gRe',
  'Cw8CFyM9FkoMi7K7Crf6HNQqf4uEMzpKw6QNghXLvLkY',
  'ADaUMid9yfUytqMBgopwjb2DTLSokTSzL1zt6iGPaS49',
  'DfXygSm4jCyNCybVYYK6DwvWqjKee8pbDmJGcLWNDXjh',
  'ADuUkR4vqLUMWXxW9gh6D6L8pMSawimctcNZ5pGwDcEt',
  'DttWaMuVvTiduZRnguLF7jNxTgiMBZ1hyAumKUiL2KRL',
  '3AVi9Tg9Uo68tJfuvoKvqKNWKkC5wPdSSdeBnizKZ6jT',
])

interface Instruction {
  programId: string
  accounts?: string[]
  parsed?: { type?: string; info?: { source?: string; destination?: string; lamports?: number } }
}

interface TokenBalance {
  accountIndex: number
  mint: string
  owner?: string
  uiTokenAmount: { amount: string; decimals: number }
}

/** The parts read from a node's `getTransaction` answer, in its `jsonParsed` form. */
export interface RawTransaction {
  blockTime: number
  transaction: {
    signatures: string[]
    message: { accountKeys: { pubkey: string; signer: boolean }[]; instructions: Instruction[] }
  }
  meta: {
    err: unknown
    fee: number
    preBalances: number[]
    postBalances: number[]
    preTokenBalances?: TokenBalance[] | null
    postTokenBalances?: TokenBalance[] | null
    innerInstructions?: { instructions: Instruction[] }[] | null
    logMessages?: string[] | null
  }
}

export interface Leg {
  mint: string
  amount: number
}

export interface Fill {
  signature: string
  /** When its block was made, to the second. */
  at: number
  kind: 'swap' | 'limit-placed' | 'limit-step' | 'fee-sweep' | 'other'
  /** The wallet's own JTX fee account is part of the transaction, or JTX's program ran. */
  jtx: boolean
  /** Sent by JTX's order program: Smart Fill, TWAP and the like. */
  automated: boolean
  /** Why it failed, in words. Null when it went through. */
  error: string | null
  paid: Leg | null
  got: Leg | null
  fee: (Leg & { bps: number }) | null
  router: string | null
  /** Places the route traded that are on the list above. There may be others. */
  venues: string[]
  /** SOL spent besides the trade. The deposit for new token accounts comes back when they are closed. */
  network: { fee: number; tip: number; deposit: number } | null
}

const feeUser = (wallet: string) => programAddress([new TextEncoder().encode('fee-user'), decode58(wallet)], JTX)

/** Reads what a transaction did for the wallet that traded. Everything comes from the transaction itself. */
export async function readFill(t: RawTransaction): Promise<Fill> {
  const { meta } = t
  const keys = t.transaction.message.accountKeys.map((k) => k.pubkey)
  const signers = t.transaction.message.accountKeys.filter((k) => k.signer).map((k) => k.pubkey)
  const outer = t.transaction.message.instructions
  const all = [...outer, ...(meta.innerInstructions ?? []).flatMap((i) => i.instructions)]
  const programs = new Set(all.map((i) => i.programId))
  const named = new Set(all.filter((i) => i.programId === JTX).flatMap((i) => i.accounts ?? []))
  const before = meta.preTokenBalances ?? []
  const after = meta.postTokenBalances ?? []

  /** Change in each token an address holds, across all of its accounts. */
  const changes = (owner: string): Map<string, number> => {
    const raw = new Map<string, { units: bigint; decimals: number }>()
    const add = (list: TokenBalance[], sign: bigint) => {
      for (const b of list) {
        if (b.owner !== owner) continue
        const had = raw.get(b.mint)?.units ?? 0n
        raw.set(b.mint, { units: had + sign * BigInt(b.uiTokenAmount.amount), decimals: b.uiTokenAmount.decimals })
      }
    }
    add(after, 1n)
    add(before, -1n)
    return new Map([...raw].filter(([, v]) => v.units).map(([mint, v]) => [mint, Number(v.units) / 10 ** v.decimals]))
  }

  const base = {
    signature: t.transaction.signatures[0],
    at: t.blockTime * 1000,
    automated: programs.has(JTX_ORDERS),
    error: meta.err ? failure(meta.err, meta.logMessages ?? []) : null,
    router: [...programs].map((p) => ROUTERS[p]).find(Boolean) ?? null,
    venues: [...new Set([...programs].map((p) => VENUES[p]).filter(Boolean))],
  }
  const nothing = { paid: null, got: null, fee: null, network: null }

  if (named.has(FEE_CONFIG)) return { ...base, ...nothing, kind: 'fee-sweep', jtx: true }

  const whole = JSON.stringify([t.transaction, before, after])
  const trader = signers.find((s) => [...changes(s).keys()].some((m) => m !== SOL)) ?? signers[0]
  const feeOwner = await feeUser(trader)
  const jtx = programs.has(JTX) || programs.has(JTX_ORDERS) || whole.includes(feeOwner)

  const moved = changes(trader)
  const sol = solSide(t, keys, trader, all, moved.get(SOL) ?? 0)
  moved.delete(SOL)
  const spent = { fee: sol.fee, tip: sol.tip, deposit: sol.deposit }

  if (named.has(LIMIT_CONFIG)) {
    const out = [...moved].find(([, v]) => v < 0)
    const paid = out ? { mint: out[0], amount: -out[1] } : named.has(trader) && sol.traded < -0.001 ? { mint: SOL, amount: -sol.traded } : null
    if (paid && !meta.err) return { ...base, ...nothing, kind: 'limit-placed', jtx: true, paid }
    return { ...base, ...nothing, kind: 'limit-step', jtx: true, ...(await payout(named, changes, t, keys)) }
  }
  if (meta.err) return { ...base, ...nothing, kind: base.router || base.automated ? 'swap' : 'other', jtx, network: { ...spent, tip: 0, deposit: 0 } }

  // A swap between two tokens barely moves SOL; with only one token, SOL is the other side.
  const sides = [...moved]
  if (sides.length === 1) sides.push([SOL, sol.traded])
  const out = sides.filter(([, v]) => v < 0)
  const back = sides.filter(([, v]) => v > 0)
  if (out.length !== 1 || back.length !== 1) return { ...base, ...nothing, kind: 'other', jtx }
  const paid = { mint: out[0][0], amount: -out[0][1] }
  const got = { mint: back[0][0], amount: back[0][1] }
  const charged = [...changes(feeOwner)].find(([mint, v]) => v > 0 && (mint === paid.mint || mint === got.mint))
  const fee = charged && {
    mint: charged[0],
    amount: charged[1],
    // On what went in, or on what came out before the fee was taken.
    bps: (charged[1] / (charged[0] === paid.mint ? paid.amount : got.amount + charged[1])) * 10_000,
  }
  return { ...base, kind: 'swap', jtx, paid, got, fee: fee ?? null, network: spent }
}

/** The wallet's SOL change, split into what was traded and what the transaction itself cost. */
function solSide(t: RawTransaction, keys: string[], wallet: string, all: Instruction[], wrapped: number) {
  const { preBalances: pre, postBalances: post, fee } = t.meta
  const at = keys.indexOf(wallet)
  const paysFee = at === 0
  const tip = all
    .filter((i) => i.parsed?.type === 'transfer' && i.parsed.info?.source === wallet && TIP_ACCOUNTS.has(i.parsed.info.destination ?? ''))
    .reduce((sum, i) => sum + (i.parsed?.info?.lamports ?? 0), 0)
  const opened = paysFee ? pre.reduce((sum, p, i) => (i && !p ? sum + post[i] : sum), 0) : 0
  // A wrapped SOL account that was opened here holds traded SOL as well as its deposit.
  const wrappedOpened = (t.meta.postTokenBalances ?? [])
    .filter((b) => b.mint === SOL && !pre[b.accountIndex])
    .reduce((sum, b) => sum + Number(b.uiTokenAmount.amount), 0)
  const deposit = Math.max(0, opened - wrappedOpened)
  const closedDeposit = paysFee
    ? pre.reduce((sum, p, i) => {
        if (!i || !p || post[i]) return sum
        const b = (t.meta.preTokenBalances ?? []).find((x) => x.accountIndex === i)
        return b?.owner === wallet ? sum + p - (b.mint === SOL ? Number(b.uiTokenAmount.amount) : 0) : sum
      }, 0)
    : 0
  const traded = (post[at] - pre[at] + (paysFee ? fee : 0) + tip + deposit - closedDeposit) / 1e9 + wrapped
  return { traded, fee: paysFee ? fee / 1e9 : 0, tip: tip / 1e9, deposit: deposit / 1e9 }
}

/** What a limit order paid out, and JTX's fee on it. The wallet isn't a signer, so it is found by its fee account. */
async function payout(named: Set<string>, changes: (owner: string) => Map<string, number>, t: RawTransaction, keys: string[]): Promise<Partial<Fill>> {
  for (const wallet of named) {
    const feeOwner = await feeUser(wallet).catch(() => '')
    if (!named.has(feeOwner)) continue
    const token = [...changes(wallet)].find(([, v]) => v > 0)
    const i = keys.indexOf(wallet)
    const got = token ? { mint: token[0], amount: token[1] } : { mint: SOL, amount: (t.meta.postBalances[i] - t.meta.preBalances[i]) / 1e9 }
    const fee = changes(feeOwner).get(got.mint)
    if (got.amount <= 0) return {}
    return { got, fee: fee ? { mint: got.mint, amount: fee, bps: (fee / (got.amount + fee)) * 10_000 } : null }
  }
  return {}
}

/** Why a transaction failed, from the node's error and the programs' own logs. */
export function failure(err: unknown, logs: string[]): string {
  if (typeof err === 'string') {
    if (err === 'MaxLoadedAccountsDataSizeExceeded') return 'It needed to load more data than its own limit allowed, so it was turned away before running.'
    return `Solana rejected it: ${words(err)}.`
  }
  const said = logs.findLast((l) => l.includes('Error Message: '))?.split('Error Message: ')[1]
  const text = logs.join('\n')
  if (/Slippage ?(Tolerance|Limit)? ?Exceeded|LessThanMinimumAmountOut|custom program error: 0x1771/i.test(text))
    return 'The price moved past the slippage limit before it ran, so nothing was traded.'
  if (said) return `The program stopped it: ${said.replace(/\.$/, '')}.`
  const code = logs.findLast((l) => l.includes('custom program error: '))?.split('custom program error: ')[1]
  if (code) return `A program stopped it with code ${Number(code)}, which isn't explained in the transaction.`
  return 'A program stopped it, without saying why.'
}

const words = (name: string) => name.replace(/([a-z])([A-Z])/g, '$1 $2').toLowerCase()

/** Coins with a one-second USDC market on Binance, by the Solana token that stands for them. */
export const PRICED: Record<string, string> = {
  [SOL]: 'SOL',
  cbbtcf3aa214zXHbiAZQwf4122FBYbraNdFqgw4iMij: 'BTC',
  '7vfCXTUXx5WJV5JADk17DUJ4ksgau7utNKj4b963voxs': 'ETH',
  '98sMhvDwXj1RQi5c5Mndm3vPe9cBqPrbLaufMXFNMh5g': 'HYPE',
}

const DOLLARS: Record<string, string> = { [USDC.mint]: 'USDC', [USDT]: 'USDT' }

export interface Priced {
  side: 'buy' | 'sell'
  /** The token that was bought or sold, and how much. */
  mint: string
  size: number
  /** Dollars that changed hands, fee included. */
  dollars: number
  price: number
  /** The Binance market to compare with, when there is one. */
  market: string | null
}

/** A trade against USDC or USDT as a buy or sell at a price. Null for any other pair. */
export function priced({ paid, got }: Pick<Fill, 'paid' | 'got'>): Priced | null {
  if (!paid || !got) return null
  const buy = DOLLARS[paid.mint]
  const sell = DOLLARS[got.mint]
  if (Boolean(buy) === Boolean(sell)) return null
  const [coin, cash] = buy ? [got, paid] : [paid, got]
  return {
    side: buy ? 'buy' : 'sell',
    mint: coin.mint,
    size: coin.amount,
    dollars: cash.amount,
    price: cash.amount / coin.amount,
    market: PRICED[coin.mint] ? `${PRICED[coin.mint]}${buy ?? sell}` : null,
  }
}

/** Cost against a market price in bps, fee included. Above zero is worse than the market. */
export const costBps = (p: Pick<Priced, 'side' | 'price'>, market: number): number =>
  (p.side === 'buy' ? p.price / market - 1 : 1 - p.price / market) * 10_000
