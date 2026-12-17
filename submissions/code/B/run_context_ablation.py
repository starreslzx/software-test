"""Run LLMutantKiller with the Group B function-or-top-level context."""
import argparse
import json
import os
from pathlib import Path
import subprocess
from uuid import uuid4


def save_checkpoint(path, state):
    temporary = path.with_suffix(".tmp")
    temporary.write_text(json.dumps(state, indent=2) + "\n", encoding="utf-8")
    temporary.replace(path)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--artifact-root", type=Path, required=True)
    parser.add_argument("--subjects-dir", type=Path, required=True)
    parser.add_argument("--mutation-filter", type=Path, required=True)
    parser.add_argument("--output-dir", type=Path, required=True)
    args = parser.parse_args()

    source = args.artifact_root.resolve() / "source-code"
    runner = source / "dist" / "src" / "run.js"
    if not runner.is_file():
        parser.error("Build the patched artifact with npm run build first.")

    env = os.environ.copy()
    api_key = env.get("DEEPSEEK_API_KEY") or env.get("OPENROUTER_API_KEY")
    if not api_key:
        parser.error("Set DEEPSEEK_API_KEY in your environment.")
    env.update(
        OPENROUTER_API_KEY=api_key,
        OPENROUTER_LLM_API_ENDPOINT="https://api.deepseek.com/chat/completions",
        DEEPSEEK_NON_THINKING="true",
        LLM_METHOD_ONLY="true",
        OPENROUTER_ENABLE_AUTO_CACHE="false",
    )

    samples = json.loads(args.mutation_filter.read_text(encoding="utf-8-sig"))
    output_dir = args.output_dir.resolve()
    output_dir.mkdir(parents=True, exist_ok=True)
    checkpoint = output_dir / "checkpoint.json"
    state = (
        json.loads(checkpoint.read_text(encoding="utf-8"))
        if checkpoint.exists()
        else {"completed": {}}
    )
    run_id = uuid4().hex[:8]

    for project, mutant_ids in samples.items():
        subject = args.subjects_dir.resolve() / project
        if not subject.is_dir():
            parser.error(f"Subject repository missing: {subject}")
        for mutant_id in mutant_ids:
            key = f"{project}/{mutant_id}"
            if key in state["completed"]:
                continue
            output = output_dir / run_id / project / mutant_id
            output.mkdir(parents=True)
            command = [
                "node", str(runner),
                "--projectPath", str(subject),
                "--mutationId", mutant_id,
                "--model", "deepseek-flash",
                "--attempts", "10",
                "--temperature", "0.5",
                "--timeout", "300",
                "--caching", "false",
                "--withTests", "false",
                "--network-retries", "3",
                "--outDir", str(output),
            ]
            print(f"START {key}", flush=True)
            with (output / "runner.log").open("w", encoding="utf-8") as log:
                result = subprocess.run(command, cwd=source, env=env, stdout=log,
                                        stderr=subprocess.STDOUT)
            reports = list(output.glob("*/temp_*/withoutTests/*/reports/errors.json"))
            if result.returncode or len(reports) != 1:
                print(f"STOP {key}: check {output / 'runner.log'}")
                return 1
            if any(json.loads(reports[0].read_text(encoding="utf-8")).values()):
                print(f"STOP {key}: check {reports[0]}")
                return 1
            state["completed"][key] = str(output.relative_to(output_dir))
            save_checkpoint(checkpoint, state)
            print(f"DONE {key}", flush=True)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
