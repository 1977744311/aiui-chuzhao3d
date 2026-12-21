#!/usr/bin/env python3
"""Read a Chuzhao3D orbit run using logcat and Android FrameTimeline.

The user opens the page and initiates the run. Only relative frame intervals
are exported. The unfiltered trace and device logs are never written to disk.
"""
import argparse
import json
from pathlib import Path
from queue import Empty, Queue
import re
import subprocess
from threading import Thread
import time

from frame_timeline import record, window

HOST = 'com.rokid.os.sprite.assistserver'
ORDER = 'ABBABAAB'
TRIPLE = 'ABCBCACAB'
MODES = ('painter', 'contour', 'depth')
VERSIONS = ('baseline', 'fixed', 'auto')
ROTATIONS = tuple(VERSIONS[i:]+VERSIONS[:i] for i in range(3))
EVENT = re.compile(r'^\s*(\d+)\.(\d+)\s+.*?\bCZ3D_(?:PERF (BEGIN|START|END|TIMES|DONE|ABORT)|TRIAL) (.*)$')


def parse(line):
    m = EVENT.search(line)
    if m:
        sec, sub, tag, payload = m.groups()
        return int(sec)*10**9 + int((sub+'0'*9)[:9]), tag or 'TRIAL', payload.strip()


def trial_summary(payload, i, arm, submitted):
    # Only export explicitly validated, non-identifying fields. Boost draws
    # one extra (queued) frame before the final previous frame is presented.
    row = json.loads(payload)
    if set(row) != {'stage','arm','visibility','targetFPS','levels','simplified','cache'}:
        raise ValueError('Unexpected trial data')
    if row['stage'] != i or row['arm'] != arm or row['visibility'] not in MODES:
        raise ValueError('Unexpected version stage')
    if type(row['targetFPS']) not in (int,float) or not 1 <= row['targetFPS'] <= 240:
        raise ValueError('Invalid FPS target')
    levels = row['levels']
    if not isinstance(levels,list) or len(levels)!=3 or any(type(x) is not int or x<0 for x in levels):
        raise ValueError('Invalid levels')
    if sum(levels) != submitted+1 or (arm!='auto' and sum(levels[1:])):
        raise ValueError('Incorrect quality totals')
    if type(row['simplified']) is not int or not 0<=row['simplified']<=sum(levels[1:])*144:
        raise ValueError('Invalid simplification count')
    cache=row['cache']
    if cache is not None:
        if set(cache)!={'entries','pending','eligible','hits','built','evicted'} or type(cache['pending']) is not bool:
            raise ValueError('Unexpected cache data')
        if any(type(v) is not int or v<0 for k,v in cache.items() if k!='pending'):
            raise ValueError('Bad cache counts')
        if cache['entries']>23 or cache['hits']>cache['eligible'] or cache['built']>cache['entries']+cache['evicted']:
            raise ValueError('Bad cache size or hit rate')
    return row


def measurements(events, trace, pair=('painter', 'depth')):
    versions = pair in ROTATIONS
    if not versions and pair not in (('painter', 'depth'), ('depth', 'contour'), MODES):
        raise ValueError('Unsupported visibility pair')
    order = TRIPLE if len(pair) == 3 else ORDER
    if not events or events[0][1:] != ('BEGIN', order) or events[-1][1:] != ('DONE', order):
        raise ValueError('Run incomplete')
    result = []
    pos = 1
    for i, letter in enumerate(order):
        mode = pair['ABC'.index(letter)]
        if pos+1 >= len(events)-1:
            raise ValueError(f'Missing stage {i}')
        start, tag, label = events[pos]
        end, stop, count = events[pos+1]
        if tag != 'START' or label != f'{i} {mode}' or stop != 'END':
            raise ValueError(f'Bad labels for stage {i}')
        if not 7_950_000_000 <= end-start <= 8_600_000_000:
            raise ValueError(f'Unexpected duration in stage {i}')
        pos += 2
        meta = None
        if versions:
            if pos>=len(events) or events[pos][1]!='TRIAL':
                raise ValueError('Missing quality log')
            meta=events[pos][2]
            pos+=1
        times = []
        while events[pos][1] == 'TIMES':
            stage, offset, chunk = json.loads(events[pos][2])
            if stage != i or offset != len(times):
                raise ValueError(f'Missing timestamp block in stage {i}')
            times.extend(chunk)
            pos += 1
        if not times or count != f'{i} {len(times)}':
            raise ValueError(f'Incomplete submission series in stage {i}')
        if any(type(t) is not int for t in times) or any(a>=b for a,b in zip(times,times[1:])):
            raise ValueError('Non-monotonic submission time')
        if abs(times[-1]*1000-(end-start)) > 75_000_000:
            raise ValueError(f'Clock mismatch in stage {i}')
        inside = [t for t in times if 1_000_000 <= t < 7_000_000]
        if len(inside)<3 or inside[0]>1_500_000 or inside[-1]<6_500_000:
            raise ValueError(f'Incomplete inner window in stage {i}')
        presented = window(trace, start+1_000_000_000, start+7_000_000_000)
        row = trial_summary(meta,i,mode,len(times)) if meta is not None else {'stage':i,'visibility':mode}
        if versions and result and (row['visibility'],row['targetFPS']) != (result[0]['visibility'],result[0]['targetFPS']):
            raise ValueError('Changed visibility or target during comparison')
        row.update(appGapsUs=[b-a for a,b in zip(inside,inside[1:])],displayGapsNs=presented)
        result.append(row)
    if pos != len(events)-1:
        raise ValueError('Extra events')
    return result


