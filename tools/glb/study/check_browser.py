"""Check the public sampler in Chromium. Takes a page URL or an offline file."""
import json
import sys
from pathlib import Path
from playwright.sync_api import sync_playwright, expect

raw = sys.argv[1]
url = raw if raw.startswith(('https://', 'http://', 'file://')) else Path(raw).resolve().as_uri()
offline = url.startswith('file://')
fixtures = json.loads(Path(__file__).with_name('fixtures.json').read_text())

def tick():
    page.evaluate('new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))')

def ready(name):
    expect(page.locator('#title')).to_contain_text(name, timeout=15000)
    expect(page.locator('#overlay')).to_be_hidden(timeout=65000)
    tick()

def pixels():
    return page.locator('canvas').evaluate_all('''canvases=>canvases.map(el=>{
      const b=el.getContext('2d').getImageData(0,0,el.width,el.height).data
      let n=0,h=0
      for(let i=3;i<b.length;i+=4)if(b[i]){
        n++
        h=(Math.imul(31,h)+i+b[i-1]+b[i-2]+b[i-3])|0
      }
      return [n,h]
    })''')

with sync_playwright() as p:
    browser = p.chromium.launch(channel='chrome', headless=True)
    try:
        page = browser.new_page(viewport={'width':1250,'height':920},offline=offline,reduced_motion='reduce')
        errors = []
        requests = []
        page.on('pageerror', lambda e:errors.append(e.message[:160]))
        page.on('request', lambda r:requests.append(r.url) if r.url.startswith(('https:', 'http:')) else None)
        page.goto(url, wait_until='load', timeout=60000)
        ready('RobotExpressive')
        assert page.locator('.sample').count() == len(fixtures)
        assert page.locator('#rows tr').count() == len(fixtures)
        for row in fixtures:
            name = row['id']
            page.locator('[data-id="'+name+'"]').click()
            ready(name)
            a = pixels()
            assert len(a)==2 and all(n>100 for n,_ in a),(name,a)
            page.locator('#grain').press('ArrowRight')
            tick()
            b = pixels()
            assert all(x!=y for x,y in zip(a,b)),(name,a,b)
            page.locator('#reset').click()
            tick()
            assert pixels()==a
            if page.locator('#clip').is_visible():
                page.locator('#clip').select_option('-1')
                tick()
                assert all(n>100 for n,_ in pixels())
                page.locator('#clip').select_option('0')
                page.locator('#seek').evaluate('(s)=>{s.value=.5;s.dispatchEvent(new Event("input"))}')
                tick()
                assert page.locator('#clock').inner_text()[:4]!='0.00'
                page.locator('#play').click()
                expect(page.locator('#play')).to_have_attribute('aria-pressed', 'true')
                page.locator('#play').click()
            if page.locator('#surface').is_visible():
                base = pixels()
                page.locator('#surface').uncheck()
                tick()
                after = pixels()
                assert base[0]==after[0] and after[1][0]>100
                page.locator('#surface').check()
            print(name, page.locator('#iou').inner_text(), page.locator('#same').inner_text(), flush=True)
        for stage in ('holdout', 'unseen'):
            page.locator('#filter').select_option(stage)
            assert page.locator('.sample:visible').count()==sum(x['phase']==stage for x in fixtures)
        page.locator('#filter').select_option('')
        # Real switches should abort stale loads. No simultaneous players remain.
        page.evaluate("""()=>{for(const id of ['Knight','Mage','Fox'])document.querySelector('[data-id="'+id+'"]').click()}""")
        ready('Fox')
        page.locator('#orbit').click()
        tick()
        page.locator('#orbit').click()
        page.locator('#plus').click()
        tick()
        for w in (320,390,768,968,1200):
            page.set_viewport_size({'width':w,'height':820})
            tick()
            assert page.evaluate('document.documentElement.scrollWidth <= innerWidth'), w
            assert all(n>100 for n,_ in pixels())
        assert not errors, errors
        if offline:
            assert not requests,requests
        print('PASS',len(fixtures),'views, 5 viewport widths, HTTP requests',len(requests))
    finally:
        browser.close()
