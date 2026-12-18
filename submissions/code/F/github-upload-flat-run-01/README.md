# LLMutantKiller 扩展实验 · 第一次正式实验

本实验在 TypeScript 项目 `node-geo-point` 上比较 LLMutantKiller 为 StrykerJS 和 LLMorpheus 的存活变异体生成测试的效果，并将通过复核的测试交叉运行在另一组变异体上。

## 实验设置和归档

以种子 `20261125` 从两组各选 20 个通过原有 10 条测试的变异体。使用 DeepSeek V4 Pro，关闭思考模式，温度为 0.5，提示词不包含原有测试，每个变异体最多尝试 10 轮，关闭 LLMutantKiller 的缓存。有效杀死要求同一个测试在原版通过，并通过可观察行为的断言区分变异版。

| 变异体来源 | 截至第 1 轮 | 截至第 3 轮 | 截至第 5 轮 | 截至第 10 轮 |
| --- | ---: | ---: | ---: | ---: |
| StrykerJS | 9/20 | 14/20 | 15/20 | 15/20 |
| LLMorpheus | 13/20 | 18/20 | 20/20 | 20/20 |

交叉运行时，StrykerJS 组生成的测试杀死 7 个 LLMorpheus 变异体，LLMorpheus 组生成的测试杀死 9 个 StrykerJS 变异体，两个方向的新增覆盖均为 0。详见结果包中的 `evidence/run-01/cross-summary.json`。

[第一次实验结果包](run-01-evidence.zip)包含 40 个样本、生成配置、逐轮分类、有效性复核、累计杀死数、交叉验证和案例复测结果，并保留了 35 份经复核的生成测试。`step1-review.json` 中的 `artifact` 指向本仓库内对应的测试目录。

## 安装

实测环境为 Windows PowerShell、Python 3.12.10、Node.js 24.11.1、npm 11.6.2 和 Git。在仓库根目录运行以下命令。首次安装需要访问 GitHub 和 npm，锁定的依赖下载至 `vendor/` 和 `.npm-cache/`。

```powershell
python -X utf8 bootstrap.py
```

| 上游制品 | 固定提交 |
| --- | --- |
| [LLMutantKiller 制品](https://github.com/neu-se/LLMutantKiller___Artifact) | `ec7b46370e63035ae3229bf7a89e3737c005ab9a` |
| [node-geo-point 基准](https://github.com/neu-se-experiments/node-geo-point) | `c839d477ff7a48d1fc6574495cbbc6196161f494` |
| [LLMorpheus 数据和 StrykerJS 报告](https://github.com/neu-se/mutation-testing-data) | `d95e3c37e74f6a04429af4b187432cddf49460ba` |

LLMorpheus 取公开的 CodeLlama-34B-Instruct `template-full-0.0/run312`，StrykerJS 取同一基准项目的公开规则组报告。补丁用来兼容 Windows 上的 Jest 调用、复用固定依赖和配置 DeepSeek 思考模式。上游工具及补丁涉及的代码见 [LLMutantKiller 制品许可](LICENSE-LLMutantKiller.txt)。

## 无需 API 密钥的检查

在脚本所在目录解压结果包。解压后，`evidence/` 应与 `replay.py` 同级。

```powershell
Expand-Archive -LiteralPath run-01-evidence.zip -DestinationPath .
```

```powershell
# 重新抽样、生成单变异 Git 分支并复验原有 10 条测试
python -X utf8 formal.py --prepare-only

# 复用历史的有效测试，逐一核对原版和跨组变异版的结果
python -X utf8 replay.py

# 复测 L181 和 L254 的输入与断言案例
python -X utf8 case_probes.py
```

`replay.py` 重建首次实验的变异分支，重定位测试中的模块导入路径，并将逐变异体的交叉结果与归档核对。日志写入 `.replay/`。

## 重新运行正式实验

在运行实验的 PowerShell 会话中设置以下环境变量。将密钥占位文字替换成自己的 DeepSeek API 密钥。配置名沿用上游工具的 `OPENROUTER_` 前缀。真实模型运行会产生 API 用量。

```powershell
$env:OPENROUTER_LLM_API_ENDPOINT = 'https://api.deepseek.com/chat/completions'
$env:OPENROUTER_API_KEY = '填入自己的密钥'
```


```powershell
python -X utf8 formal.py
python -X utf8 review.py
```

`review.py` 列出自动判定成功的样本和候选测试目录。逐项查看 `testCase.test.ts`、`main_log.txt` 和 `mutated_log.txt`，确认用例确实通过返回值、状态或约定的异常等可观察行为区分两版。然后用 `python -X utf8 review.py --accept`，在 `--accept` 后传入**本次所有确认有效的样本标签**，例如 `S79 L254`。复核脚本生成 `step1-review.json` 和 `step1-summary.json`，再运行 `python -X utf8 cross_formal.py` 即可交叉验证。

运行结果存入 `formal/`。`formal.py` 支持续跑并跳过已有逐样本结果。复现实验的结果可与 `evidence/run-01/` 比较，重新调用模型时生成的测试和杀死轮次可能变化。