def listen(pipe, queue):
    for line in pipe:
        item = parse(line)
        if item:
            queue.put(item)
    queue.put(None)


def capture(serial, pair):
    adb = ['adb','-s',serial]

    def pid():
        return int(subprocess.check_output(adb+['shell','pidof',HOST],timeout=8))

    target = pid()
    order = TRIPLE if len(pair) == 3 else ORDER
    log = adb+['logcat','-v','monotonic']
    stream = subprocess.Popen(log+['-T','1','-s','Ink:I'], stdout=subprocess.PIPE,
                              text=True, errors='replace')
    q = Queue()
    Thread(target=listen,args=(stream.stdout,q),daemon=True).start()
    try:
        time.sleep(.6)
        while not q.empty():
            q.get_nowait()
        print('Ready. Tap once in the orbit page within 90 s.',flush=True)
        first = q.get(timeout=90)
        if not first or first[1:] != ('BEGIN', order):
            raise ValueError('Expected BEGIN on an idle page')
        events = [first]
        trace = record(adb,target,87 if len(pair)==3 else 78)
        while events[-1][1] != 'DONE':
            msg = q.get(timeout=6)
            if not msg or msg[1] in ('ABORT','BEGIN'):
                raise ValueError('Run interrupted')
            events.append(msg)
        again = subprocess.check_output(log+['-d','-s','Ink:I'],timeout=10,
                                        text=True,errors='replace')
        final = [e for line in again.splitlines() if (e:=parse(line)) and e[1]=='DONE']
        if not final or abs(final[-1][0]-events[-1][0])>10_000_000 or target!=pid():
            raise ValueError('Clock or host changed')
        return measurements(events,trace,pair)
    except Empty as err:
        raise TimeoutError('Missing orbit markers') from err
    finally:
        stream.terminate()
        stream.wait(timeout=5)


if __name__=='__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--serial',required=True)
    parser.add_argument('--out',required=True,type=Path)
    variants = parser.add_mutually_exclusive_group()
    variants.add_argument('--all', action='store_true', help='Three modes in nine stages')
    variants.add_argument('--versions', action='store_true', help='Previous, fixed and adaptive in nine stages')
    parser.add_argument('--first',choices=VERSIONS,help='First arm of the generated version comparison')
    variants.add_argument('--contour', action='store_true', help='Expect depth vs contour instead of painter vs depth')
    args = parser.parse_args()
    if args.out.exists():
        parser.error('Use a new file')
    pair = VERSIONS if args.versions else MODES if args.all else (('depth', 'contour') if args.contour else ('painter', 'depth'))
    if args.first:
        if not args.versions:
            parser.error('--first requires --versions')
        pair = ROTATIONS[VERSIONS.index(args.first)]
    data = capture(args.serial, pair)
    with args.out.open('x',encoding='utf-8') as out:
        json.dump(data,out,separators=(',',':'))
        out.write('\n')
    print('Validated',len(data),'stages')
