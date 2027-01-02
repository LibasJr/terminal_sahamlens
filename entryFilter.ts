export const ATR_LIMIT = 15;
export const actionLabels = {
  splits: "Stock split / reverse split",
  dividends: "Ex-dividen",
  rights: "Rights issue (HMETD)",
} as const;

export type EntryAction = {
  date: number;
  kind: keyof typeof actionLabels;
  knownAt?: number;
  source?: string;
};

export function entryFilter(
  signal: number,
  entry: number,
  signalPrice: number,
  atr: number,
  windowStart: number,
  actions: EntryAction[] = [],
) {
  // Daily candles use WIB midnight keys. An announcement timestamp is Unix UTC.
  const opening = entry + 2 * 3600;
  const action = actions.find(
    ({ date, knownAt }) =>
      date >= windowStart &&
      (date <= signal || (date === entry && knownAt !== undefined)) &&
      (knownAt === undefined || knownAt < opening),
  );
  const atrPct = (100 * atr) / signalPrice;
  return { atrPct, highAtr: atrPct > ATR_LIMIT, action };
}

export function filterLabel(filter: ReturnType<typeof entryFilter>) {
  const { action, highAtr } = filter;
  return [
    action ? actionLabels[action.kind] : null,
    highAtr ? "ATR di atas batas" : null,
  ]
    .filter(Boolean)
    .join(" + ");
}
