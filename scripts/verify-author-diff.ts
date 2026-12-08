import { buildAuthorProfileDiff } from "../src/lib/authorProfile.ts";
import { readProjectSettings } from "../src/lib/authorProfile.ts";
const file = "/tmp/vase1200324.3mf";
const diff = await buildAuthorProfileDiff(file);
const settings = await readProjectSettings(file);
const authorKeys = String(Array.isArray(settings.different_settings_to_system) ? settings.different_settings_to_system[0] : settings.different_settings_to_system ?? "").split(";").filter(Boolean);
console.log(JSON.stringify({ totals: diff.totals, authorChangedRows: diff.rows.filter((row) => row.authorChanged).map((row) => row.key), authorChangedKeysFrom3mf: authorKeys, allAuthorKeysInDiffRows: authorKeys.every((key) => diff.rows.some((row) => row.key === key && row.authorChanged)), verdicts: Object.fromEntries(["spiral_mode", "wall_loops", "outer_wall_line_width", "top_shell_layers", "bottom_shell_layers", "sparse_infill_density"].map((key) => [key, diff.rows.find((row) => row.key === key)?.verdict])) }, null, 2));
for (const row of diff.rows) console.log(`${row.key}\t${row.authorValue}\t${row.u1Value}\t${row.verdict}\tauthorChanged=${row.authorChanged}`);
