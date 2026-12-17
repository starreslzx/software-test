#!/usr/bin/env node
// 把 B/C/D/E 四组共用的官方工具补丁安全地安装到本地 LLMutantKiller source-code 副本。
// 只改官方工具的本地副本，不改 GitHub 上的官方仓库；每次覆盖前留 .bak_before_group_patch。

import { existsSync, copyFileSync, mkdirSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { execFileSync } from "node:child_process";

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = resolve(HERE, "..", "..");
const PATCHES = join(HERE, "patches");

const FILES = [
  ["testRun.ts", "src/types/testRun.ts"],
  ["report.ts", "src/utils/reporting/report.ts"],
  ["ChatClient.ts", "src/core/ChatClient.ts"],
  ["MutationTestWorker.ts", "src/core/MutationTestWorker.ts"],
  ["groupContext.ts", "src/utils/groupContext.ts"],
  ["retry_simple.hb", "templates/retry_simple.hb"],
];

function argValue(name, fallback = null) {
  const i = process.argv.indexOf(name);
  return i >= 0 && process.argv[i + 1] ? process.argv[i + 1] : fallback;
}

function resolveOfficialDir() {
  const explicit = argValue("--official") || process.env.OFFICIAL_DIR;
  if (explicit) return resolve(explicit);
  const candidates = [
    join(REPO, "source-code"),
    join(REPO, "..", "repro", "official", "source-code"),
  ];
  for (const c of candidates) {
    if (existsSync(join(c, "package.json"))) return resolve(c);
  }
  return resolve(candidates[0]);
}

const officialDir = resolveOfficialDir();
if (!existsSync(join(officialDir, "package.json"))) {
  console.error(`[prepare] 找不到官方工具目录：${officialDir}`);
  console.error("[prepare] 请用 --official <path> 或 OFFICIAL_DIR 指定包含 package.json 的 source-code 目录。");
  process.exit(2);
}

for (const [srcName, relDst] of FILES) {
  const src = join(PATCHES, srcName);
  const dst = join(officialDir, relDst);
  if (!existsSync(src)) {
    console.error(`[prepare] 缺少补丁文件：${src}`);
    process.exit(2);
  }
  mkdirSync(dirname(dst), { recursive: true });
  const bak = `${dst}.bak_before_group_patch`;
  if (existsSync(dst) && !existsSync(bak)) copyFileSync(dst, bak);
  copyFileSync(src, dst);
  console.log(`[prepare] ${relDst}`);
}

const skipBuild = process.argv.includes("--no-build");
if (!skipBuild) {
  console.log("[prepare] 编译官方工具 (npm run build) ...");
  execFileSync(process.platform === "win32" ? "npm.cmd" : "npm", ["run", "build"], {
    cwd: officialDir,
    stdio: "inherit",
    shell: process.platform === "win32",
    env: { ...process.env, CODEBUDDY_SAFE_DELETE_ENABLED: "0" },
  });
}

console.log(`[prepare] 完成：${officialDir}`);
