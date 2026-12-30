# Rozpis služeb a denního provozu

Aplikace pro sestavení měsíčního rozpisu lékařů:

- **služby** – služba starší (ST) a služba mladší (ML) na každý den,
- **denní provoz** v pracovní dny – Konz 1, Konz 2, JIP 1–3, oddělení,
- **ambulance** podle pevného týdenního rozpisu (dopoledne / odpoledne),
- sloupec **Stáže, dovolená**, který se vyplní sám z tabulky nepřítomností.

Vstupem je tabulka nepřítomností (z Google disku) a služby, které si lékaři domluví mezi sebou.
Aplikace hlídá pravidla (kompetence, volno po službě, JIP, ambulance, …), navrhne obsazení
denního provozu a výsledek vyexportuje do Excelu nebo vytiskne / uloží do PDF.

---

## Instalace a spuštění (Windows)

1. Stáhněte si repozitář z GitHubu (zelené tlačítko **Code → Download ZIP**) a rozbalte ho.

Nic se neinstaluje. Celá aplikace je jediný soubor **`Rozpis.html`**.

1. Zkopírujte `Rozpis.html` kamkoli: na plochu, do sdílené složky nebo na USB.
2. Otevřete ho dvojklikem. Spustí se ve výchozím prohlížeči (Microsoft Edge, Chrome nebo Firefox).
   - Když se soubor otevře v jiném programu: pravé tlačítko → **Otevřít v programu** → **Microsoft Edge**.
3. Internet není potřeba. Výjimkou je jen volitelné načítání tabulky přímo z Google odkazu.

Python ani nic jiného není ke spuštění potřeba (Python slouží jen k úpravám aplikace, viz konec).

Při prvním otevření v novém prohlížeči aplikace nabídne **načtení zálohy** (.json).
Kdo už zálohu má, obnoví tím nastavení i rozpracované měsíce.

---

## Online verze a Google Disk (více zařízení)

Aplikace běží i online: **https://martinhub-tech.github.io/rozpis.github.io/** (počítač, tablet, mobil).
Online verze umí data ukládat na **váš Google Disk**, takže je máte na každém zařízení
a nemusíte nic stahovat ani nahrávat.

**Používání**

1. Otevřete adresu výše a klikněte vlevo dole na **Google Disk** (nebo v uvítání na *Připojit Google Disk*).
2. Přihlaste se svým účtem Google a povolte přístup (poprvé Google upozorní, že aplikace
   „není ověřená“ – je to vaše vlastní aplikace: *Pokračovat*).
3. Hotovo. Nastavení i rozpracované měsíce se od teď ukládají samy do souboru
   **„Rozpis – data.json“** v kořeni vašeho Disku. Tlačítko vlevo dole ukazuje stav:
   *Uloženo na Disku* (zeleně), *Ukládám…*, *Připojit Disk* (oranžově – nepřipojeno).
4. Na dalším zařízení stačí otevřít stejnou adresu a připojit **stejný účet Google** – data se načtou.

- Poprvé připojte zařízení, kde už data máte (nebo nejdřív načtěte zálohu .json); nahrají se na Disk.
- Přihlášení platí v kartě prohlížeče asi hodinu; obnoví se samo (krátce se mihne okno Google).
  V nové kartě se aplikace zeptá na připojení – stačí jedno kliknutí.
- Bez připojení se pracuje s daty v prohlížeči; změny se na Disk nahrají po připojení.
- Změny z jiného zařízení se načtou po návratu do okna a každou minutu.
  Když se **stejný měsíc** (nebo nastavení) změní na dvou zařízeních zároveň, aplikace se zeptá,
  kterou verzi ponechat. Starší verze souboru drží Google Disk (soubor → *Informace o souboru → Spravovat verze*).
- Soubor z Disku je zároveň platná záloha: lze ho stáhnout a načíst tlačítkem *Načíst zálohu*
  (např. do verze otevřené ze souboru, která Google Disk neumí).

**Kdo k datům může:** jen váš účet Google. Soubor je soukromý ve vašem Disku (dokud ho sami
nesdílíte), aplikace má oprávnění jen k souborům, které s ní uživatel vytvořil nebo v ní vybral
(`drive.file`), a přihlásit se do ní může jen účet zapsaný jako testovací uživatel (viz níže).
Webová stránka aplikace je veřejná, ale neobsahuje žádná skutečná data (výchozí nastavení má smyšlená jména).

