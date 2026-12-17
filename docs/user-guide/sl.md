# Pošiljanje paketov — navodila za uporabo

Navodila za osebje trgovine: kako nastavite prevoznike, pošljete paket, natisnete nalepko, obvestite kupca, spremljate dostavo in uredite vračilo. Vse se dela v administraciji trgovine.

Slike so iz vzorčne trgovine. Prevoznik »Demo« na slikah je namišljen; pri vas so na njegovem mestu vaši prevozniki.

[English version](en.md)

## Kaj omogoča kateri prevoznik

| | Pošta Slovenije | DPD | GLS | Express One |
|---|---|---|---|---|
| Pošiljka in nalepka | da | da | da | da |
| Preklic pošiljke | da | da | da | samo pred oddajo podatkov |
| Stanje dostave | ne | da | da | da |
| Nalepka za vračilo | ne | da | da (samo v Sloveniji) | ne |
| Prevzem pri kupcu | ne | da | da | ne |

## 1. Prva nastavitev

V levem meniju odprite **Nastavitve dostave**.

![Prevozniki in zavihek prevoznika](images/sl/01-carriers.png)

1. **Vklopite prevoznike**, s katerimi imate pogodbo — stikala so na vrhu. Izklopljen prevoznik nima zavihka in ga na naročilih ni.
2. **Odprite zavihek prevoznika** in vpišite podatke, ki ste jih dobili od njega (uporabniško ime, geslo, številke pogodbe). Polja z zvezdico (*) so obvezna.
3. Kliknite **Preveri povezavo**. Če piše »Povezava deluje«, so podatki pravi. Če ne, se izpiše razlog — najpogosteje napačno geslo.
4. Kliknite **Shrani** (zgoraj desno). Pod imenom prevoznika se mora izpisati **Pripravljen**.

Dobro je vedeti:

- **Geslo se po shranjevanju ne prikaže več** — vidite samo pike. Za zamenjavo vpišite novo geslo; pik se ne dotikajte, če gesla ne menjate.
- **Sivo besedilo v praznem polju** pove, od kod pride vrednost, če polje pustite prazno (na primer »Privzeto: …« ali »Nastavljeno v okolju«). Takega polja ni treba izpolniti.
- **Testno okolje**: dokler pri prevozniku piše »Testno okolje«, pošiljke in nalepke niso prave. Pred prvo pravo pošiljko v polju *Okolje* izberite produkcijo in shranite.
- **Naslov trgovine vpišete enkrat**, na zavihku *Splošno* (Naslov pošiljatelja); pod vsakim poljem piše, čemu služi. Pri prevozniku, ki potrebuje naslov pošiljatelja (GLS), je vklopljeno **Uporabi naslov pošiljatelja z zavihka Splošno** in pod tem je izpisan naslov, ki se uporablja. Izklopite ga samo, če paketi k temu prevozniku odhajajo z drugega naslova — takrat se prikažejo polja za ločen naslov.
- Če pod prevoznikom piše **Manjkajo podatki (3)**, toliko obveznih polj še ni izpolnjenih. Odprite njegov zavihek — tam so polja našteta.

## 2. Nalepke in tiskalnik

Na zavihku **Splošno** izberete, kako se nalepke tiskajo.

![Nastavitve nalepk](images/sl/02-labels.png)

| Format | Za kaj |
|---|---|
| **A5** | Ena nalepka na svojem listu A5 (samolepilni listi A5) |
| **A5 × 2** | Navaden pisarniški tiskalnik in listi A4 z dvema nalepkama A5: dve nalepki na en list. Pri eni sami nalepki ostane druga polovica prosta — list obrnite in ga uporabite še enkrat |
| **A6** | Termalni tiskalnik nalepk (10 × 15 cm) |
| **A4** | Do štiri nalepke na enem listu A4 s samolepilnimi nalepkami |

- **Rob okoli nalepke** povečajte, če tiskalnik odreže rob.
- **Natisni testno nalepko** natisne vzorec brez pošiljke. Tako preverite papir in tiskalnik: okvir mora biti natisnjen cel.
- **Privzeti prevoznik** je tisti, ki je na naročilu izbran vnaprej.
- **Naslov pošiljatelja** je naslov vaše trgovine. Potreben je za naročilo prevzema in za vračila; z iskalnikom *Poišči naslov* ga izpolnite hitreje.

Vsaka nalepka se ob prvem tisku shrani, zato jo lahko pozneje natisnete znova.

## 3. Pošiljanje paketa

Odprite naročilo. Na vrhu je okvir **Pošiljka**.

![Nova pošiljka](images/sl/04-new-shipment.png)

1. Preverite **prevoznika**, **vrsto pošiljke** in **maso paketa** v gramih. Maso popravite, če ste paket stehtali.
2. Pri plačilu po povzetju je **odkupnina** že označena in znesek vpisan. Preverite ga.
3. Naslov kupca vidite v vrstici **Naslovnik**; kliknite jo, če ga je treba popraviti.
4. Kliknite **Ustvari pošiljko in nalepko**.

Če prevoznik podatke zavrne, se nad gumbom izpiše razlog (na primer manjkajoča hišna številka ali telefon). Popravite in poskusite znova.

Ko je pošiljka ustvarjena, se pokaže številka za sledenje:

