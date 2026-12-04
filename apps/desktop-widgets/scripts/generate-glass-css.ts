import { writeFileSync } from "node:fs";
import path from "node:path";
import { glassCssVariables } from "../design/glass-tokens";

const target = path.resolve(__dirname, "../../../src/components/widget/glass-tokens.generated.css");
writeFileSync(target, glassCssVariables());
console.log(`Jetons glass écrits dans ${target}`);