### Sdílení s kolegy

Každý účet Google má v aplikaci svůj vlastní soubor. Aby kolega viděl **váš** rozpis:

1. **Vy (vlastník):** v aplikaci *Nastavení → Google Disk → Otevřít soubor na Google Disku* →
   na Disku **Sdílet** → e-mail kolegy → role **Čtenář** (jen prohlíží) nebo **Editor** (může i upravovat).
2. Kolegův e-mail musí být v Google Cloud mezi testovacími uživateli (*Google Auth Platform → Audience → Test users*).
3. **Kolega:** otevře aplikaci → **Otevřít sdílený rozpis…** (v uvítání nebo v *Nastavení → Google Disk*)
   → přihlásí se svým účtem → v okně Google vybere soubor „Rozpis – data.json“ (záložka *Sdíleno se mnou*).
   Na dalším zařízení to udělá znovu (jednou na každém prohlížeči).

- **Čtenář** vidí vždy nejnovější verzi; jeho změny se neukládají (aplikace je vrátí a upozorní).
  Tlačítko vlevo dole ukazuje *Jen ke čtení*.
- **Editor** pracuje se stejným souborem jako vy; změny se slučují jako mezi vašimi zařízeními
  (při úpravě stejného měsíce na dvou místech se aplikace zeptá, kterou verzi ponechat).
- Sdílení zrušíte na Disku (Sdílet → odebrat kolegu); kolegovi aplikace pak ohlásí, že soubor není dostupný.
- Výběr sdíleného souboru potřebuje v Google Cloud ještě **klíč API** – viz bod B8 níže.

### Jednorázové nastavení (správce)

Online verze potřebuje dvě věci: zveřejnění přes GitHub Pages a „ID klienta“ od Googlu.

**A. GitHub Pages** – aplikace je v repozitáři `martinhub-tech/rozpis.github.io`.
V něm *Settings → Pages → Build and deployment*: Source *Deploy from a branch*, Branch `main`,
složka `/ (root)` → *Save*. Za minutu běží aplikace na **https://martinhub-tech.github.io/rozpis.github.io/**
(`index.html` přesměruje na `Rozpis.html`).

> **Původ (origin) pro Google** je jen začátek adresy, bez cesty: u GitHub Pages vždy
> `https://<účet>.github.io` – tady **`https://martinhub-tech.github.io`**. Kdyby se aplikace
> přesunula jinam (jiný účet, vlastní doména), musí se nový původ přidat v bodě B6, jinak
> Google při přihlášení hlásí **Error 400: origin_mismatch**.

**B. Google Cloud – ID klienta OAuth** (jednou, cca 10 minut, zdarma). Vše pod účtem Google,
na jehož Disk se mají data ukládat:

1. Otevřete <https://console.cloud.google.com/> → nahoře výběr projektu → **New project**,
   název např. `Rozpis` → *Create* (a projekt vyberte).
2. **APIs & Services → Library** → vyhledejte **Google Drive API** → *Enable*.
3. **Google Auth Platform** (dříve *OAuth consent screen*) → *Get started*:
   App name `Rozpis`, User support email = váš e-mail → Audience **External** →
   kontaktní e-mail → souhlas → *Create*.
4. **Audience → Test users → Add users** → váš Gmail → *Save*.
   Stav publikování nechte **Testing**: přihlásit se pak mohou jen zapsaní testovací uživatelé.
5. **Data Access → Add or remove scopes** → zaškrtněte `.../auth/drive.file`
   („See, edit, create, and delete only the specific Google Drive files you use with this app“) → *Update* → *Save*.
6. **Clients → Create client** → Application type **Web application**, název `Rozpis web`,
   **Authorized JavaScript origins** → *Add URI* → `https://martinhub-tech.github.io`
   (bez lomítka a cesty; pro zkoušení na vlastním počítači můžete přidat i `http://localhost:8000`) → *Create*.
7. Zkopírujte **Client ID** (končí `.apps.googleusercontent.com`) do `src/config.js`
   (`googleClientId: '…'`), spusťte `python build.py`, změny commitněte a pošlete na GitHub.
   Client ID není heslo – funguje jen z povolené adresy, proto může být ve veřejném repozitáři.
