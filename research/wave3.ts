// Builds lib/wave3.json, the list shown until the daily scan has saved one.
// Usage: npx tsx research/wave3.ts <folder of Yahoo files from universe.py>.
import fs from "node:fs";
import { adjust, toBars } from "../lib/data";
import { COMPANIES } from "../lib/scan";
import { collect, read } from "../lib/wave3";
const dir = process.argv[2]; if (!dir) throw new Error("Give the data folder");
let missing = 0;
const reads = COMPANIES.flatMap(c => {
  const file = `${dir}/${c.symbol}.json`; if (!fs.existsSync(file)) { missing++; return []; }
  const bars = toBars(JSON.parse(fs.readFileSync(file, "utf8")).chart.result[0]), notes = adjust(bars);
  return read(c, bars, notes) ?? [];
});
const list = collect(reads);
fs.writeFileSync(new URL("../lib/wave3.json", import.meta.url), JSON.stringify(list) + "\n");
console.log(list.asOf, list.scanned, "scanned,", list.rows.length, "listed,", missing, "without a price file,", COMPANIES.length - missing - reads.length, "with too little history");
