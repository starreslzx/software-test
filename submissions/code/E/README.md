# E 组（M04）历史实验脚本

本目录保存 E 组实验过程中实际使用过的原始驱动脚本，按当时运行时的形态保留，便于追溯旧版结果与新版多轮结果的产生过程。

推荐使用父目录的统一运行器进行复现：

```bash
cd submissions/code
node run_experiment.mjs --group E --model <完整模型ID>
```

本目录脚本属于历史版本，依赖当时的本地路径和补丁后的官方工具副本；如需在新机器上运行，优先使用统一运行器。

## 文件说明

| 文件 | 用途 |
|---|---|
| `m04_egroup.mjs` | 旧版单轮 E 组驱动：先做一次 EQUIVALENT/TEST 判断，判 TEST 后生成测试并差分验证 |
| `m04_egroup_rounds.mjs` | 新版多轮 E 组驱动：每轮可输出 EQUIVALENT 早停，否则继续生成测试，最多 10 轮 |
| `prepare_submission.mjs` | 从运行产物组装 `submissions/M04/E/` 提交目录，生成 predictions/calls/summary |
| `recover_from_artifacts.cjs` | 旧版：从官方 artifacts 恢复 successful / EQUIVALENT 结果，避免断网后重复烧 token |
| `recover_from_artifacts_rounds.cjs` | 新版：对应多轮版本的 artifacts 恢复脚本 |
| `recollect.cjs` | 历史结果重收集脚本 |
| `selfcheck.cjs` | 早期差分链路自检脚本 |
| `selfcheck_kill.cjs` | 早期杀死能力自检脚本 |

## 密钥说明

这些脚本只包含环境变量读取逻辑，不包含真实 API Key。运行前请在官方工具目录的 `.env` 或系统环境变量中配置：

- `OPENROUTER_LLM_API_ENDPOINT`
- `OPENROUTER_API_KEY` 或 `OPENROUTER_LLM_AUTH_HEADERS`

不要把 `.env` 提交到仓库。
