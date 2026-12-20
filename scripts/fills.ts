/** Saves the example trades for the fill X-ray to public/data/fills.json. Run by hand: npm run fills */
import { writeFile } from 'node:fs/promises'
import { xray, type Example } from '../src/xray.ts'

/** Slow and rate limited, but it has every transaction. Browsers aren't allowed to call it. */
const NODE = 'https://api.mainnet-beta.solana.com'

const EXAMPLES: [label: string, signature: string][] = [
  ['SOL sale', '5Mupw9u6rjTaG86CHLUqv3Wqt7g1D6vRNXXQ3udSmDubA2Y39kn6YpyhZ8ZU1SL2DhqhcX1vtabar72nxVjmjNzY'],
  ['SOL buy', '4jTXYx4M26nsAq44ZcR7FLtHwt5VuqsfM9dX8afuEtKneyRgJ9J3DeYoWiTYaTMxBdMD7KMZrR93KwHnGZ9nCLQV'],
  ['Bitcoin sale', '3g94KPHhuYWe6HZ6hKBrHAEEooNEfYZ8CWtWznc86ZxvrDvtLwEJ9JVb4e23XipViRtcCHirvBoiiHwfSTBrh8Bz'],
  ['Stock buy', '3vAnD8MrUPdC2gXXjXaRWckTZatWM5utN19TJufMynonPZy9fgxjMuQe9HpzmkJ37YgPchfRpDEKUa1otF4wNUat'],
  ['Limit payout', '42pxXKKQDidXfGRSo4q8TvUfEdSXGt5T5fkwEmaZ8EgjsQoN2zqeetsnMqvPTR91gshGxE1vjdPakxmYHDtiqSW6'],
  ['Failed swap', '5McqeQymHyUL5s8gdvSrnCt9zKnkZNqjFscsUeYNjRd84TyatPH64FXymcfLFcsdQ1DB2cZoU3ZSNhPLidyPVgUp'],
]

const saved: Example[] = []
for (const [label, signature] of EXAMPLES) {
  for (let tries = 1; ; tries++) {
    try {
      const found = await xray(signature, NODE, AbortSignal.timeout(30_000))
      if (found.marketError) throw new Error(found.marketError)
      saved.push({ label, ...found })
      console.log(label, JSON.stringify({ ...found, market: found.market && { ...found.market, seconds: found.market.seconds.length } }))
      break
    } catch (e) {
      if (tries === 6) throw e
      await new Promise((r) => setTimeout(r, 2_000 * tries))
    }
  }
}
await writeFile(new URL('../public/data/fills.json', import.meta.url), `${JSON.stringify(saved)}\n`)
