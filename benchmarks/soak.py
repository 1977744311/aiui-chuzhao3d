"""Sample the existing AIUI host at 18 explicit pauses or scene releases."""
import argparse
import json
from pathlib import Path
import re
import subprocess
import time

HOST='com.rokid.os.sprite.assistserver'

def sample(serial,palette=False):
    def shell(*command):
        return subprocess.check_output(['adb','-s',serial,'shell',*command],timeout=10,text=True).strip()
    def marker():
        rows=shell("logcat -d -s Ink:I | grep 'CZ3D_SOAK ' | tail -1")
        return rows.split('CZ3D_SOAK ')[-1].strip()
    def focus():
        return shell("dumpsys window | grep mCurrentFocus= | head -1")
    process=int(shell('pidof',HOST))
    win=focus()
    if HOST not in win or marker()!='READY':
        raise RuntimeError('Open the fresh memory test page first')
    def memory():
        if int(shell('pidof',HOST))!=process or focus()!=win:
            raise RuntimeError('Foreground host changed')
        data=shell('dumpsys','meminfo','-s',str(process))
        def read(pattern):
            number=re.search(pattern,data)
            return int(number[1].replace(',','')) if number else None
        pss=read(r'TOTAL PSS:\s*([\d,]+)')
        if not pss:
            pss=read(r'\bTOTAL\s+([\d,]+)')
        if not pss:
            raise ValueError('No total PSS')
        return {'pssKiB':pss,'rssKiB':read(r'TOTAL RSS:\s*([\d,]+)'),
                'nativePssKiB':read(r'Native Heap:\s*([\d,]+)')}
    start=memory()
    rows=[]
    for i in range(18):
        expected='RELEASED %d %s 36'%(i,['painter','contour','depth'][i%3])
        if focus()!=win or marker()!=('READY' if not i else previous):
            raise RuntimeError('The test page is no longer ready')
        shell('input','keyevent','66')
        limit=time.monotonic()+18
        while time.monotonic()<limit:
            time.sleep(.5)
            if marker()==expected:
                break
        else:
            raise TimeoutError(expected)
        previous=expected
        time.sleep(.65)
        row={'cycle':i//3+1,'mode':expected.split()[2],'frames':36,**memory()}
        if palette:
            summary=shell("logcat -d -s Ink:I | grep 'CZ3D_ATLAS ' | tail -1")
            stage,stats=json.loads(summary.split('CZ3D_ATLAS ')[-1])
            counts={'built','evicted','entries','hits','eligible'}
            if (type(stage) is not int or stage!=i or not isinstance(stats,dict)
                    or set(stats)!=counts|{'pending'} or type(stats['pending']) is not bool
                    or any(type(stats[k]) is not int or stats[k]<0 for k in counts)
                    or stats['entries']>23 or stats['hits']>stats['eligible']
                    or stats['built']>stats['evicted']+stats['entries']):
                raise ValueError('Invalid palette snapshot')
            row['cache']=stats
        print(row,flush=True)
        if (row['pssKiB']>start['pssKiB']+64*1024 or
                row['nativePssKiB'] and start['nativePssKiB'] and row['nativePssKiB']>start['nativePssKiB']+64*1024):
            raise MemoryError('AIUI host grew by more than 64 MiB')
        rows.append(row)
    time.sleep(4)
    return {'start':start,'rows':rows,'settled':memory()}

if __name__=='__main__':
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument('--serial',required=True)
    p.add_argument('--out',required=True,type=Path)
    p.add_argument('--palette',action='store_true',help='Require counters from the palette stress page')
    args=p.parse_args()
    if args.out.exists():p.error('Use a fresh file')
    result=sample(args.serial,args.palette)
    with args.out.open('x') as target:
        json.dump(result,target,indent=2)
        target.write('\n')
