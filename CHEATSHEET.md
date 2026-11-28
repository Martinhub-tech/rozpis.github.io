# Cheatsheet: kde v kódu upravit výběr služeb a pozic

Aplikace vybírá lékaře na dvou místech:

1. **Služby** (služba starší / mladší) – tlačítko *Doplnit prázdné služby* v záložce 2.
   Funkce `fillServices` v `src/core.js`.
2. **Denní provoz** (Konz, JIP, ambulance, oddělení) – tlačítka *Navrhnout denní provoz*
   a *Jiná varianta* v záložce 3. Funkce `proposeDaily` v `src/core.js`.

V obou případech platí:

- **Pevná pravidla** (kompetence, nepřítomnost, den po službě…) nikdy neporuší.
  Ta se neřídí vahami, ale samostatnými funkcemi (viz níže).
- Mezi povolenými lékaři rozhoduje **skóre / cena**. Nižší číslo vyhraje.
  Váhy jsou na jednom místě na začátku `src/core.js`: `WEIGHTS` a `SERVICE_WEIGHTS`.

Po každé úpravě:

```
python build.py              ← sestaví Rozpis.html
gjs tests/test_core.js       ← ověří, že pravidla stále platí
```

Čísla řádků odpovídají stavu z 28. 11. 2026. Když se kód posune, hledejte podle názvu.

---

## 1. Služby – „Doplnit prázdné služby“

### Jak výběr probíhá

1. Pro každý prázdný den a typ služby se najdou lékaři, kteří ji **smějí** mít:
   [`serviceBlockers`](src/core.js#L841) (kompetence, nepřítomnost, služba den předem nebo
   den poté, druhá služba týž den) a strop *Max. služeb* z Nastavení.