8. **Jen pro sdílení s kolegy** (výběr souboru Google Picker):
   - **APIs & Services → Library** → vyhledejte **Google Picker API** → *Enable*.
   - **APIs & Services → Credentials → Create credentials → API key**. U klíče *Edit API key*:
     *Application restrictions* → **Websites** → `https://martinhub-tech.github.io/*`;
     *API restrictions* → **Restrict key** → jen **Google Picker API** → *Save*.
   - Klíč zkopírujte do `src/config.js` (`googleApiKey: '…'`), spusťte `python build.py` a pošlete na GitHub.
     I tento klíč může být veřejný – díky omezení funguje jen z adresy aplikace a jen pro výběr souborů.

Zkouška na vlastním počítači: `python -m http.server 8000` v kořeni projektu a otevřít
`http://localhost:8000/Rozpis.html` (adresa musí být povolená v bodě 6).
V režimu *Testing* se Google může po čase znovu zeptat na souhlas – stačí ho potvrdit.

---

## Postup každý měsíc

Vlevo je postranní panel s kroky 1–3 (hotový krok má zelenou fajfku, chyby v rozpisu červené číslo)
a s tlačítky zálohy. Panel lze zúžit na ikony tlačítkem *Zúžit panel* (na menších obrazovkách je zúžený sám).

1. **Měsíc** – vpravo nahoře šipkami ‹ › vyberte měsíc (výchozí je příští měsíc).
2. **1 Nepřítomnosti**
   - Na Google disku otevřete tabulku nepřítomností → *Soubor → Stáhnout → Microsoft Excel (.xlsx)*.
   - Stažený soubor přetáhněte do aplikace (nebo klikněte a vyberte ho).
   - List pro vybraný měsíc (např. `listopad26`) se najde sám. Najde se i list dalšího měsíce,
     aby šlo napsat např. „Ad 24-30. (do 6.12.)“.
   - Kliknutím na buňku lze nepřítomnost upravit: *celý den → jen dopoledne → jen odpoledne → přítomen → původní*.
     Úprava platí jen v aplikaci, tabulku na Google disku nemění.
3. **2 Služby**
   - V tabulce služeb označte řádky (den, služba starší, služba mladší), zkopírujte je (Ctrl+C),
     vložte do pole (Ctrl+V) a klikněte na **Načíst vložené služby**. Služby jde také vybrat ručně v tabulce.
   - Konflikty se ukážou hned (lékař má dovolenou, službu den předem, chybí mu kompetence…).
   - **Doplnit prázdné služby** navrhne lékaře pro dny, které nikdo nevzal. Jak silně hlídá
     rovnoměrnost, víkendy, služby ob den a kolik je v tom náhody, nastavíte v
     *Nastavení → Doplňování služeb – váhy* (prázdné pole = výchozí hodnota).
4. **3 Rozpis**
   - **Rozepsat ambulance** obsadí ambulance celého měsíce podle *Nastavení → Ambulance*
     (obvyklý lékař, když může). Ostatní buňky nemění.
   - Ambulance, která se ten den ruší: klik na buňku → **Zavřeno**. V rozpisu bude „zavřeno“.
     Jiného lékaře vyberete ve stejném dialogu.
   - **Uzamknout ambulance** zamkne všechny ambulance měsíce. Nový návrh ani pozdější změna
     Nastavení je pak nezmění. **Odemknout ambulance** zámek zruší (zavřené zůstanou zavřené).
   - V liště nad tabulkou vyberte **JIP mladší měsíce** (lékař, který je tento měsíc pevně na JIP 3).
   - **Navrhnout denní provoz** nejdřív obsadí ambulance z Nastavení (nezamčené), pak Konz, JIP
     a oddělení ve všech pracovních dnech. Lékař s ambulancí v tom půldni jinou pozici nedostane.
   - Kliknutím na buňku ji upravíte. Ručně upravená buňka má modrý roh a nový návrh ji nezmění.
   - **Jiná varianta** = jiný návrh podle stejných pravidel.
   - Červené buňky porušují pravidlo. Seznam problémů je nad tabulkou (kliknutím přejdete na den).
   - Hotový rozpis: **Export do Excelu** nebo **Tisk / PDF** (vpravo nahoře).

Na zkoušku: zvolte listopad 2026, přetáhněte `tests/nepritomnost_ukazka.xlsx` a do Služeb vložte obsah
souboru `ukazka/sluzby_listopad2026.txt` (služby z listopadového rozpisu). Jména v ukázkových
souborech i ve výchozím nastavení jsou smyšlená – skutečná data jsou jen ve vaší záloze / na Google Disku.

