#!/usr/bin/env node
// 统一的 B/C/D/E 组实验驱动脚本。
// 不直接调用 LLM；每次只调用官方 LLMutantKiller 的 dist/src/run.js，
// 由官方工具负责生成测试、切换 main/mutant 分支、运行 Jest 并判定 category。

import { existsSync, mkdirSync, readFileSync, writeFileSync, copyFileSync, statSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";

import { loadSamples } from "./lib/samples.mjs";
import { writeCsv, parseCsv } from "./lib/csv.mjs";
import {
  findNewestReport,
  findArtifactFile,
  collectAttemptInfos,
  summarizeAttempts,
  originalAndMutated,
  toPosixPath,
} from "./lib/report.mjs";

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = resolve(HERE, "..", "..");

const GROUP_META = {
  B: { member: "M02", context_mode: "function_or_top_level", feedback_mode: "detailed" },
  C: { member: "M01", context_mode: "full_file", feedback_mode: "detailed" },
  D: { member: "M03", context_mode: "full_file", feedback_mode: "simple" },
  E: { member: "M04", context_mode: "full_file", feedback_mode: "detailed" },
};

const CALLS_HEADER = [
  "experiment_id", "member", "group", "sample_id", "project", "mutant_id",
  "mutant_short_id", "attempt", "category", "model_id", "temperature",
  "elapsed_seconds", "tokens_in", "tokens_out", "uncached_tokens_in",
  "cache_write_tokens", "cached_tokens", "openrouter_cost_usd",
  "api_retry_count", "request_status", "error_message", "address",
];

const SUMMARY_HEADER = [
  "experiment_id", "member", "group", "sample_id", "project", "mutant_id",
  "gold_label", "attempts_used", "first_success_attempt", "final_category",
  "auto_killed", "valid_kill", "invalid_kill_only", "e_group_decision",
  "test_file", "original_result", "mutated_result", "input_tokens_total",
  "output_tokens_total", "cost_usd_total", "elapsed_seconds_total",
  "api_error_count", "notes",
];

const args = parseArgs(process.argv.slice(2));
const GROUP = String(args.group || "C").toUpperCase();
if (!GROUP_META[GROUP]) {
  fail(`未知的 --group=${GROUP}，可选 B/C/D/E。`);
}

const MODEL = args.model || process.env.MODEL_ID || "mistralai/devstral-2512";
const TEMPERATURE = Number(args.temperature ?? process.env.TEMPERATURE ?? 0.5);
const ATTEMPTS = Number(args.attempts ?? 10);
const TIMEOUT = Number(args.timeout ?? 300);
const RETRIES = Number(args["network-retries"] ?? 3);
const RATE_LIMIT = args["rate-limit"] || "adaptive";
const WITH_TESTS = !!args.withTests;
const LIMIT = args.limit ? Number(args.limit) : Infinity;
const ONLY = args.only ? new Set(String(args.only).split(",").map((s) => s.trim()).filter(Boolean)) : null;
const RESUME = !!args.resume;
const FORCE = !!args.force;
const DRY_RUN = !!args["dry-run"];
const NO_PREPARE = !!args["no-prepare"];
const THINKING = args.thinking || process.env.LLM_THINKING || "disabled";

function fail(msg) {
  console.error(`[run] ${msg}`);
  process.exit(2);
}

function parseArgs(argv) {
  const o = {};
  const flags = new Set(["resume", "force", "dry-run", "no-prepare", "withTests"]);
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (!a.startsWith("--")) continue;
    const key = a.slice(2);
    if (flags.has(key)) {
      o[key] = true;
    } else {
      const next = argv[i + 1];
      if (next === undefined || next.startsWith("--")) fail(`参数 ${a} 缺少值。`);
      o[key] = next;
      i += 1;
    }
  }
  return o;
}

function resolveDir(explicit, envKey, candidates, label) {
  const value = explicit || process.env[envKey];
  if (value) return resolve(value);
  for (const c of candidates) {
    if (existsSync(c)) return resolve(c);
  }
  fail(`找不到${label}，请用命令行参数或环境变量指定。`);
}

