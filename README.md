# Slipsheet

Live slippage for large orders in tokenized stocks and major crypto (bitcoin, SOL, HYPE, ether) on Solana. A static React, TypeScript and Vite site with no backend.

Unofficial, not affiliated with JTX.

## Run it

```
npm install
npm run dev        # http://localhost:5174
npm test
npm run build      # static site in dist/
npm run snapshot   # save closes and one history point now
npm run fills      # save the example trades for the fill X-ray again
```

## Where the numbers come from

| What | Source | Fetched by |
|---|---|---|
| Slippage | Jupiter `swap/v1/quote` | The browser, one token at a time |
| Share ratio | Jupiter `price/v3`, else the saved on-chain multiplier | The browser, scheduled job |
| Stock closes | Yahoo Finance chart endpoint (undocumented, no CORS) | Scheduled job |
| Crypto comparison | Kraken public order book, best 500 prices a side | The browser |
| Fill X-ray trades | Solana, through publicnode or your own node | The browser |
| Fill X-ray market price | Binance one-second prices | The browser |
| RFQ quote | Backpack `stockIndicativeQuote` (public, no CORS) | Scheduled job |
| History | Jupiter and Backpack, about hourly, kept 30 days | Scheduled job |

- **Slippage** compares each size with a $1k quote on the same side.
- **"Fills only $X"** is the part of an order Jupiter's route could fill. It is not the most you can trade: a smaller order quoted alone can fill more.
- **Share ratio**: xStocks reinvest dividends by raising an on-chain multiplier, so a token can be worth more than one share. Jupiter leaves the ratio out where it is 1.
- **Crypto** has no daily close, so the page shows the gap to Kraken's live price and Kraken's slippage for the same order. Kraken's fees are left out. Bitcoin is cbBTC and ether is the Portal token.
- **RFQ**: only Backpack has a public quote source. Ondo's needs an API key and JTX has no public quote API that we found (checked 2026-12-19).

## Fill X-ray

`#xray/<signature>` shows what one JTX trade cost: price, JTX fee, market price that second, router, or why it failed.

- **Which trades are JTX's**: JTX takes its fee into an account whose address is worked out from the trader's wallet (seed `fee-user`). [`src/fill.ts`](src/fill.ts) looks for that account.
- **Cost** is dollars moved divided by tokens moved, against the middle Binance price within 2 seconds, or up to 30 when nobody traded. It works for SOL, cbBTC, ETH and HYPE against USDC or USDT. A few bps on one trade can be noise.
- **Not covered**: a market price for stocks, a limit order's fill price (it is in another transaction), and the quote the trader saw (it isn't public).
- **Older trades**: the free node keeps about a day and a half. The page takes another node's address, kept in that tab only.
- The example trades are saved in `public/data/fills.json`, so they work without any live source.

## Loading

- The build renders the SPYx page into `index.html` with the last saved numbers and inlines the styles, so it paints before the script loads (see `prerender` in [`vite.config.ts`](vite.config.ts)).
- Each token shows its last quotes, dimmed and with their time, until live ones arrive. They come from this browser's last visit or from `public/data/latest.json`, whichever is newer, and are dropped after a day.
- Live quotes go out 40 ms apart, capped at 60 requests in 10 seconds. Jupiter allows about 100.
- Fonts are served with the site.

## Hosting on Cloudflare Pages

Build command `npm run build`, output `dist`, environment variable `NODE_VERSION` = `22`.

New data needs no build. Set `VITE_DATA_URL` in [`.env.production`](.env.production) to the public repository's raw address, and the page reads the hourly files from there. GitHub caches them for 5 minutes. If it doesn't answer within 4 seconds, the page uses the copy from the last build. The scheduled job marks its commits `[CF-Pages-Skip]`, apart from about one a day that renews that copy.

## Scheduled job

[`.github/workflows/snapshot.yml`](.github/workflows/snapshot.yml) commits `public/data` to main every hour and needs no secrets. To also publish to GitHub Pages, set Pages to deploy from GitHub Actions and add the repository variable `DEPLOY_PAGES` with the value `true`.

To add a stock or coin, add it to [`src/tokens.ts`](src/tokens.ts) with its mint address from Jupiter's verified list, then run `npm run snapshot`.
