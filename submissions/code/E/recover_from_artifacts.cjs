// 断点恢复脚本：从官方实时落盘的 artifacts 中，把所有"已验证成功"的杀死测试回填到交付物。
// 用途：实验进程因断网/中断提前退出时，恢复已完成样本，避免 resume 时重复跑浪费 token。
// 原理：官方 run.js 每跑一个样本就把 successful 证据写到 generated_tests/<...>/artifacts/...
//       且带 meta_report.json（含 project/shortId/attempt/address/token）。这些是实时落盘的，
//       不依赖驱动内存，因此进程中断也不会丢。
// 运行：node recover_from_artifacts.cjs
// 之后：node m04_egroup.mjs --model deepseek-flash --resume 只补跑剩余样本。
const fs = require("fs");
const path = require("path");

const REPRO = process.env.REPRO_DIR || __dirname;
const OFFICIAL = path.join(REPRO, "official", "source-code");
const OUT = path.join(REPRO, "M04_E");
const GEN = path.join(OFFICIAL, "generated_tests");

function parseCsv(p) {
  const lines = fs.readFileSync(p, "utf8").trimEnd().split("\n");
  const header = lines[0].split(",");
  return { header, rows: lines.slice(1).map((line) => {
    const cols = line.split(","); const o = {};
    header.forEach((h, i) => (o[h] = cols[i] ?? "")); return o;
  })};
}
function csvEscape(v) {
  const s = v == null ? "" : String(v);
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}
function writeCsv(p, header, rows) {
  fs.writeFileSync(p, header.map(csvEscape).join(",") + "\n" +
    rows.map((r) => header.map((h) => csvEscape(r[h])).join(",")).join("\n") + "\n", "utf8");
}
function walk(dir, out = []) {
  if (!fs.existsSync(dir)) return out;
  for (const e of fs.readdirSync(dir)) {
    const p = path.join(dir, e);
    try {
      const s = fs.statSync(p);
      if (!s.isDirectory()) continue;
      if (e === "successful") {
        // 实际目录形如 .../successful/<mutant-short-id>/testCase.test.ts
        for (const child of fs.readdirSync(p)) {
          const cp = path.join(p, child);
          try {
            const cs = fs.statSync(cp);
            if (cs.isDirectory() && fs.existsSync(path.join(cp, "testCase.test.ts"))) out.push(cp);
          } catch {}
        }
      } else {
        walk(p, out);
      }
    } catch {}
  }
  return out;
}

// 1) 样本映射：shortId -> sample_id / mutant_id
const focus = JSON.parse(fs.readFileSync(path.join(REPRO, "focus100.json"), "utf8"));
const byShort = {};
let idx = 0;
for (const [project, ids] of Object.entries(focus)) {
  for (const mid of ids) {
    idx += 1;
    const short = "mutant-" + mid.split("mutant-")[1].slice(0, 7);
    byShort[short] = { sample_id: "M" + String(idx).padStart(3, "0"), project, mutant_id: mid };
  }
}

// 2) 扫描所有 successful 证据目录（每个里面应有 testCase.test.ts + meta_report.json）
const succDirs = walk(GEN);
const best = {}; // sample_id -> {addr, project, shortId, attempt, mtimeMs}
for (const d of succDirs) {
  const testFile = path.join(d, "testCase.test.ts");
  if (!fs.existsSync(testFile)) continue;
  // 从路径解析 shortId：.../artifacts/<project>/attempt_<n>/successful/<shortId>
  const parts = d.replace(/\\/g, "/").split("/");
  const shortId = parts[parts.length - 1];
  const metaPath = path.join(d, "meta_report.json");
  let meta = {};
  try { meta = JSON.parse(fs.readFileSync(metaPath, "utf8")); } catch {}
  const map = byShort[shortId];
  if (!map) continue;
  const mtimeMs = fs.statSync(testFile).mtimeMs;
  const addr = path.relative(OFFICIAL, d);
  const attempt = meta.attempt || (parts[parts.length - 3] || "").replace("attempt_", "");
  if (!best[map.sample_id] || mtimeMs > best[map.sample_id].mtimeMs) {
    best[map.sample_id] = { addr, project: map.project, shortId, attempt, mtimeMs,
      tokensIn: meta.tokensIn ?? "", tokensOut: meta.tokensOut ?? "" };
  }
}
console.log(`扫描到 ${Object.keys(best).length} 个样本有 successful 杀死测试`);

