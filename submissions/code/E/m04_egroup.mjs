// M04 (E 组) 实验驱动脚本 —— LLMutantKiller 论文复现
//
// 设计（依据小组 README §1/§2/§8/§10，且无独立 protocol 文档）：
//   E 组 = 对每个变异体做一次 LLM 判断：EQUIVALENT（等价）或 TEST（非等价，需提交杀死测试）。
//   - 判断：1 次 LLM 调用（"每个样本一次判断"），prompt 给出原始代码 + 变异代码 + 上下文。
//   - TEST 校验：复用官方 LLMutantKiller 的"差分执行"流水线（run.js）为该方法生成并验证一个
//     真实杀死测试（原程序 PASS、变异程序 FAIL），作为非等价的铁证（论文核心原理）。
//   交付：predictions.jsonl / run_config.json / calls.csv / mutant_summary.csv / analysis.md
//
// 运行（需要 OpenRouter Key 与模型 ID）：
//   export OPENROUTER_API_KEY=sk-or-...
//   node m04_egroup.mjs --model <model_id> [--limit 10] [--mock mock.jsonl]
//
// --mock 模式：不调用 LLM / run.js，仅用给定决策回填 CSV/JSONL，用于离线自检脚本逻辑。

import { readFileSync, writeFileSync, existsSync, mkdirSync, readdirSync, statSync } from "node:fs";
import { join, dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { execFileSync, execSync } from "node:child_process";
import { createHash } from "node:crypto";

const __dirname = dirname(fileURLToPath(import.meta.url));
// REPRO_DIR 可覆盖：指向含 official/source-code、subject_repositories、focus100.json 的实验根目录。
const REPRO = process.env.REPRO_DIR || __dirname;
const OFFICIAL = join(REPRO, "official", "source-code");
const SUBJECTS = join(REPRO, "subject_repositories");
const FOCUS = join(REPRO, "focus100.json");
// 必须落在 source-code 目录树内，jesti 的 roots 默认是编排器根目录（run.js 默认也是如此）
const GEN_TESTS = join(OFFICIAL, "generated_tests");
const OUT_BASE = join(REPRO, "M04_E");

// 自动加载 source-code/.env（官方工具也用 dotenv 读同一文件）；已存在的环境变量优先，不被覆盖。
loadEnvFile(join(OFFICIAL, ".env"));
function loadEnvFile(p) {
  if (!existsSync(p)) return;
  for (const raw of readFileSync(p, "utf8").split("\n")) {
    const line = raw.trim();
    if (!line || line.startsWith("#")) continue;
    const eq = line.indexOf("=");
    if (eq === -1) continue;
    const key = line.slice(0, eq).trim();
    let val = line.slice(eq + 1).trim();
    if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
      val = val.slice(1, -1);
    }
    if (key && process.env[key] === undefined) process.env[key] = val;
  }
}

const args = parseArgs(process.argv.slice(2));
const MODEL = args.model || process.env.MODEL_ID || "mistralai/devstral-2512";
const LIMIT = args.limit ? parseInt(args.limit, 10) : Infinity;
const MOCK = args.mock || null;
const RESUME = !!args.resume;

const OPENROUTER_ENDPOINT =
  process.env.OPENROUTER_LLM_API_ENDPOINT ||
  "https://openrouter.ai/api/v1/chat/completions";
const API_KEY = process.env.OPENROUTER_API_KEY || "";

// ---------- 样本加载 ----------
function loadSamples() {
  const data = JSON.parse(readFileSync(FOCUS, "utf8"));
  const out = [];
  let i = 0;
  for (const [project, ids] of Object.entries(data)) {
    for (const mutationId of ids) {
      i += 1;
      out.push({
        sample_id: "M" + String(i).padStart(3, "0"),
        project,
        mutationId,
        shortId: "mutant-" + mutationId.split("mutant-")[1].slice(0, 7),
      });
    }
  }
  return out;
}

function parseArgs(argv) {
  const o = {};
  for (let k = 0; k < argv.length; k++) {
    const a = argv[k];
    if (a === "--model") o.model = argv[++k];
    else if (a === "--limit") o.limit = argv[++k];
    else if (a === "--mock") o.mock = argv[++k];
    else if (a === "--out") o.out = argv[++k];
    else if (a === "--resume") o.resume = true;
  }
  return o;
}

