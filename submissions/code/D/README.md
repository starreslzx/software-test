# D 组（M03）源码

D 组代码原本放在 `m03` 分支的 `source-code/` 中，本质上是官方 LLMutantKiller 工具的一份本地修改版。已复制到本目录，便于与 B/C/E 组代码统一归档。

## 修改内容

D 组只改了一个文件：

- `MutationTestWorker.ts`

改动位置在重试反馈分支：不再把官方执行日志 `log` 原样返回给模型，而是统一替换成固定提示：

```text
The generated test did not meet the requirements. Please try again.
```

这样 D 组保留对话历史，但后续轮次只得到“未达到要求，请重试”的简单反馈，不暴露具体失败类别和日志，符合简单反馈对照组定义。

## 文件

| 文件 | 说明 |
|---|---|
| `MutationTestWorker.ts` | D 组修改后的完整官方 Worker 文件 |
| `group_d_simple_feedback.patch` | 相对官方基线的 diff，可直接查看改动 |
| `README.md` | 本说明 |

## 与统一运行器的关系

父目录的统一运行器已经实现 D 组模式：

```bash
cd submissions/code
node run_experiment.mjs --group D --model <完整模型ID>
```

统一运行器通过 `FEEDBACK_MODE=simple` 和 `retry_simple.hb` 实现同样的简单反馈语义；本目录保留 D 组最初修改的源码，便于追溯原始实现。
