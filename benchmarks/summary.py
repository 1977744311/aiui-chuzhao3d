"""Aggregate frame intervals by duration, preserving the individual stages."""
import sys
from pathlib import Path
import json
import math

TARGETS = {'depth': 25, 'contour': 40, 'painter': 60}


def report(rows):
    if len(rows)==9:
        pair=('painter','contour','depth')
        order='ABCBCACAB'
    elif len(rows)==8:
        pair=(rows[0]['visibility'],rows[1]['visibility'])
        if pair not in (('painter','depth'),('depth','contour')):
            raise ValueError('Invalid visibility pair')
        order='ABBABAAB'
    else:
        raise ValueError('Expected eight paired or nine three-mode stages')
    names=[pair['ABC'.index(ch)] for ch in order]
    if [r['visibility'] for r in rows] != names or [r['stage'] for r in rows] != list(range(len(order))):
        raise ValueError('Invalid order')
    for r in rows:
        if set(r) != {'stage', 'visibility', 'appGapsUs', 'displayGapsNs'}:
            raise ValueError('Unknown fields')
        for field, scale in [('appGapsUs',1e6),('displayGapsNs',1e9)]:
            gaps = r[field]
            if not gaps or any(type(v) is not int or v<=0 for v in gaps) or not 5*scale<=sum(gaps)<=6*scale:
                raise ValueError('Invalid sample window')

    def stats(label, chunk):
        a = [dt for r in chunk for dt in r['appGapsUs']]
        b = sorted(dt for r in chunk for dt in r['displayGapsNs'])
        return [label, len(a)*1e6/sum(a), len(b)*1e9/sum(b), b[math.ceil(.95*len(b))-1]/1e6, len(b)]

    out = [stats(str(i+1)+' '+r['visibility'],[r]) for i,r in enumerate(rows)]
    for name in pair:
        out.append(stats(name,[r for r in rows if r['visibility']==name]))
    return out


if __name__ == '__main__':
    values = report(json.loads(Path(sys.argv[1]).read_text(encoding='utf-8')))
    print('Stage            App/s    Display FPS    P95 ms    Intervals')
    for label, app, display, p95, n in values:
        print(f'{label:<13} {app:8.2f} {display:14.2f} {p95:9.2f} {n:12d}')
    if len(values)==10:
        print('{} vs. {} (display FPS): {:+.2%}'.format(values[-1][0],values[-2][0],values[-1][2]/values[-2][2]-1))
    else:
        print('Mode          Target FPS   Display FPS   FPS shortfall   Mean ms   Budget ms')
        for label, _, display, _, _ in values[-3:]:
            target = TARGETS[label]
            print(f'{label:<13} {target:10d} {display:13.2f} {max(0,target-display):15.2f} '
                  f'{1000/display:9.2f} {1000/target:11.2f}')
