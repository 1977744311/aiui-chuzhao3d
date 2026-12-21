"""Capture one uninterrupted nine-minute orbit on an already opened test page.
Only relative timings and aggregate memory, temperature and frequency readings go to disk.
"""
from pathlib import Path
import argparse
import json
import re
import subprocess
import time
import threading
from queue import Queue,Empty
from frame_timeline import decode,window
from clock_samples import Sampler, display

HOST = 'com.rokid.os.sprite.assistserver'
KINDS = ('painter', 'contour', 'depth')
ORDER = 'ABCBCACAB'
EVENT = re.compile(r'^\s*(\d+)\.(\d+)\s+.*?\bCZ3D_HOLD (BEGIN|STEP|ABORT|DONE)(.*)$')
S=10**9

def sample(serial,out,observe=True,clocks=False):
    adb=['adb','-s',serial]
    def query(cmd):
        return subprocess.check_output(adb+['shell',cmd],timeout=8,text=True).strip()
    def focus():
        return query('dumpsys window | grep mCurrentFocus= | head -1')
    win=focus()
    host=int(query('pidof '+HOST))
    if HOST not in win:
        raise RuntimeError('Need the test page in the foreground')
    def telemetry():
        t=time.monotonic()
        if focus()!=win or int(query('pidof '+HOST))!=host:
            raise RuntimeError('Host or test page changed')
        values=query('dumpsys meminfo -s '+str(host)+'; grep MemAvailable /proc/meminfo; '
                     'dumpsys thermalservice|grep "Thermal Status"; '
                     'pol=/sys/devices/system/cpu/cpufreq/policy0; '
                     'cat "$pol/stats/time_in_state" 2>/dev/null; '
                     'if test -r "$pol/scaling_max_freq" && read -r f 2>/dev/null < "$pol/scaling_max_freq"; then echo "Limit: $f"; fi; '
                     'for z in /sys/class/thermal/thermal_zone*; do '
                     'if read -r name < "$z/type"; then case "$name" in cpu-0-[0-9]) '
                     'if read -r t < "$z/temp"; then echo "CPU: $t"; fi;; esac; fi; done 2>/dev/null; true')
        def num(label):
            m=re.search(re.escape(label)+r':\s*([0-9,]+)',values)
            return int(m[1].replace(',','')) if m else None
        info={k:num(v) for k,v in [('native','Native Heap'),('java','Java Heap'),('graphics','Graphics'),
             ('rss','TOTAL RSS'),('pss','TOTAL PSS'),('swapPss','TOTAL SWAP PSS'),
             ('available','MemAvailable'),('thermalStatus','Thermal Status')]}
        info['freqTicks']={k:int(v) for k,v in re.findall(r'^(\d{5,8})\s+(\d+)\s*$',values,re.M)}
        info['limitKHz']=num('Limit')
        info['cpuMilliC']=max((int(t) for t in re.findall(r'^CPU: (\d{4,6})$',values,re.M)),default=None)
        info['measureMs']=round(1000*(time.monotonic()-t))
        if (info['thermalStatus'] or 0)>=2:
            raise RuntimeError('Thermal status elevated')
        if info['available'] and info['available']<85000:
            raise RuntimeError('Low free memory')
        return info
    initial=telemetry()
    reader=subprocess.Popen(adb+['logcat','-v','monotonic','-T','1','-s','Ink:I'],stdout=subprocess.PIPE,text=True,errors='replace')
    q=Queue()
    def watch():
        for line in reader.stdout:
            m=EVENT.search(line)
            if not m:continue
            t=int(m[1])*S+int((m[2]+'0'*9)[:9])
            q.put((t,m[3],m[4].strip(),time.monotonic_ns()))
        q.put((0,'EOF','',time.monotonic_ns()))
    threading.Thread(target=watch,daemon=True).start()
    trace=sampler=None
    try:
        time.sleep(.6)
        while not q.empty():q.get_nowait()
        print('Ready. Start the stability test on the mounted page.',flush=True)
        at,tag,payload,_=q.get(timeout=90)
        if tag!='BEGIN':raise ValueError('Expected a new run')
        config=b'''buffers { size_kb: 28672 fill_policy: RING_BUFFER }
data_sources { config { name: "android.surfaceflinger.frametimeline" } }
duration_ms: 555000
'''
        trace=subprocess.Popen(adb+['shell','-T','perfetto','--txt','-c','-','-o','-'],stdin=subprocess.PIPE,stdout=subprocess.PIPE,stderr=subprocess.PIPE)
        traceResult=[]
        def recording():
            traceResult.extend(trace.communicate(input=config))
        thread=threading.Thread(target=recording,daemon=True)
        thread.start()
        if clocks:
            sampler=Sampler(adb)
        marks=[]
        receipts=[]
        screens=[]
        monitor=[]
        for i in range(10):
            if i and clocks:
                # The central 54 s are complete. Do not delay an abort if
                # the operator left the page during this minute.
                try:
                    event=q.get(timeout=max(0,receipts[-1]/S+57.45-time.monotonic()))
                    screens.append(None)
                except Empty:
                    if focus()!=win:
                        raise RuntimeError('Foreground page changed')
                    screens.append(display(query))
                    event=q.get(timeout=18)
            else:
                event=q.get(timeout=76)
            ts,tag,data,receipt=event
            if tag!=('STEP' if i<9 else 'DONE'):
                raise RuntimeError('Unexpected test event '+tag+' '+data[:60])
            item=json.loads(data)
            if item[0]!=i or abs(item[2]-i*60000)>450 or abs(item[3]-item[2])>450:
                raise RuntimeError('Invalid stage clock')
            if i<9 and item[4]!=KINDS['ABC'.index(ORDER[i])]:
                raise RuntimeError('Wrong visibility')
            if i and (not 59.4*S<=ts-marks[-1][0]<=60.6*S or item[1]<=marks[-1][1]):
                raise RuntimeError('Invalid step timing')
            marks.append((ts,item[1],item[2]))
            receipts.append(receipt)
            if observe:
                time.sleep(.36)
                info=telemetry()
                if info['native'] and initial['native'] and info['native']>initial['native']+64*1024:
                    raise MemoryError('Native heap PSS grew by more than 64 MiB')
                monitor.append(info)
                print('Step',i,'frames submitted',item[1],'native KiB',info['native'],'rss KiB',info['rss'],'sensor ms',info['measureMs'],flush=True)
            else:
                print('Step',i,'frames submitted',item[1],flush=True)
            if i<9 and not thread.is_alive():raise RuntimeError('FrameTimeline ended early')
        thread.join(48)
        if thread.is_alive() or not traceResult or trace.returncode!=0:
            raise RuntimeError('FrameTimeline did not finish cleanly')
        if focus()!=win or host!=int(query('pidof '+HOST)):
            raise RuntimeError('Foreground host changed after the last step')
        timeline=decode(traceResult.pop(0),host)
        rows=[]
        for i,letter in enumerate(ORDER):
            t,sub,clock=marks[i]
            last,submitted,nextclock=marks[i+1]
            rows.append(dict(stage=i,visibility=KINDS['ABC'.index(letter)],submitted= submitted-sub,
                            elapsedMs=nextclock-clock,
                            displayGapsNs=window(timeline,t+3*S,t+57*S),
                            cycles=[[len(g),sum(g),max(g)] for k in range(3,57,6) for g in [window(timeline,t+k*S,t+(k+6)*S)]]))
        report={'initial':initial,'monitor':monitor,'rows':rows,
                'continuousGapsNs':window(timeline,marks[0][0],marks[-1][0])}
        if sampler:
            report['clocks']=sampler.align(timeline,marks,receipts)
            report['screens']=screens
        with out.open('x') as f:json.dump(report,f,separators=(',',':'))
        print('Validated 9 minutes, 81 whole orbits in central windows.',flush=True)
    except Empty as exc:
        raise TimeoutError('No valid application marker in time') from exc
    finally:
        if sampler:
            sampler.close()
        for p in [reader,trace]:
            if p is not None and p.poll() is None:
                p.terminate()
                try: p.wait(timeout=4)
                except subprocess.TimeoutExpired:p.kill()

if __name__=='__main__':
    parser=argparse.ArgumentParser()
    parser.add_argument('--serial',required=True)
    parser.add_argument('--out',type=Path,required=True)
    group=parser.add_mutually_exclusive_group()
    group.add_argument('--no-sample',action='store_true',help='No memory, thermal or frequency reads between BEGIN and DONE')
    group.add_argument('--clocks',action='store_true',help='Also sample CPU counters every second and display timing near each minute end')
    args=parser.parse_args()
    if args.out.exists():parser.error('Use a fresh output file')
    sample(args.serial,args.out,not args.no_sample,args.clocks)
