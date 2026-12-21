# Demo

Live slippage for large orders in tokenized stocks and major crypto (bitcoin, SOL, HYPE, ether) on Solana. A static React, TypeScript and Vite site with no backend.

Unofficial, not affiliated with JTX.

## Run it

```
npm install
npm run dev        # http://localhost:5174
npm test
npm run build      # static site in dist/
npm run snapshot   # save closes and one history point now
npm run fills      # save the example trades for the Fills page again
```

## Where the numbers come from

| What | Source | Fetched by |
|---|---|---|
| Slippage | Jupiter `swap/v1/quote` | The browser, one token at a time |
| Share ratio | Jupiter `price/v3`, else the saved on-chain multiplier | The browser, scheduled job |
| Stock closes | Yahoo Finance chart endpoint (undocumented, no CORS) | Scheduled job |
| Crypto comparison | Kraken public order book, best 500 prices a side | The browser |
| Fills: trades | Solana, through publicnode or your own node | The browser |
| Fills: market price | Binance one-second prices | The browser |
| RFQ quote | Backpack `stockIndicativeQuote` (public, no CORS) | Scheduled job |
| History | Jupiter and Backpack, about every 2 hours, kept 30 days | Scheduled job |

- **Slippage** compares each size with a $1k quote on the same side.
- **"Fills only $X"** is the part of an order Jupiter's route could fill. It is not the most you can trade: a smaller order quoted alone can fill more.
- **Share ratio**: xStocks reinvest dividends by raising an on-chain multiplier, so a token can be worth more than one share. Jupiter leaves the ratio out where it is 1.
- **Crypto** has no daily close, so the page shows the gap to Kraken's live price and Kraken's slippage for the same order. Kraken's fees are left out. Bitcoin is cbBTC and ether is the Portal token.
- **RFQ**: only Backpack has a public quote source. Ondo's needs an API key and JTX has no public quote API that we found (checked 2026-12-19).

## Fills

`#fills/<signature>` shows what one JTX trade cost: price, JTX fee, market price that second, router, or why it failed.

- **Which trades are JTX's**: JTX takes its fee into an account whose address is worked out from the trader's wallet (seed `fee-user`). [`src/fill.ts`](src/fill.ts) looks for that account.
- **Cost** is dollars moved divided by tokens moved, against the middle Binance price within 2 seconds, or up to 30 when nobody traded. It works for SOL, cbBTC, ETH and HYPE against USDC or USDT. A few bps on one trade can be noise.
- **Not covered**: a market price for stocks, a limit order's fill price (it is in another transaction), and the quote the trader saw (it isn't public).
- **Older trades**: the free node keeps about a day and a half. The page takes another node's address, kept in that tab only.
- The example trades are saved in `public/data/fills.json`, so they work without any live source.

## Loading

- The site opens on Fills. The build renders it into `index.html` with the first saved trade and inlines the styles, so it paints whole before the script loads (see `prerender` in [`vite.config.ts`](vite.config.ts)). Links to a market page keep that space empty until the script draws them, a fraction of a second.
- Each token shows its last quotes, dimmed and with their time, until live ones arrive. They come from this browser's last visit or from `public/data/latest.json`, whichever is newer, and are dropped after a day.
- Live quotes go out 40 ms apart, capped at 60 requests in 10 seconds. Jupiter allows about 100.
- Fonts are served with the site.

## Hosting on Cloudflare Pages

Build command `npm run build`, output `dist`, environment variable `NODE_VERSION` = `22`.

Cloudflare builds on each commit to main, including the ones the scheduled job makes with new data: about 360 builds a month of the free plan's 500. The repository can be private.

## Scheduled job

[`.github/workflows/snapshot.yml`](.github/workflows/snapshot.yml) commits `public/data` to main every 2 hours and needs no secrets. A Cloudflare timer starts it on time (below); GitHub's own schedule is a backup that saves only when the timer hasn't in the last 100 minutes. To also publish to GitHub Pages, set Pages to deploy from GitHub Actions and add the repository variable `DEPLOY_PAGES` with the value `true`.


### Save timer

GitHub starts scheduled runs late, or not at all, on small repositories. [`timer/worker.js`](timer/worker.js) is a Cloudflare Worker that asks GitHub to run the save every 2 hours, which it does straight away. Free on Cloudflare's plan.

1. **Token.** On GitHub: Settings → Developer settings → Personal access tokens → Fine-grained tokens → Generate new token. Repository access: only `jtx-demo`. Permissions: Actions, read and write (Metadata, read, comes with it). Pick the longest expiry you're happy with; saves fall back to GitHub's late schedule when it runs out. Copy the token.
2. **Worker.** In Cloudflare: Workers & Pages → Create → Workers → start from Hello World, name it `save-timer`, deploy. Then Edit code, replace everything with `timer/worker.js`, and deploy again.
3. **Secret.** The Worker's Settings → Variables and Secrets → Add: type Secret, name `GITHUB_TOKEN`, value the token. Deploy.
4. **Schedule.** Settings → Trigger events → Add → Cron triggers: `23 */2 * * *` (UTC). Save.
5. **Check.** After the next :23 of an even hour, GitHub's Actions tab shows a Snapshot run started by `workflow_dispatch`. If none, the Worker's Logs show GitHub's answer: 401 is a wrong or expired token, 403 a missing permission.

To add a stock or coin, add it to [`src/tokens.ts`](src/tokens.ts) with its mint address from Jupiter's verified list, then run `npm run snapshot`.
