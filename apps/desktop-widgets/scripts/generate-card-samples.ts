import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { buildSampleCards, serializeSample } from "../shared/samples";

const outDir = path.resolve(__dirname, "../cards");
mkdirSync(outDir, { recursive: true });
for (const [name, card] of Object.entries(buildSampleCards())) {
  writeFileSync(path.join(outDir, name), serializeSample(card));
}
console.log(`Cartes d'exemple écrites dans ${outDir}`);
