# Změny (changelog)

Podstatné změny aplikace Rozpis, nejnovější nahoře.

## Verze 2.6 – 27. 12. 2026 – Konz 1 / Konz 2, střídání na Konz, váhy Konz, čistý tisk

- **Kompetence Konz rozdělena na Konz 1 a Konz 2** (*Nastavení → Zaměstnanci a kompetence*).
  Na Konz 1 jde jen lékař s kompetencí *Konz 1*, na Konz 2 jen s *Konz 2*; kontrola hlásí chybu
  i u ručního zápisu. Kdo měl dosud „Konz“, má po aktualizaci **obě** – rozpis se sám nezmění.
  Starším lékařům, kteří nemají chodit na Konz 1, stačí *Konz 1* odškrtnout.
  U pozice lze zvolit i „Konz 1 nebo Konz 2“ (*Nastavení → Pozice*).
- **Střídání na Konz během týdne.** Návrh se snaží, aby lékař měl **Konz 1 nejvýš jednou za týden**
  a aby se na Konz 1 + Konz 2 neopakovaly **stejné dvojice**; Konz se v týdnu rozdělí mezi víc lékařů.
  Je to silná přednost, ne pevné pravidlo: když provoz jinak nedovolí, opakování připustí.
  Počítají se i zamčené buňky dalších dnů týdne.
- **Váhy návrhu Konz v aplikaci**: *Nastavení → Návrh Konz – váhy* (Konz 1 víckrát v týdnu 60,
  stejná dvojice 60, rovnoměrnost v týdnu 6 a v měsíci 4, stejná Konz jako předchozí den 2, náhoda
  u *Jiná varianta* 8). Ukládají se s nastavením (záloha i Google Disk); prázdné pole = výchozí,
  tlačítko *Výchozí hodnoty*. Odkaz s aktuálními hodnotami je pod tlačítky v záložce Rozpis.
- **Tisk / PDF: jen čistá tabulka** – pod rozpisem už není vysvětlivka („Dvě zkratky v buňce…“).
- Nastavení ze starší verze se doplní samo (verze nastavení 4).

## Verze 2.5 – 29. 11. 2026 – ambulance z Nastavení, Konz 1, váhy služeb, tisk

- **Ambulance se rozepisují jako první, z pevného rozpisu v Nastavení.** Nové tlačítko
  *Rozepsat ambulance* (záložka Rozpis) obsadí ambulance celého měsíce podle *Nastavení → Ambulance*
  (obvyklý lékař, když může; jinak „neobsazeno“, případně zástup). Konz, JIP ani oddělení nemění.
  *Navrhnout denní provoz* teď také nejdřív obsadí ambulance a teprve zbylé lékaře rozdělí na Konz
  a JIP, takže ambulance mají vždy přednost (dřív mohl návrh obvyklého lékaře v nouzi dát na JIP).
- **Uzamknout ambulance / Odemknout ambulance**: jedním tlačítkem zamkne všechny ambulance měsíce
  (dosud nerozepsané nejdřív doplní z Nastavení). Nový návrh, *Jiná varianta* ani pozdější změna
  Nastavení je pak nezmění. Zavřené ambulance zůstanou zavřené i po odemčení.
- **Konz 1 nemá stejný lékař dva dny po sobě** (kalendářní dny; pátek a pondělí nevadí). Hlídá to
  návrh i kontrola (chyba u obou dnů). Nastavitelné u každé pozice: *Nastavení → Pozice →
  Ne 2 dny po sobě* (výchozí jen Konz 1). Návrh respektuje i ručně zamčenou Konz 1 následujícího dne.
  Na přelomu měsíce se nehlídá (poslední den předchozího měsíce aplikace nezná).
- **Váhy doplňování služeb v aplikaci**: *Nastavení → Doplňování služeb – váhy* (rovnoměrnost služeb,
  rovnoměrnost víkendů, penalizace služby ob den, náhoda). Ukládají se s nastavením (záloha i Google
  Disk); prázdné pole = výchozí hodnota, tlačítko *Výchozí hodnoty* vrátí 10 / 6 / 4 / 3. Odkaz a
  aktuální hodnoty jsou i u tlačítka *Doplnit prázdné služby*.
- **Tisk / PDF: všechny řádky dní jsou stejně vysoké** – jako nejvyšší řádek (dělený den se dvěma
  zkratkami nebo zalomená poznámka). Rozpis se dál zmenší na jednu stránku A4.
- Nastavení ze starší verze se doplní samo (Konz 1 dostane pravidlo „Ne 2 dny po sobě“).

## Verze 2.4 – 28. 11. 2026 – výběr sloupců a tisk na A4

