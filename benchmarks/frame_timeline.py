"""Read Perfetto FrameTimeline (Android 12+) without writing a system-wide trace.

Only the app's primary buffer layer and linked ActualDisplayFrame end times count.
Schema: perfetto/protos/perfetto/trace/android/frame_timeline_event.proto
"""
from collections import Counter, defaultdict
import subprocess

PENDING = (1 << 63) - 1


def varint(data, at):
    result = 0
    for shift in range(0, 64, 7):
        if at >= len(data):
            raise ValueError("Truncated varint")
        byte = data[at]
        at += 1
        result |= (byte & 127) << shift
        if byte < 128:
            return result, at
    raise ValueError("Invalid varint")


def fields(data):
    pos = 0
    while pos < len(data):
        tag, pos = varint(data, pos)
        kind = tag & 7
        if tag < 8 or kind not in (0, 1, 2, 5):
            raise ValueError("Unexpected protobuf field")
        if kind == 0:
            value, pos = varint(data, pos)
        else:
            if kind == 2:
                length, pos = varint(data, pos)
            else:
                length = 8 if kind == 1 else 4
            value = data[pos:pos + length]
            pos += length
            if pos > len(data):
                raise ValueError("Incomplete protobuf field")
        yield tag >> 3, value


def snapshot_offset(message):
    # ClockSnapshot.clocks contains absolute paired timestamps. Wall time
    # does not participate. Logcat markers always use CLOCK_MONOTONIC.
    times = {}
    for tag, entry in fields(message):
        if tag != 1:
            continue
        clock = dict(fields(entry))
        if clock.get(1) in (3, 6) and 2 in clock:
            times[clock[1]] = clock[2] * clock.get(4, 1)
    if 3 in times and 6 in times:
        return times[6] - times[3]
    return None


def decode(trace, pid):
    clocks, layers, displays, end = Counter(), defaultdict(list), {}, {}
    offsets = []
    for field, packet in fields(trace):
        if field != 1:
            continue
        p = dict(fields(packet))
        if 6 in p:
            offset = snapshot_offset(p[6])
            if offset is not None:
                offsets.append(offset)
        if 76 not in p:
            continue
        clocks[p.get(58)] += 1
        ts = p[8]
        for tag, event in fields(p[76]):
            if tag not in (2, 4, 5):
                continue
            f = dict(fields(event))
            if tag == 5:
                end[f[1]] = ts
            elif tag == 2:
                displays[f[2]] = (ts, f[1], f.get(4))
            elif f[4] == pid and f.get(11) == 1 and b'InputMethod' not in f.get(5, b''):
                layers[f.get(5, b'')].append((ts, f.get(3), f.get(6)))
    if set(clocks) == {6}:
        # BOOTTIME includes suspend, MONOTONIC excludes it. Require stable
        # trace-local offsets instead of guessing from the machine's uptime.
        if not offsets or max(offsets) - min(offsets) > 1_000_000:
            raise ValueError("Missing or inconsistent paired BOOTTIME/MONOTONIC snapshots")
        offset = sorted(offsets)[len(offsets) // 2]
        layers = {key: [(t-offset, token, kind) for t, token, kind in values]
                  for key, values in layers.items()}
        displays = {key: (t-offset, cookie, kind) for key, (t, cookie, kind) in displays.items()}
        end = {key: (t-offset if t < PENDING else t) for key, t in end.items()}
    if set(clocks) not in ({3}, {6}) or not layers:
        raise ValueError(f"Unsupported app buffer stream. Clocks={dict(clocks)} layers={len(layers)}")
    ranked = sorted(layers.values(), key=len, reverse=True)
    if len(ranked) > 1 and len(ranked[0]) == len(ranked[1]):
        raise ValueError("Ambiguous target layer")
    return sorted(ranked[0], key=lambda r: r[0]), displays, end


def window(decoded, start, stop):
    frames, displays, ends = decoded
    seen = {}
    for ts, token, kind in frames:
        if ts < start - 500_000_000 or ts > stop or kind == 4:
            continue
        if token is None or token not in displays:
            raise ValueError("Missing actual display token")
        display_start, cookie, display_kind = displays[token]
        done = ends.get(cookie)
        if not done or not ts <= display_start <= done < PENDING or display_kind == 4:
            raise ValueError("Incomplete display event")
        if start <= done < stop:
            seen[token] = done
    times = sorted(set(seen.values()))
    if len(times) < 3 or times[0] - start > 500_000_000 or stop - times[-1] > 500_000_000:
        raise ValueError("Incomplete display window")
    return [b - a for a, b in zip(times, times[1:])]


def record(adb, pid, seconds):
    config = f"""buffers {{ size_kb: {max(4096, seconds * 64)} fill_policy: RING_BUFFER }}
data_sources {{ config {{ name: "android.surfaceflinger.frametimeline" }} }}
duration_ms: {seconds * 1000}
"""
    data = subprocess.run(adb + ['shell', '-T', 'perfetto', '--txt', '-c', '-', '-o', '-'],
                          input=config.encode(), capture_output=True, timeout=seconds + 25, check=True)
    return decode(data.stdout, pid)
