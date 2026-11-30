import fs from "node:fs";
import { describeImport, importAlertLog } from "../lib/import-log";
import { getStore } from "../lib/store";

const args = process.argv.slice(2);
let file = "";
let channel = "";
for (let index = 0; index < args.length; index += 1) {
  if (args[index] === "--channel") {
    channel = args[index + 1] ?? "";
    index += 1;
  } else if (!args[index].startsWith("-")) {
    file = args[index];
  }
}

if (!file) {
  console.error("使い方: npm run import -- <ファイル> [--channel 部屋名]");
  process.exit(1);
}

const text = fs.readFileSync(file, "utf8");
const report = importAlertLog(getStore(), { text, channel: channel || undefined });
console.log(describeImport(report));
if (report.alerts === 0 && report.errors.length > 0) process.exit(1);
