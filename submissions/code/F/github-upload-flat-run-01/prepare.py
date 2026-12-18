import hashlib
import json
import os
from pathlib import Path
import re
import subprocess
import tempfile


ROOT = Path(__file__).resolve().parent
VENDOR = ROOT / 'vendor'
SUBJECT = VENDOR / 'node-geo-point'
ARTIFACT = VENDOR / 'LLMutantKiller' / 'source-code'
BASE = 'c839d477ff7a48d1fc6574495cbbc6196161f494'
DATA = VENDOR / 'mutation-testing-data'
DATA_REV = 'd95e3c37e74f6a04429af4b187432cddf49460ba'
REPORTS = {
    'LLMorpheus': 'codellama-34b-instruct/template-full-0.0/run312/projects/node-geo-point',
    'StrykerJS': 'StrykerJS/projects/node-geo-point',
}


def git(*args, repo=SUBJECT, data=None, env=None):
    return subprocess.run(['git', *args], cwd=repo, input=data, env=env,
                          stdout=subprocess.PIPE, check=True).stdout


def write_json(path, value):
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(value, indent=2, ensure_ascii=False) + '\n', encoding='utf-8')


def load_report(path):
    text = path.read_text(encoding='utf-8').split('app.report = ', 1)[1].splitlines()[0]
    # The HTML reporter breaks up strings containing '<' using JS concatenation.
    quoted = r'"(?:[^"\\]|\\.)*"'
    text = re.sub(quoted + r'(?:\+' + quoted + r')+', lambda match: json.dumps(
        ''.join(map(json.loads, re.findall(quoted, match[0])))), text.removesuffix(';'))
    return json.loads(text)['files']


def offset(source, position):
    lines = source.splitlines(keepends=True)
    line = position['line'] - 1
    column = position['column'] - 1
    # Stryker counts UTF-16 code units. Python counts Unicode code points.
    prefix = lines[line].encode('utf-16-le')[:2 * column].decode('utf-16-le')
    if len(prefix.encode('utf-16-le')) != 2 * column:
        raise ValueError(f'Invalid column: {position}')
    return sum(map(len, lines[:line])) + len(prefix)


def create_branch(branch, filename, new_source):
    blob = git('hash-object', '-w', '--stdin', data=new_source.encode('utf-8')).decode().strip()
    mode = git('ls-tree', BASE, '--', filename).split()[0].decode()
    with tempfile.TemporaryDirectory(dir=ROOT) as directory:
        env = {**os.environ, 'GIT_INDEX_FILE': str(Path(directory) / 'index')}
        git('read-tree', BASE, env=env)
        git('update-index', '--cacheinfo', f'{mode},{blob},{filename}', env=env)
        tree = git('write-tree', env=env).decode().strip()
    existing = git('branch', '--list', branch).strip()
    if existing:
        if git('rev-parse', f'{branch}^', f'{branch}^{{tree}}').decode().split() != [BASE, tree]:
            raise ValueError(f'Existing branch has different contents: {branch}')
        return
    commit = git('-c', 'user.name=Research Pilot', '-c', 'user.email=pilot@example.invalid',
                 'commit-tree', tree, '-p', BASE, '-m', branch).decode().strip()
    git('branch', branch, commit)


def prepare_candidates(report_selections):
    if git('rev-parse', 'main').decode().strip() != BASE:
        raise ValueError('Unexpected subject main revision')
    if git('rev-parse', 'HEAD', repo=DATA).decode().strip() != DATA_REV:
        raise ValueError('Unexpected data revision')
    samples = []
    for group, (directory, ids) in report_selections.items():
        candidates = {}
        for filename, item in load_report(DATA / directory / 'mutation.html').items():
            source = git('show', f'{BASE}:{filename}').decode('utf-8')
            if source != item['source']:
                raise ValueError(f'{group}: report source differs from {BASE}:{filename}')
            for mutant in item['mutants']:
                candidates[mutant['id']] = filename, source, mutant
        records = json.loads((DATA / directory / 'mutants.json').read_text(encoding='utf-8')) if group == 'LLMorpheus' else []
        for mutant_id in ids:
            filename, source, mutant = candidates[mutant_id]
            if mutant['status'] != 'Survived':
                raise ValueError(f'{group}:{mutant_id} was not reported as survived')
            start, end = (mutant['location'][key] for key in ('start', 'end'))
            left, right = offset(source, start), offset(source, end)
            replacement = mutant['replacement']
            original = source[left:right]
            if group == 'LLMorpheus':
                if not any(record['file'] == filename and record['originalCode'] == original
                           and record['replacement'] == replacement and record['startLine'] == start['line']
                           and record['startColumn'] + 1 == start['column']
                           and record['endLine'] == end['line']
                           and record['endColumn'] + 1 == end['column'] for record in records):
                    raise ValueError(f'No matching LLMorpheus record for {mutant_id}')
            key = f'{BASE}:{group}:{directory}:{mutant_id}'
            branch = 'mutant-' + hashlib.sha1(key.encode()).hexdigest()
            create_branch(branch, filename, source[:left] + replacement + source[right:])
            metadata = dict(file=filename, startLine=start['line'], startColumn=start['column'],
                            endLine=end['line'], endColumn=end['column'], originalCode=original,
                            replacement=replacement, removedLines=original.split('\n'),
                            addedLines=replacement.split('\n'))
            metadata['lineSummary'] = [f'- {line}' for line in metadata['removedLines']] + [
                f'+ {line}' for line in metadata['addedLines']]
            if group == 'StrykerJS':
                metadata.update(mutatorName=mutant['mutatorName'], strykerMutationId=mutant_id)
            write_json(ARTIFACT / 'mutations' / SUBJECT.name / f'{branch}.json', metadata)
            samples.append(dict(group=group, reportId=mutant_id, branch=branch,
                                report=f'{directory}/mutation.html', **metadata))
    return samples
