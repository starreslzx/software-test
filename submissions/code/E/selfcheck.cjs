// 无 LLM 的差分执行自检：验证官方 runJest + git stash/checkout 流水线
// 能在 main 分支 PASS、在 mutant 分支 FAIL，并正确分类。
// 路径可用环境变量 OFFICIAL_DIR / SUBJECTS_DIR 覆盖；下方为原作者机器的默认值。
const fs = require("fs");
const path = require("path");
const SOURCE_CODE = process.env.OFFICIAL_DIR || "D:/桌面/软测小组报告/repro/official/source-code";
const SUBJECTS = process.env.SUBJECTS_DIR || "D:/桌面/软测小组报告/repro/subject_repositories";
const { runJest } = require(path.join(SOURCE_CODE, "dist/src/utils/tests.js"));
const { run_stash_and_checkout } = require(path.join(SOURCE_CODE, "dist/src/utils/git.js"));
const pm = require(path.join(SOURCE_CODE, "dist/src/utils/packageManager.js"));
const { execSync } = require("child_process");
// 依赖已安装好（node_modules 存在），临时跳过每次必跑的 npm ci，仅验证差分执行流水线
pm.ensureRepoInstalled = async () => {};
// 切换分支后必须清掉 jest/ts-jest 的 transform 缓存，否则会用旧分支的编译结果（关键！）
// 注意：runJest 以 process.cwd() 为编排器根目录，因此本脚本必须从 source-code 目录运行。
const CACHE_DIR = path.join(SOURCE_CODE, "node_modules/.cache");
function clearJestCache() {
  try { fs.rmSync(CACHE_DIR, { recursive: true, force: true }); } catch {}
}

// runJest 以 process.cwd() 为编排器根目录查找 jest 与 jest.config.cjs，
// 因此无论本脚本从哪运行，都强制切到 source-code 目录。
process.chdir(SOURCE_CODE);

const REPO = path.join(SUBJECTS, "countries-and-timezones");
const MUTANT = "mutant-36f4edabd153ee3cf9856882c57848de4136d373";
// 测试必须落在 source-code 目录树内，jest 的 roots 默认是编排器根目录
const testDir = path.join(SOURCE_CODE, "__selfcheck__");
fs.mkdirSync(testDir, { recursive: true });
const testPath = path.join(testDir, "__diff__.test.ts");
fs.writeFileSync(testPath, `
import { getTimezonesForCountry } from "../../../subject_repositories/countries-and-timezones/src/index.js";
describe("mutant-36f4edab differential", () => {
  it("country without timezones yields [] (main) not [Stryker was here] (mutant)", () => {
    const r = getTimezonesForCountry("AD"); // Andorra: no timezones in data
    expect(Array.isArray(r)).toBe(true);
    expect(r).toEqual([]); // main -> []; mutant -> non-empty ["Stryker was here"]
  });
});
`);

(async () => {
  await run_stash_and_checkout(REPO, "main", true, 300000);
  clearJestCache();
  const mainRes = await runJest(REPO, testPath, { quiet: false, noColor: true });
  console.log("MAIN passed =", mainRes.passed);

  await run_stash_and_checkout(REPO, MUTANT, true, 300000);
  clearJestCache();
  const mutRes = await runJest(REPO, testPath, { quiet: false, noColor: true });
  console.log("MUTANT passed =", mutRes.passed);

  const ok = mainRes.passed === true && mutRes.passed === false;
  console.log("DIFFERENTIAL PIPELINE OK =", ok);

  await run_stash_and_checkout(REPO, "main", true, 300000);
  process.exit(ok ? 0 : 2);
})().catch((e) => {
  console.error("SELFCHECK ERROR:", e && e.message ? e.message : e);
  process.exit(1);
});
