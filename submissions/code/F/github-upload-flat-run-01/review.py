import argparse
import re

from formal import DIR, GROUP_CODES, ROOT, read_json, write_json


def make_review(rows, accepted):
    automated = {row['label'] for row in rows if row['status'] == 'automatic_kill'}
    if accepted - automated:
        raise ValueError(f'Accepted labels without an automatic kill: {sorted(accepted - automated)}')
    review = []
    for row in rows:
        attempts = row['attempts']
        if [item['attempt'] for item in attempts] != list(range(1, len(attempts) + 1)):
            raise ValueError(f"Nonconsecutive attempts for {row['label']}")
        if row['status'] not in ('automatic_kill', 'not_killed') or not 1 <= len(attempts) <= 10:
            raise ValueError(f"Invalid generation outcome for {row['label']}")
        valid = row['label'] in accepted
        artifact = attempts[-1]['artifact'] if valid else None
        if valid:
            for log, status in [('main_log.txt', 'passed'), ('mutated_log.txt', 'failed')]:
                body = (ROOT / artifact / log).read_text(encoding='utf-8')
                if not re.search(rf'Tests:\s+1 {status}, 1 total', body):
                    raise ValueError(f"Unexpected Jest result in {log} for {row['label']}")
            reason = 'Accepted after checking observable GeoPoint behavior.'
        elif row['status'] == 'automatic_kill':
            reason = 'Automatic success excluded during behavioral review.'
        else:
            reason = 'No automatic kill.'
        review.append(dict(label=row['label'], group=row['group'], reportId=row['reportId'],
                           valid=valid, killAttempt=attempts[-1]['attempt'] if valid else None,
                           artifact=artifact, reason=reason))
    return review


def summarize(review):
    groups = {}
    for group in GROUP_CODES:
        rows = [row for row in review if row['group'] == group]
        counts = {str(n): sum(row['valid'] and row['killAttempt'] <= n for row in rows)
                  for n in (1, 3, 5, 10)}
        groups[group] = dict(total=len(rows), cumulativeValidKills=counts,
                             notKilled=[row['label'] for row in rows if not row['valid']])
    return groups


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description='Record manually reviewed valid kills.')
    parser.add_argument('--accept', nargs='*', metavar='LABEL',
                        help='The complete list of labels accepted after a human review.')
    args = parser.parse_args()
    rows = read_json(DIR / 'generation-results.json')
    if args.accept is None:
        for row in rows:
            if row['status'] == 'automatic_kill':
                folder = ROOT / row['attempts'][-1]['artifact']
                print(f"{row['label']}  round {row['attempts'][-1]['attempt']}  {folder}")
    else:
        review = make_review(rows, set(args.accept))
        write_json(DIR / 'step1-review.json', review)
        write_json(DIR / 'step1-summary.json', dict(groups=summarize(review)))
