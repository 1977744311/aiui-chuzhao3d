"""Recompute the published v0.7.0 RG1 measurements. Python 3.10+, offline."""
import argparse
import json
from math import ceil
from pathlib import Path

from summary import report

DATA = Path(__file__).resolve().parents[1] / 'docs' / 'data' / 'v07'
ORDER = 'ABCBCACAB'
MODES = ('depth', 'contour', 'painter')
ARMS = ('baseline', 'fixed', 'auto')
TRIALS = {'planet': ('depth', 25, 108), 'cycle': ('contour', 40, 108),
          'plane': ('depth', 25, 57), 'contour': ('contour', 40, 57), 'painter': ('painter', 60, 57)}


def load(name):
    return json.loads((DATA / (name+'.json')).read_text(encoding='utf-8'))


def require(ok, message):
    if not ok:
        raise ValueError(message)


def valid(gaps, scale, seconds):
    return (isinstance(gaps, list) and gaps and all(type(t) is int and t > 0 for t in gaps)
            and (seconds - 1)*scale <= sum(gaps) <= seconds*scale)


def stats(rows):
    gaps = sorted(t for row in rows for t in row['displayGapsNs'])
    n = len(gaps)
    result = dict(fps=n*1e9/sum(gaps), p95=gaps[ceil(.95*n)-1]/1e6,
                  peak=gaps[-1]/1e6, stalls=sum(t >= 100_000_000 for t in gaps),
                  intervals=n)
    if 'appGapsUs' in rows[0]:
        submitted = [t for row in rows for t in row['appGapsUs']]
        result['app'] = len(submitted)*1e6/sum(submitted)
    return result


def per_mode(rows):
    return {name: stats([r for r in rows if r['visibility'] == name]) for name in MODES}


def short(runs):
    require(len(runs) == 2 and all(len(rows) == 9 for rows in runs), 'Expected two nine-stage runs')
    for rows in runs:
        report(rows)  # Same window, order and positive-interval checks as --all.
    return {'overall': per_mode(runs[0]+runs[1]), 'runs': [per_mode(rows) for rows in runs],
            'stages': [stages(rows) for rows in runs]}


def stages(rows):
    require(len(rows) == 9, 'Expected nine stages')
    report(rows)
    return [dict(mode=r['visibility'], **stats([r])) for r in rows]


def rested(rows):
    return dict(stages=stages(rows), overall=per_mode(rows))


