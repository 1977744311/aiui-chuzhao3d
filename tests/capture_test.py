"""Off-device checks for the numeric export and frame selection logic."""
from pathlib import Path
import sys
import unittest
import json

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'benchmarks'))
from frame_timeline import fields, window, decode, PENDING
from capture import measurements, ORDER, TRIPLE, MODES, parse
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
