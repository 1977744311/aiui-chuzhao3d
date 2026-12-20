"""Recompute v0.6 device results from relative display intervals, offline."""
import json
from math import ceil
from pathlib import Path

from summary import report

DATA = Path(__file__).resolve().parents[1] / 'docs' / 'data' / 'v06'
MODES = ('depth', 'contour', 'painter')


def load(name):
    return json.loads((DATA / (name + '.json')).read_text(encoding='utf-8'))


def fps(gaps):
    if not gaps or any(type(x) is not int or x <= 0 for x in gaps):
        raise ValueError('Invalid display intervals')
    return len(gaps) * 1e9 / sum(gaps)


def short(name):
    rows = report(load(name))
    return {label: (display, p95) for label, _, display, p95, _ in rows[-3:]}


def aggregate(rows):
    return [fps([dt for r in rows if r['visibility'] == mode for dt in r['displayGapsNs']])
            for mode in MODES]


def continuous(name):
    data = load(name)
    rows = data['rows']
    order = ['painter', 'contour', 'depth']
    if [r['visibility'] for r in rows] != [order['ABC'.index(c)] for c in 'ABCBCACAB']:
        raise ValueError('Unexpected mode order')
    for i, row in enumerate(rows):
        if row['stage'] != i or not 53e9 <= sum(row['displayGapsNs']) <= 54e9:
            raise ValueError('Incomplete minute')
    all_gaps = data['continuousGapsNs']
    if abs(sum(all_gaps) - 540e9) > 1e9:
        raise ValueError('Incomplete nine-minute recording')
    return aggregate(rows[:3]), aggregate(rows[3:]), aggregate(rows), sum(t >= 1e8 for t in all_gaps)


def fixed(mode):
    data = load('rg2-' + mode)
    all_gaps = data['continuousGapsNs']
    if data['mode'] != mode or abs(sum(all_gaps) - 300e9) > 1e9 or len(data['rows']) != 10:
        raise ValueError('Incomplete five-minute recording')
    samples = [fps(r['displayGapsNs']) for r in data['rows']]
    p95 = sorted(all_gaps)[ceil(.95 * len(all_gaps)) - 1] / 1e6
    return fps(all_gaps), min(samples), max(samples), p95


def main():
    print('Nine stages: device / mode / v0.5 FPS / v0.6 FPS / change / v0.6 P95 ms')
    for device in ('rg1', 'rg2'):
        before, after = short(device + '-v05'), short(device + '-v06')
        for mode in MODES:
            old, _ = before[mode]
            new, p95 = after[mode]
            print(device, mode, f'{old:.2f} {new:.2f} {new/old-1:+.1%} {p95:.2f}')
    print('All subsequent triples: depth / contour / painter')
    repeat = short('rg2-repeat')
    print('RG2 repeat', *(f'{repeat[k][0]:.2f}' for k in MODES))
    for name in ('rg1-long', 'rg2-quiet', 'rg2-monitored'):
        first, later, all_minutes, stalls = continuous(name)
        for label, rates in [('first 3 min', first), ('next 6 min', later), ('all 9 min', all_minutes)]:
            print(name, label, *(f'{v:.2f}' for v in rates))
        print('Untrimmed gaps >= 100 ms', stalls)
    print('RG2 fixed: mode / full FPS / slowest and fastest 24 s / full P95 ms')
    for mode in MODES:
        print(mode, *(f'{v:.2f}' for v in fixed(mode)))
    print('RG2 host Native Heap PSS in MiB: before / settled / delta / after exit')
    for name, item in load('rg2-memory').items():
        a, b, c = (item[k] / 1024 for k in ('startKiB', 'settledKiB', 'afterExitKiB'))
        print(name, len(item['samplesKiB']), f'{a:.1f} {b:.1f} {b-a:+.1f} {c:.1f}')


if __name__ == '__main__':
    main()
