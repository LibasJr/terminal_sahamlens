import type { Version } from "./fundamentalHistory.ts";
import { archiveInputs, type ArchiveSource } from "./archive.ts";
import { simulate } from "./ranking.ts";
import { day } from "./rating.ts";
import { calibrationSummary, signalSummary, type CalibrationBuckets, type CombinedCalibration } from "./signalMetrics.ts";
import type { Groups } from "./research.ts";

export function diagnostics(source: ArchiveSource, versions: Version[] = []) {
  const { ihsg, inputs } = archiveInputs(source);
  const last = day(ihsg.at(-1)!.time);
  const groups: Groups = [];
  const calibration: CalibrationBuckets = {};
  const combined: CombinedCalibration = { versions: new Map(), combined: {}, matched: {}, coverage: {} };
  for (const row of versions) {
    if (!combined.versions.has(row.code)) combined.versions.set(row.code, []);
    combined.versions.get(row.code)!.push(row);
  }
  simulate(ihsg, inputs, last, { groups, calibration, combined, actions: source.actions ?? {}, expand: true, onlyDiagnostics: true });
  return { first: day(ihsg[0].time), last, stocks: inputs.length, signals: signalSummary(groups), calibration: calibrationSummary(calibration),
    combined: calibrationSummary(combined.combined), matched: calibrationSummary(combined.matched),
    coverage: Object.entries(combined.coverage).map(([phase, counts]) =>
      ({phase, eligible: counts.eligible, covered: counts.covered, symbols: counts.symbols.size})),
  };
}
