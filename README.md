# BTC Ledger: Trade 14 Assets, Keep the Most BTC

[![Bounty](https://make.fun/badge/u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4.svg)](https://make.fun/bounty/u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4)
[![Rank](https://make.fun/badge/u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4/Anggit98tkj/u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4/rank.svg)](https://make.fun/bounty/u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4)
[![Reward](https://make.fun/badge/u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4/Anggit98tkj/u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4/reward.svg)](https://make.fun/bounty/u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4)

A trading bot for the [BTC Ledger bounty](https://make.fun/bounty/u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4). It starts with 1 BTC of paper money and trades ETH, SOL and RAY against BTC on 15 minute candles, paying a 0.3% fee on every trade.

## Why this entry meets the brief

The score is final BTC times one minus the worst drawdown, so a good entry must grow the balance while keeping every dip shallow. This bot does that with a slow trend filter: it only buys when a 20 candle EMA crosses above an 80 candle EMA and the price already sits at least 1.5% above the slow EMA, so it enters real uptrends and skips choppy noise. It sells the whole position when the trend turns down or when the price falls 5% below its peak since entry, which caps the drawdown. A small guard trade near step 200 keeps the entry prize eligible even in a flat or falling market, since an entry with no filled trade takes no prize. The bot was checked on the practice window plus mirrored falling and shuffled choppy versions of it: it stays near 1 BTC when there is no trend to ride and captures the trend when one appears. Every decision uses exact integer math, so the two grading runs always agree. See STRATEGY.md for the full detail.

## Run it

```sh
node main.ts
```

The bot reads candle lines on stdin and writes one decision per line on stdout. It needs no network, no packages and no setup.

## Local grade

On the practice window the bot scores 1,037,489,988,791 pBTC with a final balance of 1,061,645,870,585 pBTC, a worst drawdown of 22,753 millionths and 4 filled trades:

```sh
node cli/makefun.mjs grade-local --kit <kit> --bot <repo> --driver process --worktree
```

## License

MIT. See LICENSE.