---

## První nastavení (jednou) – záložka Nastavení

> **Výchozí nastavení je ukázka se smyšlenými jmény (kompetence odhadnuté z listopadového rozpisu).
> Skutečné nastavení načtěte ze zálohy nebo z Google Disku.**

- **Zaměstnanci a kompetence** – zaškrtněte, co kdo smí dělat:
  služba starší / mladší, JIP starší / mladší, Konz 1, Konz 2, Oddělení a jednotlivé ambulance.
  - *Konz 1* a *Konz 2* jsou samostatné kompetence: lékař bez *Konz 1* (např. starší lékaři)
    na Konz 1 nikdy nepůjde, na Konz 2 ano. Kdo měl ve verzi do 29. 11. 2026 kompetenci „Konz“,
    má po aktualizaci obě – Konz 1 stačí odškrtnout tam, kde nemá být.
  - *Zkratka* se používá v rozpisu (Ben, Ad, Vá…).
  - *Jiná jména v tabulkách* jsou pro případ, že je lékař v tabulce zapsán jinak.
  - *Pracovní dny* slouží pro zkrácené úvazky (např. Čechová jen v pátek – také odhad).
  - *Preferuje* určuje skupinu pozic, kam návrh lékaře dává přednostně (např. stálí lékaři JIP: Ad, Ben, Nav).
  - *Max. služeb* je strop pro „Doplnit prázdné služby“ (např. externisté).
  - Lékaři Žáková, Dvořák, Veselý, Nagyová, Fišerová, Staněk a Pospíšil v listopadovém rozpisu
    nefigurují, takže zatím nemají žádnou kompetenci. Pravděpodobně patří k ambulancím.
- **Ambulance** – týdenní rozpis: název, den, dopoledne/odpoledne a **obvyklý lékař**.
  Výchozí řádky (Sono, EMG, EXPY, Hlavy) jsou **jen ukázka ze zadání** – nastavte skutečné dny.
  Ke každé ambulanci zaškrtněte lékařům kompetenci (sloupce s názvem ambulance v tabulce zaměstnanců).
  - Z této tabulky se ambulance rozepisují **jako první** (tlačítko *Rozepsat ambulance* nebo začátek
    *Navrhnout denní provoz*). Mají přednost před Konz a JIP.
  - Na ambulanci jde jen její obvyklý lékař. Bez obvyklého lékaře (nebo když nemůže)
    zůstane ambulance v rozpisu „neobsazeno“. Je to upozornění, ne chyba. Ručně ji lze obsadit kliknutím.
  - Zaškrtnutím *navrhnout zástup* pod tabulkou se hledá i jiný lékař s kompetencí
    (ten s nejméně ambulancemi v měsíci).
- **Pozice denního provozu** – názvy sloupců, požadovaná kompetence a další volby:
  - *Povinná*: povinná pozice se obsadí vždy. Nepovinná (JIP 1) se obsadí, kdykoli je volný lékař
    s kompetencí. Když zůstane prázdná, není to chyba.
  - *Přednostně*: lékař, kterého návrh na pozici dá, kdykoli může. Výchozí: JIP 1 Adamová,
    JIP 2 Benešová, JIP 3 „★ JIP mladší měsíce“ (lékař vybraný v záložce Rozpis).
  - *Ne v den služby*: pozici nesmí mít lékař, který má ten den službu. Výchozí: Konz 1.
  - *Ne 2 dny po sobě*: stejný lékař pozici nedostane dva kalendářní dny za sebou
    (pátek a pondělí nevadí). Výchozí: Konz 1.
- **Doplňování služeb – váhy**: čísla, podle kterých *Doplnit prázdné služby* vybírá lékaře
  (rovnoměrnost služeb, rovnoměrnost víkendů, penalizace služby ob den, náhoda). Tlačítko
  *Výchozí hodnoty* je vrátí na 10 / 6 / 4 / 3.
- **Návrh Konz – váhy**: čísla, podle kterých *Navrhnout denní provoz* a *Jiná varianta* střídají
  lékaře na Konz: Konz 1 víckrát v týdnu (60), stejná dvojice na Konz v týdnu (60), rovnoměrnost
  Konz v týdnu (6) a v měsíci (4), stejná Konz jako předchozí den (2), náhoda u *Jiná varianta* (8).
  Vyšší číslo = návrh se tomu víc vyhýbá.
