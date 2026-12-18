// 多轮 E 组断点恢复：从 generated_tests_E_ROUNDS 的实时 artifacts 回填已完成的样本。
// 覆盖两类已落盘结果：
//   successful/<shortId>/testCase.test.ts  -> TEST + AUTO_KILLED
//   EQUIVALENT/<shortId>/decision.txt      -> EQUIVALENT + EQUIVALENT_STOP
// 用途：实验进程因断网/中断提前退出后，避免 resume 重复烧 token。
const fs = require("fs");
const path = require("path");

const REPRO = process.env.REPRO_DIR || __dirname;
const OFFICIAL = path.join(REPRO, "official", "source-code");
const OUT = path.join(REPRO, "M04_E_ROUNDS");
const GEN = path.join(OFFICIAL, "generated_tests_E_ROUNDS");
const FOCUS = path.join(REPRO, "focus100.json");

const CALLS_HEADER = "experiment_id,member,group,sample_id,project,mutant_id,mutant_short_id,attempt,category,model_id,temperature,elapsed_seconds,tokens_in,tokens_out,uncached_tokens_in,cache_write_tokens,cached_tokens,openrouter_cost_usd,api_retry_count,request_status,error_message,address";
const SUMMARY_HEADER = "experiment_id,member,group,sample_id,project,mutant_id,gold_label,attempts_used,first_success_attempt,final_category,auto_killed,valid_kill,invalid_kill_only,e_group_decision,test_file,original_result,mutated_result,input_tokens_total,output_tokens_total,cost_usd_total,elapsed_seconds_total,api_error_count,notes";

function parseCsv(p, header) {
  if (!fs.existsSync(p)) return { header, rows: [] };
  const lines = fs.readFileSync(p, "utf8").trimEnd().split("\n").filter(Boolean);
  if (!lines.length) return { header, rows: [] };
  const h = lines[0].replace(/^\uFEFF/, "").split(",");
  return { header: h, rows: lines.slice(1).map((line) => {
    const c = line.split(","); const o = {};
    h.forEach((k, i) => (o[k] = c[i] ?? "")); return o;
  }) };
}
function csvEscape(v) {
  const s = v == null ? "" : String(v);
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}
function writeCsv(p, header, rows) {
  fs.writeFileSync(p, [header, ...rows.map((r) => header.map((h) => csvEscape(r[h])).join(","))].join("\n") + "\n", "utf8");
}

const focus = JSON.parse(fs.readFileSync(FOCUS, "utf8"));
const samples = [];
for (const [project, ids] of Object.entries(focus)) {
  for (const mid of ids) {
    const i = samples.length + 1;
    samples.push({ sample_id: "M" + String(i).padStart(3, "0"), project, mutant_id: mid,
      short_id: "mutant-" + mid.split("mutant-")[1].slice(0, 7) });
  }
}
const byShort = Object.fromEntries(samples.map((s) => [s.short_id, s]));

// 扫描所有 successful / EQUIVALENT 证据目录
const found = {};
function walk(dir) {
  if (!fs.existsSync(dir)) return;
  for (const e of fs.readdirSync(dir)) {
    const p = path.join(dir, e);
    let st; try { st = fs.statSync(p); } catch { continue; }
    if (!st.isDirectory()) continue;
    if (e === "successful" || e === "EQUIVALENT") {
      for (const child of fs.readdirSync(p)) {
        const cp = path.join(p, child);
        const marker = e === "successful" ? "testCase.test.ts" : "decision.txt";
        if (!fs.existsSync(path.join(cp, marker))) continue;
        const map = byShort[child]; if (!map) continue;
        const mtime = fs.statSync(path.join(cp, marker)).mtimeMs;
        const parts = cp.replace(/\\/g, "/").split("/");
        const attempt = (parts[parts.length - 3] || "").replace("attempt_", "") || "1";
        let meta = {};
        try { meta = JSON.parse(fs.readFileSync(path.join(cp, "meta_report.json"), "utf8")); } catch {}
        if (!found[map.sample_id] || mtime > found[map.sample_id].mtime) {
          found[map.sample_id] = { ...map, kind: e, dir: cp, mtime, attempt,
            address: path.relative(OFFICIAL, cp).replace(/\\/g, "/"), meta };
        }
      }
    } else {
      walk(p);
    }
  }
}
walk(GEN);
console.log(`扫描到 ${Object.keys(found).length} 个样本有可恢复证据`);

fs.mkdirSync(OUT, { recursive: true });
const predPath = path.join(OUT, "predictions.jsonl");
const preds = fs.existsSync(predPath)
  ? fs.readFileSync(predPath, "utf8").trimEnd().split("\n").filter(Boolean).map((l) => JSON.parse(l))
  : samples.map((s) => ({ sample_id: s.sample_id, mutant_id: s.mutant_id, decision: "UNKNOWN",
      kill_status: "NOT_KILLED", attempts_used: 0, final_category: "no_result" }));
const predById = Object.fromEntries(preds.map((p) => [p.sample_id, p]));

