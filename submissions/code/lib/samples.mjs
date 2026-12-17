import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";

export function shortMutationId(mutationId) {
  return "mutant-" + String(mutationId).split("mutant-")[1].slice(0, 7);
}

export function loadSamples(sampleFile) {
  const raw = readFileSync(sampleFile, "utf8");
  const data = JSON.parse(raw);
  const samples = [];
  let i = 0;
  for (const [project, ids] of Object.entries(data)) {
    if (!Array.isArray(ids)) continue;
    for (const mutationId of ids) {
      i += 1;
      samples.push({
        sample_id: "M" + String(i).padStart(3, "0"),
        project,
        mutation_id: mutationId,
        mutant_short_id: shortMutationId(mutationId),
      });
    }
  }
  return { samples, sha256: createHash("sha256").update(raw).digest("hex") };
}
