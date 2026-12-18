// 补收集脚本：修复 findSuccessfulTest 正则 bug 导致的 test_file 缺失。
// 不重新调用 LLM / run.js（零 token），直接用 calls.csv 里 successful 记录的 address
// 定位官方 artifacts，把完整 successful 证据目录拷进 M04_E/tests/，并回填四个交付物字段。
const fs = require("fs");
const path = require("path");

const REPRO = process.env.REPRO_DIR || __dirname;
const OFFICIAL = path.join(REPRO, "official", "source-code");
const OUT = path.join(REPRO, "M04_E");

function parseCsv(p) {
  const lines = fs.readFileSync(p, "utf8").trimEnd().split("\n");
  const header = lines[0].split(",");
  const rows = lines.slice(1).map((line) => {
    // 简单 CSV 解析（本文件字段无内嵌逗号/换行）
    const cols = line.split(",");
    const o = {};
    header.forEach((h, i) => (o[h] = cols[i] ?? ""));
    return o;
  });
  return { header, rows };
}
function csvEscape(v) {
  const s = v == null ? "" : String(v);
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}
function writeCsv(p, header, rows) {
  fs.writeFileSync(p, header.map(csvEscape).join(",") + "\n" +
    rows.map((r) => header.map((h) => csvEscape(r[h])).join(",")).join("\n") + "\n", "utf8");
}

// 1) 从 calls.csv 收集每条 successful 的 address / sample_id / project / short_id / attempt
const calls = parseCsv(path.join(OUT, "calls.csv"));
const successBySample = {};
for (const r of calls.rows) {
  if (r.category !== "successful" || !r.address) continue;
  const addr = r.address.replace(/\\/g, "/");
  successBySample[r.sample_id] = {
    project: r.project,
    shortId: r.mutant_short_id,
    attempt: r.attempt,
    srcDir: path.join(OFFICIAL, addr),
    tokensIn: r.tokens_in,
    tokensOut: r.tokens_out,
  };
}
console.log("successful samples:", Object.keys(successBySample).join(", "));

// 2) 拷贝证据目录 + 回填 predictions
const predsPath = path.join(OUT, "predictions.jsonl");
const preds = fs.readFileSync(predsPath, "utf8").trimEnd().split("\n").map((l) => JSON.parse(l));
const testFileBySample = {};
for (const p of preds) {
  const s = successBySample[p.sample_id];
  if (!s) continue;
  const srcTest = path.join(s.srcDir, "testCase.test.ts");
  if (!fs.existsSync(srcTest)) { console.log("  MISSING test:", srcTest); continue; }
  // 完整证据目录：testCase + main_log + mutated_log + meta_report
  const destDir = path.join(OUT, "tests", s.project, s.shortId);
  fs.mkdirSync(destDir, { recursive: true });
  for (const f of fs.readdirSync(s.srcDir)) {
    const from = path.join(s.srcDir, f);
    if (fs.statSync(from).isFile()) fs.copyFileSync(from, path.join(destDir, f));
  }
  const testFile = path.join(destDir, "testCase.test.ts").replace(/\\/g, "/");
  p.test_file = testFile;
  testFileBySample[p.sample_id] = { testFile, s };
  console.log(`  ${p.sample_id} -> ${testFile}`);
}
fs.writeFileSync(predsPath, preds.map((p) => JSON.stringify(p)).join("\n") + "\n", "utf8");

// 3) 回填 mutant_summary.csv
const sumPath = path.join(OUT, "mutant_summary.csv");
const sum = parseCsv(sumPath);
for (const r of sum.rows) {
  const hit = testFileBySample[r.sample_id];
  if (!hit) continue;
  r.final_category = "successful";
  r.auto_killed = "true";
  r.valid_kill = "true";
  r.first_success_attempt = hit.s.attempt;
  r.test_file = hit.testFile;
  r.original_result = "PASS";
  r.mutated_result = "FAIL";
  r.api_error_count = "0";
  r.notes = "";
}
writeCsv(sumPath, sum.header, sum.rows);

// 4) 重算 analysis.md
const nTest = preds.filter((p) => p.decision === "TEST").length;
const nEq = preds.filter((p) => p.decision === "EQUIVALENT").length;
const nKill = preds.filter((p) => p.test_file).length;
const cfg = JSON.parse(fs.readFileSync(path.join(OUT, "run_config.json"), "utf8"));
const analysis = `# M04 (E 组) 实验分析

- 样本数: ${preds.length}
- 判定 TEST (非等价): ${nTest}
- 判定 EQUIVALENT (等价): ${nEq}
- 其中已验证生成杀死测试 (原过/异挂): ${nKill}
- 模型: ${cfg.model_id}
- 开始: ${cfg.started_at}
- 结束: ${cfg.finished_at}

## 方法
对每个变异体做一次 LLM 判断（原始代码 + 变异代码 + 上下文）：EQUIVALENT 或 TEST。
判定 TEST 时，复用官方 LLMutantKiller 的差分执行流水线生成并验证一个真实杀死测试
（原程序 PASS、变异程序 FAIL），作为非等价的铁证。详见 predictions.jsonl / mutant_summary.csv。

## 杀死测试证据
每个 TEST 样本的完整证据见 tests/<project>/<mutant_short_id>/：
testCase.test.ts（测试代码）、main_log.txt（原程序 PASS）、mutated_log.txt（变异程序 FAIL）、
meta_report.json（attempt / token / 时间）。
`;
fs.writeFileSync(path.join(OUT, "analysis.md"), analysis, "utf8");

console.log(`\n完成: predictions 中 ${nKill} 个带 test_file；TEST=${nTest} EQUIVALENT=${nEq}`);