2. Nejdřív se obsadí den, pro který je **nejméně kandidátů**
   ([core.js:885](src/core.js#L885)), aby na něj nakonec nikdo nezbyl.
3. Z kandidátů vyhraje ten s **nejnižším skóre** ([core.js:890](src/core.js#L890)):

   ```
   skóre = perService × (počet služeb lékaře v měsíci)
         + perWeekend × (počet jeho víkendových služeb)      ← jen když se obsazuje víkend/svátek
         + nearby                                             ← když má službu ob den
         + random × náhodné číslo 0–1
   ```

4. Náhoda: generátor [`mulberry32`](src/core.js#L131) se semínkem (seed).
   Semínko vybírá [app.js:631](src/app.js#L631) náhodně při každém kliknutí, proto každé
   kliknutí může dát jiný výsledek.

### Váhy – `SERVICE_WEIGHTS` ([core.js:96](src/core.js#L96))

| Váha | Výchozí | Co dělá |
|---|---|---|
| `perService` | 10 | Rovnoměrnost: každá už přidělená služba přičte 10 |
| `perWeekend` | 6 | Rovnoměrnost víkendů a svátků |
| `nearby` | 4 | Penalizace služby ob den |
| `random` | 3 | Velikost náhody |

### Co chci → co změnit

| Chci | Úprava |
|---|---|
| Více náhody | `random` zvýšit, např. na 15. Při 3 náhoda jen rozhoduje mezi lékaři se stejným počtem služeb. Nad 10 může přebít rozdíl jedné služby. |
| Žádnou náhodu, pokaždé stejný výsledek | `random: 0`, nebo pevné semínko v [app.js:631](src/app.js#L631): `{ seed: 1 }` |
| Přísněji stejný počet služeb | `perService` zvýšit (nebo `random` snížit) |
| Víkendy rozdělit rovnoměrněji | `perWeekend` zvýšit |
| Služby ob den spíš nedávat | `nearby` zvýšit, např. na 15 |
| Služby ob den **zakázat** | do [`serviceBlockers`](src/core.js#L841) přidat podmínku pro den −2 / +2 (podle vzoru „má službu předchozí den“) |
| Strop služeb pro jednoho lékaře | bez kódu: Nastavení → *Max. služeb* |

Příklad – víc náhody a žádné služby ob den:

```js
const SERVICE_WEIGHTS = {
  perService: 10,
  perWeekend: 6,
  nearby: 30,   // bylo 4
  random: 12,   // bylo 3
};
```

---

## 2. Denní provoz – „Navrhnout denní provoz“ a „Jiná varianta“

### Jak výběr probíhá

1. Každý pracovní den se řeší po půldnech (dopoledne, odpoledne) jako úloha přiřazení:
   lékaři × místa, s minimální součtovou cenou
   ([maďarská metoda](src/core.js#L595)).
2. Cenu jednoho přiřazení počítá [`slotCost`](src/core.js#L691) z vah `WEIGHTS`.
   Zakázané přiřazení má cenu `BIG` (10⁹). Neobsazené povinné místo stojí `EMPTY_MANDATORY`
   (10⁶), takže povinná místa se obsadí vždy, když to jde.
3. Oddělení se neoptimalizuje: dostanou ho všichni zbývající lékaři s kompetencí
   *Oddělení*, kteří ten den nejsou na JIP ani nejsou JIP mladší měsíce
   ([core.js:781](src/core.js#L781)).

**Náhoda:** *Navrhnout denní provoz* je bez náhody (seed 0), stejná data dají vždy
stejný návrh. *Jiná varianta* zvýší seed (1, 2, 3…) a ke každé ceně přičte „šum“
0 až `variantNoise` ([core.js:725](src/core.js#L725)). Šum je pro daný seed pevný, takže
varianta 2 vyjde pokaždé stejně.

### Váhy – `WEIGHTS` ([core.js:71](src/core.js#L71))

Záporné číslo = přednost, kladné = penalizace.

| Váha | Výchozí | Co dělá |
|---|---|---|
| `base` | 10 | Základní cena každého přiřazení |
| `emptyOptional` | 200 | Cena neobsazeného nepovinného místa (JIP 1). Vysoká hodnota = obsadit, kdykoli je kdo volný. |
| `clinicUsual` | −50 | Obvyklý lékař ambulance |
| `clinicCount` | 3 | Zástupy na ambulancích rovnoměrně (jen když je zástup povolen) |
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
| Náhodu už u prvního návrhu | v [app.js:691](src/app.js#L691) `propose(0)` → `propose(1 + Math.floor(Math.random() * 1000))` |
| Konz rozdělit rovnoměrněji | `konzCount` zvýšit |
| Méně dělených dnů (Luk/Hol) | `sameAllDay` víc záporné, `splitDay` vyšší |
| Ad / Ben na JIP 1 / 2 ještě silněji | `posUsual` víc záporné (−40) |
| JIP 1 obsazovat jen lékařem s preferencí JIP (chování do 28. 11.) | `emptyOptional: 0` |
| Nové pevné pravidlo pro všechny pozice v půldni (vzor: „po službě“) | [`dailyBlockers`](src/core.js#L522) |
| Nové pevné pravidlo jen pro určitou pozici | [`slotBlockers`](src/core.js#L586) (vzor: Konz 1 v den služby) |
| Kdo smí na jakou pozici (kompetence) | [`canDo`](src/core.js#L549), ale většinou stačí Nastavení |

### Bez zásahu do kódu (Nastavení)

- *Preferuje* u zaměstnance (JIP / Konz / Oddělení) → `prefMatch` / `prefOther`.
- *Přednostně* u pozice (konkrétní lékař nebo „★ JIP mladší měsíce“) → `posUsual` / `juniorUsual`.
- *Obvykle* u ambulance → `clinicUsual`. Zaškrtnutý zástup → ambulanci dostane i jiný lékař s kompetencí.
- *Ne v den služby* u pozice → pevné pravidlo.
- *Povinná* u pozice: povinná se obsadí vždy, nepovinná, kdykoli je kdo volný.
- *Pracovní dny* a *Max. služeb* u zaměstnance.

## Online verze a Google Disk

| Co | Kde |
|---|---|
| Client ID Googlu, adresa online verze, název souboru na Disku | [src/config.js](src/config.js) |
| Jak často se hledají změny z jiných zařízení (60 s) a obnovení přihlášení (5 min před koncem) | `poll` a posluchač `click` v sekci „Google Disk“ v [src/app.js](src/app.js) |
| Za jak dlouho po změně se ukládá na Disk (1,5 s) | `touched` v [src/sync.js](src/sync.js) |
| Pravidla slučování (převzít / nahrát / konflikt) | `merge` v [src/sync.js](src/sync.js), testy v `tests/test_sync.js` |