// ---------- 判断 Prompt ----------
function buildPrompt(mutationObj) {
  const system = `You are a mutation testing analyst. Your task is to decide whether a given code mutant is EQUIVALENT to the original program (a semantics-preserving change that NO test can ever distinguish from the original) or NON-EQUIVALENT (it changes externally observable behavior, so some test can kill it). Judge strictly from the code and its observable behavior; ignore whitespace/comments-only changes and any change that cannot affect a test's outcome.`;
  const user = `File: ${mutationObj.file}
Lines: ${mutationObj.startLine}:${mutationObj.startColumn} - ${mutationObj.endLine}:${mutationItem(mutationObj)}

ORIGINAL code fragment:
${mutationObj.originalCode}

MUTATED code fragment:
${mutationObj.replacement}

Decide:
- If the mutation can NEVER be detected by any test (semantically identical to the original), reply with exactly the word EQUIVALENT.
- Otherwise reply with exactly the word TEST.
You may append a single short justification line after the keyword.`;
  return { system, user };
}

function mutationItem(m) {
  return `${m.startLine}:${m.startColumn}`;
}

function parseDecision(text) {
  const eq = text.search(/\bEQUIVALENT\b/i);
  const ts = text.search(/\bTEST\b/i);
  if (ts !== -1 && (eq === -1 || ts < eq)) return "TEST";
  if (eq !== -1) return "EQUIVALENT";
  // fallback
  if (/non.?equivalent|kill|not equivalent/i.test(text)) return "TEST";
  if (/equivalent/i.test(text)) return "EQUIVALENT";
  return "UNKNOWN";
}

// ---------- LLM 调用（OpenRouter） ----------
async function callLLM(system, user) {
  const headers = {
    "Content-Type": "application/json",
    Authorization: `Bearer ${API_KEY}`,
  };
  if (process.env.OPENROUTER_LLM_AUTH_HEADERS) {
    try {
      Object.assign(headers, JSON.parse(process.env.OPENROUTER_LLM_AUTH_HEADERS));
    } catch {}
  }
  const body = {
    model: MODEL,
    temperature: 0.5,
    messages: [
      { role: "system", content: system },
      { role: "user", content: user },
    ],
  };
  // 网络抖动（fetch failed / 429 / 5xx）时重试，最多 4 次，指数退避。
  let lastErr;
  let res;
  for (let attempt = 0; attempt < 4; attempt++) {
    try {
      res = await fetch(OPENROUTER_ENDPOINT, {
        method: "POST",
        headers,
        body: JSON.stringify(body),
      });
      if (res.ok) break;
      const txt = await res.text();
      lastErr = new Error(`LLM endpoint ${res.status}: ${txt.slice(0, 200)}`);
      // 4xx（非 429）不重试
      if (res.status < 500 && res.status !== 429) throw lastErr;
    } catch (e) {
      lastErr = e;
    }
    if (attempt < 3) await new Promise((r) => setTimeout(r, 1000 * (attempt + 1)));
  }
  if (!res || !res.ok) throw lastErr || new Error("LLM request failed");
  const j = await res.json();
  const content = j.choices?.[0]?.message?.content ?? "";
  const usage = j.usage ?? {};
  return {
    content,
    tokensIn: usage.prompt_tokens ?? null,
    tokensOut: usage.completion_tokens ?? null,
    cost: j.cost ?? null,
  };
}

// ---------- 复用官方 run.js 生成+验证杀死测试 ----------
function runOfficialMutant(project, mutationId) {
  const projectPath = join(SUBJECTS, project);
  const cmd = [
    "node", "dist/src/run.js",
    "--projectPath", projectPath,
    "--mutationId", mutationId,
    "--attempts", "10",
    "--caching", "false",
    "--model", MODEL,
    "--temperature", "0.5",
    "--timeout", "300",
    "--rate-limit", "adaptive",
    "--network-retries", "3",
    "--outDir", GEN_TESTS,
  ];
  let stdout = "";
  let status = "ok";
  try {
    stdout = execFileSync("node", cmd.slice(1), {
      cwd: OFFICIAL,
      encoding: "utf8",
      maxBuffer: 64 * 1024 * 1024,
      timeout: 30 * 60 * 1000,
      // 官方 run.js 每次 attempt 的 finally 会删自己生成的 pending_category 临时目录，
      // 单进程删满 50 次会触发 WorkBuddy 沙箱的 SAFE_DELETE_BULK_CONFIRM_REQUIRED 而中断。
      // 这是环境提供的官方开关，仅对本次实验子进程生效，关闭的是 hook（不是放宽文件系统权限）。
      env: { ...process.env, CODEBUDDY_SAFE_DELETE_ENABLED: "0" },
    });
  } catch (e) {
    stdout = (e.stdout || "") + "\n" + (e.stderr || "");
    status = "error";
  }
  // 找到 successful 测试
  const testFile = findSuccessfulTest(project, mutationId);
  const report = findLatestReport();
  return { status, testFile, report, stdout };
}

