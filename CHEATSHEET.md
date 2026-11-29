# Cheatsheet: kde v kódu upravit výběr služeb a pozic

Aplikace vybírá lékaře na dvou místech:

1. **Služby** (služba starší / mladší) – tlačítko *Doplnit prázdné služby* v záložce 2.
   Funkce `fillServices` v `src/core.js`.
2. **Ambulance** – tlačítko *Rozepsat ambulance* v záložce 3 a začátek každého návrhu denního
   provozu. Funkce `proposeClinics` / `fillDayClinics` v `src/core.js`.
3. **Denní provoz** (Konz, JIP, oddělení) – tlačítka *Navrhnout denní provoz*
   a *Jiná varianta* v záložce 3. Funkce `proposeDaily` v `src/core.js`.

Ve všech případech platí:

- **Pevná pravidla** (kompetence, nepřítomnost, den po službě…) nikdy neporuší.
  Ta se neřídí vahami, ale samostatnými funkcemi (viz níže).
- Mezi povolenými lékaři rozhoduje **skóre / cena**. Nižší číslo vyhraje.
  Váhy služeb se mění **přímo v aplikaci**: *Nastavení → Doplňování služeb – váhy*
  (v `src/core.js` jsou jen výchozí hodnoty `SERVICE_WEIGHTS`). Váhy denního provozu
  jsou na začátku `src/core.js`: `WEIGHTS`.

Po každé úpravě:

```
python build.py              ← sestaví Rozpis.html
gjs tests/test_core.js       ← ověří, že pravidla stále platí
```

Čísla řádků odpovídají stavu z 29. 11. 2026. Když se kód posune, hledejte podle názvu.

---

## 1. Služby – „Doplnit prázdné služby“

### Jak výběr probíhá

1. Pro každý prázdný den a typ služby se najdou lékaři, kteří ji **smějí** mít:
   [`serviceBlockers`](src/core.js#L959) (kompetence, nepřítomnost, služba den předem nebo
   den poté, druhá služba týž den) a strop *Max. služeb* z Nastavení.
