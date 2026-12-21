"""Optional read-only CPU and display observations for the long orbit.

Frequency counters are shared by all workloads in CPU policy 0. Only export
counter deltas, relative time, and the hottest readable CPU sensor per poll.
"""
import re
from statistics import median
import subprocess
from threading import Event, Thread
import time

from frame_timeline import window

NANO = 10**9
# One connection, shell builtins only, no modification of device policy.
READ = r'''
p=/sys/devices/system/cpu/cpufreq/policy0
zones=""
for z in /sys/class/thermal/thermal_zone*; do
  if read -r label < "$z/type"; then
    case "$label" in cpu-0-[0-9]) zones="$zones $z";; esac
  fi
done 2>/dev/null
while read -r tick; do
  result="$tick"
  while read -r hz n; do result="$result $hz=$n"; done < "$p/stats/time_in_state"
  for z in $zones; do
    if read -r t < "$z/temp"; then result="$result T=$t"; fi
  done 2>/dev/null
  echo "$result"
done
'''


def parse_sample(line, index):
    fields = line.split()
    if not fields or fields[0] != str(index):
        raise ValueError('Lost frequency sample')
    ticks, temps = {}, []
    for item in fields[1:]:
        key, _, value = item.partition('=')
        if key == 'T' and re.fullmatch(r'-?\d{1,6}', value):
            temps.append(int(value))
        elif re.fullmatch(r'\d{5,8}', key) and value.isdecimal() and key not in ticks:
            ticks[key] = int(value)
        else:
            raise ValueError('Invalid CPU counter')
    if not ticks:
        raise ValueError('Frequency counters unavailable')
    return ticks, max(temps, default=None)


def frequency(left, right):
    if not left or left.keys() != right.keys():
        return None
    delta = {int(k): right[k]-v for k, v in left.items()}
    total = sum(delta.values())
    if total <= 0 or min(delta.values()) < 0:
        return None
    return round(sum(k*v for k, v in delta.items())/total/1000, 1)


def display(query):
    # Called outside the 54-second scoring window. Ignore app identifiers.
    text = query("dumpsys SurfaceFlinger | grep -iE 'activeMode=|VSYNC period:' | head -8")
    mode = re.search(r'activeMode=\s*([0-9.]+)\s*Hz(?:\s*\(\s*([0-9.]+)\s*Hz\s*\))?', text)
    period = re.search(r'VSYNC period:\s*([0-9]+)\s*ns', text, re.I)
    return {'activeHz': float(mode[1]) if mode else None,
            'modeHz': float(mode[2]) if mode and mode[2] else None,
            'vsyncNs': int(period[1]) if period else None}


class Sampler:
    def __init__(self, adb):
        self.samples = []
        self.stop = Event()
        self.proc = subprocess.Popen(adb+['shell','-T',READ], stdin=subprocess.PIPE,
                                     stdout=subprocess.PIPE, stderr=subprocess.DEVNULL, text=True)
        self.thread = Thread(target=self._poll, daemon=True)
        self.thread.start()

    def _poll(self):
        first = time.monotonic()
        try:
            for i in range(550):
                if self.stop.wait(max(0, first+i-time.monotonic())):
                    return
                a = time.monotonic_ns()
                self.proc.stdin.write(str(i)+'\n')
                self.proc.stdin.flush()
                line = self.proc.stdout.readline()
                b = time.monotonic_ns()
                ticks, temp = parse_sample(line, i)
                self.samples.append(((a+b)//2, b-a, ticks, temp))
        except (ValueError, OSError):
            # Optional counters may be absent on another device. Keep the trace.
            return

    def close(self):
        self.stop.set()
        self.thread.join(1)
        try:
            self.proc.stdin.close()
        except OSError:
            pass
        try:
            self.proc.wait(timeout=2)
        except subprocess.TimeoutExpired:
            self.proc.kill()
            self.proc.wait(timeout=2)
        self.thread.join(1)
        self.proc.stdout.close()

    def align(self, timeline, marks, receipts):
        offsets = [receipt-mark[0] for receipt, mark in zip(receipts, marks)]
        shift = round(median(offsets))
        result = []
        for a, b in zip(self.samples, self.samples[1:]):
            start, end = a[0]-shift, b[0]-shift
            if start < marks[0][0] or end > marks[-1][0]:
                continue
            if max(a[1], b[1]) > 150_000_000 or not .85*NANO <= end-start <= 1.15*NANO:
                continue
            mhz = frequency(a[2], b[2])
            if mhz is None:
                continue
            try:
                gaps = window(timeline, start, end)
            except ValueError:
                continue
            result.append([round((start-marks[0][0])/1e6), round((end-start)/1e6),
                           mhz, b[3], len(gaps), sum(gaps)])
        return {'columns':['startMs','durationMs','policy0MHz','cpuMilliC','displayIntervals','sumNs'],
                'maxMarkerResidualMs':round(max(abs(d-shift) for d in offsets)/1e6, 2),
                'rows':result}
