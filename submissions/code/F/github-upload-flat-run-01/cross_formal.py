import json
import os
from pathlib import Path, PurePosixPath
import re
import shutil
from collections import Counter

from formal import ARTIFACT, DIR, GROUP_CODES, ROOT, ensure_replicas, git, in_parallel, progress, read_json, run, sample_label, write_json


OUTPUT = DIR / 'cross'
TESTS = ARTIFACT / 'formal-cross-tests'
MODULE = re.compile(r'(?P<quote>[\'"])(?:\.\./)+formal/workers/\d+/node-geo-point/(?P<target>src/[\w./-]+)(?P=quote)')


def stage_tests(repo, by_group):
    worker = repo.parent.name
    paths = {}
    for group, reviewed in by_group.items():
        directory = TESTS / worker / GROUP_CODES[group]
        directory.mkdir(parents=True, exist_ok=True)
        staged = []
        for row in reviewed:
            code = (ROOT / row['artifact'] / 'testCase.test.ts').read_text(encoding='utf-8')
            path = directory / f'{row["label"]}.test.ts'

            def replace(match):
                target = PurePosixPath(match['target'])
                if '..' in target.parts:
                    raise ValueError(f'Unexpected subject path in {path}')
                return json.dumps(os.path.relpath(repo.joinpath(*target.parts), directory).replace('\\', '/'))

            rewritten, count = MODULE.subn(replace, code)
            if count == 0:
                raise ValueError(f'Could not locate the benchmark import for {row["label"]}')
            path.write_text(rewritten, encoding='utf-8')
            staged.append(str(path))
        paths[group] = staged
    return paths


def execute(repo, tests, path):
    if not tests:
        return []
    env = {**os.environ, 'CI': 'true', 'TS_JEST_TSCONFIG': str(repo / 'tsconfig.json'),
           'NODE_PATH': os.pathsep.join(map(str, [repo / 'node_modules', ARTIFACT / 'node_modules']))}
    command = ['node', 'node_modules/jest/bin/jest.js', '--config', 'jest.config.cjs',
               '--runInBand', '--no-color', '--json', '--outputFile', str(path.with_suffix('.json')),
               '--runTestsByPath', *tests]
    exit_code = run(command, ARTIFACT, path.with_suffix('.log'), 180, env)
    result = read_json(path.with_suffix('.json'))
    if (exit_code not in (0, 1) or result['numTotalTestSuites'] != len(tests)
            or result['numRuntimeErrorTestSuites'] or any(not item['assertionResults'] for item in result['testResults'])):
        raise RuntimeError(f'Some tests did not execute correctly. See {path.with_suffix(".log")}')
    return [{'test': Path(item['name']).name.split('.')[0],
             'failedCases': [case['fullName'] for case in item['assertionResults'] if case['status'] == 'failed']}
            for item in result['testResults']]


def cross(source=DIR, output=OUTPUT):
    samples = read_json(source / 'samples.json')
    review = read_json(source / 'step1-review.json')
    valid = {row['label']: row for row in review if row['valid']}
    by_group = {group: [row for row in valid.values() if row['group'] == group] for group in GROUP_CODES}
    replicas = ensure_replicas()
    tests = {repo: stage_tests(repo, by_group) for repo in replicas}
    output.mkdir(parents=True, exist_ok=True)
    for group, files in tests[replicas[0]].items():
        original = execute(replicas[0], files, output / f'original-{GROUP_CODES[group]}')
        if any(row['failedCases'] for row in original):
            raise RuntimeError(f'{group} test set failed on the original')

    def compare(repo, sample):
        label = sample_label(sample)
        group = sample['group']
        other = next(name for name in GROUP_CODES if name != group)
        git('switch', '--quiet', sample['branch'], repo=repo)
        try:
            rows = execute(repo, tests[repo][other], output / label)
        finally:
            git('switch', '--quiet', 'main', repo=repo)
        killed_by = sorted(row['test'] for row in rows if row['failedCases'])
        record = dict(label=label, group=group, reportId=sample['reportId'],
                      ownDirect=label in valid, foreignSuite=other, crossed=bool(killed_by),
                      failures=killed_by, count=len(rows))
        write_json(output / 'outcomes' / f'{label}.json', record)
        progress(f'{label}: {len(killed_by)}/{len(rows)} cross tests failed')

    in_parallel(replicas, samples, compare)
    rows = [read_json(output / 'outcomes' / f'{sample_label(sample)}.json') for sample in samples]
    summary = {}
    for group in GROUP_CODES:
        counts = Counter((row['ownDirect'], row['crossed']) for row in rows if row['group'] == group)
        summary[group] = dict(both=counts[True, True], directOnly=counts[True, False],
                              crossOnly=counts[False, True], neither=counts[False, False])
    result = dict(summary=summary, samples=rows)
    write_json(output / 'summary.json', result)
    return result


if __name__ == '__main__':
    cross()