const OFFICIAL = resolveDir(
  args.official,
  "OFFICIAL_DIR",
  [join(REPO, "source-code"), join(REPO, "..", "repro", "official", "source-code")],
  "官方工具 source-code 目录"
);
const SUBJECTS = resolveDir(
  args.subjects,
  "SUBJECTS_DIR",
  [join(REPO, "subject_repositories"), join(REPO, "..", "repro", "subject_repositories")],
  "subject_repositories 目录"
);
const SAMPLE_FILE = resolve(
  args.samples || process.env.SAMPLE_FILE || join(REPO, "data", "focus100.json")
);
if (!existsSync(SAMPLE_FILE)) fail(`样本文件不存在：${SAMPLE_FILE}`);

const OUT_ROOT = resolve(
  args["out-root"] || process.env.OUT_ROOT || join(REPO, "runs")
);
const RUN_ID = args["run-id"] || `${GROUP}_${safeSlug(MODEL)}_t${TEMPERATURE}_${stamp()}`;
const OUT = join(OUT_ROOT, GROUP, RUN_ID);
const RAW = join(OUT, "raw");
const LOG_DIR = join(OUT, "logs");
const TEST_DIR = join(OUT, "tests");
for (const d of [OUT, RAW, LOG_DIR, TEST_DIR]) mkdirSync(d, { recursive: true });

function safeSlug(s) {
  return String(s).replace(/[^A-Za-z0-9._-]+/g, "-").slice(0, 60);
}