def drawing(data):
    """Each group draws the same pose once per module. Preserve the warm-up."""
    rows = data['rows']
    names = ('baseline','fixed','lean','fast')
    require(len(rows) == 24 and data['modes'] == ['painter','contour','depth'], 'Unexpected cost blocks')
    require(data['columns'] == ['block','mode','groups','elapsedMs'] + [k+'Us' for k in names],
            'Wrong timing units or order')
    order = data['order']
    require(len(order) == 16 and all(sorted(order[i:i+4]) == list(range(4)) for i in range(0,16,4))
            and all(sorted(order[i::4]) == list(range(4)) for i in range(4)), 'Unbalanced module order')
    for i, row in enumerate(rows):
        require(len(row) == 8 and all(type(k) is int for k in row) and row[:2] == [i,i//2%3]
                and 3500 <= row[3] <= 4500 and row[2] > 0 and min(row[4:]) > 0, 'Invalid cost block')
    result = {}
    for i, mode in enumerate(data['modes']):
        part = [row for row in rows if row[1] == i]
        result[mode] = dict(groups=sum(row[2] for row in part))
        for j, name in enumerate(names):
            result[mode][name] = sum(row[4+j] for row in part)/1000/result[mode]['groups']
    return result


def trials(subject, runs):
    visibility, goal, parts = TRIALS[subject]
    require(len(runs) == len(ARMS), 'Expected three rotated starts')
    by_arm = {name: [] for name in ARMS}
    for start, rows in enumerate(runs):
        require(len(rows) == len(ORDER), 'Incomplete rotation')
        previous = {}
        for i, r in enumerate(rows):
            name = ARMS[('ABC'.index(ORDER[i])+start) % 3]
            require((r['stage'], r['arm'], r['visibility'], r['targetFPS']) == (i, name, visibility, goal),
                    'Unexpected version, visibility or budget')
            require(valid(r['displayGapsNs'], 1e9, 6) and valid(r['appGapsUs'], 1e6, 6),
                    'Incomplete six-second window')
            levels = r['levels']
            require(len(levels) == 3 and all(type(n) is int and n >= 0 for n in levels)
                    and sum(levels) > len(r['appGapsUs']) and (name == 'auto' or not sum(levels[1:])),
                    'Invalid level counts')
            require(type(r['simplified']) is int and 0 <= r['simplified'] <= parts*sum(levels[1:]),
                    'Invalid shading counts')
            cache = r['cache']
            if name == 'baseline':
                require(cache is None, 'Old version cannot report pool statistics')
            else:
                counts = {'eligible', 'hits', 'built', 'evicted', 'entries'}
                require(isinstance(cache, dict) and set(cache) == counts | {'pending'}
                        and type(cache['pending']) is bool and all(type(cache[k]) is int and cache[k] >= 0 for k in counts)
                        and cache['hits'] <= cache['eligible'] and cache['entries'] <= 23
                        and cache['built'] <= cache['entries']+cache['evicted'], 'Invalid cache')
                require(all(cache[k] >= previous.get(name, {}).get(k, 0) for k in counts - {'entries'}),
                        'Cache counters decreased')
                previous[name] = cache
            by_arm[name].append(r)

    combined = {}
    for name, rows in by_arm.items():
        levels = [sum(r['levels'][i] for r in rows) for i in range(3)]
        item = stats(rows)
        item['runs'] = [stats(rows[i:i+3])['fps'] for i in (0, 3, 6)]
        item['levels'] = levels
        item['simplified'] = sum(r['simplified'] for r in rows)/sum(levels)
        if name != 'baseline':
            # Cumulative within one version and one run. Do not count early stages twice.
            item['eligible'] = sum(r['cache']['eligible'] for r in rows[2::3])
            item['hits'] = sum(r['cache']['hits'] for r in rows[2::3])
        combined[name] = item
    return combined


def clocks(host):
    policy = host.get('policy0', [])
    if not policy or not all(policy):
        return []
    require(len(policy) == 9, 'Wrong number of CPU windows')
    screens = host.get('screens', [None]*9)
    require(len(screens) == 9, 'Wrong number of display readings')
    fast = host.get('clocks', {}).get('rows', [])
    previous = -1
    for at, duration, mhz, temperature, count, elapsed in fast:
        require(at > previous and 850 <= duration <= 1150 and mhz > 0 and count > 0
                and 0 < elapsed <= (duration+1)*1e6, 'Invalid clock observation')
        previous = at
    result = []
    for i, item in enumerate(policy):
        require(0 < item['meanMHz'] <= item['topKHz']/1000+.1, 'Invalid policy frequency')
        temps = [t for at, ms, _, t, _, _ in fast if t is not None and i*60000 <= at < (i+1)*60000]
        screen = screens[i] or {}
        result.append(dict(mhz=item['meanMHz'], peakC=max(temps)/1000 if temps else None,
                           activeHz=screen.get('activeHz'), modeHz=screen.get('modeHz')))
    return result


def opening(host):
    """Same scene before and after the transition visible in the first minute."""
    samples = [r for r in host.get('clocks', {}).get('rows', []) if r[0]+r[1] <= 60_000]
    if not samples:
        return None
    def span(lo, hi):
        rows = [r for r in samples if lo*1000 <= r[0] < hi*1000]
        require(len(rows) == hi-lo, 'Incomplete transition window')
        temps = [r[3] for r in rows if r[3] is not None]
        return dict(fps=sum(r[4] for r in rows)*1e9/sum(r[5] for r in rows),
                    mhz=sum(r[2]*r[1] for r in rows)/sum(r[1] for r in rows),
                    peakC=max(temps)/1000 if temps else None,
                    start=rows[0][0]/1000, end=(rows[-1][0]+rows[-1][1])/1000)
    return dict(points=[[start/1000, n*1e9/ns, mhz, temp/1000 if temp is not None else None]
                        for start, _, mhz, temp, n, ns in samples],
                before=span(7,17), after=span(18,28))


def long_test(data):
    rows, gaps = data['rows'], data['continuousGapsNs']
    require(len(rows) == 9, 'Incomplete long test')
    for i, row in enumerate(rows):
        mode = ('painter', 'contour', 'depth')['ABC'.index(ORDER[i])]
        require((i, mode) == (row['stage'], row['visibility']) and row['submitted'] > 0
                and 59400 <= row['elapsedMs'] <= 60600 and valid(row['displayGapsNs'], 1e9, 54),
                'Invalid minute')
        require(len(row['cycles']) == 9 and all(n > 0 and 5e9 <= t <= 6e9 and 0 < peak <= t
                                              for n, t, peak in row['cycles']), 'Invalid orbit')
    require(all(type(t) is int and t > 0 for t in gaps) and abs(sum(gaps)-540e9) < 1e9,
            'Missing intervals in continuous trace')
    samples = data['nativeHeapPssKiB']
    require(len(samples) == 10 and all(type(n) is int and n > 0 for n in samples), 'Invalid heap samples')
    return dict(overall=per_mode(rows), first=per_mode(rows[:3]), later=per_mode(rows[3:]),
                minutes=[dict(mode=r['visibility'], **stats([r]),
                              orbits=[n*1e9/t for n, t, _ in r['cycles']]) for r in rows],
                whole=stats([{'displayGapsNs': gaps}]), heap=[n/1024 for n in samples],
                clocks=clocks(data.get('host', {})), opening=opening(data.get('host', {})))


def memory(data):
    results = {}
    names = ['v06','v07','palette']
    if 'release' in data:
        names.append('release')
    for name in names:
        row = data[name]
        values = [row['startKiB'], *row['samplesKiB'], row['settledKiB']]
        require(len(values) == 20 and all(type(n) is int and n > 0 for n in values), 'Invalid memory series')
        mib = [n/1024 for n in values]
        result = dict(mib=mib, peak=max(mib), growth=mib[-1]-mib[0], warmGrowth=mib[-1]-mib[3])
        if name == 'palette':
            records = row['cache']
            require(len(records) == 18 and all(0 < c['entries'] <= 23 and c['hits'] <= c['eligible']
                    and c['built'] <= c['entries']+c['evicted'] for c in records), 'Invalid atlas stress trace')
            require(records[-1]['evicted'] > 0, 'No atlas turnover')
            result['cache'] = records[-1]
        results[name] = result
    return results


def recompute():
    meta = load('manifest')
    require(meta['order'] == ORDER and meta['canvas'] == [480, 352] and meta['parts'] == 57,
            'Unexpected benchmark settings')
    require(all(meta['restedGapSeconds'][v]>=180 for v in ('v06','v07')), 'Invalid rest interval')
    groups = {'v06': ('a','b','c','d'), 'v07': ('a','b','rested','d')}
    runs = {v: [load('rg1-'+v+'-'+key) for key in keys] for v, keys in groups.items()}
    return dict(short={v: short(series[:2]) for v, series in runs.items()},
                reverse={v: short(series[2:]) for v, series in runs.items()},
                paired={v: per_mode([row for rows in series for row in rows]) for v, series in runs.items()},
                drawing=drawing(load('rg1-draw')),
                rested={v: rested(load('rg1-'+v+'-rested')) for v in ('v06','v07')},
                trials={subject: trials(subject, load('rg1-'+subject)) for subject in TRIALS},
                long=long_test(load('rg1-long')), memory=memory(load('rg1-memory')))


def display(d):
    print('After rest (mode / v0.6 FPS / v0.7 FPS / change / v0.7 P95 ms)')
    for mode in MODES:
        old, new = (d['rested'][v]['overall'][mode] for v in ('v06','v07'))
        print(mode, f"{old['fps']:.2f} {new['fps']:.2f} {new['fps']/old['fps']-1:+.1%} {new['p95']:.2f}")
    for section in ('short','reverse'):
        print('Back to back', 'ABBA' if section=='short' else 'BAAB', '(A = v0.6, B = v0.7)')
        for version in ('v06','v07'):
            for r in d[section][version]['runs']:
                print(version, *(f"{r[mode]['fps']:.2f}" for mode in MODES))
    print('Eight runs: mode / v0.6 FPS / v0.7 FPS / change / v0.7 P95 ms')
    for mode in MODES:
        old, new = (d['paired'][v][mode] for v in ('v06','v07'))
        print(mode, f"{old['fps']:.2f} {new['fps']:.2f} {new['fps']/old['fps']-1:+.1%} {new['p95']:.2f}")
    print('Matched poses / groups / v0.6 draw ms / v0.7 draw ms / change / depth variant / cache variant')
    for mode in MODES:
        r = d['drawing'][mode]
        print(mode, r['groups'], f"{r['baseline']:.2f} {r['fixed']:.2f} {r['fixed']/r['baseline']-1:+.2%}",
              f"{r['lean']:.2f} {r['fast']:.2f}")
    print('trial / arm / display FPS / app submissions per s / P95 ms / three runs / levels / simplified per draw')
    for task, arms in d['trials'].items():
        for arm, r in arms.items():
            print(task, arm, f"{r['fps']:.2f} {r['app']:.2f} {r['p95']:.2f}",
                  *(f'{n:.2f}' for n in r['runs']), r['levels'], f"{r['simplified']:.2f}")
    for part in ('first', 'later', 'overall'):
        print('9 min', part, *(f"{d['long'][part][m]['fps']:.2f}" for m in MODES))
    print('stalls >= 100ms', d['long']['whole']['stalls'], 'peak ms', round(d['long']['whole']['peak'], 2))
    if d['long']['clocks']:
        print('minute / mode / central FPS / policy MHz / highest sampled CPU C / active Hz / parenthesized Hz')
        for i, c in enumerate(d['long']['clocks']):
            m = d['long']['minutes'][i]
            print(i+1, m['mode'], round(m['fps'],2), c['mhz'], c['peakC'], c['activeHz'], c['modeHz'])
    if d['long']['opening']:
        for phase in ('before','after'):
            p = d['long']['opening'][phase]
            print('First minute', phase, p['start'], p['end'], f"{p['fps']:.2f} FPS {p['mhz']:.1f} MHz", p['peakC'])
    print('native heap PSS MiB / start / third / peak / settled / overall delta / delta from third')
    for name, r in d['memory'].items():
        print(name, *(f'{n:.2f}' for n in (r['mib'][0], r['mib'][3], r['peak'], r['mib'][-1], r['growth'], r['warmGrowth'])))


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    output = parser.add_mutually_exclusive_group()
    output.add_argument('--json', action='store_true', help='Emit calculated values as JSON')
    output.add_argument('--js', action='store_true', help='Generate docs/data/v07/report.js for the offline report')
    args = parser.parse_args()
    result = recompute()
    if args.json or args.js:
        packed = json.dumps(result, allow_nan=False, separators=(',', ':'))
        print('const measurements = '+packed if args.js else packed)
    else:
        display(result)
