from concurrent.futures import ThreadPoolExecutor
import json
import os
from pathlib import Path
from queue import Empty, Queue
from random import Random
import re
import shutil
import subprocess
import sys
from threading import Lock

from prepare import ARTIFACT, BASE, DATA, DATA_REV, REPORTS, ROOT, SUBJECT, git, load_report, prepare_candidates, write_json


DIR = ROOT / 'formal'
CALLS = ARTIFACT / 'formal-calls'
SEED = 20261125
SIZE = 20
WORKERS = 4
MODEL = 'deepseek-v4-pro'
ENDPOINT = 'https://api.deepseek.com/chat/completions'
GROUP_CODES = {'StrykerJS': 'S', 'LLMorpheus': 'L'}
PRINT_LOCK = Lock()


def read_json(path):
    return json.loads(path.read_text(encoding='utf-8'))


def run(args, cwd, log, timeout, env=None):
    log.parent.mkdir(parents=True, exist_ok=True)
    with log.open('wb') as output:
        return subprocess.run(args, cwd=cwd, stdout=output, stderr=subprocess.STDOUT,
                              timeout=timeout, env=env).returncode


def progress(message):
    with PRINT_LOCK:
        print(message, flush=True)


def sample_label(sample):
    return GROUP_CODES[sample['group']] + sample['reportId']


def copy_git_object(source, destination):
    destination = Path(destination)
    if not destination.exists():
        shutil.copyfile(source, destination)
    elif Path(source).read_bytes() != destination.read_bytes():
        raise RuntimeError(f'Different data for Git object {destination}')
    return destination


def ensure_replicas():
    refs = git('for-each-ref', '--format=%(objectname) %(refname)', 'refs/heads').decode().splitlines()
    updates = ''.join(f'update {ref} {commit}\n' for commit, ref in map(str.split, refs)).encode()
    replicas = []
    for index in range(WORKERS):
        repo = DIR / 'workers' / str(index) / SUBJECT.name
        new = not (repo / '.git' / 'config').exists()
        if new:
            repo.mkdir(parents=True, exist_ok=True)
            git('init', '--quiet', '-b', 'main', repo=repo)
        shutil.copytree(SUBJECT / '.git' / 'objects', repo / '.git' / 'objects',
                        dirs_exist_ok=True, copy_function=copy_git_object)
        shallow = SUBJECT / '.git' / 'shallow'
        if shallow.exists():
            shutil.copyfile(shallow, repo / '.git' / 'shallow')
        git('update-ref', '--stdin', repo=repo, data=updates)
        if new:
            git('read-tree', BASE, repo=repo)
            git('checkout-index', '--all', repo=repo)
        modules = repo / 'node_modules'
        installed = repo.parent / 'deps-copied'
        if not installed.exists():
            shutil.copytree(SUBJECT / 'node_modules', modules, dirs_exist_ok=True)
            installed.touch()
        if git('rev-parse', 'main', repo=repo).decode().strip() != BASE or git('status', '--porcelain', repo=repo).strip():
            raise RuntimeError(f'Unexpected base or dirty checkout in {repo}')
        replicas.append(repo)
    return replicas


def select_order():
    selected = {}
    random = Random(SEED)
    for group, directory in REPORTS.items():
        ids = sorted([mutant['id'] for item in load_report(DATA / directory / 'mutation.html').values()
                      for mutant in item['mutants'] if mutant['status'] == 'Survived'], key=int)
        random.shuffle(ids)
        selected[group] = directory, ids
    order = DIR / 'sampling-order.json'
    plan = {'seed': SEED, 'base': BASE, 'dataRevision': DATA_REV,
            'groups': {group: ids for group, (_, ids) in selected.items()}}
    if order.exists() and read_json(order) != plan:
        raise RuntimeError('Sampling order no longer matches the recorded draw')
    write_json(order, plan)
    return selected


def in_parallel(replicas, samples, operation):
    queue = Queue()
    for sample in samples:
        queue.put(sample)

    def worker(repo):
        while True:
            try:
                sample = queue.get_nowait()
            except Empty:
                return
            operation(repo, sample)

    with ThreadPoolExecutor(max_workers=len(replicas)) as executor:
        list(executor.map(worker, replicas))


def baseline(repo, branch, log):
    git('switch', '--quiet', branch, repo=repo)
    try:
        command = ['cmd.exe', '/d', '/c', 'npm', 'test'] if os.name == 'nt' else ['npm', 'test']
        exit_code = run(command, repo, log, 180)
        body = log.read_text(encoding='utf-8', errors='replace')
        passed = re.search(r'(\d+) passing', body)
        return {'exitCode': exit_code, 'passing': int(passed[1]) if passed else None,
                'log': log.relative_to(ROOT).as_posix()}
    finally:
        git('switch', '--quiet', 'main', repo=repo)


