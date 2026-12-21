"""Off-device checks for the numeric export and frame selection logic."""
from pathlib import Path
import sys
import unittest
import json

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'benchmarks'))
from frame_timeline import fields, window, decode, PENDING
from capture import measurements, ORDER, TRIPLE, MODES, VERSIONS, ROTATIONS, parse
from summary import report

def var(n):
    b = bytearray()
    while n > 127:
        b.append(n & 127 | 128)
        n >>= 7
    b.append(n)
    return b


def message(*items):
    out = bytearray()
    for key, value in items:
        if type(value) is int:
            out += var(8 * key) + var(value)
        else:
            out += var(8 * key + 2) + var(len(value)) + value
    return bytes(out)


def packet(ts, kind, *values, clock=3):
    return message((1, message((8, ts), (58, clock), (76, message((kind, message(*values)))))))


def fake_run(order=ORDER):
    events = [(0, 'BEGIN', order)]
    frames, displays, ends = [], {}, {}
    for i, letter in enumerate(order):
        start = (i*9+4)*10**9
        mode = MODES['ABC'.index(letter)] if order==TRIPLE else ('painter' if letter=='A' else 'depth')
        times = [j*50_000 for j in range(1,161)]
        events.append((start, 'START', f'{i} {mode}'))
        events.append((start+8*10**9, 'END', f'{i} 160'))
        for offset in range(0,160,100):
            events.append((start+8*10**9, 'TIMES', json.dumps([i,offset,times[offset:offset+100]])))
        for j in range(160):
            token = 160*i+j
            ts = start+j*50_000_000
            frames.append((ts, token, 1))
            displays[token] = (ts+1, token, 1)
            ends[token] = ts+2
    return events+[((9*len(order)+4)*10**9,'DONE',order)],(frames,displays,ends)