- **Dopoledne / odpoledne v rozpisu** (Obecné): dvě zkratky pod sebou (výchozí), samostatné
  sloupce dop./odp., nebo zápis „Luk/Hol“.
- **Texty nepřítomností** – jak se texty z tabulky přepíšou do sloupce „Stáže, dovolená“
  (např. `Csns = čsns`, `x =` → jen jméno a dny).

---

## Tabulka nepřítomností – co aplikace čte

- Každý měsíc je jeden list. Název listu obsahuje měsíc a rok (`listopad26`, `duben2026`, i `srpen26q`).
- 1. řádek obsahuje jména (příjmení) a 1. sloupec den v měsíci.
- **Nepřítomnost = jakýkoli text v buňce** (x, Dov, Kurz, NV, kongres…) **nebo barevná výplň bez textu**
  (např. červená). Šedé víkendové řádky se ignorují.
- Víkendy a státní svátky (včetně Velikonoc) si aplikace počítá sama. Na šedé řádky v tabulce
  se nespoléhá, protože například v prosinci jsou posunuté o den.
- Text „Zákaz dovolených“ se za nepřítomnost nepovažuje (Nastavení → Ignorovat).
- Jméno ze záhlaví, které aplikace nezná (např. `Horáková`, `Lué`, `Králová` v jiných měsících),
  se ukáže v záložce 1. Lze ho přiřadit existujícímu lékaři, přidat jako nového nebo ignorovat.

### Načtení přímo z Google odkazu (bez stahování)

V záložce 1 vložte odkaz na tabulku, zkontrolujte název listu a klikněte na **Načíst z Google**.

- Tabulka musí být sdílená **„Kdokoli s odkazem může zobrazit“**. Pozor: kdo má odkaz, uvidí
  nepřítomnosti všech. Zvažte, zda je to u vás přípustné.
- **Omezení: přes odkaz se nenačtou barvy buněk**, jen texty. Nepřítomnost vyznačená jen barvou
  (v listopadu např. Adamová 13. a 24.–30. 11.) by chyběla. Řešení: stáhnout xlsx, nebo do buněk
  vždy něco napsat (stačí „x“).
- Důvod: Google nedovolí stránce otevřené ze souboru (`file://`) stáhnout celý xlsx. Kdyby aplikace
  běžela z webového serveru (např. intranet, `http://…`), stáhne se přes odkaz celý xlsx i s barvami.

---

## Formát služeb pro vložení

Stačí zkopírovat řádky z libovolné tabulky. Aplikace pozná:

```
1.11.   ne   Dr. Benešová     Dr. Holinská      ← den, (den v týdnu), starší, mladší
2       Čermáková            Navrátilová         ← stačí příjmení
Ben     Hol                                    ← bez dne = postupně od 1., zkratky jsou v pořádku
```

Sloupce mohou být oddělené tabulátorem (kopie z Excelu / Google tabulek), středníkem nebo čárkou.
Záhlaví se přeskočí. Nerozpoznaná jména aplikace vypíše.
Služby lze načíst i ze souboru xlsx (tlačítko „Ze souboru xlsx…“).

---

## Pravidla, která aplikace hlídá

1. Každý den je obsazená služba starší i mladší, každá lékařem s odpovídající kompetencí.
2. Nikdo nemá službu starší i mladší ve stejný den.
3. **Den po službě** nemá lékař žádnou pozici, ani další službu. Služba z posledního dne
   předchozího měsíce se bere z uloženého předchozího měsíce nebo se zadá v záložce Služby.
4. Nepřítomný lékař nedostane nic. Nepřítomnost jen dopoledne/odpoledne blokuje jen ten půlden.
5. **JIP**: každý půlden aspoň 2 lékaři (nastavitelné), z toho aspoň jeden s kompetencí JIP starší.
   Pokud to jde, obsadí se všechny tři pozice JIP.
6. **JIP mladší měsíce** je na JIP 3, kdykoli může, a jinou pozici ani oddělení nedostane.
7. Konz 1 a Konz 2 jsou obsazené vždy. **Konz 1 nesmí mít lékař, který má ten den službu,
   ani stejný lékař dva dny po sobě** (kalendářní dny, pátek a pondělí nevadí).
8. Ambulance se obsazují jako první podle týdenního rozpisu obvyklým lékařem. Jinak „neobsazeno“
   (upozornění), zrušená ambulance „zavřeno“.