def prepare_formal():
    order = select_order()
    manifest = DIR / 'samples.json'
    if manifest.exists():
        return read_json(manifest)
    accepted = {group: [] for group in order}
    remaining = {group: list(ids) for group, (_, ids) in order.items()}
    original = baseline(SUBJECT, 'main', DIR / 'baseline' / 'original.log')
    if original['exitCode'] or original['passing'] != 10:
        raise RuntimeError(f'Unexpected original suite result: {original}')
    while any(len(group) < SIZE for group in accepted.values()):
        selections = {}
        for group, (report, _) in order.items():
            need = SIZE - len(accepted[group])
            selections[group] = report, remaining[group][:need]
            if len(remaining[group]) < need:
                raise RuntimeError(f'Not enough surviving samples in {group}')
            del remaining[group][:need]
        candidates = prepare_candidates(selections)
        replicas = ensure_replicas()

        def check(repo, sample):
            label = sample_label(sample)
            result_path = DIR / 'baseline' / f'{label}.json'
            if result_path.exists():
                return
            result = baseline(repo, sample['branch'], DIR / 'baseline' / f'{label}.log')
            write_json(result_path, result)
            progress(f'{label}: baseline {result["passing"]}/10, exit {result["exitCode"]}')

        in_parallel(replicas, candidates, check)
        for sample in candidates:
            result = read_json(DIR / 'baseline' / f'{sample_label(sample)}.json')
            if result['exitCode'] == 0 and result['passing'] == 10:
                accepted[sample['group']].append({**sample, 'baseline': result})
    priority = list(accepted)
    samples = [accepted[group][index] for index in range(SIZE) for group in priority]
    write_json(DIR / 'mutation-filter.json', {SUBJECT.name: [sample['branch'] for sample in samples]})
    write_json(manifest, samples)
    progress(f'Formal manifest fixed: {len(samples)} baseline survivors')
    return samples


def generate(samples):
    config = {'endpoint': ENDPOINT, 'model': MODEL, 'thinking': 'disabled', 'temperature': 0.5,
              'withTests': False, 'maxAttempts': 10, 'workers': WORKERS}
    write_json(DIR / 'generation-config.json', config)
    probe = ('require("dotenv").config({quiet:true}); '
             f'if (process.env.OPENROUTER_LLM_API_ENDPOINT !== {json.dumps(ENDPOINT)} '
             '|| !process.env.OPENROUTER_API_KEY || process.env.OPENROUTER_LLM_AUTH_HEADERS) process.exit(1)')
    subprocess.run(['node', '-e', probe], cwd=ARTIFACT, check=True)
    replicas = ensure_replicas()

    def generate_one(repo, sample):
        label = sample_label(sample)
        outcome = DIR / 'outcomes' / f'{label}.json'
        if outcome.exists():
            return
        output = CALLS / label
        run_id = 1
        while (output / str(run_id)).exists():
            run_id += 1
        output = output / str(run_id)
        log = DIR / 'generation' / f'{label}-{run_id}.log'
        env = {**os.environ, 'LLMUTANTKILLER_PREINSTALLED_SUBJECT': str(repo)}
        command = ['node', 'dist/src/run.js', '--projectPath', str(repo), '--mutationId', sample['branch'],
                   '--model', MODEL, '--temperature', '0.5', '--withTests', 'false', '--attempts', '10',
                   '--caching', 'false', '--network-retries', '2', '--outDir', str(output)]
        try:
            exit_code = run(command, ARTIFACT, log, 1200, env)
        except subprocess.TimeoutExpired:
            exit_code = 'timeout'
        finally:
            git('switch', '--quiet', 'main', repo=repo)
        attempts = sorted([dict(read_json(path), artifact=path.parent.relative_to(ROOT).as_posix())
                           for path in output.rglob('meta_report.json')], key=lambda attempt: attempt['attempt'])
        if exit_code or not attempts:
            status = 'execution_error'
        elif attempts[-1]['category'] == 'successful':
            status = 'automatic_kill'
        else:
            status = 'not_killed'
        write_json(outcome, dict(label=label, group=sample['group'], reportId=sample['reportId'],
                                 branch=sample['branch'], status=status, exitCode=exit_code,
                                 log=log.relative_to(ROOT).as_posix(), attempts=attempts))
        progress(f'{label}: {status}, {len(attempts)} attempt(s)')

    in_parallel(replicas, samples, generate_one)
    rows = [read_json(DIR / 'outcomes' / f'{sample_label(sample)}.json') for sample in samples]
    write_json(DIR / 'generation-results.json', rows)
    if any(row['status'] == 'execution_error' for row in rows):
        raise RuntimeError('Generation has execution errors; see the individual logs')


if __name__ == '__main__':
    prepared = prepare_formal()
    if '--prepare-only' not in sys.argv:
        generate(prepared)
