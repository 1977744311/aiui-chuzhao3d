"""Use Chrome to convert each public GLB in the offline workbench."""
from pathlib import Path
from playwright.sync_api import sync_playwright, expect
import sys
import json
import hashlib

base = Path(__file__).resolve().parent
cache, out = (Path(arg).resolve() for arg in sys.argv[1:3])
fixtures = json.loads((base/'fixtures.json').read_text())
page_path = base.parents[2]/'docs'/'convert.html'
out.mkdir(exist_ok=False)
records = []
with sync_playwright() as pw:
    browser = pw.chromium.launch(channel='chrome',headless=True)
    try:
        page = browser.new_page(offline=True,viewport={'width':1140,'height':880},accept_downloads=True)
        errors,requests = [],[]
        page.on('pageerror',lambda e:errors.append(str(e)))
        page.on('request',lambda r:requests.append(r.url) if r.url.startswith(('http:', 'https:')) else None)
        page.goto(page_path.as_uri(),wait_until='load')
        save=page.locator('#save')
        expect(save).to_be_enabled(timeout=60000)
        page.locator('#route').select_option('toon')
        expect(save).to_be_enabled(timeout=90000)
        page.locator('[data-budget="1024"]').click()
        for info in fixtures:
            name = info['id']
            file = cache/(name+'.glb')
            assert hashlib.sha256(file.read_bytes()).hexdigest()==info['sha256']
            page.locator('#file').set_input_files(file)
            page.locator('#loader').wait_for(state='hidden',timeout=120000)
            assert save.is_enabled(), (name,page.locator('#state').inner_text())
            if page.locator('#play').is_visible():
                page.locator('#seek').evaluate('(s)=>{s.value=0.41;s.dispatchEvent(new Event("input"))}')
            page.locator('#view').press('ArrowLeft')
            page.evaluate('new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done)))')
            assert page.locator('#view').evaluate('''c=>{
              const a=c.getContext('2d').getImageData(0,0,c.width,c.height).data
              return a.some((v,i)=>i%4===3&&v>0)
            }''')
            for kind,ext in [('report','json'),('posed','glb')]:
                page.locator('#format').select_option(kind)
                with page.expect_download(timeout=120000) as event:
                    save.click()
                event.value.save_as(out/(name+'.'+ext))
            assert not page.workers and not errors and not requests
            r=json.loads((out/(name+'.json')).read_text())
            assert r['source']['sha256']==info['sha256'] and r['partLimit']==1024
            row=dict(id=name,repaired=r['source']['repairedSkinVertices'],parts=r['parts'],clips=len(r['toon']['clips']),iou=r['independent']['iou'],
                     bytes=(out/(name+'.glb')).stat().st_size)
            records.append(row)
            print(name,row['parts'],row['clips'],row['iou'],flush=True)
        with (out/'browser.json').open('x') as f:
            json.dump(dict(chrome=browser.version,httpRequests=len(requests),rows=records),f,indent=2)
            f.write('\n')
    finally:
        browser.close()
