# B/C/D/E 组实验代码整合说明

## 0. 先说结论

`submissions/code/` 汇总了 B/C/D/E 四组的实验代码，分两层：

1. **统一运行器**（本目录根）：`run_experiment.mjs` 一个入口跑四组，保证样本、模型、温度、轮数、反馈规则和产物格式一致；配套 `prepare_official.mjs`、`selfcheck.mjs`、`lib/`、`patches/`。
2. **各组原生源码**：`B/`、`C/`、`D/`、`E/` 保存各组自己提交的脚本/补丁（来源见下表）；`F/` 为汇报图表脚本。

各组源码来源：

| 组 | 目录 | 来源 |
|---|---|---|
| B | `B/` | 缩减上下文驱动脚本 + patch |
| C | `C/` | `member/M01` 分支 `M01_C组实验源码.zip` 解压，含完整官方工具副本 |
| D | `D/` | `m03` 分支 `source-code` 的 Worker 修改 + diff |
| E | `E/` | 本机历史驱动脚本（旧版单轮、新版多轮、恢复/自检） |

统一运行器不改官方仓库原文件，只在本地克隆的 `source-code/` 上安装最小补丁；也不动各组已提交的结果目录（`submissions/M01`～`M04`）。依赖要求见本目录 `requirements.txt`。所有代码都在 `submissions/code/`，不改变原有结果文件的主要内容。

---

## 1. 目录结构

```text
.
├── README.md                 # 原仓库说明（协议、字段定义）
├── requirements.txt          # 运行环境要求
├── submissions/code/
│   ├── README.md             # 本文件
│   ├── package.json          # npm scripts
│   ├── run_experiment.mjs    # 统一实验入口
│   ├── prepare_official.mjs  # 给官方工具安装 B/C/D/E 补丁并编译
│   ├── selfcheck.mjs         # 离线自检
│   ├── lib/                  # 样本、CSV、报告解析小工具
│   ├── patches/              # 安装到官方 source-code 的补丁文件
│   ├── B/                    # B 组独立源码（已提交）
│   ├── C/                    # C 组完整源码包（从 member/M01 分支的 zip 解压）
│   ├── D/                    # D 组简单反馈源码（m03 分支 source-code 补丁）
│   ├── E/                    # E 组历史驱动脚本（本目录）
│   └── F/                    # F 组汇报图表脚本
└── runs/                     # 运行时输出（已 gitignore）
```

---

## 2. 四组模式如何对齐

| 组 | 初始上下文 | 后续反馈 | 对话历史 | 特殊规则 |
|---|---|---|---|---|
| B | 变异所在函数；函数外变异用最小顶层单元 | detailed | 保留 | `CONTEXT_MODE=function_or_top_level` |
| C | 完整源文件 | detailed | 保留 | 官方完整文件 Prompt |
| D | 完整源文件 | simple（只说“不满足要求，请重试”，不给日志） | 保留 | `FEEDBACK_MODE=simple` |
| E | 完整源文件 | detailed | 保留 | 每轮可输出 `EQUIVALENT` 早停；这里用 `EQUIVALENT`，调用时由统一脚本设置 `E_GROUP_MODE=1` |

四组统一使用：
- `data/focus100.json`
- `--attempts 10`
- `--caching false`
- `--temperature 0.5`
- 官方差分验证：原程序 PASS、变异程序 FAIL
- `LLM_THINKING=disabled`，保证 DeepSeek 的温度参数真正生效

官方原始类别仍保留：
`successful`、`fail_syntax_error`、`fail_forbidden_libraries`、`fail_fail_on_original`、`fail_pass_on_mutation`。
E 组额外增加 `EQUIVALENT` 类别，用于记录模型在某一轮判定为等价并早停。

## 3. 安装

### 3.1 本机要求

见本目录 `submissions/code/requirements.txt`。核心是：

- Node.js >= 20.19.4
- npm >= 10
- Git

### 3.2 克隆并准备官方工具

```bash
git clone https://github.com/neu-se/LLMutantKiller___Artifact.git
cd LLMutantKiller___Artifact/source-code
npm install
```

本机当前已有一份可直接复用的官方工具副本：

```text
D:/桌面/软测小组报告/repro/official/source-code
```

### 3.3 准备 subject repositories

实验要求使用官方 prepared repositories（原项目 `main` 分支 + `mutant-<id>` 分支）。被测仓库体积大且带完整 git 历史，不随代码打包；请按下面的地址自行克隆到 `subject_repositories/` 目录，运行时用 `--subjects` 指向它。

本实验用到的 13 个项目（均在 `neu-se-experiments` 组织下）：

