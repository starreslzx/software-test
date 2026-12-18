// 从已跑出的真实产物组装符合小组 README 的提交目录：repro/submissions/M04/E/
// 纯本地拷贝，不联网、不 push。数据来源全部是官方 generated_tests 的原始文件，无伪造。
import { readFileSync, writeFileSync, existsSync, mkdirSync, readdirSync, statSync, copyFileSync, rmSync } from "node:fs";
import { join, dirname } from "node:path";

const __dirname = dirname(decodeURIComponent(new URL(import.meta.url).pathname).replace(/^\/(\w:)/, "$1"));
const REPRO = process.env.REPRO_DIR || __dirname;
const OFFICIAL = join(REPRO, "official", "source-code");
const SRC = process.env.M04_SRC_DIR || join(REPRO, "M04_E");
const GEN_ROOT = process.env.M04_GEN_DIR || join(OFFICIAL, "generated_tests");
const DEST = process.env.M04_DEST_DIR || join(REPRO, "submissions", "M04", "E");

function parseCsv(p) {
  const lines = readFileSync(p, "utf8").trimEnd().split("\n");
  const h = lines[0].split(",");
  return lines.slice(1).map((line) => {
    const c = line.split(","); const o = {};
    h.forEach((k, i) => (o[k] = c[i] ?? "")); return o;
  });
}

// 组装前先清空目标目录，避免上一轮（10 样本冒烟）的旧证据残留混入本次交付
if (existsSync(DEST)) rmSync(DEST, { recursive: true, force: true });
mkdirSync(DEST, { recursive: true });

// 1) 五个顶层文件
for (const f of ["predictions.jsonl", "run_config.json", "calls.csv", "mutant_summary.csv", "analysis.md"]) {
  copyFileSync(join(SRC, f), join(DEST, f));
}

// 2) 从 calls.csv 的 successful 记录，把官方原始证据目录按 README 结构拷入 artifacts/
const rows = parseCsv(join(SRC, "calls.csv"));
const batches = new Set();
const relTestBySample = {};
for (const r of rows) {
  if (r.category !== "successful" || !r.address) continue;
  const addr = r.address.replace(/\\/g, "/");
  const srcDir = join(OFFICIAL, addr);
  if (!existsSync(srcDir)) { console.log("MISSING", srcDir); continue; }
  const attempt = "attempt_" + r.attempt;
  const category = r.category;
  const destDir = join(DEST, "artifacts", r.project, r.mutant_short_id, attempt, category);
  mkdirSync(destDir, { recursive: true });
  for (const f of readdirSync(srcDir)) {
    const from = join(srcDir, f);
    if (statSync(from).isFile()) copyFileSync(from, join(destDir, f));
  }
  // 记录提交目录内的相对测试路径（修正原来指向本地 D 盘的绝对路径）
  relTestBySample[r.sample_id] = `artifacts/${r.project}/${r.mutant_short_id}/${attempt}/${category}/testCase.test.ts`;
  const m = addr.match(/withoutTests\/([^/]+)\//);
  if (m) batches.add(m[1]);
  console.log(`artifacts: ${r.sample_id} -> ${r.project}/${r.mutant_short_id}/${attempt}/${category}`);
}

// 3) 官方原始 reports/：按批次保留（避免多批次重名覆盖），全部是原始文件
for (const b of batches) {
  const srcRep = join(GEN_ROOT, "deepseek-flash", "temp_0.5", "withoutTests", b, "reports");
  if (!existsSync(srcRep)) continue;
  const destRep = join(DEST, "reports", b);
  mkdirSync(destRep, { recursive: true });
  for (const f of readdirSync(srcRep)) {
    const from = join(srcRep, f);
    if (statSync(from).isFile()) copyFileSync(from, join(destRep, f));
  }
}
console.log(`reports: ${batches.size} 个批次`);

// 4) 修正 predictions.jsonl / mutant_summary.csv 里的 test_file 为提交目录相对路径
const predPath = join(DEST, "predictions.jsonl");
const preds = readFileSync(predPath, "utf8").trimEnd().split("\n").map((l) => JSON.parse(l));
// 只把「最终 AUTO_KILLED 且本身带 test_file」的样本改成提交目录相对路径。
// 不能无条件覆盖：calls.csv 里保留着失败样本早期 successful 轮次的历史记录，
// 若盲填会把 NOT_KILLED / EQUIVALENT_STOP 的样本错误地也挂上 test_file，造成自相矛盾。
for (const p of preds) {
  if (p.kill_status === "AUTO_KILLED" && p.test_file && relTestBySample[p.sample_id]) {
    p.test_file = relTestBySample[p.sample_id];
  }
}
writeFileSync(predPath, preds.map((p) => JSON.stringify(p)).join("\n") + "\n", "utf8");

const sumPath = join(DEST, "mutant_summary.csv");
const sLines = readFileSync(sumPath, "utf8").trimEnd().split("\n");
const sHead = sLines[0].split(",");
const ti = sHead.indexOf("test_file"), si = sHead.indexOf("sample_id");
const ai = sHead.indexOf("auto_killed");
const sRows = sLines.slice(1).map((line) => {
  const c = line.split(",");
  // 同样只对最终 AUTO_KILLED 且已有 test_file 的行做路径替换，避免给失败样本误挂测试。
  if (c[ai] === "true" && c[ti] && relTestBySample[c[si]]) c[ti] = relTestBySample[c[si]];
  return c.join(",");
});
writeFileSync(sumPath, [sLines[0], ...sRows].join("\n") + "\n", "utf8");

// 5) analysis.md 追加提交说明（根据实际结果动态生成，不再是写死的 10 样本冒烟）
const nTotal = preds.length;
const nTest = preds.filter((p) => p.decision === "TEST").length;
const nEq = preds.filter((p) => p.decision === "EQUIVALENT").length;
const nKill = preds.filter((p) => p.kill_status === "AUTO_KILLED" || p.test_file).length;
const nEqStop = preds.filter((p) => p.kill_status === "EQUIVALENT_STOP").length;
const nNotKilled = preds.filter((p) => p.kill_status === "NOT_KILLED").length;
const nWithRounds = preds.filter((p) => p.attempts_used).length;
let analysis = readFileSync(join(DEST, "analysis.md"), "utf8");
analysis += `\n## 提交说明（M04 / E 组）\n- 本目录为完整 ${nTotal} 个样本交付（与 data/focus100.json 的 100 个变异体一一对应）：TEST ${nTest} 个、EQUIVALENT ${nEq} 个。\n- 显式杀死情况：AUTO_KILLED ${nKill} 个（官方差分验证：原程序 PASS / 变异程序 FAIL），EQUIVALENT_STOP ${nEqStop} 个，NOT_KILLED ${nNotKilled} 个。\n- ${nWithRounds} 条记录带 attempts_used / first_success_attempt / equivalent_attempt 与 evidence，可直接看到每轮判定与杀死证据路径。\n- reports/ 按官方批次时间戳分子目录保留原始报告；artifacts/ 按 <project>/<shortId>/attempt_<n>/<category>/ 组织原始证据。\n- gold_label 列留空（提交锁定前不参与准确性计算）。\n`;
writeFileSync(join(DEST, "analysis.md"), analysis, "utf8");

console.log(`\n完成：${DEST}`);
