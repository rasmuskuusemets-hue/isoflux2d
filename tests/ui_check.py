# Brauseritest ehitatud failile dist/index.html (Playwright)
import asyncio, os, sys
from playwright.async_api import async_playwright
import sys, os; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from pro_license import goto_pro
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
THERM = '<Materials><Material><Name>Termokatkestus X</Name><Conductivity>0.3</Conductivity><Color>0x404040</Color></Material><Material><Name>Puitkiud Y</Name><Conductivity>0.042</Conductivity></Material></Materials>'
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(); errs = []
        pg = await b.new_page(viewport={'width': 1300, 'height': 850}, accept_downloads=True)
        pg.on('pageerror', lambda e: errs.append(str(e)))
        await goto_pro(pg, 'file://' + ROOT + '/dist/index.html'); await pg.evaluate("document.getElementById('stEx').click()"); await pg.wait_for_timeout(600)
        print('fonts', await pg.evaluate("document.fonts.check('16px Inter') && document.fonts.check('700 20px \"Space Grotesk\"')"))
        await pg.click('#openLib'); await pg.wait_for_timeout(200)
        print('lib items', await pg.locator('#libList .it').count(), '|', (await pg.inner_text('#libInfo'))[:70])
        await pg.fill('#libQ', 'xps'); await pg.click('#libList .it [data-add]')
        print('project mats', await pg.evaluate("__app.M.materials.map(m=>m.name).slice(-1)[0]"))
        open('/tmp/therm.xml', 'w').write(THERM)
        await pg.fill('#libQ', '')
        async with pg.expect_file_chooser() as fc: await pg.click('#libImp')
        await (await fc.value).set_files('/tmp/therm.xml'); await pg.wait_for_timeout(400)
        print('import msg:', await pg.inner_text('#libMsg'))
        await pg.screenshot(path='/tmp/lib.png')
        await pg.click('#libClose')
        # star save
        await pg.click('#matList .row [data-star] >> nth=1'); await pg.wait_for_timeout(200)
        # reload -> library persists
        await pg.reload(); await pg.wait_for_timeout(600)
        print('after reload user mats', await pg.evaluate("JSON.parse(localStorage.getItem('s2d.data.user-materials.json')).materials.map(m=>m.name+'/'+m.source).join(', ')"))
        # project save (download)
        async with pg.expect_download() as dl: await pg.keyboard.press('Control+s')
        d = await dl.value; print('download', d.suggested_filename)
        print('errors', errs); await b.close()
asyncio.run(main())