2. Nejdřív se obsadí den, pro který je **nejméně kandidátů**
   ([core.js:1004](src/core.js#L1004)), aby na něj nakonec nikdo nezbyl.
3. Z kandidátů vyhraje ten s **nejnižším skóre** ([core.js:1008](src/core.js#L1008)):

   ```
   skóre = perService × (počet služeb lékaře v měsíci)
         + perWeekend × (počet jeho víkendových služeb)      ← jen když se obsazuje víkend/svátek
         + nearby                                             ← když má službu ob den
         + random × náhodné číslo 0–1
   ```

4. Náhoda: generátor [`mulberry32`](src/core.js#L152) se semínkem (seed).
   Semínko vybírá [app.js:902](src/app.js#L902) náhodně při každém kliknutí, proto každé
   kliknutí může dát jiný výsledek.

### Váhy – v aplikaci: *Nastavení → Doplňování služeb – váhy*

Hodnoty se ukládají do nastavení (`S.serviceWeights`), takže jdou do zálohy i na Google Disk.
Prázdné pole = výchozí hodnota, tlačítko *Výchozí hodnoty* vrátí všechny čtyři.
Výchozí hodnoty jsou v `SERVICE_WEIGHTS` ([core.js:99](src/core.js#L99)).

| Pole v aplikaci | Klíč | Výchozí | Co dělá |
|---|---|---|---|
| Rovnoměrnost služeb | `perService` | 10 | Rovnoměrnost: každá už přidělená služba přičte 10 |
| Rovnoměrnost víkendů a svátků | `perWeekend` | 6 | Rovnoměrnost víkendů a svátků |
| Penalizace služby ob den | `nearby` | 4 | Penalizace služby ob den |
| Náhoda | `random` | 3 | Velikost náhody |

### Co chci → co změnit

| Chci | Úprava |
|---|---|
| Více náhody | *Náhoda* zvýšit, např. na 15. Při 3 náhoda jen rozhoduje mezi lékaři se stejným počtem služeb. Nad 10 může přebít rozdíl jedné služby. |
| Žádnou náhodu, pokaždé stejný výsledek | *Náhoda* = 0 |
| Přísněji stejný počet služeb | *Rovnoměrnost služeb* zvýšit (nebo *Náhodu* snížit) |
| Víkendy rozdělit rovnoměrněji | *Rovnoměrnost víkendů a svátků* zvýšit |
| Služby ob den spíš nedávat | *Penalizace služby ob den* zvýšit, např. na 15–30 |
| Služby ob den **zakázat** | v kódu: do [`serviceBlockers`](src/core.js#L959) přidat podmínku pro den −2 / +2 (podle vzoru „má službu předchozí den“) |
| Strop služeb pro jednoho lékaře | Nastavení → *Max. služeb* u zaměstnance |
| Jiné výchozí váhy pro nové instalace | `SERVICE_WEIGHTS` v [core.js:99](src/core.js#L99) |

Příklad – víc náhody a služby ob den spíš vůbec: *Náhoda* 12, *Penalizace služby ob den* 30.

---

## 2. Ambulance – „Rozepsat ambulance“ a „Uzamknout ambulance“

Ambulance se rozepisují **jako první**, z pevného týdenního rozpisu v *Nastavení → Ambulance*:
[`fillDayClinics`](src/core.js#L687) (jeden den) a [`proposeClinics`](src/core.js#L725) (celý měsíc,
tlačítko *Rozepsat ambulance*). Stejnou funkci volá na začátku každého dne i *Navrhnout denní
provoz*, takže lékař s ambulancí v tom půldni už jinou pozici nedostane.

1. Obvyklý lékař ambulance, pokud může (přítomen, ne po službě, v tom půldni nemá jinou zamčenou buňku).
2. Jinak, je-li zaškrtnutý *zástup*: lékař s kompetencí a nejméně ambulancemi v měsíci
   (`clinicCount` ve `WEIGHTS`; lékař bez kompetencí JIP/Konz má malou přednost).
3. Jinak „neobsazeno“.

Zamčené a zavřené ambulance se nemění. *Uzamknout ambulance* (`lockClinics` v `src/app.js`)
zamkne všechny ambulance měsíce; dosud nerozepsané nejdřív doplní z Nastavení.

| Chci | Úprava |
|---|---|
| Aby ambulance neměly přednost před JIP/Konz | vrátit ambulance do přiřazení v `proposeDaily` (verze do 28. 11. 2026, git historie) |
| Jiný výběr zástupu | cena zástupu ve [`fillDayClinics`](src/core.js#L687) |

## 3. Denní provoz – „Navrhnout denní provoz“ a „Jiná varianta“

### Jak výběr probíhá

1. Nejdřív se obsadí ambulance (viz oddíl 2).
2. Každý pracovní den se pak řeší po půldnech (dopoledne, odpoledne) jako úloha přiřazení:
   zbylí lékaři × pozice (Konz, JIP), s minimální součtovou cenou
   ([maďarská metoda](src/core.js#L644)).
3. Cenu jednoho přiřazení počítá [`slotCost`](src/core.js#L815) z vah `WEIGHTS`.
   Zakázané přiřazení má cenu `BIG` (10⁹). Neobsazené povinné místo stojí `EMPTY_MANDATORY`
   (10⁶), takže povinná místa se obsadí vždy, když to jde.
4. Oddělení se neoptimalizuje: dostanou ho všichni zbývající lékaři s kompetencí
   *Oddělení*, kteří ten den nejsou na JIP ani nejsou JIP mladší měsíce
   ([core.js:890](src/core.js#L890)).

**Náhoda:** *Navrhnout denní provoz* je bez náhody (seed 0), stejná data dají vždy
stejný návrh. *Jiná varianta* zvýší seed (1, 2, 3…) a ke každé ceně přičte „šum“
0 až `variantNoise` ([core.js:842](src/core.js#L842)). Šum je pro daný seed pevný, takže
varianta 2 vyjde pokaždé stejně.

### Váhy – `WEIGHTS` ([core.js:73](src/core.js#L73))

Záporné číslo = přednost, kladné = penalizace.

| Váha | Výchozí | Co dělá |
|---|---|---|
| `base` | 10 | Základní cena každého přiřazení |
| `emptyOptional` | 200 | Cena neobsazeného nepovinného místa (JIP 1). Vysoká hodnota = obsadit, kdykoli je kdo volný. |
| `clinicCount` | 3 | Zástupy na ambulancích rovnoměrně (jen když je zástup povolen; viz oddíl 2) |
| `posUsual` | −25 | Přednostní lékař pozice (Ad na JIP 1, Ben na JIP 2) |
| `juniorUsual` | −80 | JIP mladší měsíce na JIP 3 |
| `juniorComp` | −8 | Když JIP mladší měsíce chybí: na JIP 3 přednostně jiný lékař s kompetencí JIP mladší |
| `prefMatch` | −30 | Sloupec *Preferuje* odpovídá pozici (JIP / Konz) |
| `prefOther` | 15 | Lékař preferuje jinou skupinu pozic |
| `jipContinuity` | −20 | Byl na JIP i předchozí pracovní den |
| `jipSameSlot` | −8 | … a na stejné pozici JIP |
| `jipCount` | 0.5 | Rovnoměrnost JIP u lékařů bez preference JIP |
| `konzSameSlot` | 2 | Stejná Konz jako včera (mírné střídání) |
| `konzCount` | 4 | Rovnoměrnost Konz v měsíci |
| `sameAllDay` | −40 | Stejné místo dopoledne i odpoledne |
| `splitDay` | 15 | Druhý půlden na jiné pozici |
| `clinicOtherHalf` | 15 | Lékař má ve druhém půldni ambulanci |
| `variantNoise` | 8 | Velikost náhody u *Jiná varianta* |

### Co chci → co změnit

| Chci | Úprava |
|---|---|
| Varianty víc odlišné | `variantNoise` zvýšit na 20–30. Nad ~40 začne náhoda přebíjet přednostní lékaře (−25) a celodenní obsazení (−40). |
| Náhodu už u prvního návrhu | v [app.js:972](src/app.js#L972) `propose(0)` → `propose(1 + Math.floor(Math.random() * 1000))` |
| Konz rozdělit rovnoměrněji | `konzCount` zvýšit |
| Méně dělených dnů (Luk/Hol) | `sameAllDay` víc záporné, `splitDay` vyšší |
| Ad / Ben na JIP 1 / 2 ještě silněji | `posUsual` víc záporné (−40) |
| JIP 1 obsazovat jen lékařem s preferencí JIP (chování do 28. 11.) | `emptyOptional: 0` |
| Konz 1 „ne dva dny po sobě“ počítat po pracovních dnech (i pátek → pondělí) | [`hasPosOn`](src/core.js#L621): místo `day − 1` / `day + 1` hledat předchozí / další pracovní den |
| Nové pevné pravidlo pro všechny pozice v půldni (vzor: „po službě“) | [`dailyBlockers`](src/core.js#L554) |
| Nové pevné pravidlo jen pro určitou pozici | [`slotBlockers`](src/core.js#L630) (vzor: Konz 1 v den služby, Konz 1 dva dny po sobě) |
| Kdo smí na jakou pozici (kompetence) | [`canDo`](src/core.js#L581), ale většinou stačí Nastavení |

### Bez zásahu do kódu (Nastavení)

- *Preferuje* u zaměstnance (JIP / Konz / Oddělení) → `prefMatch` / `prefOther`.
- *Přednostně* u pozice (konkrétní lékař nebo „★ JIP mladší měsíce“) → `posUsual` / `juniorUsual`.
- *Obvykle* u ambulance → ambulanci dostane vždy, když může (oddíl 2). Zaškrtnutý zástup → ambulanci dostane i jiný lékař s kompetencí.
- *Ne v den služby* a *Ne 2 dny po sobě* u pozice → pevná pravidla.
- *Doplňování služeb – váhy* → váhy pro *Doplnit prázdné služby* (oddíl 1).
- *Povinná* u pozice: povinná se obsadí vždy, nepovinná, kdykoli je kdo volný.
- *Pracovní dny* a *Max. služeb* u zaměstnance.

## Online verze a Google Disk

| Co | Kde |
|---|---|
| Client ID Googlu, adresa online verze, název souboru na Disku | [src/config.js](src/config.js) |
| Jak často se hledají změny z jiných zařízení (60 s) a obnovení přihlášení (5 min před koncem) | `poll` a posluchač `click` v sekci „Google Disk“ v [src/app.js](src/app.js) |
| Za jak dlouho po změně se ukládá na Disk (1,5 s) | `touched` v [src/sync.js](src/sync.js) |
| Pravidla slučování (převzít / nahrát / konflikt) | `merge` v [src/sync.js](src/sync.js), testy v `tests/test_sync.js` |