![Ustvarjena pošiljka](images/sl/07-shipped.png)

- **Natisni nalepko** odpre okno za tiskanje v formatu vaše trgovine. Gumbi *PDF A5*, *2× A5 na A4*, *A6* in *4× na A4* odprejo nalepko v drugem formatu.
- **Sledenje** odpre stran prevoznika za ta paket.
- **Prekliči pošiljko** jo prekliče pri prevozniku; nalepka potem ne velja več. Uporabite, če paketa ne boste poslali ali je v podatkih napaka.

## 4. Obvestilo kupcu

Kliknite **Pošlji številko za sledenje kupcu**. Kupec dobi e-pošto s številko in povezavo za sledenje, v jeziku svojega naročila. Ko je poslano, se pod gumbom izpišeta datum in naslov.

Videz te e-pošte je na zavihku **E-pošta** v Nastavitvah dostave:

![Predogled e-pošte](images/sl/03-email.png)

- Na desni je **predogled**, ki se osveži, ko spremenite polje. Zgoraj izberete jezik ter pogled za računalnik ali telefon.
- Z **Pošlji test** pošljete to sporočilo na svoj naslov in preverite, ali res prispe in kdo je naveden kot pošiljatelj.
- Če je na vrhu zavihka opozorilo, da trgovina uporablja lastno predlogo, videz določa razvijalec; polja za barve in logotip nanjo ne vplivajo.

## 5. Več naročil naenkrat

V seznamu naročil označite naročila (kvadratki na levi) in kliknite **Pošiljke za izbrana naročila**.

![Pregled izbranih naročil](images/sl/05-bulk-review.png)

1. V preglednici za vsako naročilo preverite prevoznika, storitev, maso in število paketov. Vse lahko v vrstici spremenite.
2. Naročilo, ki ga ne želite poslati, odznačite na levi.
3. Kliknite **Ustvari pošiljke**. Pošiljke nastanejo ena za drugo; v stolpcu *Stanje* vidite številko ali razlog, zakaj ni uspelo.
4. Kliknite **Natisni nalepke** — vse nalepke dobite v enem dokumentu.

![Ustvarjene pošiljke](images/sl/06-bulk-created.png)

Naenkrat lahko obdelate največ 100 naročil. Vsaka ustvarjena pošiljka je prava pošiljka pri prevozniku, zato prvič poskusite z enim ali dvema naročiloma.

## 6. Stanje dostave

Pri prevoznikih, ki to omogočajo, je na naročilu vrstica **Stanje dostave** (na primer *Na poti*, *V dostavi*, *Dostavljeno*, *Težava pri dostavi*). Z **Osveži stanje** ga preverite takoj. Če je v vaši trgovini nastavljeno samodejno preverjanje, se stanje osvežuje samo, nekajkrat na dan.

Pri Pošti Slovenije stanja dostave tukaj ni; uporabite gumb **Sledenje**.

## 7. Vračila

Ko kupec želi vrniti blago, odprite njegovo naročilo. Pod pošiljko je razdelek **Vračilo** (samo pri prevoznikih, ki vračila omogočajo).

- **Ustvari nalepko za vračilo** — nastane nalepka, ki jo kupec nalepi na paket in ga odda na prevzemnem mestu prevoznika. Z **Pošlji nalepko kupcu** jo dobi po e-pošti kot priponko; lahko jo tudi natisnete (*Nalepka za vračilo (PDF)*).
- **Naroči prevzem pri kupcu** — kurir pride po paket na kupčev naslov. Pri nekaterih prevoznikih številko paketa dodelijo šele ob prevzemu.

![Ustvarjeno vračilo](images/sl/08-return.png)

Za eno naročilo je mogoče eno vračilo. Vračila morajo biti dogovorjena v vaši pogodbi s prevoznikom.

## 8. Prevzem paketov in popis

Nad okvirjem Pošiljka sta povezavi, kadar ju prevoznik omogoča:

- **Naroči prevzem** — naročite kurirja, da pride po pakete v trgovino. Izberete dan, uro in število paketov.
- **Popis danes** — seznam danes oddanih paketov, ki ga natisnete za prevoznika.

## Če kaj ne dela

| Kaj vidite | Kaj storite |
|---|---|
| Prevoznika ni na naročilu | V Nastavitvah dostave preverite, ali je vklopljen in ali pod njim piše »Pripravljen« |
| »Geslo je treba vpisati znova« | Na zavihku prevoznika znova vpišite geslo in shranite |
| »Povezava ni uspela« | Preverite uporabniško ime in geslo; če sta prava, je morda prevoznikov sistem trenutno nedosegljiv — poskusite čez nekaj minut |
| Prevoznik zavrne pošiljko | Preberite razlog nad gumbom; največkrat manjka hišna številka, telefon ali masa |
| Nalepka je odrezana ali premaknjena | Na zavihku Splošno povečajte rob ali izberite drug format in natisnite testno nalepko |
| Kupec ni dobil e-pošte | Preverite njegov e-naslov na naročilu; z gumbom »Pošlji test« preverite, ali pošta iz trgovine sploh prihaja |
| Stikal, gumbov ali predogleda ni na zaslonu | Sporočite razvijalcu — po nadgradnji je treba osvežiti nastavitve administracije |
