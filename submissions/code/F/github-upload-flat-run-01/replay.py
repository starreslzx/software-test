from cross_formal import cross
from formal import read_json
from prepare import REPORTS, ROOT, prepare_candidates


def replay():
    source = ROOT / 'evidence' / 'run-01'
    samples = read_json(source / 'samples.json')
    selections = {
        group: (directory, [sample['reportId'] for sample in samples if sample['group'] == group])
        for group, directory in REPORTS.items()
    }
    rebuilt = prepare_candidates(selections)
    if {sample['branch'] for sample in rebuilt} != {sample['branch'] for sample in samples}:
        raise RuntimeError('Rebuilt branches do not match the archived sample set')
    result = cross(source, ROOT / '.replay' / 'run-01' / 'cross')
    if result != read_json(source / 'cross-summary.json'):
        raise RuntimeError('Replayed cross-test outcomes differ from the recorded outcomes')
    print('run-01: all cross-test outcomes match')


if __name__ == '__main__':
    replay()
