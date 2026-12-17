# B 组局部上下文实验代码

本目录包含 B 组使用的运行逻辑和对 LLMutantKiller 的修改。补丁从原程序 main 分支读取源码，提取包含变异的最内层函数或受支持的顶层代码单元。首轮保留变异位置、原始片段和替换片段，后续沿用上游的对话历史和详细失败反馈。

在 LLMutantKiller 提交 `ec7b46370e63035ae3229bf7a89e3737c005ab9a` 的干净副本根目录执行 `git apply /path/to/group_b_context_ablation.patch`。在副本的 `source-code` 目录执行 `npm ci` 和 `npm run build`，并按上游说明准备各被测仓库的 main 和变异分支。建议使用专用被测仓库副本，因为运行器会切换分支。

设置环境变量 `DEEPSEEK_API_KEY` 后运行：

```text
python run_context_ablation.py --artifact-root /path/to/LLMutantKiller___Artifact --subjects-dir /path/to/subject_repositories --mutation-filter /path/to/focus100.json --output-dir /path/to/group_b_run
```

脚本使用 DeepSeek Flash 非思考模式、温度 0.5、最多 10 次生成、关闭结果缓存，首轮不提供已有测试。发生运行错误后，用相同参数重启可跳过已完成的样本。若需补跑超时样本，可用相同格式的子样本清单和单独的输出目录调用该脚本。样本清单的格式为项目名到完整变异 ID 列表的映射。