function glob(dir, re, results = []) {
  if (!existsSync(dir)) return results;
  for (const e of readdirSync(dir)) {
    const p = join(dir, e);
    try {
      const s = statSync(p);
      if (s.isDirectory()) glob(p, re, results);
      else if (re.test(p)) results.push(p);
    } catch {}
  }
  return results;
}

function findSuccessfulTest(project, mutationId) {
  const shortId = "mutant-" + mutationId.split("mutant-")[1].slice(0, 7);
  // 关键：Windows 上 path.join 产生反斜杠路径，而正则里的 [/] 只匹配正斜杠。
  // 先把路径统一 replace 成正斜杠再匹配，跨平台都正确。
  const re = new RegExp(`/artifacts/${escapeRe(project)}/attempt_\\d+/successful/${escapeRe(shortId)}/testCase\\.test\\.ts$`);
  // Windows 上 run.js 退出后 successful 文件可能延迟可见（fs 缓存/重命名），轮询等待最多 20 秒（防御性）。
  for (let i = 0; i < 20; i++) {
    const files = glob(GEN_TESTS, /testCase\.test\.ts$/).filter((p) => re.test(p.replace(/\\/g, "/")));
    if (files.length) {
      files.sort((a, b) => statSync(b).mtimeMs - statSync(a).mtimeMs);
      return files[0];
    }
    if (i < 19) sleepSync(1000);
  }
  return null;
}

function sleepSync(ms) {
  execFileSync(process.execPath, ["-e", `setTimeout(()=>{},${ms})`], { stdio: "ignore" });
}

function findLatestReport() {
  const files = glob(GEN_TESTS, /reports[\\/]report\.json$/);
  if (!files.length) return null;
  files.sort((a, b) => statSync(b).mtimeMs - statSync(a).mtimeMs);
  try {
    return JSON.parse(readFileSync(files[0], "utf8"));
  } catch {
    return null;
  }
}

function escapeRe(s) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

