import { readFileSync } from "node:fs";
import { advancePaperExit } from "./paperExit.ts";

const input = JSON.parse(readFileSync(0, "utf8"));
process.stdout.write(JSON.stringify(advancePaperExit(input)));
