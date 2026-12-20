"""Sample 3 x 6 seconds of a foreground mesh or ellipsoid player without changing its view."""
import argparse
import json
import math
from pathlib import Path
import subprocess
from frame_timeline import record, window

def extract(trace):
    frames=trace[0]
    first=frames[0][0]+2_000_000_000
    if frames[-1][0]-first<19_000_000_000:
        raise ValueError('Player did not cover the expected period')
    return [window(trace,first+i*6_000_000_000,first+(i+1)*6_000_000_000) for i in range(3)]

def summary(gaps):
    count=len(gaps)
    if count<2 or any(type(x) is not int or x<=0 for x in gaps):
        raise ValueError('Invalid frame intervals')
    return [count,round(1e9*count/sum(gaps),2),round(sorted(gaps)[math.ceil(count*.95)-1]/1e6,2)]

def capture(serial,kind="mesh"):
    tag="CZ3D_TOON " if kind=="toon" else "CZ3D_MESH "
    adb=['adb','-s',serial]
    def shell(*cmd):
        return subprocess.check_output(adb+['shell',*cmd],timeout=10,text=True).strip()
    def state():
        host='com.rokid.os.sprite.assistserver'
        focus=shell('dumpsys window | grep mCurrentFocus= | head -1')
        row=shell(f"logcat -d -s Ink:I | grep '{tag}' | tail -1").split(tag)[-1].strip()
        items=row.split()
        if host not in focus or len(items)!=6 or items[2]!='wasm':
            raise ValueError('Open the chosen foreground example first')
        return int(shell('pidof',host)),focus,row
    before=state()
    rows=extract(record(adb,before[0],23))
    if before!=state():
        raise RuntimeError('Host, clip or camera changed during capture')
    clip,yaw,_,triangles,_,workspace=before[2].split()
    if kind=='toon':
        return dict(clip=int(clip),yaw=int(yaw),parts=int(triangles),clips=int(workspace)-1,displayGapsNs=rows)
    return dict(clip=int(clip),yaw=int(yaw),triangles=int(triangles),workspaceBytes=int(workspace),displayGapsNs=rows)

if __name__=='__main__':
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--serial')
    parser.add_argument('--out',type=Path)
    parser.add_argument('--kind',choices=['mesh','toon'],default='mesh')
    parser.add_argument('--report',type=Path)
    p=parser.parse_args()
    if p.report and not (p.out or p.serial):
        data=json.loads(p.report.read_text())
    elif p.serial and p.out and not p.report and not p.out.exists():
        data=capture(p.serial,p.kind)
        with p.out.open('x') as f: json.dump(data,f,indent=2)
    else:
        parser.error('Use --serial with --out for a fresh file, or --report to summarize')
    rows=data['displayGapsNs']
    if len(rows)!=3 or any(not 5e9<=sum(r)<=6e9 for r in rows):
        raise ValueError('Expected three complete six-second intervals')
    print('Intervals, display FPS, P95 ms')
    for row in rows: print(*summary(row))
    print('All',*summary([value for row in rows for value in row]))