9. **V době ambulance** lékař nemůže dělat JIP, Konz ani jinou ambulanci. Obecně nikdo nemá dvě
   pozice ve stejném půldni.
10. Na **oddělení** nesmí být lékař, který má ten den JIP.
11. Každá pozice vyžaduje odpovídající kompetenci.
12. O víkendech a svátcích se obsazují jen služby.

Upozornění (žlutě, nejsou to chyby): neobsazená ambulance, málo lékařů na oddělení, lékař přidělený
v den, kdy podle nastavení nepracuje, JIP mladší měsíce volný, ale ne na JIP 3, apod.

### Jak vzniká návrh

Nejdřív se každý den obsadí ambulance z Nastavení (obvyklý lékař, když může; zamčené
ambulance zůstanou). Zbylí lékaři se pak každý půlden rozdělí na Konz a JIP jako optimální
přiřazení (maďarská metoda). Nepovolené kombinace jsou vyloučené (kompetence, nepřítomnost,
den po službě, kolize, Konz 1 dva dny po sobě). Mezi povolenými návrh upřednostňuje:

- JIP mladšího měsíce na JIP 3 a přednostní lékaře pozic (Ad na JIP 1, Ben na JIP 2),
- stejného lékaře celý den,
- stálé lékaře JIP a kontinuitu JIP z předchozího dne,
- rovnoměrné rozdělení Konz v měsíci,
- střídání na Konz během týdne: Konz 1 nejvýš jednou za týden a pokaždé jiná dvojice Konz 1 + Konz 2,
  pokud to provoz dovolí (váhy v *Nastavení → Návrh Konz – váhy*).

Jak tyto přednosti a náhodu výběru upravit v kódu, popisuje [CHEATSHEET.md](CHEATSHEET.md).

Na oddělení jdou zbývající lékaři s kompetencí „Oddělení“, kteří ten den nemají JIP.
Ručně nastavené buňky zůstávají beze změny.

---

## Ukládání dat a zálohy

- Vše se ukládá průběžně a automaticky **do prohlížeče na tomto počítači** (localStorage):
  nastavení, načtené nepřítomnosti, služby, rozpis a ruční úpravy.
- Jiný počítač nebo jiný prohlížeč data nevidí. Smazání dat prohlížeče je smaže.
  Výjimka: **online verze připojená ke Google Disku** ukládá data navíc na Disk
  (viz *Online verze a Google Disk*).
- **Uložit zálohu** (vlevo dole v postranním panelu) uloží všechno do souboru `.json`.
  **Načíst zálohu** ho obnoví, i na jiném počítači. Soubor zálohy lze také přetáhnout myší do okna.
- **Nastavení → Stáhnout jen nastavení** se hodí ke sdílení kompetencí a ambulancí s kolegou.
- Tabulky na Google disku aplikace nikdy nemění.

## Tisk a export

Obě tlačítka (vpravo nahoře v kroku Rozpis) otevřou dialog **Export a tisk rozpisu**:

- **Sloupce** – zaškrtněte, které sloupce rozpisu se mají exportovat a tisknout (datum, den,
  služby, jednotlivé pozice, oddělení, ambulance, stáže/dovolená). Rozpis v aplikaci zůstane celý;
  vyřazené sloupce jsou v jeho záhlaví přeškrtnuté. Výběr se pamatuje v tomto prohlížeči.
- **Stránka A4** – *automaticky* (zvolí orientaci, ve které je písmo větší), *na výšku* nebo *na šířku*.

- **Export do Excelu** vytvoří `Rozpis_RRRR-MM_měsíc.xlsx` se třemi listy:
  - *Rozpis* – vybrané sloupce, vzhled jako dosavadní papírový rozpis, nastavený na tisk na 1 stránku A4.
    Služby jen příjmením (bez „Dr.“). Dělený den = dvě zkratky pod sebou (nahoře dopoledne).
  - *Přehled* – počty služeb a pozic na lékaře,
  - *Kontrola* – zbývající problémy.
- **Tisk / uložit PDF** připraví rozpis na **jednu stránku A4** (sám ho zmenší, aby se vešel) a otevře
  tiskový dialog prohlížeče. Všechny řádky dní jsou stejně vysoké (jako nejvyšší řádek, např. dělený
  den nebo zalomená poznámka). Pod tabulkou není legenda ani vysvětlivky, jen čistá tabulka. Pro PDF zvolte tiskárnu **Uložit jako PDF** (nebo *Microsoft Print to PDF*);
  okraje a měřítko nechte *výchozí*, **Záhlaví a zápatí** vypněte. Tisk z nabídky prohlížeče (Ctrl+P)
  vytiskne totéž.

