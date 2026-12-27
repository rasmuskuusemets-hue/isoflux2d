# IsoFlux2D

Tasuta ja avatud lähtekoodiga programm ehitusdetailide kahemõõtmeliseks soojus- ja niiskusarvutuseks. See on THERMi-laadne tööriist, mis töötab Windowsis, macOS-is ja Linuxis.

- Joonestamine: ristkülik, hulknurk, mõõtketid, haaramine, tagasivõtmine. Mitme kujundi valik, kopeerimine, kleepimine ja massiivkoopia (nt karkasspostid sammuga 600 mm). DXF-import ja tööriist „Täida“.
- Arvutus: temperatuuriväli, soojusvoog, L2D, ψ, U, fRsi (eraldi arvutus Rsi 0,25 väärtusega).
- Niiskus: veeauru difusioon 2D-s, kastepunkt, hallituse piir, kondensatsioonitsoonid.
- Projektid: üksik töö või mitme sõlmega projekt ühiste projekti andmetega (nimi, aadress, koostaja).
- PDF-aruanne: A4, detaili joonis valitud mõõtkavas (vaikimisi 1:10), kirjanurk igal lehel, tulemused, materjalide λ, μ, sd ja ρ. Puuduvaid andmeid ei tuletata – lahter jääb tühjaks.
- Materjalide raamatukogu: standardmaterjalid, oma materjalid, import THERMi XML-ist, CSV-st ja JSON-ist.
- Automaatsed uuendused nii programmile kui ka materjalide raamatukogule.

## Kaustade ülesehitus

```
src/
  app.html        kasutajaliides
  solver.js       2D soojusjuhtivuse lahendaja (lõplike mahtude meetod + kaasgradientmeetod)
  dxf.js          DXF-i lugemine ja suletud pindade leidmine
  matlib.js       materjalide raamatukogu ja import (XML, CSV, JSON)
  materials.json  standardraamatukogu (selle muutmine = raamatukogu uuendus kasutajatele)
  platform.js     failid, andmekaust ja uuendused töölauarakenduses
  report.js       PDF-aruanne (jsPDF), fonts/ – PDF-i Inter fondid (alamhulk)
build.mjs         ehitab ühe faili dist/index.html (töötab ka brauseris)
src-tauri/        töölauarakenduse kest (Tauri 2)
tests/            automaatsed testid
.github/workflows testid ja väljalasked GitHubis
```

## 1. Arvutisse paigaldamine arendamiseks

