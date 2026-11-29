# M04 (E 组) 多轮实验分析

## 1. 实验设置
- 样本：data/focus100.json，共 100 个变异体。
- 模型：deepseek-flash（DeepSeek 官方接口，thinking disabled，temperature=0.5）。
- 每轮交互：与 C 组相同保留对话历史并提供 detailed 失败反馈，最多 10 轮。
- E 组差异：模型在**每一轮**都可选择输出 EQUIVALENT 并停止；否则必须生成 Jest 测试，由官方差分流水线验证。
- 成功（原程序 PASS / 变异程序 FAIL）即停止；10 轮未成功且未声明等价则记为 TEST 但无验证测试。

## 2. 主要结果
- 样本数：100
- 最终判定 TEST：98；EQUIVALENT：2
- 自动差分杀死（AUTO_KILLED）：82
- 等价早停（EQUIVALENT_STOP）：2
- 未杀死（NOT_KILLED）：16
- 注意：AUTO_KILLED 是官方差分执行结果；valid_kill 仍需人工行为复核，目前在 mutant_summary.csv 中标为 unknown。

## 3. 轮次与杀死情况
- 实际使用轮次分布：1:42  2:16  3:8  4:6  5:6  6:1  7:1  8:1  9:1  10:18
- 首次杀死轮次分布：1:42  2:16  3:8  4:6  5:5  6:1  8:1  9:1  10:2
- 等价判定轮次分布：5:1  7:1
- 最终类别分布：EQUIVALENT:2  fail_fail_on_original:4  fail_pass_on_mutation:6  fail_syntax_error:5  invalid_test:1  successful:82

## 4. 如何看杀死情况
predictions.jsonl 中每条记录都带有 kill_status、original_result、mutated_result、attempts_used、
first_success_attempt / equivalent_attempt、final_category 和 evidence（artifacts 相对路径）。
mutant_summary.csv 同步给出 auto_killed、valid_kill、test_file 与累计 token/耗时。
calls.csv 一行对应一次模型调用；EQUIVALENT 那轮按 README 记为 E_DECISION，其余为官方类别。

- 开始：2026-11-28T14:49:29.157Z
- 结束：2026-11-29T03:10:15.781Z

## 提交说明（M04 / E 组）
- 本目录为完整 100 个样本交付（与 data/focus100.json 的 100 个变异体一一对应）：TEST 98 个、EQUIVALENT 2 个。
- 显式杀死情况：AUTO_KILLED 82 个（官方差分验证：原程序 PASS / 变异程序 FAIL），EQUIVALENT_STOP 2 个，NOT_KILLED 16 个。
- 100 条记录带 attempts_used / first_success_attempt / equivalent_attempt 与 evidence，可直接看到每轮判定与杀死证据路径。
- reports/ 按官方批次时间戳分子目录保留原始报告；artifacts/ 按 <project>/<shortId>/attempt_<n>/<category>/ 组织原始证据。
- gold_label 列留空（提交锁定前不参与准确性计算）。