class Timeline(unittest.TestCase):
    def test_matched_draw_times_are_weighted_by_pose_count(self):
        from v07 import load, drawing
        data=load('rg1-draw')
        result=drawing(data)
        self.assertEqual(sum(v['groups'] for v in result.values()),1000)
        self.assertEqual([round(result[k]['fixed'],2) for k in data['modes']], [6.94,17.92,26.17])
        data['order'][0]=1
        with self.assertRaises(ValueError):
            drawing(data)

    def test_nine_minute_reader_can_replay_the_previous_rg1_trace(self):
        from v06 import load
        from v07 import long_test, MODES
        data = load('rg1-long')
        report = long_test(data)
        self.assertEqual([round(report['later'][m]['fps'],2) for m in MODES], [19.86,25.99,42.63])
        self.assertEqual(report['whole']['stalls'],10)
        self.assertEqual(report['clocks'],[])
        data['rows'][2]['cycles'].pop()
        with self.assertRaises(ValueError):
            long_test(data)

    def test_released_memory_protocol_counts_preheat_separately(self):
        from v07 import load, memory
        series = load('rg1-memory')
        summary = memory(series)
        for key, row in series.items():
            self.assertEqual(summary[key]['warmGrowth'],(row['settledKiB']-row['samplesKiB'][2])/1024)
            self.assertEqual(summary[key]['growth'], (row['settledKiB']-row['startKiB'])/1024)
        series['palette']['cache'][3]['entries']=24
        with self.assertRaises(ValueError):
            memory(series)

    def test_cpu_and_display_readings_are_distinct(self):
        from clock_samples import display, frequency, parse_sample
        ticks, temp = parse_sample('3 691200=10 1996800=25 T=54500 T=53000', 3)
        self.assertEqual(temp, 54500)
        later, temp = parse_sample('4 691200=35 1996800=100', 4)
        self.assertIsNone(temp)
        self.assertEqual(frequency(ticks, later), 1670.4)
        self.assertIsNone(frequency(later, ticks))
        self.assertIsNone(frequency(ticks, ticks))
        self.assertIsNone(frequency(ticks, {'691200': 22}))
        for bad in ('3', '4 691200=10', '3 invalid', '3 691200=10 691200=14'):
            with self.assertRaises(ValueError):
                parse_sample(bad, 3)
        screen = display(lambda _: 'activeMode=30.00 Hz (60.00 Hz)\nVSYNC period: 16700000 ns')
        self.assertEqual(screen, {'activeHz':30, 'modeHz':60, 'vsyncNs':16700000})
        self.assertIsNone(display(lambda _: 'Not available')['activeHz'])

    def test_policy_average_and_display_snapshot_can_differ(self):
        from v07 import clocks
        self.assertEqual(clocks({}),[])
        record = dict(policy0=[dict(meanMHz=1901.1, topKHz=1996800)]*9,
                      screens=[dict(activeHz=30,modeHz=60)]+[None]*8,
                      clocks=dict(rows=[[400,1000,1934,48100,26,964000000],
                                        [1400,1000,1920,50100,26,964000000]]))
        result=clocks(record)
        self.assertEqual(result[0],dict(mhz=1901.1,peakC=50.1,activeHz=30,modeHz=60))
        self.assertIsNone(result[1]['peakC'])
        self.assertIsNone(result[1]['activeHz'])
        record['clocks']['rows'].reverse()
        with self.assertRaises(ValueError):
            clocks(record)

    def test_align_cpu_samples_to_display_windows_and_reject_slow_polls(self):
        from clock_samples import Sampler
        _, trace = fake_run()
        meter = Sampler.__new__(Sampler)
        meter.samples = [(t*10**9+500_000_000, 200_000_000 if t==6 else 1_000_000,
                          {'691200':10*t, '1996800':90*t}, 52200) for t in range(4,9)]
        relative = meter.align(trace, [(4*10**9,), (8*10**9,)], [4500000000,8500000000])
        self.assertEqual(relative['maxMarkerResidualMs'], 0)
        rows = relative['rows']
        self.assertEqual([r[0] for r in rows], [0,3000])
        self.assertEqual(rows[0][1:4], [1000,1866.2,52200])
        self.assertEqual([n*1e9/ns for *_,n,ns in rows],[20,20])

    def test_release_records(self):
        root=Path(__file__).resolve().parents[1]/'docs'/'data'/'v03'
        for name,rates,p95 in [('rg1',[55.51,20.53,11.41],[33.41,50.12,116.95]),
                               ('rg2',[59.16,20.80,11.99],[16.76,50.30,100.58])]:
            result=report(json.loads((root/(name+'.json')).read_text()))[-3:]
            self.assertEqual([round(s[2],2) for s in result],rates)
            self.assertEqual([round(s[3],2) for s in result],p95)

    def test_v06_comparison(self):
        from v06 import short, MODES
        for device, expected in [('rg1', [140.5, 88.3, 9.1]), ('rg2', [143.7, 98.5, 1.6])]:
            baseline, current = short(device + '-v05'), short(device + '-v06')
            gains = [100 * (current[k][0] / baseline[k][0] - 1) for k in MODES]
            self.assertEqual([round(x, 1) for x in gains], expected)

    def test_v06_sustained_windows_are_reported_separately(self):
        from v06 import continuous, fixed, MODES
        for key, expected, stalls in [('rg1-long', [19.86, 25.99, 42.63], 10),
                                      ('rg2-quiet', [28.99, 29.81, 29.82], 2),
                                      ('rg2-monitored', [29.05, 41.34, 59.64], 11)]:
            first, late, combined, count = continuous(key)
            self.assertEqual([round(x, 2) for x in late], expected)
            self.assertEqual(count, stalls)
            for a, b, c in zip(first, late, combined):
                self.assertLessEqual(min(a, b), c)
                self.assertLessEqual(c, max(a, b))
        self.assertEqual([round(fixed(k)[0], 2) for k in MODES], [29.01, 29.07, 59.63])

    def test_three_mode_order_and_summary(self):
        events,trace=fake_run(TRIPLE)
        rows=measurements(events,trace,MODES)
        self.assertEqual(len(rows),9)
        self.assertEqual([s[0] for s in report(rows)[-3:]],list(MODES))
        with self.assertRaises(ValueError):
            measurements(events,trace)
        rows[4]['visibility']='painter'
        with self.assertRaises(ValueError):
            report(rows)

    def test_version_trial_requires_separate_quality_logs(self):
        events,trace=fake_run(TRIPLE)
        trial=[]
        for at,kind,data in events:
            if kind=='START':
                i=int(data.split()[0])
                arm=VERSIONS['ABC'.index(TRIPLE[i])]
                data=f'{i} {arm}'
            trial.append((at,kind,data))
            if kind=='END':
                info=dict(stage=i,arm=arm,visibility='depth',targetFPS=25,
                          levels=[161,0,0],simplified=0,cache=None)
                if arm=='auto':
                    info.update(levels=[52,30,79],simplified=800)
                trial.append(parse(f'  {at//10**9}.0  300 100 I Ink: CZ3D_TRIAL '+json.dumps(info)))
        rows=measurements(trial,trace,VERSIONS)
        self.assertEqual([r['arm'] for r in rows],[VERSIONS['ABC'.index(c)] for c in TRIPLE])
        self.assertEqual(rows[2]['simplified'],800)
        with self.assertRaises(ValueError):
            measurements(events,trace,VERSIONS)
        with self.assertRaises(ValueError):
            measurements(trial[:3]+trial[4:],trace,VERSIONS)
        for key,value in [('levels',[160,0,0]),('arm','fixed'),('visibility','painter'),
                          ('simplified',1),('extra','unexpected'),('cache',{'unrecognized':0})]:
            bad=trial.copy()
            t,k,v=bad[3]
            bad[3]=(t,k,json.dumps({**json.loads(v),key:value}))
            with self.assertRaises(ValueError):
                measurements(bad,trace,VERSIONS)

    def test_rotated_version_orders_keep_independent_counters(self):
        from v07 import trials
        events, trace = fake_run(TRIPLE)
        runs = []
        for labels in ROTATIONS:
            sequence = []
            for at, tag, text in events:
                if tag == 'START':
                    i = int(text.split()[0])
                    arm = labels['ABC'.index(TRIPLE[i])]
                    text = f'{i} {arm}'
                sequence.append((at, tag, text))
                if tag == 'END':
                    cache = None if arm == 'baseline' else dict(entries=23, built=23, pending=False,
                                                               evicted=0, hits=42, eligible=50)
                    info = dict(stage=i, arm=arm, visibility='depth', targetFPS=25,
                                levels=[161,0,0], simplified=0, cache=cache)
                    sequence.append((at, 'TRIAL', json.dumps(info)))
            runs.append(measurements(sequence, trace, labels))
            with self.assertRaises(ValueError):
                measurements(sequence, trace, labels[1:] + labels[:1])
        results = trials('planet', runs)
        self.assertEqual(results['fixed']['hits'], 3*42)
        self.assertEqual(results['fixed']['eligible'], 3*50)
        self.assertEqual(results['fixed']['fps'], 20)
        self.assertEqual(results['auto']['levels'], [161*9,0,0])
        with self.assertRaises(ValueError):
            trials('cycle', runs)
        runs[0][1]['cache']['entries'] = 24
        with self.assertRaises(ValueError):
            trials('planet', runs)

    def test_skip_other_pid_and_dropped_buffer_and_count_display_once(self):
        data = bytearray()
        for i in range(9):
            t = (i + 1) * 50_000_000
            data += packet(t, 4, (1, 20+i), (2, 40+i), (3, max(i, 1)),
                           (4, 999 if i == 4 else 42), (5, b'layer'),
                           (6, 4 if i == 6 else 1), (11, 1))
            data += packet(t+1, 2, (1, 60+i), (2, i), (4, 1))
            data += packet(t+2, 5, (1, 60+i))
        result = window(decode(bytes(data), 42), 0, 500_000_000)
        self.assertEqual(result, [50_000_000, 50_000_000, 100_000_000, 100_000_000, 50_000_000])

    def test_boottime_alignment_and_clock_changes(self):
        def snapshot(offset):
            a = message((1, 3), (2, 1200), (4, 1000))
            b = message((1, 6), (2, 1200000+offset))
            return message((1, message((6, message((1, a), (1, b))))))
        offset = 2468000000000
        raw = bytearray()
        for i in range(8):
            ts = (i+1) * 33333333 + offset
            raw += packet(ts, 4, (1, 100+i), (2, 200+i), (3, i), (4, 42), (11, 1), clock=6)
            raw += packet(ts+1, 2, (1, 300+i), (2, i), (4, 1), clock=6)
            raw += packet(ts+2, 5, (1, 300+i), clock=6)
        good = snapshot(offset) + bytes(raw)
        result = window(decode(good, 42), 0, 500000000)
        self.assertEqual(result, [33333333] * 7)
        for bad in [bytes(raw), good+snapshot(offset+5000000), good+packet(1, 5, (1, 444))]:
            with self.assertRaises(ValueError):
                decode(bad, 42)

    def test_invalid_traces_fail(self):
        for broken in [b'\x80', b'\x00', b'\x0a\x0b\xff']:
            with self.assertRaises(ValueError):
                list(fields(broken))
        _, trace = fake_run()
        trace[2][1] = PENDING
        with self.assertRaises(ValueError):
            window(trace, 0, 5_000_000_000)

    def test_parse_only_markers(self):
        self.assertEqual(parse(' 427.053  42 10 I Ink : CZ3D_PERF END 0 110\n'), (427053000000, 'END', '0 110'))
        self.assertIsNone(parse('other output'))


    def test_all_windows(self):
        rows = measurements(*fake_run())
        self.assertEqual(len(rows),8)
        self.assertEqual(report(rows)[-1],['depth',20.,20.,50.,4*119])
        self.assertEqual(rows[1]['appGapsUs'],[50000]*119)

    def test_contour_requires_an_explicit_pair(self):
        events,trace = fake_run()
        for i, (at, tag, label) in enumerate(events):
            if tag=='START':
                mode = 'contour' if label.endswith('depth') else 'depth'
                events[i] = (at, tag, label.split()[0]+' '+mode)
        with self.assertRaises(ValueError):
            measurements(events, trace)
        rows = measurements(events, trace, ('depth','contour'))
        self.assertEqual(report(rows)[-1], ['contour',20.,20.,50.,4*119])
        rows[1]['visibility'] = 'painter'
        with self.assertRaises(ValueError):
            report(rows)

    def test_missing_batch_or_changed_mode(self):
        events,trace = fake_run()
        del events[3]
        with self.assertRaises(ValueError):
            measurements(events,trace)
        events,trace = fake_run()
        events[1] = (events[1][0],'START','0 depth')
        with self.assertRaises(ValueError):
            measurements(events,trace)

    def test_done_with_missing_stages(self):
        events,trace = fake_run()
        for partial in [[events[0], events[-1]], events[:2]+[events[-1]]]:
            with self.assertRaises(ValueError):
                measurements(partial,trace)

    def test_reject_partial_windows(self):
        rows = measurements(*fake_run())
        rows[7]['displayGapsNs'] = []
        with self.assertRaises(ValueError):
            report(rows)


if __name__ == '__main__':
    unittest.main()
