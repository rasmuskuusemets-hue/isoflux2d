# Nurkpunktide muutmine ja aurutõkke joon (Playwright)
import asyncio, os
from playwright.async_api import async_playwright
import sys, os; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from pro_license import goto_pro
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(); errs = []
        pg = await b.new_page(viewport={'width': 1300, 'height': 850})
        pg.on('pageerror', lambda e: errs.append(str(e)))
        await goto_pro(pg, 'file://' + ROOT + '/dist/index.html'); await pg.evaluate("document.getElementById('stEx').click()"); await pg.wait_for_timeout(700)
        box = await pg.locator('#cv').bounding_box()
        S = lambda x, y: pg.evaluate(f"__app.toS({x},{y})")
        M = lambda js: pg.evaluate(js)
        print('shapes', await M("__app.M.shapes.map(s=>s.type+':'+JSON.stringify(s.pts)).join(' | ')"))
        # vali esimene kujund
        await pg.keyboard.press('v')
        s0 = await M("__app.M.shapes[6].pts")
        cx = sum(p[0] for p in s0) / len(s0); cy = sum(p[1] for p in s0) / len(s0)
        q = await S(cx, cy); await pg.mouse.click(box['x'] + q[0], box['y'] + q[1]); await pg.wait_for_timeout(100)
        # lohista nurkpunkt
        v = s0[2]; a = await S(v[0], v[1]); b2 = await S(v[0] - 100, v[1] + 50)
        await pg.mouse.move(box['x'] + a[0], box['y'] + a[1]); await pg.mouse.down(); await pg.mouse.move(box['x'] + b2[0], box['y'] + b2[1], steps=6); await pg.mouse.up()
        print('after vertex drag', await M("__app.M.shapes[6].type+' '+JSON.stringify(__app.M.shapes[6].pts)"))
        print('neighbour moved too', await M("__app.M.shapes.slice(0,6).filter(s=>s.pts.some(p=>p[0]===%s&&p[1]===%s)).length" % (v[0] + 30, v[1] + 20)))
        # lisa punkt serva keskelt
        p0, p1 = s0[0], s0[1]; m = await S((p0[0] + p1[0]) / 2, (p0[1] + p1[1]) / 2)
        await pg.mouse.move(box['x'] + m[0], box['y'] + m[1]); await pg.mouse.down(); await pg.mouse.move(box['x'] + m[0], box['y'] + m[1] - 40, steps=4); await pg.mouse.up()
        print('after insert', await M("__app.M.shapes[6].pts.length"))
        await pg.keyboard.press('Delete'); print('after delete vertex', await M("__app.M.shapes[6].pts.length"), 'shapes', await M("__app.M.shapes.length"))
        await pg.keyboard.press('Control+z'); await pg.keyboard.press('Control+z'); await pg.keyboard.press('Control+z')
        print('after undo x3', await M("JSON.stringify(__app.M.shapes[6].pts)"))
        # aurutõke: kahe kihi vahele läbi kogu detaili
        await pg.keyboard.press('Escape'); await pg.keyboard.press('Escape')
        bb = await M("(()=>{let a=[1e9,1e9,-1e9,-1e9];for(const s of __app.M.shapes)for(const p of s.pts){a[0]=Math.min(a[0],p[0]);a[1]=Math.min(a[1],p[1]);a[2]=Math.max(a[2],p[0]);a[3]=Math.max(a[3],p[1]);}return a})()")
        xs = await M("[...new Set(__app.M.shapes.flatMap(s=>s.pts.map(p=>p[0])))].sort((a,b)=>a-b)")
        print('bbox', bb, 'xs', xs)
        xm = 200
        await pg.keyboard.press('a')
        for y in (bb[1], bb[3]):
            q = await S(xm, y); await pg.mouse.click(box['x'] + q[0], box['y'] + q[1])
        await pg.keyboard.press('Enter'); await pg.wait_for_timeout(200)
        print('vbs', await M("JSON.stringify(__app.M.vbs)"))
        await pg.fill('#selBox [data-g=vsd]', '50'); await pg.press('#selBox [data-g=vsd]', 'Tab'); await pg.wait_for_timeout(100)
        await M("__app.calc()"); await pg.wait_for_timeout(8000)
        r = await M("(()=>{const r=__app.result;return {Q:r.Qin,moist:!!r.moist,maxPhi:r.moist&&r.moist.maxPhi,miss:r.moistMissing||null,nodes:r.fem&&r.fem.nN}})()")
        print('with vb', r)
        await M("__app.M.vbs[0].sd=0.0001; __app.calc()"); await pg.wait_for_timeout(8000)
        print('vb sd~0', await M("(()=>{const r=__app.result;return {Q:r.Qin,maxPhi:r.moist&&r.moist.maxPhi}})()"))
        await pg.screenshot(path='/tmp/vb.png')
        print('errors', errs); await b.close()
asyncio.run(main())