---

## Předpoklady, které můžete chtít změnit

Zadání některé věci neříká. Rozhodl jsem je takto (většinu lze změnit v Nastavení):

- Konz a JIP se obsazují po půldnech. Dělený den se zapisuje dvěma zkratkami pod sebou
  (nahoře dopoledne, dole odpoledne), nebo podle Nastavení.
- Lékař, který má ten den službu, může přes den normálně pracovat (jako v listopadovém rozpisu).
- JIP a Konz nemůže mít jeden lékař ve stejném půldni (obdobně jako u ambulance).
- Oddělení = všichni zbývající přítomní lékaři s kompetencí „Oddělení“ mimo JIP. Minimum je 2 (nastavitelné).
- Kompetence, preference a pracovní dny jsou odhadnuté z listopadového rozpisu.
  Jelínková a Oravcová jsou mezi zaměstnanci jen kvůli službám (v tabulce nepřítomností nejsou).
- Nepřítomnost se do sloupce „Stáže, dovolená“ píše u prvního pracovního dne úseku.
  Úsek pokračuje přes víkend a svátek. Dovolená (x, Dov) se píše bez popisku.
- Týdenní výjezdy typu „TU – Hol“ (úterý) nebo „Frý – Kol“ (čtvrtek) lze zadat jako ambulanci
  na celý den (dva řádky: dopoledne + odpoledne), nebo jako ruční poznámku dne (klik na buňku Stáže).

---

## Pro správce: úpravy aplikace

```
Rozpis.html            ← hotová aplikace (sestavená, needitovat ručně;
                         dlouhý blok na konci = knihovna ExcelJS)
index.html, .nojekyll  ← vstupní stránka pro GitHub Pages (přesměruje na Rozpis.html)
build.py               ← sestaví Rozpis.html ze složky src/
CHEATSHEET.md          ← kde v kódu upravit výběr služeb a pozic (váhy, náhoda)
CHANGELOG.md           ← přehled změn
src/index.html         ← kostra stránky (funguje i samostatně pro vývoj)
src/style.css          ← vzhled (včetně tiskového)
src/core.js            ← logika: čtení tabulek, kalendář, pravidla, návrh, texty
src/app.js             ← uživatelské rozhraní, načítání souborů/Google, export, tisk
src/defaults.js        ← výchozí nastavení (zaměstnanci, kompetence, ambulance…; jména smyšlená)
src/config.js          ← online verze: Client ID Googlu, adresa, název souboru na Disku
src/drive.js           ← přihlášení Google a čtení/zápis souboru na Disku (Drive API v3)
src/sync.js            ← synchronizace s Diskem: co převzít, co nahrát, konflikty
src/vendor/exceljs.min.js ← knihovna ExcelJS 4.4.0 (MIT) pro čtení/zápis xlsx
tests/                 ← testy
ukazka/                ← ukázková data (služby listopad 2026)
```

Po úpravě souborů v `src/` spusťte (stačí Python 3 bez dalších balíčků):

```
python build.py
```

Testy (vývoj probíhal na Linuxu):

- `gjs tests/test_core.js` – testy logiky (37 testů; potřebuje `gjs`, je součástí GNOME).
- `gjs tests/test_sync.js` – testy synchronizace s Google Diskem (26 testů včetně sdílení s kolegou, Disk nahrazen pamětí).
  Data bere z `tests/fixture.json` (vytvoří `tests/make_fixture.py` z `tests/nepritomnost_ukazka.xlsx`, potřebuje `openpyxl`)
  a z `ukazka/sluzby_listopad2026.txt`.
- `python tests/e2e_firefox.py [složka_screenshotů]` – test celé aplikace v headless Firefoxu
  (načtení xlsx, služby, návrh, editace, export, ukládání a načtení zálohy) a online verze
  s Google Diskem (Google nahrazen `tests/fake_google.js`: dvě zařízení, konflikt, obnovení přihlášení,
  kolega se sdíleným souborem jen ke čtení).
  Potřebuje Firefox a `pip install marionette_driver`.
- Skutečná data (`Nepřítomnost.xlsx`, zálohy `.json`, fotky rozpisu) do repozitáře nepatří (`.gitignore`);
  testy používají `tests/nepritomnost_ukazka.xlsx` se smyšlenými jmény.