- **Export a tisk rozpisu**: tlačítka *Export do Excelu* a *Tisk / PDF* otevřou dialog, ve kterém
  se zaškrtnou sloupce pro export a tisk (datum, den, služby, jednotlivé pozice, oddělení, ambulance,
  stáže/dovolená) a orientace stránky (automaticky / na výšku / na šířku). Výběr se pamatuje
  v prohlížeči; vyřazené sloupce jsou v rozpisu v aplikaci přeškrtnuté v záhlaví.
- **Tisk / PDF vždy na jednu stránku A4**: rozpis se pro tisk sestaví zvlášť, změří a zmenší tak,
  aby se vešel (orientaci zvolí sám podle šířky). Uložení do PDF: v tisku tiskárna „Uložit jako PDF“.
- Excel: jen vybrané sloupce, orientace podle šířky (nebo podle volby), tisk na 1 stránku A4.

## Verze 2.3 – 28. 11. 2026 – sdílení rozpisu s kolegy

- **Otevřít sdílený rozpis…** (v uvítání a v *Nastavení → Google Disk*): kolega, se kterým vlastník
  sdílí na Disku soubor „Rozpis – data.json“, ho vybere v okně Google a pracuje s ním.
  Role na Disku rozhoduje: **Čtenář** jen prohlíží (změny se neukládají, tlačítko ukazuje
  *Jen ke čtení*), **Editor** může upravovat a změny vidí i vlastník.
- Vlastní připojení hledá jen vlastní soubor účtu – sdílený soubor se nikdy nepoužije omylem.
- Když vlastník sdílení zruší, aplikace kolegovi ohlásí, že soubor není dostupný (nic nového nevytvoří).
- Nastavení: `googleApiKey` v `src/config.js` (klíč API pro Google Picker, návod v README).

## Verze 2.2 – 28. 11. 2026 – online verze a Google Disk

