# STRATEGY.md

## The game

The bot starts with 1 BTC and trades ETH, SOL and RAY against BTC on 288
15 minute candles. Every trade pays 0.3% and must be at least 20% of total
holdings. Orders fill at the open of the asset's next candle. The score is
final BTC times one minus the worst drawdown, so growing the balance matters
exactly as much as keeping dips shallow. An entry with no filled trade ranks
below every entry that traded and takes no prize.

## The bot

One state machine per asset, all decisions from that asset's own closes:

1. Trend filter. A fast EMA (20 candles) and a slow EMA (80 candles) of the
   close, computed in exact integer fixed point (scale 1,000,000), so no
   float and no randomness ever enters a decision.
2. Entry. Buy 50% of total holdings when the fast EMA crosses above the
   slow EMA AND the close is at least 1.5% above the slow EMA. The strength
   condition is the point: a bare crossover fires on noise, and each false
   entry pays 0.6% round trip in fees. Only an established uptrend is
   worth entering.
3. Exit. Sell 100% when the fast EMA crosses back below the slow EMA, or
   when the close falls 5% below the highest close since entry (trailing
   stop). Whichever comes first closes the whole position.
4. Eligibility guard. If no trade has filled by step 200, the bot buys 20%
   on the next line and sells it back two steps later. The round trip costs
   about two fees on a fifth of holdings and guarantees at least one filled
   trade, so the entry stays prize eligible even if the market never trends.

## Fill tracking

An order decided on a line fills at the open of the asset's next candle.
The bot resolves each pending order when the asset's next line arrives: if
it closes exactly 15 minutes later the order filled, otherwise it was
rejected (no candle at the next step) and nothing changed. This keeps the
bot's view of its own positions exact without ever seeing a balance.

## Why this shape

The practice window rises about 7 to 9% in BTC terms across the three
assets, but a 15 minute momentum bot that trades every candle loses to fees
and whipsaw (the kit's momentum baseline finishes near 0.79 BTC). Slow
entry plus a strict strength filter trades rarely: 4 filled trades on the
practice window. The same bot was checked on a mirrored falling version of
the window and on shuffled choppy versions, where it stays near 1 BTC and
always keeps at least one filled trade.

## Local grade (practice window)

Score 1,037,489,988,791 pBTC, final BTC 1,061,645,870,585 pBTC, worst
drawdown 22,753 millionths, 4 trades, 0 rejected decisions. The two grading
runs reproduce byte for byte.