function stamp() {
  const d = new Date();
  const p = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}_${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`;
}

function loadEnvFile(path) {
  if (!existsSync(path)) return;
  for (const raw of readFileSync(path, "utf8").split("\n")) {
    const line = raw.trim();
    if (!line || line.startsWith("#")) continue;
    const eq = line.indexOf("=");
    if (eq < 0) continue;
    const key = line.slice(0, eq).trim();
    let value = line.slice(eq + 1).trim();
    if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
      value = value.slice(1, -1);
    }
    if (key && process.env[key] === undefined) process.env[key] = value;
  }
}
loadEnvFile(join(OFFICIAL, ".env"));

const ENDPOINT = process.env.OPENROUTER_LLM_API_ENDPOINT || "https://openrouter.ai/api/v1/chat/completions";
const hasKey = Boolean(process.env.OPENROUTER_API_KEY || process.env.OPENROUTER_LLM_AUTH_HEADERS);
if (!DRY_RUN && !hasKey) {
  fail("未找到 API Key。请设置 OPENROUTER_API_KEY 或 OPENROUTER_LLM_AUTH_HEADERS，或在官方 .env 中填写。");
}

function ensurePatched() {
  const worker = join(OFFICIAL, "src", "core", "MutationTestWorker.ts");
  const template = join(OFFICIAL, "templates", "retry_simple.hb");
  const runJs = join(OFFICIAL, "dist", "src", "run.js");
  const ok = existsSync(worker) && existsSync(template) && existsSync(runJs) &&
    readFileSync(worker, "utf8").includes("GROUP_MODE");
  if (ok) return;
  if (NO_PREPARE) fail("官方工具缺少 B/C/D/E 补丁；请先运行 prepare_official.mjs。");
  console.log("[run] 官方工具补丁未就绪，自动安装并编译 ...");
  execFileSync(process.execPath, [
    join(HERE, "prepare_official.mjs"),
    "--official", OFFICIAL,
  ], {
    cwd: REPO,
    stdio: "inherit",
    env: { ...process.env, CODEBUDDY_SAFE_DELETE_ENABLED: "0" },
  });
}
if (!DRY_RUN) ensurePatched();

const { samples, sha256 } = loadSamples(SAMPLE_FILE);
const selectedAll = samples.slice(0, Number.isFinite(LIMIT) ? LIMIT : samples.length);
const selected = ONLY ? selectedAll.filter((s) => ONLY.has(s.sample_id)) : selectedAll;
if (!selected.length) fail("没有选中任何样本，请检查 --limit / --only / 样本文件。");

const startedAt = new Date().toISOString();
const config = {
  experiment_id: `${GROUP}-2026-01`,
  member: GROUP_META[GROUP].member,
  group: GROUP,
  model_id: MODEL,
  provider: ENDPOINT.includes("deepseek") ? "DeepSeek" : "OpenRouter",
  api_endpoint: ENDPOINT,
  temperature: TEMPERATURE,
  max_attempts: ATTEMPTS,
  timeout_seconds: TIMEOUT,
  with_tests: WITH_TESTS,
  feedback_mode: GROUP_META[GROUP].feedback_mode,
  conversation_mode: "carry_history",
  context_mode: GROUP_META[GROUP].context_mode,
  artifact_cache_enabled: false,
  provider_prompt_cache: process.env.OPENROUTER_ENABLE_AUTO_CACHE === "true" ? "enabled" : "disabled",
  network_retries: RETRIES,
  rate_limit: RATE_LIMIT,
  llm_thinking: THINKING,
  sample_file: toPosixPath(SAMPLE_FILE),
  sample_sha256: sha256,
  runner_commit: "submissions/code patches over official LLMutantKiller source-code",
  subject_revisions: toPosixPath(SUBJECTS),
  started_at: startedAt,
  finished_at: null,
  dry_run: DRY_RUN,
};

let predictions = [];
let calls = [];
let summary = [];
if (RESUME) {
  const pPath = join(OUT, "predictions.jsonl");
  const cPath = join(OUT, "calls.csv");
  const sPath = join(OUT, "mutant_summary.csv");
  if (existsSync(pPath)) {
    predictions = readFileSync(pPath, "utf8").trimEnd().split("\n").filter(Boolean).map((l) => JSON.parse(l));
  }
  if (existsSync(cPath)) calls = parseCsv(readFileSync(cPath, "utf8"));
  if (existsSync(sPath)) summary = parseCsv(readFileSync(sPath, "utf8"));
  const oldConfig = join(OUT, "run_config.json");
  if (existsSync(oldConfig)) {
    try { config.started_at = JSON.parse(readFileSync(oldConfig, "utf8")).started_at || startedAt; } catch {}
  }
}

function doneBefore(sample) {
  if (!RESUME || FORCE) return false;
  const row = summary.find((r) => r.sample_id === sample.sample_id && r.group === GROUP);
  if (!row) return false;
  const attempts = Number(row.attempts_used || 0);
  return row.final_category === "successful" ||
    row.final_category === "EQUIVALENT" ||
    (attempts >= ATTEMPTS && row.final_category !== "no_result");
}

function buildCommand(sample) {
  const projectPath = join(SUBJECTS, sample.project);
  return [
    "dist/src/run.js",
    "--projectPath", projectPath,
    "--mutationId", sample.mutation_id,
    "--attempts", String(ATTEMPTS),
    "--caching", "false",
    "--model", MODEL,
    "--temperature", String(TEMPERATURE),
    "--timeout", String(TIMEOUT),
    "--rate-limit", RATE_LIMIT,
    "--network-retries", String(RETRIES),
    "--outDir", RAW,
    ...(WITH_TESTS ? ["--withTests", "true"] : []),
  ];
}

function childEnv() {
  return {
    ...process.env,
    CODEBUDDY_SAFE_DELETE_ENABLED: "0",
    GROUP_MODE: GROUP,
    CONTEXT_MODE: GROUP_META[GROUP].context_mode,
    FEEDBACK_MODE: GROUP_META[GROUP].feedback_mode,
    E_GROUP_MODE: GROUP === "E" ? "1" : "0",
    LLM_THINKING: THINKING,
  };
}

function sleepSync(ms) {
  const sab = new SharedArrayBuffer(4);
  Atomics.wait(new Int32Array(sab), 0, 0, ms);
}

function findTestWithRetry(project, shortId) {
  for (let i = 0; i < 10; i++) {
    const f = findArtifactFile(RAW, project, shortId, "successful", "testCase.test.ts");
    if (f) return f;
    if (i < 9) sleepSync(500);
  }
  return null;
}

function numericDelta(current, previous) {
  const c = Number(current);
  const p = Number(previous);
  if (!Number.isFinite(c)) return "";
  if (!Number.isFinite(p)) return c;
  return c >= p ? c - p : c;
}

function processSample(sample) {
  const since = Date.now();
  const cmd = buildCommand(sample);
  let stdout = "";
  let runStatus = "ok";
  try {
    stdout = execFileSync(process.execPath, cmd, {
      cwd: OFFICIAL,
      encoding: "utf8",
      maxBuffer: 64 * 1024 * 1024,
      timeout: 40 * 60 * 1000,
      env: childEnv(),
    });
  } catch (e) {
    runStatus = "error";
    stdout = `${e.stdout || ""}\n${e.stderr || ""}\n${e.message || ""}`;
  }
  writeFileSync(join(LOG_DIR, `${sample.sample_id}.log`), stdout, "utf8");

  const report = findNewestReport(RAW, since);
  const infos = collectAttemptInfos(report?.json, sample.project, sample.mutant_short_id);
  const s = summarizeAttempts(infos);

  const testSrc = s.successful.length ? findTestWithRetry(sample.project, sample.mutant_short_id) : null;
  let testFile = "";
  if (testSrc) {
    const dest = join(TEST_DIR, sample.project, `${sample.mutant_short_id}.test.ts`);
    mkdirSync(dirname(dest), { recursive: true });
    copyFileSync(testSrc, dest);
    testFile = toPosixPath(dest);
  }

  const eqArtifact = s.equivalent
    ? findArtifactFile(RAW, sample.project, sample.mutant_short_id, "EQUIVALENT", "decision.txt")
    : null;
  const finalCategory = s.equivalent ? "EQUIVALENT" :
    (testFile ? "successful" : (s.final?.category || "no_result"));
  const { original, mutated } = originalAndMutated(finalCategory);
  const autoKilled = Boolean(testFile);
  const notes = [];
  if (s.equivalent) notes.push(`model declared EQUIVALENT at attempt ${s.equivalent.attempt}`);
  if (runStatus === "error") notes.push("official runner exited with error; see logs/ and raw/");
  if (autoKilled) notes.push("official differential execution passed; manual behavior review still required");
  if (!autoKilled && !s.equivalent && s.attemptsUsed >= ATTEMPTS) {
    notes.push("max attempts exhausted without verified kill");
  }

  const last = s.lastInfo;
  const newSummary = {
    experiment_id: config.experiment_id,
    member: config.member,
    group: GROUP,
    sample_id: sample.sample_id,
    project: sample.project,
    mutant_id: sample.mutation_id,
    gold_label: "",
    attempts_used: s.attemptsUsed,
    first_success_attempt: s.firstSuccessAttempt ?? "",
    final_category: finalCategory,
    auto_killed: autoKilled ? "true" : "false",
    valid_kill: autoKilled ? "unknown" : "false",
    invalid_kill_only: "unknown",
    e_group_decision: GROUP === "E" ? (s.equivalent ? "EQUIVALENT" : "TEST") : "",
    test_file: testFile,
    original_result: original,
    mutated_result: mutated,
    input_tokens_total: last?.tokensIn ?? "",
    output_tokens_total: last?.tokensOut ?? "",
    cost_usd_total: last?.openRouterCost ?? "",
    elapsed_seconds_total: last?.time ?? last?.elapsedSeconds ?? "",
    api_error_count: runStatus === "error" ? 1 : 0,
    notes: notes.join("; "),
  };

  const newCalls = s.ordered.map((info, idx) => ({
    experiment_id: config.experiment_id,
    member: config.member,
    group: GROUP,
    sample_id: sample.sample_id,
    project: sample.project,
    mutant_id: sample.mutation_id,
    mutant_short_id: sample.mutant_short_id,
    attempt: info.attempt,
    category: info.category,
    model_id: MODEL,
    temperature: TEMPERATURE,
    elapsed_seconds: info.time ?? info.elapsedSeconds ?? "",
    tokens_in: numericDelta(info.tokensIn, s.ordered[idx - 1]?.tokensIn),
    tokens_out: numericDelta(info.tokensOut, s.ordered[idx - 1]?.tokensOut),
    uncached_tokens_in: info.uncachedTokensIn ?? "",
    cache_write_tokens: info.cacheWriteTokens ?? "",
    cached_tokens: info.cachedTokens ?? "",
    openrouter_cost_usd: info.openRouterCost ?? "",
    api_retry_count: 0,
    request_status: "success",
    error_message: "",
    address: info.address || "",
  }));

  let newPrediction = null;
  if (GROUP === "E") {
    newPrediction = {
      sample_id: sample.sample_id,
      mutant_id: sample.mutation_id,
      decision: newSummary.e_group_decision,
      ...(testFile ? { test_file: testFile } : {}),
      kill_status: s.equivalent ? "EQUIVALENT_STOP" : (autoKilled ? "AUTO_KILLED" : "NOT_KILLED"),
      original_result: original,
      mutated_result: mutated,
      attempts_used: s.attemptsUsed,
      first_success_attempt: newSummary.first_success_attempt || undefined,
      equivalent_attempt: s.equivalent?.attempt,
      final_category: finalCategory,
      evidence: last?.address || "",
      ...(eqArtifact ? { evidence_decision: toPosixPath(eqArtifact) } : {}),
      ...(notes.length ? { notes: notes.join("; ") } : {}),
    };
  }

  return { newSummary, newCalls, newPrediction };
}

if (DRY_RUN) {
  console.log(`[dry-run] group=${GROUP} model=${MODEL} samples=${selected.length} official=${OFFICIAL}`);
  console.log(`[dry-run] context=${GROUP_META[GROUP].context_mode} feedback=${GROUP_META[GROUP].feedback_mode} e_mode=${GROUP === "E" ? "1" : "0"} thinking=${THINKING}`);
  console.log(`[dry-run] out=${OUT}`);
  for (const sample of selected) {
    console.log(`[dry-run] ${sample.sample_id} ${sample.project} ${sample.mutant_short_id}: node ${buildCommand(sample).join(" ")}`);
  }
  config.finished_at = new Date().toISOString();
  writeFileSync(join(OUT, "run_config.json"), JSON.stringify(config, null, 2) + "\n", "utf8");
  console.log(`[dry-run] 未调用模型，未运行官方工具。配置已写入 ${join(OUT, "run_config.json")}`);
  process.exit(0);
}

for (const sample of selected) {
  if (doneBefore(sample)) {
    console.log(`[skip] ${sample.sample_id} 已完成`);
    continue;
  }
  const result = processSample(sample);
  predictions = predictions.filter((p) => p.sample_id !== sample.sample_id);
  summary = summary.filter((r) => r.sample_id !== sample.sample_id);
  calls = calls.filter((r) => r.sample_id !== sample.sample_id);
  summary.push(result.newSummary);
  calls.push(...result.newCalls);
  if (result.newPrediction) predictions.push(result.newPrediction);
  console.log(
    `[${sample.sample_id}] ${sample.project} ${sample.mutant_short_id} -> ` +
    `${result.newSummary.final_category} attempts=${result.newSummary.attempts_used} ` +
    `${result.newSummary.test_file ? "test=saved" : "test=none"}`
  );
}

predictions.sort((a, b) => String(a.sample_id).localeCompare(String(b.sample_id)));
summary.sort((a, b) => String(a.sample_id).localeCompare(String(b.sample_id)));
calls.sort((a, b) =>
  String(a.sample_id).localeCompare(String(b.sample_id)) ||
  Number(a.attempt || 0) - Number(b.attempt || 0)
);

config.finished_at = new Date().toISOString();
writeFileSync(join(OUT, "run_config.json"), JSON.stringify(config, null, 2) + "\n", "utf8");
writeCsv(join(OUT, "calls.csv"), CALLS_HEADER, calls, { writeFileSync });
writeCsv(join(OUT, "mutant_summary.csv"), SUMMARY_HEADER, summary, { writeFileSync });
if (GROUP === "E") {
  writeFileSync(
    join(OUT, "predictions.jsonl"),
    predictions.map((p) => JSON.stringify(p)).join("\n") + "\n",
    "utf8"
  );
}

const killed = summary.filter((r) => r.auto_killed === "true").length;
const equivalent = summary.filter((r) => r.final_category === "EQUIVALENT").length;
const exhausted = summary.filter((r) =>
  Number(r.attempts_used) >= ATTEMPTS && !["successful", "EQUIVALENT"].includes(r.final_category)
).length;
const errors = summary.filter((r) => Number(r.api_error_count) > 0).length;
const totalTokensIn = summary.reduce((a, r) => a + (Number(r.input_tokens_total) || 0), 0);
const totalTokensOut = summary.reduce((a, r) => a + (Number(r.output_tokens_total) || 0), 0);
const analysis = [
  `# ${GROUP} 组运行摘要`,
  "",
  `- 运行目录：\`${toPosixPath(OUT)}\``,
  `- 样本数：${summary.length}`,
  `- 官方自动杀死（successful）：${killed}`,
  `- 模型声明 EQUIVALENT：${equivalent}`,
  `- 达到最大轮数但未杀死：${exhausted}`,
  `- 官方执行报错样本：${errors}`,
  `- 累计输入 token：${totalTokensIn}`,
  `- 累计输出 token：${totalTokensOut}`,
  "",
  "> 注意：\`successful\` 只表示差分执行通过；\`valid_kill\` 仍需人工行为有效性复核。",
  "> E 组提交预测前不要读取 gold_label。",
  "",
].join("\n");
writeFileSync(join(OUT, "analysis.md"), analysis, "utf8");

console.log(`\nDone. group=${GROUP} samples=${summary.length} killed=${killed} equivalent=${equivalent} exhausted=${exhausted}`);
console.log(`输出目录：${OUT}`);
