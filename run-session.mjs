import { readFileSync } from "node:fs";
import { sessionPlan, sessionOutcome } from "./sessionPlan.ts";
const payload = JSON.parse(readFileSync(0,"utf8"));
if (payload.source) {
  process.stdout.write(JSON.stringify(sessionPlan(payload.source)));
} else {
  process.stdout.write(JSON.stringify(payload.jobs.map(job =>
    sessionOutcome(job.path,job.atr,job.costs,job.anchor,job.reference))));
}
