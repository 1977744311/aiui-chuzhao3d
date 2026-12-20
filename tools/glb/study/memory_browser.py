"""Alternate a textured rig and a small solid GLB in the real offline converter."""
from pathlib import Path
import json
import sys
from playwright.sync_api import expect, sync_playwright

source, destination = map(Path, sys.argv[1:3])
rounds = int(sys.argv[3]) if len(sys.argv) > 3 else 48
page_path = Path(__file__).resolve().parents[3]/'docs'/'convert.html'
assert not destination.exists() and rounds >= 4
rows = []
with sync_playwright() as pw:
    browser = pw.chromium.launch(channel='chrome',headless=True)
    try:
        page = browser.new_page(viewport={'width':1080,'height':820},offline=True)
        cdp = page.context.new_cdp_session(page)
        errors,requests = [],[]
        page.on('pageerror',lambda e:errors.append(str(e)))
        page.on('request',lambda r:requests.append(r.url) if r.url.startswith(('http:', 'https:')) else None)
        page.goto(page_path.as_uri(),wait_until='load')
        save = page.locator('#save')
        expect(save).to_be_enabled(timeout=40000)
        for i in range(rounds):
            if i%2:
                page.locator('#demo').click()
            else:
                page.locator('#file').set_input_files(source.resolve())
            expect(save).to_be_enabled(timeout=120000)
            expect(page.locator('#review')).to_be_visible()
            if page.locator('#play').is_visible():
                page.locator('#play').click()
            page.locator('#view').press('ArrowRight')
            page.evaluate('new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)))')
            cdp.send('HeapProfiler.collectGarbage')
            dom=cdp.send('Memory.getDOMCounters')
            heap=cdp.send('Runtime.getHeapUsage')
            data=dict(round=i+1,model='demo' if i%2 else 'input',workers=len(page.workers),
                      parts=page.locator('#parts').inner_text(),**dom,**heap)
            assert data['workers']==0 and data['documents']==1 and not errors and not requests
            rows.append(data)
            print(i+1,data['parts'],data['usedSize'],data['backingStorageSize'],data['jsEventListeners'],flush=True)
        with destination.open('x') as out:
            json.dump(dict(chrome=browser.version,rounds=rows),out,indent=2)
            out.write('\n')
    finally:
        browser.close()