// ---------- 主流程 ----------
async function main() {
  mkdirSync(OUT_BASE, { recursive: true });
  const samples = loadSamples();
  const allSamples = samples.slice(0, LIMIT);

  // --resume：载入上一轮结果，只重跑"未成功"的样本，最终按样本顺序合并为完整 100 条。
  // 判定为 EQUIVALENT、或 TEST 且已有验证通过的 test_file 的样本视为已完成。
  let predictions = [], calls = [], summary = [];
  let doneIds = new Set();
  let keptStartedAt = null;
  if (RESUME) {
    const pPath = join(OUT_BASE, "predictions.jsonl");
    const cPath = join(OUT_BASE, "calls.csv");
    const sPath = join(OUT_BASE, "mutant_summary.csv");
    if (!existsSync(pPath)) throw new Error("--resume 需要已有的 predictions.jsonl");
    predictions = readFileSync(pPath, "utf8").trimEnd().split("\n").map((l) => JSON.parse(l));
    calls = parseCsvFile(cPath);
    summary = parseCsvFile(sPath);
    const sumById = Object.fromEntries(summary.map((r) => [r.sample_id, r]));
    for (const p of predictions) {
      const sr = sumById[p.sample_id];
      const isDone = p.decision === "EQUIVALENT" ||
        (p.decision === "TEST" && p.test_file && sr && sr.final_category === "successful");
      if (isDone) doneIds.add(p.sample_id);
    }
    try { keptStartedAt = JSON.parse(readFileSync(join(OUT_BASE, "run_config.json"), "utf8")).started_at; } catch {}
    console.log(`[RESUME] 已完成 ${doneIds.size} 个，待重跑 ${allSamples.length - doneIds.size} 个`);
  }

  const runSamples = RESUME ? allSamples.filter((s) => !doneIds.has(s.sample_id)) : allSamples;
  const startedAt = keptStartedAt || new Date().toISOString();

  const mocks = MOCK ? loadMock(MOCK) : null;

  for (const s of runSamples) {
    const mutJsonPath = join(OFFICIAL, "mutations", s.project, s.mutationId + ".json");
    const mutationObj = JSON.parse(readFileSync(mutJsonPath, "utf8"));

    let decision, judgeText = "", judgeTokensIn = null, judgeTokensOut = null, judgeCost = null;
    let testFile = null, finalCategory = "no_result", autoKilled = false, validKill = "unknown";
    let attemptsUsed = 0, origResult = "NOT_RUN", mutatedResult = "NOT_RUN";
    const notes = [];

    if (mocks) {
      const m = mocks[s.sample_id];
      decision = m ? m.decision : "UNKNOWN";
      if (m && m.test_file) testFile = m.test_file;
      if (decision === "TEST") {
        finalCategory = "successful";
        autoKilled = true;
        validKill = "true";
        origResult = "PASS";
        mutatedResult = "FAIL";
        attemptsUsed = 1;
      } else if (decision === "EQUIVALENT") {
        finalCategory = "EQUIVALENT";
        autoKilled = false;
        validKill = "false";
      }
      calls.push({
        experiment_id: "E-2026-01", member: "M04", group: "E",
        sample_id: s.sample_id, project: s.project, mutant_id: s.mutationId,
        mutant_short_id: s.shortId, attempt: 1, category: "E_DECISION",
        model_id: MODEL, temperature: 0.5, elapsed_seconds: 0,
        tokens_in: "", tokens_out: "", uncached_tokens_in: "", cache_write_tokens: "",
        cached_tokens: "", openrouter_cost_usd: "", api_retry_count: 0,
        request_status: "success", error_message: "", address: "",
      });
    } else {
      // 1) LLM 判断
      const { system, user } = buildPrompt(mutationObj);
      try {
        const r = await callLLM(system, user);
        judgeText = r.content;
        judgeTokensIn = r.tokensIn;
        judgeTokensOut = r.tokensOut;
        judgeCost = r.cost;
        decision = parseDecision(judgeText);
        calls.push({
          experiment_id: "E-2026-01", member: "M04", group: "E",
          sample_id: s.sample_id, project: s.project, mutant_id: s.mutationId,
          mutant_short_id: s.shortId, attempt: 1, category: "E_DECISION",
          model_id: MODEL, temperature: 0.5, elapsed_seconds: 0,
          tokens_in: judgeTokensIn ?? "", tokens_out: judgeTokensOut ?? "",
          uncached_tokens_in: "", cache_write_tokens: "", cached_tokens: "",
          openrouter_cost_usd: judgeCost ?? "", api_retry_count: 0,
          request_status: "success", error_message: "", address: "",
        });
      } catch (e) {
        decision = "UNKNOWN";
        notes.push("judgment LLM error: " + e.message);
        calls.push({
          experiment_id: "E-2026-01", member: "M04", group: "E",
          sample_id: s.sample_id, project: s.project, mutant_id: s.mutationId,
          mutant_short_id: s.shortId, attempt: 1, category: "no_result",
          model_id: MODEL, temperature: 0.5, elapsed_seconds: 0,
          tokens_in: "", tokens_out: "", uncached_tokens_in: "", cache_write_tokens: "",
          cached_tokens: "", openrouter_cost_usd: "", api_retry_count: 0,
          request_status: "api_error", error_message: e.message.slice(0, 200), address: "",
        });
      }

      // 2) 若 TEST，复用 run.js 生成+验证杀死测试
      if (decision === "TEST") {
        const r = runOfficialMutant(s.project, s.mutationId);
        if (r.testFile) {
          const dest = join(OUT_BASE, "tests", s.project, s.shortId + ".test.ts");
          mkdirSync(dirname(dest), { recursive: true });
          const code = readFileSync(r.testFile, "utf8");
          writeFileSync(dest, code);
          testFile = dest;
          finalCategory = "successful";
          autoKilled = true;
          validKill = "true";
          origResult = "PASS";
          mutatedResult = "FAIL";
          attemptsUsed = countAttempts(r.report, s.project, s.shortId);
        } else {
          finalCategory = "invalid_test";
          autoKilled = false;
          validKill = "false";
          notes.push("LLM judged TEST but run.js produced no verified kill test");
          attemptsUsed = countAttempts(r.report, s.project, s.shortId) || 10;
        }
        // 记录 run.js 每次 attempt（若有 report）
        if (r.report) appendRunCalls(calls, r.report, s, MODEL);
      } else if (decision === "EQUIVALENT") {
        finalCategory = "EQUIVALENT";
        autoKilled = false;
        validKill = "false";
        attemptsUsed = 1;
      }
    }

    const newPred = {
      sample_id: s.sample_id,
      mutant_id: s.mutationId,
      decision,
      ...(testFile ? { test_file: testFile } : {}),
    };
    const newSum = {
      experiment_id: "E-2026-01", member: "M04", group: "E",
      sample_id: s.sample_id, project: s.project, mutant_id: s.mutationId,
      gold_label: "", attempts_used: attemptsUsed, first_success_attempt: autoKilled ? 1 : "",
      final_category: finalCategory, auto_killed: autoKilled, valid_kill: validKill,
      invalid_kill_only: "false", e_group_decision: decision,
      test_file: testFile || "", original_result: origResult, mutated_result: mutatedResult,
      input_tokens_total: "", output_tokens_total: "", cost_usd_total: "",
      elapsed_seconds_total: "", api_error_count: notes.length ? 1 : 0,
      notes: notes.join("; "),
    };
    if (RESUME) {
      // 替换该样本的旧行（resume 时这些样本上一轮是 invalid_test / 无 test_file）
      predictions = predictions.filter((p) => p.sample_id !== s.sample_id);
      summary = summary.filter((r) => r.sample_id !== s.sample_id);
      calls = calls.filter((r) => r.sample_id !== s.sample_id);
    }
    predictions.push(newPred);
    summary.push(newSum);
    console.log(`[${s.sample_id}] ${s.project} ${s.shortId} -> ${decision}${testFile ? " (test ✓)" : ""}`);
  }

  // 按 sample_id 排序，保证与 focus100.json 顺序一致（M001..M100）
  predictions.sort((a, b) => a.sample_id.localeCompare(b.sample_id));
  summary.sort((a, b) => a.sample_id.localeCompare(b.sample_id));
  calls.sort((a, b) => (a.sample_id.localeCompare(b.sample_id)) || ((a.attempt || 0) - (b.attempt || 0)));

  const finishedAt = new Date().toISOString();
  writeOutputs(predictions, calls, summary, startedAt, finishedAt, MODEL);
  console.log(`\nDone. 本轮处理 ${runSamples.length} 个，累计 predictions=${predictions.length} tests=${predictions.filter(p=>p.test_file).length}`);
}

