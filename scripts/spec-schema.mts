import { writeFileSync } from "node:fs";
import { z } from "zod";
import { DossierFileSchema } from "../src/core/format.ts";

/** Writes spec/dossier-v0.schema.json from the zod definitions in src/core/format.ts. */
const schema = z.toJSONSchema(DossierFileSchema, { target: "draft-2020-12" });
writeFileSync(new URL("../spec/dossier-v0.schema.json", import.meta.url), JSON.stringify({ title: "Dossier file, version 0", ...schema }, null, 2) + "\n");
console.log("wrote spec/dossier-v0.schema.json");