```bash
mkdir -p subject_repositories && cd subject_repositories
for p in Complex.js countries-and-timezones crawler-url-parser delta \
         image-downloader node-dirty node-geo-point node-jsonfile \
         plural pull-stream q spacl-core zip-a-folder; do
  git clone "https://github.com/neu-se-experiments/${p}.git"
done
```

Windows PowerShell 用户可用：

```powershell
$projects = 'Complex.js','countries-and-timezones','crawler-url-parser','delta',
            'image-downloader','node-dirty','node-geo-point','node-jsonfile',
            'plural','pull-stream','q','spacl-core','zip-a-folder'
foreach ($p in $projects) { git clone "https://github.com/neu-se-experiments/$p.git" }
```

每个仓库都需要有实验记录中对应的 `mutant-<id>` 分支（官方 prepared repositories 默认自带）。若某个分支缺失，可用 `data/sample_manifest.csv` 里的 mutant ID 核对——该文件记录了 100 个样本的完整 mutant ID，是本次实验的唯一输入清单。

C 组提交包 `C/` 里附有 `subject_revisions.json`，记录了 114 个分支（13 个项目）在实验当时的 commit，可用它把分支锁定到原版本以保证复现（该清单只覆盖 C 组使用的样本）。

注意：官方工具会在 `main` 和 `mutant-<id>` 分支间切换，所以运行前 subject 仓库必须干净，不能有未提交修改。

## 4. 配置 API Key 和模型

在官方工具 `source-code/.env` 中配置，或直接在 shell 里设置环境变量：

```dotenv
OPENROUTER_API_KEY=你的密钥
OPENROUTER_LLM_API_ENDPOINT=https://openrouter.ai/api/v1/chat/completions
```

如果用 DeepSeek 官方接口：

```dotenv
OPENROUTER_LLM_API_ENDPOINT=https://api.deepseek.com/chat/completions
OPENROUTER_API_KEY=你的DeepSeek密钥
```

运行器也接受 `OPENROUTER_LLM_AUTH_HEADERS`。**不要把密钥提交到 GitHub**；本仓库 `.gitignore` 已忽略 `.env`。

模型 ID 用完整名称显式传入，例如：

```bash
--model deepseek-flash
```

## 5. 安装 B/C/D/E 补丁（只需一次）

官方 `source-code` 原生不支持 E 组早停、B 组缩减上下文、D 组简单反馈。统一运行器通过 `prepare_official.mjs` 给本地官方副本打最小补丁（各组原生源码另见 `B/C/D/E/` 子目录）：

```bash
cd <repo>/submissions/code
node prepare_official.mjs --official <path-to-official-source-code>
```

它会：

- 备份目标文件为 `*.bak_before_group_patch`
- 复制 `submissions/code/patches/` 下的 6 个补丁文件到官方副本
- 运行 `npm run build` 生成新的 `dist/src/run.js`

补丁内容：

| 文件 | 作用 |
|---|---|
| `patches/testRun.ts` | 增加 `EQUIVALENT` category |
| `patches/report.ts` | 报告/汇总识别 `EQUIVALENT` |
| `patches/ChatClient.ts` | `LLM_THINKING=disabled` 时禁用 DeepSeek thinking，使 temperature 生效 |
| `patches/MutationTestWorker.ts` | 统一读取 `GROUP_MODE` / `CONTEXT_MODE` / `FEEDBACK_MODE` / `E_GROUP_MODE` |
| `patches/groupContext.ts` | B 组函数级/最小顶层代码单元上下文抽取 |
| `patches/retry_simple.hb` | D 组简单反馈模板 |

原官方代码、原结果目录、README 的实验定义都没有改；补丁只作用于本地官方工具副本。

## 6. 离线自检（不花 token）

```bash
cd <repo>/submissions/code
node selfcheck.mjs --official <path> --subjects <path> --samples <repo>/data/focus100.json
```

检查 Node 版本、样本数量、官方 CLI 是否编译、补丁是否安装、subject 项目是否齐全、API 配置是否存在。

## 7. 运行实验

### 7.1 先 dry-run（完全不调用模型和官方工具）

```bash
node run_experiment.mjs \
  --group B \
  --model deepseek-flash \
  --dry-run \
  --limit 2 \
  --official <path> \
  --subjects <path> \
  --samples <repo>/data/focus100.json \
  --out-root <repo>/runs
```

把 `--group` 换成 `C` / `D` / `E` 即可分别预览四组。dry-run 只打印将要执行的官方命令并写 `run_config.json`。

### 7.2 真正运行

去掉 `--dry-run`：

```bash
node run_experiment.mjs \
  --group C \
  --model deepseek-flash \
  --attempts 10 \
  --temperature 0.5 \
  --official <path> \
  --subjects <path> \
  --samples <repo>/data/focus100.json \
  --out-root <repo>/runs
```

常用参数：