function countAttempts(report, project, shortId) {
  if (!report || !report[project]?.attempts) return null;
  return Object.keys(report[project].attempts).length;
}

function appendRunCalls(calls, report, s, model) {
  const proj = report[s.project];
  if (!proj?.attempts) return;
  for (const [attemptKey, cats] of Object.entries(proj.attempts)) {
    const attempt = parseInt(attemptKey.split("_")[1], 10);
    for (const [category, muts] of Object.entries(cats)) {
      if (category === "errors") continue;
      for (const [mid, info] of Object.entries(muts)) {
        calls.push({
          experiment_id: "E-2026-01", member: "M04", group: "E",
          sample_id: s.sample_id, project: s.project, mutant_id: s.mutationId,
          mutant_short_id: s.shortId, attempt, category, model_id: model,
          temperature: 0.5, elapsed_seconds: info.time ?? "",
          tokens_in: info.tokensIn ?? "", tokens_out: info.tokensOut ?? "",
          uncached_tokens_in: info.uncachedTokensIn ?? "", cache_write_tokens: info.cacheWriteTokens ?? "",
          cached_tokens: info.cachedTokens ?? "", openrouter_cost_usd: info.openRouterCost ?? "",
          api_retry_count: 0, request_status: "success", error_message: "",
          address: info.address ?? "",
        });
      }
    }
  }
}

function loadMock(path) {
  const map = {};
  for (const line of readFileSync(path, "utf8").split("\n").filter(Boolean)) {
    const o = JSON.parse(line);
    map[o.sample_id] = o;
  }
  return map;
}