- **Online verze** na GitHub Pages (https://martinhub-tech.github.io/rozpis.github.io/) –
  funguje na počítači, tabletu i mobilu. Verze otevřená ze souboru funguje dál jako dřív.
- **Ukládání na Google Disk.** Tlačítko *Google Disk* vlevo dole připojí váš účet Google.
  Nastavení a všechny měsíce se pak samy ukládají do souboru „Rozpis – data.json“ na vašem Disku
  a načtou se na každém zařízení se stejným účtem. Stav ukazuje tlačítko (*Uloženo na Disku*,
  *Ukládám…*, *Připojit Disk*); podrobnosti a odpojení jsou v *Nastavení → Google Disk*.
- Změny z jiného zařízení se načítají po návratu do okna a každou minutu. Změní-li se stejný
  měsíc nebo nastavení na dvou zařízeních, aplikace se zeptá, kterou verzi ponechat.
  Smazaný měsíc se smaže i na ostatních zařízeních.
- Přístup má jen váš účet: soubor je soukromý, aplikace smí jen k souborům, které sama vytvořila,
  přihlásit se mohou jen testovací uživatelé zapsaní v Google Cloud (návod v README).
- Soubor z Disku lze načíst i jako zálohu (*Načíst zálohu*).
- **Smyšlená jména ve veřejném repozitáři.** Výchozí nastavení, ukázková data a testy používají
  smyšlená jména; skutečná tabulka nepřítomností a fotka rozpisu už nejsou v repozitáři (`.gitignore`).
  Po načtení zálohy z verze 1 zkontrolujte v *Nastavení → Pozice* přednostní lékaře JIP 1 a JIP 2.

## Verze 2.1 – 28. 11. 2026 – nový vzhled

- **Rozložení jako aplikace.** Místo tmavé horní lišty je vlevo postranní panel s ikonami:
  kroky měsíce *1 Nepřítomnosti → 2 Služby → 3 Rozpis* (hotový krok má zelenou fajfku,
  počet chyb rozpisu je u kroku 3 červeně), pod nimi *Přehled, Nastavení, Nápověda*
  a dole *Uložit zálohu / Načíst zálohu*. Panel lze zúžit na ikony (*Zúžit panel*);
  na obrazovce užší než 1100 px je zúžený sám.
- **Záhlaví stránky** s názvem a popisem kroku, výběrem měsíce (‹ ›) a stavem kontroly.
  V kroku Rozpis jsou tu také *Export do Excelu* a *Tisk / PDF*.
- **Tabulky** mají záhlaví, které při posouvání zůstává nahoře (tabulka se posouvá ve svém
  rámečku); po úpravě buňky zůstane tabulka na stejném místě. Víkendy a svátky jsou
  světle šedomodré, buňka rozpisu pod myší se zvýrazní.
- **Tlačítka s ikonami**, jednotná pole formulářů, nové dialogy a oznámení (nejvýš 4 najednou),
  legenda pod rozpisem, souhrn kontroly pravidel se štítky chyb a upozornění.
- Nastavení → *Obecné* má popisky nad poli.
- Tisk a export do Excelu se nezměnily.

## Verze 2 – 28. 11. 2026

### Nová pravidla návrhu a kontroly

- **JIP mladší měsíce.** V záložce *3 Rozpis* se pro každý měsíc vybere jeden lékař
  s kompetencí JIP mladší. Návrh ho dá na JIP 3, kdykoli to dovolí nepřítomnosti a služby.
  Jinou pozici ani oddělení nedostane. Kontrola hlásí chybu, když je jinde, a upozornění,
  když je volný a na JIP 3 není.
- **Přednostní lékaři pozic** (Nastavení → Pozice → *Přednostně*):
  Adamová na JIP 1, Benešová na JIP 2, JIP 3 pro JIP mladšího měsíce. Když JIP mladší
  měsíce chybí, dostane JIP 3 přednostně jiný lékař s kompetencí JIP mladší.
- **JIP: obsazují se všechny 3 pozice, pokud to jde.** JIP 1 zůstává nepovinná
  (prázdná není chyba), ale návrh ji obsadí, kdykoli je volný lékař s kompetencí.
  Dříve ji dostal jen lékař s preferencí JIP.
- **Konz 1 nesmí mít lékař, který má ten den službu** (starší nebo mladší).
  Nastavitelné u každé pozice: Nastavení → Pozice → *Ne v den služby*.
- **Zrušená ambulance („zavřeno“).** Kliknutím na buňku ambulance v rozpisu → *Zavřeno*.
  Ambulance se ten den neobsazuje ani nekontroluje a v rozpisu je napsáno „zavřeno“.
  Nový návrh ji nechá zavřenou. Tlačítko *Otevřít* ji vrátí.
- **Ambulance bez obvyklého lékaře zůstane „neobsazeno“.** Návrh na ambulanci dá jen
  jejího obvyklého lékaře (Nastavení → Ambulance → *Obvykle*). Když ho ambulance nemá
  nebo lékař nemůže, je v rozpisu „neobsazeno“ (upozornění, ne chyba). Dřívější chování,
  kdy návrh hledal zástup s kompetencí, lze zapnout zaškrtnutím pod tabulkou ambulancí.

### Rozpis, tisk a export

- **Dopoledne a odpoledne rozděleně.** Když má pozici dopoledne jiný lékař než odpoledne,
  jsou v buňce dvě zkratky pod sebou: nahoře dopoledne, dole odpoledne.
  Pod tabulkou je vysvětlivka (i v tisku a v Excelu).
  Nastavení → Obecné nabízí i samostatné sloupce dop./odp. u každé pozice,
  nebo původní zápis „Luk/Hol“.
- **Bez „Dr.“** ve sloupcích Služba ST / ML (obrazovka, tisk, export) a v listu *Přehled*.
  Sloupce služeb jsou užší.

### Záloha

- Tlačítka **Uložit zálohu** a **Načíst zálohu** jsou nově v horní liště, vždy po ruce.
- Zálohu (.json) lze také **přetáhnout do okna** aplikace. Přetažený .xlsx se načte
  jako tabulka nepřítomností.
- **Při prvním spuštění** v novém prohlížeči aplikace nabídne načtení zálohy ze souboru.
- Srozumitelnější hlášení, když vybraný soubor není záloha aplikace Rozpis.
- Záloha z verze 1 dostane při načtení nová pravidla automaticky: Konz 1 *Ne v den služby*,
  JIP 1 Adamová, JIP 2 Benešová, JIP 3 JIP mladší měsíce. Lze je změnit v Nastavení.

### Soubor Rozpis.html

- Dlouhý nečitelný blok uvnitř `Rozpis.html` je knihovna ExcelJS (čtení a zápis .xlsx),
  nejsou to data. Je nově až na konci souboru s vysvětlujícím komentářem, takže kód
  aplikace je na začátku.

### Pro správce

- Váhy návrhu jsou na jednom místě: `WEIGHTS` a `SERVICE_WEIGHTS` v `src/core.js`.
  Návod k úpravám je v `CHEATSHEET.md`.
- Testy: 37 testů logiky (`gjs tests/test_core.js`), 42 kontrol v prohlížeči
  (`tests/e2e_firefox.py`).

## Verze 1 – 15. 11. 2026

První verze: jednosouborová aplikace `Rozpis.html`.

- Načtení nepřítomností z xlsx staženého z Google disku nebo přes Google odkaz.
- Vložení služeb ze schránky nebo z xlsx, *Doplnit prázdné služby*.
- Návrh denního provozu (Konz 1–2, JIP 1–3, ambulance, oddělení) a kontrola pravidel.
- Ruční úpravy buněk, varianty návrhu, sloupec *Stáže, dovolená*.
- Export do Excelu, tisk / PDF, ukládání v prohlížeči a záloha do souboru.