const calls = parseCsv(path.join(OUT, "calls.csv"), CALLS_HEADER.split(","));
const summary = parseCsv(path.join(OUT, "mutant_summary.csv"), SUMMARY_HEADER.split(","));
const sumById = Object.fromEntries(summary.rows.map((r) => [r.sample_id, r]));

for (const [sampleId, b] of Object.entries(found)) {
  const p = predById[sampleId] || { sample_id: sampleId, mutant_id: b.mutant_id, decision: "UNKNOWN" };
  if (!predById[sampleId]) { preds.push(p); predById[sampleId] = p; }
  p.attempts_used = b.attempt;
  p.evidence = b.address;
  if (b.kind === "successful") {
    const destDir = path.join(OUT, "tests", b.project, b.short_id);
    fs.mkdirSync(destDir, { recursive: true });
    for (const f of fs.readdirSync(b.dir)) {
      const from = path.join(b.dir, f);
      if (fs.statSync(from).isFile()) fs.copyFileSync(from, path.join(destDir, f));
    }
    p.decision = "TEST";
    p.test_file = path.join(destDir, "testCase.test.ts").replace(/\\/g, "/");
    p.kill_status = "AUTO_KILLED";
    p.original_result = "PASS";
    p.mutated_result = "FAIL";
    p.first_success_attempt = b.attempt;
    p.final_category = "successful";
    const cat = "successful";
    const existing = calls.rows.find((r) => r.sample_id === sampleId && r.attempt === b.attempt && r.category === cat);
    if (!existing) calls.rows.push({ experiment_id: "E-2026-02", member: "M04", group: "E",
      sample_id: sampleId, project: b.project, mutant_id: b.mutant_id, mutant_short_id: b.short_id,
      attempt: b.attempt, category: cat, model_id: "deepseek-flash", temperature: 0.5,
      elapsed_seconds: b.meta.elapsedSeconds ?? "", tokens_in: b.meta.tokensIn ?? "", tokens_out: b.meta.tokensOut ?? "",
      uncached_tokens_in: "", cache_write_tokens: "", cached_tokens: "", openrouter_cost_usd: "",
      api_retry_count: 0, request_status: "success", error_message: "", address: b.address });
  } else {
    p.decision = "EQUIVALENT";
    delete p.test_file;
    p.kill_status = "EQUIVALENT_STOP";
    p.original_result = "NOT_RUN";
    p.mutated_result = "NOT_RUN";
    p.equivalent_attempt = b.attempt;
    p.final_category = "EQUIVALENT";
    const existing = calls.rows.find((r) => r.sample_id === sampleId && r.attempt === b.attempt && r.category === "E_DECISION");
    if (!existing) calls.rows.push({ experiment_id: "E-2026-02", member: "M04", group: "E",
      sample_id: sampleId, project: b.project, mutant_id: b.mutant_id, mutant_short_id: b.short_id,
      attempt: b.attempt, category: "E_DECISION", model_id: "deepseek-flash", temperature: 0.5,
      elapsed_seconds: b.meta.elapsedSeconds ?? "", tokens_in: b.meta.tokensIn ?? "", tokens_out: b.meta.tokensOut ?? "",
      uncached_tokens_in: "", cache_write_tokens: "", cached_tokens: "", openrouter_cost_usd: "",
      api_retry_count: 0, request_status: "success", error_message: "", address: b.address });
  }

  let s = sumById[sampleId];
  if (!s) { s = { experiment_id: "E-2026-02", member: "M04", group: "E", sample_id: sampleId,
    project: b.project, mutant_id: b.mutant_id, gold_label: "" }; summary.rows.push(s); sumById[sampleId] = s; }
  s.attempts_used = b.attempt;
  s.final_category = p.final_category;
  s.e_group_decision = p.decision;
  s.original_result = p.original_result;
  s.mutated_result = p.mutated_result;
  s.notes = `recovered from artifacts (${b.kind}, attempt ${b.attempt})`;
  if (b.kind === "successful") {
    s.first_success_attempt = b.attempt;
    s.auto_killed = "true"; s.valid_kill = "unknown";
    s.test_file = p.test_file;
  } else {
    s.first_success_attempt = ""; s.auto_killed = "false"; s.valid_kill = "false"; s.test_file = "";
  }
}

preds.sort((a, b) => a.sample_id.localeCompare(b.sample_id));
fs.writeFileSync(predPath, preds.map((p) => JSON.stringify(p)).join("\n") + "\n", "utf8");
writeCsv(path.join(OUT, "calls.csv"), calls.header, calls.rows);
summary.rows.sort((a, b) => a.sample_id.localeCompare(b.sample_id));
writeCsv(path.join(OUT, "mutant_summary.csv"), summary.header, summary.rows);
console.log(`恢复完成：predictions=${preds.length}，killed=${preds.filter((p) => p.kill_status === "AUTO_KILLED").length}，eq_stop=${preds.filter((p) => p.kill_status === "EQUIVALENT_STOP").length}`);