Změna výchozího nastavení pro nové počítače: upravte `src/defaults.js` a spusťte `build.py`.
Kdo už aplikaci používá, má nastavení uložené v prohlížeči. Změny mu předáte zálohou nastavení.

## Možná rozšíření

- Přímý import vaší **tabulky služeb** v jejím skutečném formátu (pošlete ukázku).
- Plně automatický **návrh služeb** podle pravidel a přání lékařů (zatím je jen „Doplnit prázdné služby“).
- Načítání tabulky nepřítomností přes přihlášení Google (i s barvami, bez sdílení odkazem).
- Varianta jako **Google Apps Script** přímo v tabulce na Google disku (menu „Vytvořit rozpis“).



# Výsledek z Claudu:
Pro koho: README je psané pro koordinátora, který aplikaci spouští a používá na Windows. Poslední část je pro správce, který ji bude upravovat.

Aplikace je hotová. Je to jeden soubor Rozpis.html: stačí ho zkopírovat na Windows PC a otevřít dvojklikem v Edge nebo Chrome. Nic se neinstaluje a internet není potřeba. Instalace i používání jsou popsané v README.md.

Jak se s ní pracuje

Nepřítomnosti: přetáhnete xlsx stažený z Google disku (nebo zadáte odkaz) a list daného měsíce se najde sám.
Služby: zkopírujete řádky ze své tabulky služeb a vložíte je. Konflikty se ukážou hned.
Rozpis: tlačítko „Navrhnout denní provoz“ obsadí Konz, JIP, ambulance a oddělení podle všech pravidel ze zadání. Každou buňku jde kliknutím upravit a ruční úpravy nový návrh nepřepíše. Hotový rozpis vyexportujete do Excelu nebo vytisknete.
Co jsem ověřil

Prošlo všech 29 testů logiky a 31 kontrol přímo ve Firefoxu.
Služby z vašeho listopadového obrázku projdou všemi pravidly.
Automatický návrh pro listopad obsadí všechny povinné pozice bez porušení pravidel. Výjimkou jsou ambulance, ke kterým zatím nikdo nemá kompetenci.
Sloupec „Stáže, dovolená“ se vyplní sám a odpovídá obrázku, např. „Ad 24-30. (do 6.12.)“. Započítá i nepřítomnosti vyznačené v tabulce jen červenou barvou.
Exportovaný xlsx jsem otevřel v LibreOffice. Tisk vyjde na jednu A4 na šířku.
Co ověřené není

Testoval jsem jen ve Firefoxu na Linuxu, ne v Edge ani Chrome na Windows.
Načítání přes Google odkaz jsem zkoušel jen na veřejné ukázkové tabulce Googlu, ne na vaší.
Na co si dát pozor

Kompetence, preference a pracovní dny jsem odhadl z listopadového rozpisu (např. Čechová jen v pátek). Zkontrolujte je v Nastavení.
Ambulance jsou zatím jen ukázka ze zadání. Doplňte skutečné dny a kompetence.
Přes Google odkaz se nenačtou barvy buněk. Google stránce otevřené ze souboru nedovolí stáhnout xlsx. Nepřítomnost vyznačená jen barvou by proto chyběla, a výchozí cestou je tak stažený xlsx.
Data se ukládají do prohlížeče na daném počítači. Na přenos jinam slouží Nastavení → Stáhnout zálohu.
Předpoklady, které prosím potvrďte

„Luk/Hol“ v obrázku znamená dopoledne Luk, odpoledne Hol.
Jeden lékař nemůže mít JIP a Konz ve stejném půldni.
Lékař, který má ten den službu, přes den normálně pracuje.
Na oddělení jdou všichni zbývající přítomní lékaři s kompetencí Oddělení, kteří nemají JIP.
Možnosti, jak pokračovat

Pošlete ukázku své tabulky služeb a udělám přímý import v jejím formátu. Zatím funguje vložení přes schránku nebo xlsx se sloupci den / starší / mladší.
Aplikace by mohla navrhovat i celé služby podle přání lékařů. Zatím umí jen „Doplnit prázdné služby“.
Když aplikaci umístíte na intranet nebo web, načtou se z Google odkazu i barvy.
Další varianta je Google Apps Script přímo v tabulce na Google disku.
Aplikace se upravuje ve složce src/ a pak se znovu sestaví příkazem python build.py.


