"""Run with Chrome and Python Playwright against npm start or a Pages URL."""
from pathlib import Path
import re
import sys
from tempfile import TemporaryDirectory
from urllib.parse import urljoin
from playwright.sync_api import expect, sync_playwright

root = Path(__file__).resolve().parents[1]
base = (sys.argv[1] if len(sys.argv) > 1 else 'http://127.0.0.1:4173').rstrip('/') + '/'
errors = []


def visit(page, path):
    page.goto(urljoin(base, path), wait_until='load', timeout=60000)
    settle(page)


def settle(page):
    page.evaluate('new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done)))')


def language(page, lang):
    expect(page.locator('html')).to_have_attribute('lang', lang)
    expect(page.locator('#language')).to_have_text('中文' if lang == 'en' else 'English')
    if lang == 'en':
        body = page.locator('body').inner_text().replace('中文', '')
        assert not re.search(r'[一-鿿]', body), [s for s in body.splitlines() if re.search(r'[一-鿿]', s)]
    assert page.evaluate('document.documentElement.scrollWidth <= innerWidth'), page.url


def toggle(page):
    old = page.locator('html').get_attribute('lang')
    page.locator('#language').click()
    settle(page)
    language(page, 'zh-CN' if old == 'en' else 'en')


def seek(page):
    page.locator('#seek').evaluate("s=>{s.value=.43;s.dispatchEvent(new Event('input'))}")
    settle(page)


def stage(page):
    visit(page, '?model=planet&paused=1&yaw=48&quality=auto&visibility=contour#showcase')
    language(page, 'zh-CN')
    page.locator('#explode').click()
    toggle(page)
    expect(page.locator('#title')).to_have_text('Ring Station')
    expect(page.locator('#explode')).to_have_text('Assemble')
    expect(page.locator('#yaw')).to_have_value('48')
    expect(page.locator('#play')).to_have_text('Play')
    expect(page.locator('#visibility')).to_have_value('contour')
    expect(page.locator('#qualityState')).to_contain_text('Target 40 FPS')
    assert 'lang=en' in page.url and page.url.endswith('#showcase')
    for a in page.locator('a[data-site]').all():
        assert 'lang=en' in a.get_attribute('href')
    visit(page, 'index.html')
    language(page, 'en')
    visit(page, '?lang=zh-CN')
    language(page, 'zh-CN')


def charts(page):
    visit(page, 'performance.html?lang=en#transition')
    plot = page.locator('#plot')
    plot.press('Home')
    plot.press('ArrowRight')
    expect(plot).to_have_attribute('aria-valuenow', '2')
    toggle(page)
    expect(plot).to_have_attribute('aria-valuenow', '2')
    assert page.url.endswith('#transition')
    toggle(page)
    for tab in page.locator('nav button').all():
        tab.click()
        for button in page.locator('#switches button').all():
            button.click()
            language(page, 'en')
            assert not re.search(r'undefined|NaN|Infinity', page.locator('section').inner_text())
            assert page.locator('#plot rect,#plot circle').count() > 0


def gallery(page):
    visit(page, 'compare.html?lang=en#RobotExpressive')
    expect(page.locator('#overlay')).to_be_hidden(timeout=60000)
    page.locator('#grain').press('ArrowRight')
    seek(page)
    state = lambda: [page.url.split('#')[-1], page.input_value('#clip'), page.input_value('#seek'),
                     page.inner_text('#angle'), page.inner_text('#clock'), page.inner_text('#iou')]
    old = state()
    assert old[0] == 'RobotExpressive' and float(old[2]) > 0
    for _ in range(2):
        toggle(page)
        assert state() == old
    page.select_option('#filter', 'unseen')
    expect(page.locator('#overlay')).to_be_hidden(timeout=60000)
    toggle(page)
    expect(page.locator('#filter')).to_have_value('unseen')
    expect(page.locator('.sample:visible')).to_have_count(5)


def converter(page, directory):
    workers = []
    page.on('worker', lambda worker: workers.append(worker.url))
    visit(page, 'convert.html?lang=en')
    save = page.locator('#save')
    expect(save).to_be_enabled(timeout=60000)
    language(page, 'en')
    page.locator('#file').set_input_files(root/'tools/glb/samples/reef.glb')
    # Invoke immediately while the worker is busy, without waiting for layout.
    page.locator('#language').evaluate('b=>b.click()')
    expect(save).to_be_enabled(timeout=60000)
    language(page, 'zh-CN')
    assert len(workers) == 2
    for mode, lang in [('toon', 'en'), ('mesh', 'zh-CN')]:
        if mode == 'mesh':
            page.select_option('#route', 'mesh')
            expect(save).to_be_enabled(timeout=60000)
        page.locator('#view').press('ArrowLeft')
        seek(page)
        page.select_option('#format', 'viewer')
        state = lambda: [page.input_value('#clip'), page.input_value('#seek'), page.input_value('#format'),
                         page.inner_text('#angle'), page.inner_text('#filename'), len(workers)]
        old = state()
        assert 'reef.glb' in old[4] and float(old[1]) > 0
        toggle(page)
        assert state() == old
        with page.expect_download() as event:
            save.click()
        path = directory / (mode + '.html')
        event.value.save_as(path)
        viewer = page.context.new_page()
        viewer.on('pageerror', lambda e: errors.append(str(e)))
        viewer.goto(path.as_uri())
        language(viewer, lang)
        toggle(viewer)
        viewer.close()
    page.locator('#file').set_input_files({'name':'invalid.glb', 'mimeType':'model/gltf-binary', 'buffer':b'bad'})
    expect(page.locator('#state')).to_have_attribute('data-error','true',timeout=30000)
    toggle(page)
    expect(page.locator('#model-name')).to_have_text('Conversion failed')


def offline(browser):
    page = browser.new_page(locale='en-US', offline=True, reduced_motion='reduce')
    page.on('pageerror', lambda e: errors.append(str(e)))
    page.add_init_script("Object.defineProperty(window,'localStorage',{get(){throw Error('denied')}})")
    page.goto((root/'examples/playground.html').as_uri() + '?model=fox')
    language(page, 'en')
    toggle(page)
    expect(page.locator('#title')).to_have_text('松林小狐')
    assert page.locator('a.lab').first.get_attribute('href').startswith('https://')
    page.close()


with sync_playwright() as pw, TemporaryDirectory() as directory:
    browser = pw.chromium.launch(channel='chrome', headless=True)
    try:
        context = browser.new_context(locale='zh-CN', reduced_motion='reduce',
                                      viewport={'width':390,'height':875}, accept_downloads=True)
        page = context.new_page()
        page.on('pageerror', lambda e: errors.append(str(e)))
        for check in [stage, charts, gallery]:
            check(page)
            print('PASS', check.__name__, flush=True)
        converter(page, Path(directory))
        context.close()
        offline(browser)
        assert not errors, errors
        print('PASS converter, exported viewers and offline fallback')
    finally:
        browser.close()
