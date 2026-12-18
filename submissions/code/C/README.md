# M01 / C 组实验运行源码

本包仅包含实验运行代码和必要输入，不包含实验结果、报告生成代码、API 密钥、依赖安装目录或 Git 数据库。

## 代码来源与整理范围

- 工具主体来自 https://github.com/neu-se/LLMutantKiller___Artifact 。原作者与许可见 LLMutantKiller___Artifact/LICENSE、CITATION.cff 和 source-code/package.json。
- source-code/src 为当前工作区使用的实验源码；其中 ChatClient.ts 已包含 LLM_THINKING 环境变量补丁，无需再次应用 patches/thinking-disabled.patch。
- source-code/scripts/run_C_group.ps1 与 smoke.ps1 为原实验运行脚本的副本。
- 为便于移交，本提交包另附相对路径版 setup_subjects.ps1。它按本地实验仓库可读取的提交记录准备 main 和所选 mutant 分支；subject_revisions.json 是版本输入清单，不是实验结果。
- source-code/mutations 只收录 focus100.json 及选中 100 个样本的变异描述。templates 保留工具所需提示词和项目资源。
- 不包含 build_submission.py（结果汇总）、build_report.py（报告生成）及任何结果文件。

## 实验条件

Windows PowerShell、Git、Node.js 和 npm。原实验记录为 Windows 11 / Node.js v24.21.0；package.json 要求 Node.js >=20.19.4。
模型 ID：deepseek-flash；非思考模式；temperature=0.5；完整文件上下文；不提供已有测试；详细反馈并保留历史；总计最多 10 次生成，自动成功即停止；关闭工具工件缓存。
模型服务可用性可能随时间变化。运行需要自行配置有效 API Key，实际运行会调用模型并产生费用。

## 运行步骤

在 PowerShell 中进入本提交包目录：

```powershell
# 1. 获取完整被测仓库历史，准备对应分支（需要网络）
.\setup_subjects.ps1

# 2. 安装并编译实验工具
Set-Location .\LLMutantKiller___Artifact\source-code
npm ci
npm run build

# 3. 创建本机配置，使用编辑器填写自己的 API Key
Copy-Item .env.example .env
notepad .env

# 4. 可选：单样本、单轮冒烟测试（会调用模型）
.\scripts\smoke.ps1

# 5. 正式运行 C 组（会调用模型）
.\scripts\run_C_group.ps1 -Model "deepseek-flash"
```

如 PowerShell 的执行策略禁止脚本，可在遵守本机管理要求的前提下，用 `powershell -ExecutionPolicy Bypass -File <脚本路径>` 单次运行。
冒烟测试和正式运行分别输出到 generated_tests_smoke 和 generated_tests_M01_C，均是运行后新产生的结果，不在本提交包内。
被测项目依赖的处理由原工具负责；网络、平台或依赖版本问题仍可能导致运行失败。

## 分批运行

在 source-code 目录下运行：

```powershell
.\scripts\run_C_group.ps1 -Model "deepseek-flash" -Projects "q,Complex.js" -OutDir generated_tests_C_part1
.\scripts\run_C_group.ps1 -Model "deepseek-flash" -Projects "pull-stream,delta,crawler-url-parser,node-geo-point" -OutDir generated_tests_C_part2
.\scripts\run_C_group.ps1 -Model "deepseek-flash" -Projects "node-dirty,plural,spacl-core,countries-and-timezones,image-downloader,node-jsonfile,zip-a-folder" -OutDir generated_tests_C_part3
```

上述批次顺序执行，避免同一仓库并发切换分支。脚本使用同一日志文件，亦不宜并发启动。

## 提交前检查说明

整理时检查了 100 个样本的输入文件、对应版本记录、源码/模板完整性和敏感文件排除情况。
本次整理未重新调用模型，未克隆远程项目，也未重新运行完整实验。安装与构建需要按上方步骤执行。
文件校验值见 FILES_SHA256.txt，可用于确认提交副本未被意外改动。
