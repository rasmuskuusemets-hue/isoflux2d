# Pro testlitsents (vajab testvõtmega ehitust: IFX_LIC_PUB=<pub> node build.mjs).
import json, os, subprocess
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
_lic = None
def lic():
    global _lic
    if _lic is None: _lic = json.loads(subprocess.check_output(['node', os.path.join(ROOT, 'tests', 'test_license.mjs')], cwd=ROOT))
    return _lic
async def goto_pro(pg, url):
    await pg.goto(url)
    await pg.evaluate("([l]) => { localStorage.setItem('isoflux2d.device','w:testdevice'); localStorage.setItem('s2d.data.license', l); }", [lic()['license']])
    await pg.reload(); await pg.wait_for_timeout(300)
