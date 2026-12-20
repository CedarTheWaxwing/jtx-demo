/** Enough of Solana's address maths to work out the account JTX opens for a wallet's fees. */

const ALPHABET = '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz'
const P = 2n ** 255n - 19n

export function decode58(text: string): Uint8Array {
  let n = 0n
  for (const c of text) {
    const digit = ALPHABET.indexOf(c)
    if (digit < 0) throw new Error(`"${c}" can't be in a Solana address`)
    n = n * 58n + BigInt(digit)
  }
  const bytes = new Uint8Array(32)
  for (let i = 31; i >= 0; i--, n >>= 8n) bytes[i] = Number(n & 255n)
  return bytes
}

export function encode58(bytes: Uint8Array): string {
  let n = 0n
  for (const b of bytes) n = (n << 8n) | BigInt(b)
  let text = ''
  for (; n; n /= 58n) text = ALPHABET[Number(n % 58n)] + text
  for (const b of bytes) {
    if (b) break
    text = `1${text}`
  }
  return text
}

const mod = (n: bigint) => ((n % P) + P) % P

function pow(base: bigint, exponent: bigint): bigint {
  let result = 1n
  for (let b = mod(base), e = exponent; e; e >>= 1n, b = (b * b) % P) if (e & 1n) result = (result * b) % P
  return result
}

const D = mod(-121665n * pow(121666n, P - 2n))

/** Whether the bytes are a point on ed25519. An address owned by a program never is. */
function onCurve(bytes: Uint8Array): boolean {
  let y = 0n
  for (let i = 31; i >= 0; i--) y = (y << 8n) | BigInt(i === 31 ? bytes[i] & 127 : bytes[i])
  const y2 = (y * y) % P
  const x2 = mod((y2 - 1n) * pow(D * y2 + 1n, P - 2n))
  return x2 === 0n || pow(x2, (P - 1n) / 2n) === 1n
}

/** The address a program owns for these seeds. */
export async function programAddress(seeds: Uint8Array[], program: string): Promise<string> {
  const tail = [...decode58(program), ...new TextEncoder().encode('ProgramDerivedAddress')]
  const head = seeds.flatMap((s) => [...s])
  for (let bump = 255; bump >= 0; bump--) {
    const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', new Uint8Array([...head, bump, ...tail])))
    if (!onCurve(hash)) return encode58(hash)
  }
  throw new Error('No address for these seeds')
}