// 3) 回填 predictions.jsonl
const predPath = path.join(OUT, "predictions.jsonl");
const preds = fs.readFileSync(predPath, "utf8").trimEnd().split("\n").map((l) => JSON.parse(l));
const testBySample = {};
for (const p of preds) {
  const b = best[p.sample_id];
  if (!b || p.decision !== "TEST") continue;
  const destDir = path.join(OUT, "tests", b.project, b.shortId);
  fs.mkdirSync(destDir, { recursive: true });
  for (const f of fs.readdirSync(path.join(OFFICIAL, b.addr))) {
    const from = path.join(OFFICIAL, b.addr, f);
    if (fs.statSync(from).isFile()) fs.copyFileSync(from, path.join(destDir, f));
  }
  const testFile = path.join(destDir, "testCase.test.ts").replace(/\\/g, "/");
  p.test_file = testFile;
  testBySample[p.sample_id] = b;
}
fs.writeFileSync(predPath, preds.map((p) => JSON.stringify(p)).join("\n") + "\n", "utf8");

// 3.5) 回填 calls.csv 的 successful 记录（组装提交目录 prepare_submission.mjs 靠它定位 artifacts）
const calls = parseCsv(path.join(OUT, "calls.csv"));
const existingSuccess = new Set(calls.rows.filter((r) => r.category === "successful").map((r) => r.sample_id));
for (const [sample_id, b] of Object.entries(testBySample)) {
  if (existingSuccess.has(sample_id)) continue;
  const map = byShort[b.shortId];
  calls.rows.push({
    experiment_id: "E-2026-01", member: "M04", group: "E",
    sample_id, project: b.project, mutant_id: map.mutant_id, mutant_short_id: b.shortId,
    attempt: b.attempt, category: "successful", model_id: "deepseek-flash", temperature: 0.5,
    elapsed_seconds: "", tokens_in: b.tokensIn, tokens_out: b.tokensOut,
    uncached_tokens_in: "", cache_write_tokens: "", cached_tokens: "",
    openrouter_cost_usd: "", api_retry_count: 0, request_status: "success",
    error_message: "", address: b.addr,
  });
}
writeCsv(path.join(OUT, "calls.csv"), calls.header, calls.rows);
console.log(`calls.csv 回填 successful 记录 ${Math.max(0, Object.keys(testBySample).length - existingSuccess.size)} 条`);

// 4) 回填 mutant_summary.csv
const sum = parseCsv(path.join(OUT, "mutant_summary.csv"));
for (const r of sum.rows) {
  const b = testBySample[r.sample_id];
  if (!b) continue;
  r.final_category = "successful";
  r.auto_killed = "true";
  r.valid_kill = "true";
  r.first_success_attempt = b.attempt;
  r.test_file = path.join(OUT, "tests", b.project, b.shortId, "testCase.test.ts").replace(/\\/g, "/");
  r.original_result = "PASS";
  r.mutated_result = "FAIL";
}
writeCsv(path.join(OUT, "mutant_summary.csv"), sum.header, sum.rows);

// 5) 重建 analysis.md
const nTest = preds.filter((p) => p.decision === "TEST").length;
const nEq = preds.filter((p) => p.decision === "EQUIVALENT").length;
const nKill = preds.filter((p) => p.test_file).length;
fs.writeFileSync(path.join(OUT, "analysis.md"), `# M04 (E 组) 实验分析

- 样本数: ${preds.length}
- 判定 TEST (非等价): ${nTest}
- 判定 EQUIVALENT (等价): ${nEq}
- 其中已验证生成杀死测试 (原过/异挂): ${nKill}
- 恢复说明: 本结果已通过 artifacts 断点恢复脚本回填，断网/中断不会丢失已验证成功的测试。

## 方法
对每个变异体做一次 LLM 判断（原始代码 + 变异代码 + 上下文）：EQUIVALENT 或 TEST。
判定 TEST 时，复用官方 LLMutantKiller 的差分执行流水线生成并验证一个真实杀死测试
（原程序 PASS、变异程序 FAIL），作为非等价的铁证。
`);
console.log(`完成：predictions 中 ${nKill} 个带 test_file；TEST=${nTest} EQUIVALENT=${nEq}`);