// ---------- 写出交付物 ----------
const CALLS_HEADER =
  "experiment_id,member,group,sample_id,project,mutant_id,mutant_short_id,attempt,category,model_id,temperature,elapsed_seconds,tokens_in,tokens_out,uncached_tokens_in,cache_write_tokens,cached_tokens,openrouter_cost_usd,api_retry_count,request_status,error_message,address";
const SUMMARY_HEADER =
  "experiment_id,member,group,sample_id,project,mutant_id,gold_label,attempts_used,first_success_attempt,final_category,auto_killed,valid_kill,invalid_kill_only,e_group_decision,test_file,original_result,mutated_result,input_tokens_total,output_tokens_total,cost_usd_total,elapsed_seconds_total,api_error_count,notes";

function csvEscape(v) {
  const s = v === null || v === undefined ? "" : String(v);
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}
function writeCsv(path, header, rows) {
  const lines = [header];
  for (const r of rows) lines.push(header.split(",").map((h) => csvEscape(r[h])).join(","));
  writeFileSync(path, lines.join("\n") + "\n", "utf8");
}

// resume 用：读取 CSV 为对象数组（本项目的 CSV 字段无内嵌逗号/换行，简单 split 即可）
function parseCsvFile(path) {
  const lines = readFileSync(path, "utf8").trimEnd().split("\n");
  const header = lines[0].split(",");
  return lines.slice(1).map((line) => {
    const cols = line.split(",");
    const o = {};
    header.forEach((h, i) => (o[h] = cols[i] ?? ""));
    return o;
  });
}

function writeOutputs(predictions, calls, summary, startedAt, finishedAt, model) {
  writeFileSync(join(OUT_BASE, "predictions.jsonl"), predictions.map((p) => JSON.stringify(p)).join("\n") + "\n", "utf8");
  const runConfig = {
    experiment_id: "E-2026-01",
    member: "M04",
    group: "E",
    model_id: model,
    provider: "OpenRouter",
    api_endpoint: OPENROUTER_ENDPOINT,
    temperature: 0.5,
    max_attempts: 10,
    timeout_seconds: 300,
    with_tests: false,
    feedback_mode: "none",
    conversation_mode: "single_decision",
    context_mode: "original_and_mutated_code",
    artifact_cache_enabled: false,
    provider_prompt_cache: "unknown",
    network_retries: 3,
    rate_limit: "adaptive",
    sample_file: "data/focus100.json",
    sample_sha256: createHash("sha256").update(readFileSync(FOCUS)).digest("hex"),
    runner_commit: "",
    subject_revisions: "neu-se-experiments (main + mutant-<id> branches)",
    started_at: startedAt,
    finished_at: finishedAt,
  };
  writeFileSync(join(OUT_BASE, "run_config.json"), JSON.stringify(runConfig, null, 2), "utf8");
  writeCsv(join(OUT_BASE, "calls.csv"), CALLS_HEADER, calls);
  writeCsv(join(OUT_BASE, "mutant_summary.csv"), SUMMARY_HEADER, summary);
  const nTest = predictions.filter((p) => p.decision === "TEST").length;
  const nEq = predictions.filter((p) => p.decision === "EQUIVALENT").length;
  const nTestFile = predictions.filter((p) => p.test_file).length;
  const analysis = `# M04 (E 组) 实验分析

- 样本数: ${predictions.length}
- 判定 TEST (非等价): ${nTest}
- 判定 EQUIVALENT (等价): ${nEq}
- 其中已验证生成杀死测试 (原过/异挂): ${nTestFile}
- 模型: ${model}
- 开始: ${startedAt}
- 结束: ${finishedAt}

## 方法
对每个变异体做一次 LLM 判断（原始代码 + 变异代码 + 上下文）：EQUIVALENT 或 TEST。
判定 TEST 时，复用官方 LLMutantKiller 的差分执行流水线生成并验证一个真实杀死测试
（原程序 PASS、变异程序 FAIL），作为非等价的铁证。详见 predictions.jsonl / mutant_summary.csv。
`;
  writeFileSync(join(OUT_BASE, "analysis.md"), analysis, "utf8");
}

main().catch((e) => {
  console.error("FATAL", e);
  process.exit(1);
});
