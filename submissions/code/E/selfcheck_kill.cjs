// 端到端演示：差分执行能“杀死”一个非等价变异体。
// 在 plural 仓库创建一个临时分支，注入一个真实非等价变异（默认复数 word+'s' -> word+'es'），
// 手写测试 plural('dog')==='dogs'：main 应通过、变异分支应失败。完成后删除临时分支。
// 路径可用环境变量 OFFICIAL_DIR / SUBJECTS_DIR 覆盖；下方为原作者机器的默认值。
const fs = require("fs");
const { execSync } = require("child_process");
const path = require("path");
const SOURCE_CODE = process.env.OFFICIAL_DIR || "D:/桌面/软测小组报告/repro/official/source-code";
const SUBJECTS = process.env.SUBJECTS_DIR || "D:/桌面/软测小组报告/repro/subject_repositories";
const { runJest } = require(path.join(SOURCE_CODE, "dist/src/utils/tests.js"));
const { run_stash_and_checkout } = require(path.join(SOURCE_CODE, "dist/src/utils/git.js"));
const pm = require(path.join(SOURCE_CODE, "dist/src/utils/packageManager.js"));

// runJest 以 process.cwd() 为编排器根目录，强制切到 source-code。
process.chdir(SOURCE_CODE);
pm.ensureRepoInstalled = async () => {};

const REPO = path.join(SUBJECTS, "plural");
const TEMP = "temp-demo-kill";
const IDX = path.join(REPO, "index.js");
const testDir = path.join(SOURCE_CODE, "__selfcheck__");
fs.mkdirSync(testDir, { recursive: true });
const testPath = path.join(testDir, "__kill__.test.ts");
fs.writeFileSync(testPath, `
import plural from "../../../subject_repositories/plural/index.js";
describe("plural synthetic non-equivalent mutant", () => {
  it("default pluralization of 'dog' is 'dogs' (not 'doges')", () => {
    expect(plural("dog")).toBe("dogs");
  });
});
`);

function sh(c) { try { execSync(c, { cwd: REPO, stdio: "ignore" }); } catch {} }

(async () => {
  let ok = false;
  try {
    // 1) 回到 main 并创建临时变异分支
    sh(`git checkout -f main`);
    sh(`git branch -D ${TEMP} 2>nul || true`);
    sh(`git checkout -b ${TEMP} main`);
    // 2) 注入变异：默认复数 word+'s' -> word+'es'
    let src = fs.readFileSync(IDX, "utf8");
    src = src.replace("return word + 's'", "return word + 'es'");
    if (!src.includes("return word + 'es'")) throw new Error("突变注入失败：未找到目标行");
    fs.writeFileSync(IDX, src);
    sh(`git add -A && git commit -q -m "synthetic demo mutant"`);

    // 3) main 分支：应通过
    await run_stash_and_checkout(REPO, "main", true, 300000);
    const mainRes = await runJest(REPO, testPath, { quiet: true, noColor: true });
    console.log("MAIN passed =", mainRes.passed);

    // 4) 变异分支：应失败（dog -> doges）
    await run_stash_and_checkout(REPO, TEMP, true, 300000);
    const mutRes = await runJest(REPO, testPath, { quiet: true, noColor: true });
    console.log("MUTANT passed =", mutRes.passed);

    ok = mainRes.passed === true && mutRes.passed === false;
    console.log("DIFFERENTIAL KILL OK =", ok);
  } catch (e) {
    console.error("KILL SELFCHECK ERROR:", e && e.stack ? e.stack : e);
  } finally {
    // 5) 清理：回到 main，删临时分支
    try {
      sh(`git checkout -f main`);
      sh(`git branch -D ${TEMP}`);
    } catch {}
  }
  process.exit(ok ? 0 : 2);
})();
