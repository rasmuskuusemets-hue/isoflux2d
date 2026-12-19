# Huvipunktid, aurutõke ja aruanded (Playwright)
import asyncio, base64, os
from playwright.async_api import async_playwright
import sys, os; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from pro_license import goto_pro
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(); errs = []
        pg = await b.new_page(viewport={'width': 1400, 'height': 860}); pg.on('pageerror', lambda e: errs.append(str(e)))
        await goto_pro(pg, 'file://' + ROOT + '/dist/index.html'); await pg.evaluate("document.getElementById('stEx').click()"); await pg.wait_for_timeout(700)
        box = await pg.locator('#cv').bounding_box()
        S = lambda x, y: pg.evaluate(f"__app.toS({x},{y})")
        await pg.keyboard.press('t')
        for (x, y) in [(100, 0), (280, 0), (355, 60), (-500, 0)]:
            q = await S(x, y); await pg.mouse.click(box['x'] + q[0], box['y'] + q[1])
        print('probes', await pg.evaluate("JSON.stringify(__app.M.probes.map(p=>[p.name,p.p]))"))
        # aurutõke
        await pg.keyboard.press('a')
        for y in (110, 1000):
            q = await S(350, y); await pg.mouse.click(box['x'] + q[0], box['y'] + q[1])
        await pg.keyboard.press('Enter'); await pg.wait_for_timeout(100)
        await pg.fill('#selBox [data-g=vsd]', '90'); await pg.press('#selBox [data-g=vsd]', 'Tab')
        await pg.click('#bCalc')
        for i in range(60):
            await pg.wait_for_timeout(1000)
            if await pg.evaluate('!!__app.result'): break
        print('res table', (await pg.inner_text('#resBox')).split('Huvipunktid')[1][:300])
        # lohista punkt P1 – tulemus peab alles jääma
        await pg.keyboard.press('v')
        a = await S(100, 0); b2 = await S(150, 0)
        await pg.mouse.move(box['x'] + a[0], box['y'] + a[1]); await pg.mouse.down(); await pg.mouse.move(box['x'] + b2[0], box['y'] + b2[1], steps=5); await pg.mouse.up()
        print('after move: result kept', await pg.evaluate('!!__app.result'), await pg.inner_text('#selBox'))
        await pg.screenshot(path='/tmp/probe.png')
        # aurutõke vormi
        await pg.evaluate("__app.M.form.vb='mem:'+__app.M.vbs[0].id")
        for fmt, fn in (('full', '/tmp/rep_full.pdf'), ('est', '/tmp/rep_est.pdf')):
            await pg.click('#bRep'); await pg.select_option('#rpFmt', fmt); await pg.click('#rpGo')
            for i in range(60):
                await pg.wait_for_timeout(500); t = await pg.inner_text('#rpMsg')
                if t.startswith('Valmis') or 'ebaõnnestus' in t: break
            print(fmt, t)
            data = await pg.evaluate("(()=>{const u=new Uint8Array(window.__lastPdf);let s='';for(let i=0;i<u.length;i+=8192)s+=String.fromCharCode.apply(null,u.subarray(i,i+8192));return btoa(s);})()")
            open(fn, 'wb').write(base64.b64decode(data))
            await pg.keyboard.press('Escape')
        print('errors', errs); await b.close()
asyncio.run(main())
