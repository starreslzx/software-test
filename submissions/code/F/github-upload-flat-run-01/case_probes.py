import json
import subprocess

from formal import DIR, SUBJECT, git, read_json, write_json


def run_case_probes():
    samples = {row['reportId']: row['branch'] for row in read_json(DIR / 'samples.json')
               if row['group'] == 'LLMorpheus'}
    code = """
const { GeoPoint } = require('./src/geo-point.ts');
function project(point, distance, bearing) {
  const { latitude, longitude } = point.calculateDestination(distance, bearing);
  return { latitude, longitude, roundedLatitude: Math.round(latitude) };
}
console.log(JSON.stringify({
  originalTestInput: project(new GeoPoint(51, 0), 10000, 360),
  nonzeroLongitudeInput: project(new GeoPoint(0, 10), 111195, 0),
  distanceInput: project(new GeoPoint(0, 0), 1000, 0)
}));
"""
    if git('status', '--porcelain').strip():
        raise RuntimeError('Benchmark checkout is dirty')
    results = {}
    try:
        for label, branch in [('main', 'main'), ('L181', samples['181']), ('L254', samples['254'])]:
            git('switch', '--quiet', branch)
            output = subprocess.check_output(['node', '-r', 'ts-node/register', '-e', code], cwd=SUBJECT)
            results[label] = json.loads(output)
    finally:
        git('switch', '--quiet', 'main')
    assert results['main']['originalTestInput'] == results['L181']['originalTestInput']
    assert results['main']['nonzeroLongitudeInput']['longitude'] != results['L181']['nonzeroLongitudeInput']['longitude']
    original = results['main']['originalTestInput']
    mutant = results['L254']['originalTestInput']
    assert original['latitude'] != mutant['latitude'] and original['roundedLatitude'] == mutant['roundedLatitude']
    write_json(DIR / 'case-probes.json', results)


if __name__ == '__main__':
    run_case_probes()
