#!/usr/bin/env node
// 离线自检：不调用 LLM、不运行官方工具，只检查运行前条件。

import { existsSync, readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { loadSamples } from "./lib/samples.mjs";

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = resolve(HERE, "..", "..");

function arg(name, fallback = null) {
  const i = process.argv.indexOf(name);
  return i >= 0 && process.argv[i + 1] ? process.argv[i + 1] : fallback;
}

function resolveOfficial() {
  const explicit = arg("--official") || process.env.OFFICIAL_DIR;
  if (explicit) return resolve(explicit);
  for (const c of [
    join(REPO, "source-code"),
    join(REPO, "..", "repro", "official", "source-code"),
  ]) {
    if (existsSync(join(c, "package.json"))) return resolve(c);
  }
  return null;
}

function resolveSubjects() {
  const explicit = arg("--subjects") || process.env.SUBJECTS_DIR;
  if (explicit) return resolve(explicit);
  for (const c of [
    join(REPO, "subject_repositories"),
    join(REPO, "..", "repro", "subject_repositories"),
  ]) {
    if (existsSync(c)) return resolve(c);
  }
  return null;
}

const official = resolveOfficial();
const subjects = resolveSubjects();
const sampleFile = resolve(arg("--samples") || join(REPO, "data", "focus100.json"));
const results = [];
const check = (name, ok, detail) => results.push({ name, ok, detail });

const [nodeMajor] = process.versions.node.split(".").map(Number);
check("Node >= 20.19.4", nodeMajor >= 20, `当前 ${process.versions.node}`);

check("样本文件存在", existsSync(sampleFile), sampleFile);
if (existsSync(sampleFile)) {
  try {
    const { samples } = loadSamples(sampleFile);
    check("样本数为 100", samples.length === 100, `实际 ${samples.length}`);
  } catch (e) {
    check("样本文件可解析", false, e.message);
  }
}

check("官方工具目录存在", Boolean(official), official || "未找到");
if (official) {
  check("官方 CLI 已编译", existsSync(join(official, "dist", "src", "run.js")), join(official, "dist", "src", "run.js"));
  const worker = join(official, "src", "core", "MutationTestWorker.ts");
  const hasWorker = existsSync(worker) && readFileSync(worker, "utf8").includes("GROUP_MODE");
  check("B/C/D/E 补丁已安装", hasWorker, "MutationTestWorker.ts 含 GROUP_MODE");
  check("D 组简单反馈模板存在", existsSync(join(official, "templates", "retry_simple.hb")), "templates/retry_simple.hb");
  check("B 组上下文辅助函数存在", existsSync(join(official, "src", "utils", "groupContext.ts")), "src/utils/groupContext.ts");
  const envPath = join(official, ".env");
  if (existsSync(envPath)) {
    const env = readFileSync(envPath, "utf8");
    check("已配置 API endpoint", /OPENROUTER_LLM_API_ENDPOINT=/.test(env), "来自官方 .env");
    check("已配置 API key", /OPENROUTER_API_KEY=(?!replace-with)/.test(env) || process.env.OPENROUTER_LLM_AUTH_HEADERS, "密钥已隐藏");
  } else {
    check("已配置 API 环境变量", Boolean(process.env.OPENROUTER_API_KEY || process.env.OPENROUTER_LLM_AUTH_HEADERS), "未找到 .env，使用环境变量");
  }
}

check("subject_repositories 存在", Boolean(subjects), subjects || "未找到");
if (subjects) {
  try {
    const { samples } = loadSamples(sampleFile);
    const projects = [...new Set(samples.map((s) => s.project))];
    const missing = projects.filter((p) => !existsSync(join(subjects, p)));
    check("样本项目均已克隆", missing.length === 0, missing.length ? `缺少 ${missing.join(", ")}` : `${projects.length} 个项目齐全`);
  } catch {}
}

let failed = 0;
for (const r of results) {
  if (!r.ok) failed += 1;
  console.log(`${r.ok ? "[OK]  " : "[FAIL]"} ${r.name}${r.detail ? ` — ${r.detail}` : ""}`);
}
console.log(`\n自检结果：${results.length - failed}/${results.length} 通过`);
process.exit(failed ? 1 : 0);
