import argparse
import os
import subprocess

from prepare import ARTIFACT, BASE, DATA, DATA_REV, REPORTS, ROOT, SUBJECT, VENDOR


TOOL = ARTIFACT.parent
TOOL_REV = 'ec7b46370e63035ae3229bf7a89e3737c005ab9a'


def command(args, cwd, check=True):
    return subprocess.run(args, cwd=cwd, check=check)


def checkout(path, url, revision, sparse=(), branch=None):
    if not (path / '.git').exists():
        path.mkdir(exist_ok=True)
        command(['git', 'init'], path)
        command(['git', 'remote', 'add', 'origin', url], path)
    current = subprocess.run(['git', 'rev-parse', '--verify', 'HEAD'], cwd=path,
                             capture_output=True, text=True)
    if current.returncode == 0:
        if current.stdout.strip() != revision:
            raise RuntimeError(f'{path} is already checked out at a different revision')
        return
    if sparse:
        command(['git', 'sparse-checkout', 'set', *sparse], path)
    command(['git', 'fetch', '--depth=1', '--filter=blob:none', 'origin', revision], path)
    args = ['-c', 'advice.detachedHead=false', 'switch']
    args += ['-c', branch] if branch else ['--detach']
    command(['git', *args, 'FETCH_HEAD'], path)


def setup(install=True):
    VENDOR.mkdir(exist_ok=True)
    checkout(TOOL, 'https://github.com/neu-se/LLMutantKiller___Artifact.git', TOOL_REV, ('source-code',))
    checkout(SUBJECT, 'https://github.com/neu-se-experiments/node-geo-point.git', BASE, branch='main')
    checkout(DATA, 'https://github.com/neu-se/mutation-testing-data.git', DATA_REV,
             tuple(REPORTS.values()))
    patches = [str(ROOT / name) for name in ('windows-jest.patch', 'deepseek-v4-pro.patch')]
    for patch in patches:
        reverse_check = subprocess.run(['git', 'apply', '--ignore-whitespace', '--check', '--reverse', patch],
                                       cwd=TOOL, capture_output=True)
        if reverse_check.returncode:
            command(['git', 'apply', '--ignore-whitespace', patch], TOOL)
    if install:
        npm = ['cmd.exe', '/d', '/c', 'npm'] if os.name == 'nt' else ['npm']
        env = {**os.environ, 'npm_config_cache': str(ROOT / '.npm-cache')}
        for path in (SUBJECT, ARTIFACT):
            subprocess.run([*npm, 'ci', '--ignore-scripts', '--no-audit', '--no-fund'],
                           cwd=path, env=env, check=True)
        subprocess.run([*npm, 'run', 'build'], cwd=ARTIFACT, env=env, check=True)


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description='Set up the pinned experiment dependencies.')
    parser.add_argument('--skip-install', action='store_true', help='Only fetch and patch the repositories.')
    setup(install=not parser.parse_args().skip_install)