| 参数 | 含义 |
|---|---|
| `--group B\|C\|D\|E` | 选择实验组；默认 C |
| `--model <id>` | 完整模型 ID |
| `--limit N` | 只跑前 N 个样本 |
| `--only M001,M002` | 只跑指定样本 |
| `--resume` | 跳过已成功/已判定等价/已满轮次的样本 |
| `--force` | 配合 `--resume` 强制重跑已完成样本 |
| `--withTests` | 使用官方“含原有测试”初始 prompt |
| `--no-prepare` | 跳过自动补丁安装 |
| `--out-root <path>` | 输出根目录 |

四组模式差异（运行器通过环境变量传给官方工具）：

| 组 | context_mode | feedback_mode | 特殊规则 |
|---|---|---|---|
| B | `function_or_top_level` | `detailed` | 只给变异所在函数/最小顶层单元 |
| C | `full_file` | `detailed` | 完整文件 + 详细失败日志 |
| D | `full_file` | `simple` | 完整文件 + 只说“未达要求，请重试” |
| E | `full_file` | `detailed` | 每轮可输出 `EQUIVALENT` 早停 |

### 7.3 各组原生源码如何运行（可选，非统一入口）

这些是各组当时实际用的脚本，保留作证据与独立复跑；日常复跑推荐用上面的统一入口。它们默认路径是原作者本机目录，克隆后请用环境变量指向你自己的实验根目录：

```bash
export OFFICIAL_DIR=/path/to/LLMutantKiller___Artifact/source-code
export SUBJECTS_DIR=/path/to/subject_repositories
export REPRO_DIR=/path/to/repro   # 含 official/source-code、subject_repositories、focus100.json
```

- `C/`：自带完整工具副本。在 `C/LLMutantKiller___Artifact/source-code/` 下 `npm ci && npm run build`，按 `C/README.md` 用 PowerShell 跑 `scripts/run_C_group.ps1`。
- `D/`：把 `MutationTestWorker.ts` 覆盖到官方副本对应文件即可（等价补丁见 `group_d_simple_feedback.patch`）。
- `B/`：见 `B/README.md`（Python 驱动 + `group_b_context_ablation.patch`）。
- `E/`：`m04_egroup_rounds.mjs` 为新版多轮驱动；`REPRO_DIR` 指向含 `focus100.json`、`subject_repositories/`、`official/source-code/` 的目录。两个 `selfcheck*.cjs` 是零 token 的差分执行自检，同样支持 `OFFICIAL_DIR` / `SUBJECTS_DIR`。

## 8. 输出结构

每次运行在 `<out-root>/<GROUP>/<run-id>/` 下生成：

```text
run_config.json
calls.csv
mutant_summary.csv
analysis.md
predictions.jsonl        # 仅 E 组
tests/<project>/<mutantShortId>.test.ts
logs/<sample_id>.log
raw/<model>/temp_<t>/<withTests|withoutTests>/<timestamp>/
  artifacts/...
  reports/...
```

`raw/` 保留官方原始 `artifacts/` 和 `reports/`，不要只留 `mutant_summary.csv`。字段定义沿用根目录 `README.md` 第 5～9 节。

`auto_killed=true` 仅表示官方差分执行通过；`valid_kill` 默认 `unknown`，仍需按 README 做人工行为有效性复核。

## 9. 合并到提交目录

运行器输出在 `runs/`，按 `.gitignore` 不入库。确认结果后，把选定运行的以下文件复制到对应提交目录即可：

- `run_config.json`
- `calls.csv`
- `mutant_summary.csv`
- `analysis.md`
- `predictions.jsonl`（E 组）
- `tests/` 与 `raw/artifacts`、`raw/reports`

不要复制 `logs/` 里可能含敏感错误信息的完整响应，除非确认已脱敏。

## 10. 常见问题

- **CLI 参数报错**：官方 `run.js` 使用 yargs strict，不支持未定义参数；请用本运行器的参数，不要用自造 flag。
- **Windows 下 npm ENOENT**：补丁脚本已优先调用 `npm.cmd`；若仍失败，请检查 Node/npm 是否在 PATH。
- **官方工具必须在自身目录执行**：运行器已设置 `cwd=OFFICIAL`，不要手动从其他目录直接 `node dist/src/run.js`。
- **网络中断**：用 `--resume`；它按 `mutant_summary.csv` 判断已完成样本，不重复烧 token。
- **要补跑某个失败样本**：`--resume --only M002,M071`。
- **temperature 不生效**：DeepSeek 默认 thinking 模式会忽略 temperature；补丁脚本统一设置 `LLM_THINKING=disabled`。
- **等价样本判断**：E 组由模型每轮输出 `EQUIVALENT` 早停；不要在 E 组提交预测前读取 `gold_label`。