Vaja on:
- [Node.js 22](https://nodejs.org)
- [Rust](https://rustup.rs)
- Windowsis lisaks „Microsoft C++ Build Tools“ (Rusti paigaldaja pakub selle ise). WebView2 on Windows 10/11-s juba olemas.
- macOS-is Xcode Command Line Tools: `xcode-select --install`.

Seejärel:

```bash
npm install
npm test          # arvutus-, DXF- ja raamatukogu testid
npm run dev       # avab töölauarakenduse arendusrežiimis
npm run build     # ainult dist/index.html (veebiversioon)
```

## 2. GitHubi seadistamine (ühekordne)

1. Loo GitHubis hoidla, näiteks `isoflux2d`, ja lükka see kaust sinna üles.
2. Asenda failides `isoflux2d.config.json` ja `src-tauri/tauri.conf.json` sõna `KASUTAJA` oma GitHubi kasutajanimega.
3. Loo uuenduste allkirjastamise võtmepaar:
   ```bash
   npx tauri signer generate -w ~/.tauri/soojussild.key
   ```
   - Pane faili `~/.tauri/soojussild.key.pub` sisu `src-tauri/tauri.conf.json` faili väljale `plugins.updater.pubkey` (asendab teksti `ASENDA_AVALIKU_VOTMEGA`).
   - Ava GitHubis **Settings → Secrets and variables → Actions** ja lisa sinna:
     - `TAURI_SIGNING_PRIVATE_KEY`: faili `~/.tauri/soojussild.key` sisu;
     - `TAURI_SIGNING_PRIVATE_KEY_PASSWORD`: võtme parool (kui jätsid parooli tühjaks, jäta ka see tühjaks).
   - **Hoia privaatvõtit hoolikalt alles.** Kui see kaob, ei saa juba paigaldatud programmid enam uuendusi vastu võtta.
4. Ava **Settings → Actions → General → Workflow permissions** ja vali „Read and write permissions“.

## 3. Uue versiooni väljalaskmine

```bash
npm version patch      # 0.1.0 → 0.1.1 (parandused); "minor" uute funktsioonide puhul
git push --follow-tags
```

GitHub Actions ehitab paigaldusfailid (Windowsi .exe/.msi, macOS-i .dmg, Linuxi .deb/.AppImage) ja avaldab need lehel **Releases**.

Paigaldatud programm kontrollib käivitamisel, kas on uuem versioon. Kui on, kuvatakse teade „Uus versioon … on saadaval“. Pärast nupu „Paigalda ja taaskäivita“ vajutamist laaditakse uuendus alla, selle allkiri kontrollitakse ja programm taaskäivitub. Uuenduse saab otsida ka käsitsi: menüü **Fail… → Otsi uuendusi**.

## 4. Materjalide raamatukogu uuendamine (ilma uue versioonita)

1. Muuda faili `src/materials.json`: lisa või paranda materjale ja **suurenda välja `version` väärtust**, näiteks `2026.12.1` → `2027.1.1`.
2. Tee commit ja lükka see `main` harusse.

Programm kontrollib käivitamisel faili `materials.json` aadressilt, mis on kirjas failis `isoflux2d.config.json`. Kui versioon on uuem, pakub programm raamatukogu uuendust.
- Kasutaja enda ja imporditud materjalid säilivad.
- Projektidesse juba lisatud materjalid ei muutu, sest projekt hoiab materjalist oma koopiat. Nii jäävad varasemad arvutused korratavaks.

## 5. Kasutaja materjalid

Kasutaja materjalid ja imporditud materjalid hoitakse rakenduse andmekaustas (`user-materials.json`), seega säilivad need ka uuenduste järel.
- Windows: `%APPDATA%\ee.soojussild.app\`
- macOS: `~/Library/Application Support/ee.soojussild.app/`
- Linux: `~/.local/share/ee.soojussild.app/`

Importida saab järgmisi formaate:
- **THERM** `Materials.xml` (THERM 7 ja 8 formaat);
- selle programmi enda XML (nupp „Ekspordi minu materjalid“);
- **CSV**, mille päis on `Nimi;λ;μ;Kategooria;Tihedus;Värv` (eraldaja `;`, `,` või tabulaator; komakohad võivad olla komaga);
- **JSON**: massiiv või kuju `{ "materials": [...] }`.

Kile või membraani puhul võib μ asemel anda `sd` (m) ja `paksus` (mm), siis arvutatakse μ ise.

## 6. Hoiatused allkirjastamata programmi puhul

Paigaldusfailid ei ole Microsofti ega Apple'i sertifikaadiga allkirjastatud (sertifikaat maksab umbes 100–400 € aastas). Seetõttu:
- **Windows** kuvab teate „Windows kaitses teie arvutit“. Vali „Rohkem teavet“ → „Käivita siiski“.
- **macOS** keelab esimesel avamisel programmi käivitamise. Ava **Süsteemiseaded → Privaatsus ja turvalisus** ja vali „Ava siiski“.

Automaatuuendused on sellest sõltumata turvalised, sest iga uuendus on allkirjastatud sinu enda võtmega.

## Litsents

MIT. Kui lisad hiljem DWG-toe LibreDWG teegiga, muutub litsents GPL-iks.


## Autoriõigus ja vastutus

© 2026 KRO BILDCONSULT OÜ. Kõik õigused kaitstud; kasutamine lõppkasutaja litsentsilepingu alusel (vt LICENSE). Versioonid kuni 0.4.2 avaldati MIT litsentsiga. Programm antakse „nagu on“, ilma garantiita; tulemused on ligikaudsed ja nende kasutamise eest vastutab kasutaja. Täielik tekst: programmis menüü „Programmist“ (ⓘ).

## Litsentsid (KRO BILDCONSULT OÜ haldus)

Litsentsiserver: Supabase'i projekt „rasmus.kuusemets@gmail.com's Project“, tabelid `ifx_licenses` ja `ifx_activations`, funktsioon `ifx-license`.

Uute koodide loomine (Supabase → SQL Editor):

```sql
-- 10 sooduskoodi, kehtivad 90 päeva aktiveerimisest, 1 seade
select * from public.ifx_new_codes(10, 90, 'sooduskood');
-- tasuline aastalitsents kliendile
select * from public.ifx_new_codes(1, 365, 'aastalitsents', 'Klient OÜ');
-- tähtajatu litsents
select * from public.ifx_new_codes(1, null, 'tähtajatu', 'Klient OÜ');
-- koodi tühistamine / aktiveerimiste vaatamine
update public.ifx_licenses set revoked = true where code = 'IFX-....';
select * from public.ifx_activations order by activated_at desc;
-- seadme vahetus: kustuta vana aktiveerimine, siis saab sama koodi uues seadmes aktiveerida
delete from public.ifx_activations where code = 'IFX-....';
-- riigiprofiilid (vaikimisi '{EE}'): kood koos Soome profiiliga / lisariik olemasolevale koodile
select * from public.ifx_new_codes(1, 365, 'aastalitsents', 'Klient OÜ', 1, '{EE,FI}');
update public.ifx_licenses set countries = array_append(countries, 'FI') where code = 'IFX-....';
```

Lisamoodulid (veerg `features`, nt `'3d'` = IsoFlux3D, eraldi lisalitsents ka Pro kasutajale):

```sql
select * from public.ifx_new_codes(1, 365, 'Pro + 3D', 'Klient OÜ', 1, '{EE}', '{3d}');
update public.ifx_licenses set features = array_append(features, '3d') where code = 'IFX-....';
```

Lisariik või lisamoodul jõuab kliendi programmi, kui ta vajutab litsentsiaknas „Värskenda litsentsi“ (sama kood aktiveeritakse samas seadmes uuesti).

## Keeled ja riigiprofiilid

- Keelefailid: `src/i18n/<keel>.json` – võti on eestikeelne tekst, väärtus tõlge; `{}` tähistab muutuvat osa. Uus keel: lisa fail ja kirje `LANGS` massiivi failis `src/i18n.mjs`. Keel valitakse avaekraanil.
- Riigiprofiilid: `src/profiles.mjs` – vaikimisi piirtingimused, f<sub>Rsi</sub> nõue, R<sub>si</sub> kondensatsiooni kontrolliks ja aruandevormid. Uue riigi väärtused peab enne avaldamist üle kontrollima selle riigi ehitusfüüsika spetsialist.
- Iga projekt salvestab oma riigi (`country`); Pro funktsioonid nõuavad, et projekti riik oleks litsentsis.
