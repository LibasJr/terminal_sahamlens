import { archiveInputs, type ArchiveSource } from "./archive.ts";
import { simulate } from "./ranking.ts";
import { day } from "./rating.ts";
import { calibrationSummary, signalSummary, type CalibrationBuckets } from "./signalMetrics.ts";
import type { Groups } from "./research.ts";

export function diagnostics(source: ArchiveSource) {
  const { ihsg, inputs } = archiveInputs(source);
  const last = day(ihsg.at(-1)!.time);
  const groups: Groups = [];
  const calibration: CalibrationBuckets = {};
  simulate(ihsg, inputs, last, { groups, calibration, actions: source.actions ?? {}, expand: true, onlyDiagnostics: true });
  return { first: day(ihsg[0].time), last, stocks: inputs.length, signals: signalSummary(groups), calibration: calibrationSummary(calibration) };
}
