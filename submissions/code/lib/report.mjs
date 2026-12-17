import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join, posix, sep } from "node:path";

export const CATEGORY_RANK = {
  EQUIVALENT: 5,
  successful: 4,
  fail_pass_on_mutation: 3,
  fail_syntax_error: 2,
  fail_forbidden_libraries: 2,
  fail_fail_on_original: 1,
  no_result: 0,
};

export function categoryRank(category) {
  return CATEGORY_RANK[category] ?? 0;
}

export function walkFiles(dir, predicate, out = []) {
  if (!existsSync(dir)) return out;
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    try {
      const st = statSync(p);
      if (st.isDirectory()) walkFiles(p, predicate, out);
      else if (predicate(p)) out.push(p);
    } catch {
      // ignore transient files
    }
  }
  return out;
}

export function toPosixPath(p) {
  return String(p || "").split(sep).join("/");
}

export function findNewestReport(rawOutDir, sinceMs = 0) {
  const files = walkFiles(rawOutDir, (p) => /reports[\\/]report\.json$/.test(p));
  const fresh = files.filter((p) => statSync(p).mtimeMs >= sinceMs - 1000);
  const candidates = fresh.length ? fresh : files;
  if (!candidates.length) return null;
  candidates.sort((a, b) => statSync(b).mtimeMs - statSync(a).mtimeMs);
  try {
    return { path: candidates[0], json: JSON.parse(readFileSync(candidates[0], "utf8")) };
  } catch {
    return null;
  }
}

export function findArtifactFile(rawOutDir, project, shortId, category, fileName) {
  const re = new RegExp(
    `/artifacts/${escapeRe(project)}/attempt_\\d+/${escapeRe(category)}/${escapeRe(shortId)}/${escapeRe(fileName)}$`
  );
  const files = walkFiles(rawOutDir, (p) => p.endsWith(fileName));
  const hits = files.filter((p) => re.test(toPosixPath(p)));
  if (!hits.length) return null;
  hits.sort((a, b) => statSync(b).mtimeMs - statSync(a).mtimeMs);
  return hits[0];
}

function escapeRe(s) {
  return String(s).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

export function collectAttemptInfos(reportJson, project, shortId) {
  const attempts = reportJson?.[project]?.attempts ?? {};
  const infos = [];
  for (const [attemptKey, categories] of Object.entries(attempts)) {
    const attempt = Number(String(attemptKey).split("_")[1]) || 0;
    for (const [category, mutants] of Object.entries(categories)) {
      const info = mutants?.[shortId];
      if (!info) continue;
      infos.push({ attempt, category, ...info });
    }
  }
  infos.sort((a, b) =>
    a.attempt - b.attempt || categoryRank(b.category) - categoryRank(a.category)
  );
  return infos;
}

export function summarizeAttempts(infos) {
  const equivalent = infos.find((i) => i.category === "EQUIVALENT") || null;
  const successful = infos.filter((i) => i.category === "successful");
  const final = infos[infos.length - 1] || null;
  const lastByAttempt = new Map();
  for (const info of infos) {
    const prev = lastByAttempt.get(info.attempt);
    if (!prev || categoryRank(info.category) >= categoryRank(prev.category)) {
      lastByAttempt.set(info.attempt, info);
    }
  }
  const ordered = [...lastByAttempt.values()].sort((a, b) => a.attempt - b.attempt);
  return {
    equivalent,
    successful,
    final,
    ordered,
    attemptsUsed: ordered.length ? Math.max(...ordered.map((i) => i.attempt)) : 0,
    firstSuccessAttempt: successful.length ? Math.min(...successful.map((i) => i.attempt)) : null,
    lastInfo: final,
  };
}

export function originalAndMutated(category) {
  switch (category) {
    case "successful":
      return { original: "PASS", mutated: "FAIL" };
    case "fail_pass_on_mutation":
      return { original: "PASS", mutated: "PASS" };
    case "fail_fail_on_original":
      return { original: "FAIL", mutated: "NOT_RUN" };
    case "EQUIVALENT":
      return { original: "NOT_RUN", mutated: "NOT_RUN" };
    case "fail_syntax_error":
    case "fail_forbidden_libraries":
      return { original: "NOT_RUN", mutated: "NOT_RUN" };
    default:
      return { original: "NOT_RUN", mutated: "NOT_RUN" };
  }
}

export function relativeFrom(rawOutDir, filePath) {
  if (!filePath) return "";
  return toPosixPath(filePath).replace(/\\/g, "/");
}
