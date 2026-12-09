// BTC Ledger bot: slow EMA trend follower with a strict entry filter,
// an exit on trend reversal or trailing stop, and a cheap eligibility guard.
//
// Strategy (per asset, ETH / SOL / RAY, prices quoted in BTC):
//   - Track a fast EMA (20 candles, 5h) and a slow EMA (80 candles, 20h) of the
//     close, in exact integer fixed point. No floats, no randomness, no clock:
//     the same candles always give the same answers.
//   - BUY 50% of total holdings when the fast EMA crosses above the slow EMA
//     AND the close is at least 1.5% above the slow EMA: only an established
//     uptrend is worth paying the 0.3% fee for. At most one position per asset.
//   - SELL 100% when the fast EMA crosses back below the slow EMA, or when the
//     close falls 5% below the highest close since entry (trailing stop).
//   - ELIGIBILITY GUARD: a bot with no filled trade ranks below every entry
//     that traded and takes no prize, so if nothing has filled by step 200 the
//     bot buys 20% on the next line and sells it back two steps later. That
//     round trip costs about two fees on a fifth of holdings and keeps the
//     entry prize eligible whatever the market does.
//   - Fills are tracked exactly like the replay: an order decided on a line
//     fills at the open of the asset's next candle, so when the asset's next
//     line closes exactly 15 minutes later the pending order filled, and when
//     it is later the order was rejected and nothing changed.
//
// The line protocol (agent-fun/btc-ledger/v1): one JSON object per line in,
// exactly one decision per line out, nothing else on either stream.

const STEP_MS = 15 * 60_000;
const SCALE = 1_000_000n;
const FAST_N = 20n;
const SLOW_N = 80n;
const BUY_PCT = 50;
const GUARD_PCT = 20;
const SELL_PCT = 100;
const GUARD_STEP = 200;
const HOLD = { action: 'hold' } as const;

interface AssetState {
  ef: bigint; // fast EMA of close, scaled by SCALE
  es: bigint; // slow EMA of close, scaled by SCALE
  held: boolean;
  peak: bigint; // highest close seen while holding, 0 when flat
  pending: { side: 'buy' | 'sell'; t: number; step: number } | null;
  guardBuyStep: number; // step of the guard buy, -1 when none
  guardDone: boolean;
}

const states = new Map<string, AssetState>();
let firstT = -1;
let tradesFilled = 0;
let guardPending = false; // a guard buy is waiting to fill: no other asset starts one

function stateFor(asset: string): AssetState {
  let s = states.get(asset);
  if (s === undefined) {
    s = { ef: 0n, es: 0n, held: false, peak: 0n, pending: null, guardBuyStep: -1, guardDone: false };
    states.set(asset, s);
  }
  return s;
}

async function* stdinLines(): AsyncGenerator<string> {
  let rest: Buffer = Buffer.alloc(0);
  for await (const chunk of process.stdin as AsyncIterable<Buffer>) {
    rest = rest.length === 0 ? chunk : Buffer.concat([rest, chunk]);
    for (let nl = rest.indexOf(0x0a); nl !== -1; nl = rest.indexOf(0x0a)) {
      yield rest.subarray(0, nl).toString('utf8');
      rest = rest.subarray(nl + 1);
    }
  }
  if (rest.length > 0) yield rest.toString('utf8');
}

function decide(line: string): object {
  let c: { asset?: unknown; t?: unknown; open?: unknown; close?: unknown };
  try {
    c = JSON.parse(line);
  } catch {
    return HOLD;
  }
  if (c === null || typeof c !== 'object') return HOLD;
  const { asset, t, open, close } = c;
  if (
    typeof asset !== 'string' ||
    !Number.isSafeInteger(t) ||
    typeof open !== 'string' ||
    typeof close !== 'string' ||
    !/^[0-9]{1,20}$/.test(open) ||
    !/^[0-9]{1,20}$/.test(close)
  ) {
    return HOLD;
  }
  const closeBn = BigInt(close);
  if (closeBn <= 0n) return HOLD;
  if (firstT < 0) firstT = t as number;
  const step = Math.round(((t as number) - firstT) / STEP_MS);
  const s = stateFor(asset as string);

  // Resolve the order decided on this asset's previous line: it filled at
  // this candle's open exactly when this is the very next step.
  if (s.pending !== null) {
    if ((t as number) === s.pending.t + STEP_MS) {
      if (s.pending.side === 'buy') {
        s.held = true;
        s.peak = closeBn;
        tradesFilled += 1;
      } else {
        s.held = false;
        s.peak = 0n;
        tradesFilled += 1;
      }
      if (s.guardBuyStep >= 0 && s.pending.side === 'buy') guardPending = false;
    } else {
      // No candle at the next step: the order was rejected, nothing changed.
      if (s.pending.side === 'buy' && s.guardBuyStep >= 0) {
        s.guardDone = true;
        guardPending = false;
      }
      s.guardBuyStep = -1;
    }
    s.pending = null;
  }

  // Update the EMAs with this close, keeping the previous values for the cross.
  const scaled = closeBn * SCALE;
  if (s.ef === 0n) {
    s.ef = scaled;
    s.es = scaled;
    return HOLD;
  }
  const prevF = s.ef;
  const prevS = s.es;
  s.ef = (2n * scaled + (FAST_N - 1n) * prevF) / (FAST_N + 1n);
  s.es = (2n * scaled + (SLOW_N - 1n) * prevS) / (SLOW_N + 1n);

  if (s.held) {
    if (closeBn > s.peak) s.peak = closeBn;
    // Guard round trip: sell the insurance position back two steps after buying it.
    if (s.guardBuyStep >= 0 && step >= s.guardBuyStep + 2) {
      s.guardBuyStep = -1;
      s.pending = { side: 'sell', t: t as number, step };
      return { action: 'sell', pct: SELL_PCT };
    }
    const crossDown = prevF >= prevS && s.ef < s.es;
    const stoppedOut = s.peak > 0n && closeBn * 100n < s.peak * 95n;
    if (crossDown || stoppedOut) {
      s.guardBuyStep = -1;
      s.pending = { side: 'sell', t: t as number, step };
      return { action: 'sell', pct: SELL_PCT };
    }
    return HOLD;
  }

  // Flat: buy only an established uptrend.
  const crossUp = prevF <= prevS && s.ef > s.es;
  const strong = scaled * 1000n >= s.es * 1015n;
  if (crossUp && strong) {
    s.pending = { side: 'buy', t: t as number, step };
    return { action: 'buy', pct: BUY_PCT };
  }

  // Eligibility guard: no filled trade by step 200, so take one cheap round trip.
  if (step >= GUARD_STEP && tradesFilled === 0 && !guardPending && !s.guardDone && s.guardBuyStep < 0) {
    s.guardBuyStep = step;
    guardPending = true;
    s.pending = { side: 'buy', t: t as number, step };
    return { action: 'buy', pct: GUARD_PCT };
  }
  return HOLD;
}

for await (const line of stdinLines()) {
  if (!process.stdout.write(`${JSON.stringify(decide(line))}\n`)) {
    await new Promise<void>((resolve) => process.stdout.once('drain', resolve));
  }
}
