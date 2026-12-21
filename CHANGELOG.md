# Wat er verandert

Per versie, in gewone taal. Welke versie jij draait staat onderin het paneel dat opengaat
als je in de balk op **Alles gereed** klikt.

## Nog niet uitgebracht

**Momenten zoeken op deze computer.** Onder Instellingen staat **Momenten zoeken**, waar eerst
Sleutel van Claude stond. Je kiest er wie de preek doorleest: Claude, of een model op je eigen
computer. Bij dat laatste zegt de app eerst of de computer er zwaar genoeg voor is. Daarna haalt
één knop op wat nog ontbreekt, met een balk erbij, en probeert het model één keer uit. Pas als het
antwoord geeft, neemt het over. Terug naar Claude kan met één klik en je sleutel blijft staan.
Dezelfde keuze staat in het welkom. Voorheen moest je hiervoor zelf Ollama installeren en
config.env aanpassen.

**Een lokaal model leest nu de hele preek.** Wie al met Ollama werkte, liep bij een gewone preek vast
op de melding dat Ollama niet antwoordde. Ollama maakt op de meeste computers standaard ruimte voor
een korte tekst en weigert een langere. De app vraagt nu om genoeg ruimte. Ook zegt hij het als het
model ontbreekt of als er te weinig geheugen vrij is, en Stoppen werkt meteen.

**Korte voorstellen vallen niet meer weg.** Een klein lokaal model wijst vaak één sterke zin aan, en
zo'n voorstel was te kort voor een clip. De app gooide het zonder melding weg, soms alle voorstellen
tegelijk. Nu neemt hij de zinnen ervoor en erna mee en zet dat bij het moment. Levert een preek echt
niets op, dan staat dat er.

**Clips van deze dienst.** De gemaakte clips staan in een lijst met een beeld uit de clip ervoor.
Klikken kan overal op de regel, hier en in de andere lijsten in de app.

## 0.20.0 — pilot

**Dienst en Clip.** De twee plekken in de balk heten nu **Dienst** en **Clip**, met een pijltje
ertussen, in de volgorde waarin het werk gaat. Uit een dienst komen momenten, en een moment wordt
een clip. Onder de oude namen Hele dienst en Losse clip leek het alsof je moest kiezen tussen
twee manieren van werken. Een clip die je uit een dienst knipte stond bovendien onder *losse*.
Heb je al een kort stuk video zonder dienst eromheen, sleep het dan bij **Clip** neer; de
startpagina van **Dienst** wijst daar ook naartoe.

**Een andere dienst kiezen.** Boven een geopende dienst staat **← Alle diensten**. Daar kom je op
de startpagina, met bovenaan de diensten waar je al aan werkte en daaronder de diensten van je
kerk op Kerkdienstgemist. Een dienst die je al binnenhaalde staat in die lijst als **Al binnen**,
met **Openen** in plaats van **Ophalen**. Boven een clip uit een dienst staat **← Terug naar de
dienst**. De knop met de opties van een dienst heet nu **Opties voor deze dienst**, zodat hij
niet meer hetzelfde heet als het menu Instellingen in de balk.

**Lettertypen.** Roboto, Open Sans en Barlow Condensed leken te veel op de lettertypen ernaast.
Ervoor in de plaats kwamen Bitter, een stevige letter met schreef die goed leest over een druk
beeld, en het handgeschreven Caveat. Voor een citaat is er Courier Prime, een typemachine. Ondertitels en
eindschermen die een van de oude gebruikten, krijgen vanzelf Inter of Oswald. In de keuzelijst
staat elk lettertype in zijn eigen letter, onder een kopje dat zegt wat voor letter het is.

**Kerk en huisstijl.** Het venster dat Merk instellen heette, heet nu **Kerk en huisstijl**. Een
kerk denkt niet in merken. Diensttijden en namen typ je nu één voor één, met Enter erachter. In de
oude velden verdwenen een komma en een spatie zodra je ze typte, dus "Dirk de Bree" werd
"DirkdeBree" en een tweede diensttijd ging alleen met plakken. Voor Kerkdienstgemist plak je het
adres van de pagina van je kerk; de app haalt het nummer eruit en laat meteen zien welke kerk
erbij hoort. Bovenin staan gewone tabbladen, met korte namen. Wie het venster sluit met
wijzigingen die nog niet zijn opgeslagen, krijgt eerst de vraag of dat de bedoeling is. De
keuze tussen meerdere kerken staat er alleen nog als er meer dan één is. Heeft een tabblad
wijzigingen die nog niet zijn opgeslagen, dan staat er een stip achter, en naast **Opslaan** lees
je welke tabbladen het zijn.

**Ondertitels.** Kerk en huisstijl heeft een tabblad **Ondertitels**. Wie wil weten hoe de
ondertitels eruitzien, zoekt eerst onder Instellingen, en daar stonden ze niet. Je vond ze pas in
een clip, onder Stijl. Wat je in het tabblad kiest, krijgt elke nieuwe clip, en clips zonder video
gaan mee. Moet één clip er anders uitzien, dan regel je dat nog altijd in die clip.

**Woorden en Delen.** De voorbeelden in de lege velden bij Woorden lazen als namen die er al
stonden. Er staat nu Bijvoorbeeld voor, en onder de naam van elke lijst een regeltje over wat erin
hoort. Voorgangers die al bij je diensten staan, voeg je met één klik toe. Vaste hashtags typ je
bij Delen los, zoals de diensttijden. Het hekje zet de app er zelf voor.

**Sleutel van Claude.** Onder Instellingen staat **Sleutel van Claude**. Koos je bij het welkom
voor Doe ik later, dan plak je de sleutel die je per mail kreeg voortaan daar. Hij wordt eerst
uitgeprobeerd. Zolang er geen sleutel is, staat er een rode stip bij Instellingen en geeft het
gereedheidspaneel een knop **Sleutel invullen**. De meldingen stuurden je hiervoor naar config.env,
in Kladblok.

**Ruimte vrijmaken.** Het venster heet nu net als het menu-item. Een clip zegt uit welke dienst hij
komt; drie versies van één fragment leken anders precies hetzelfde. De knop voor alles ouder dan
vier weken staat er alleen als hij ook iets vrijmaakt. Escape sluit het venster, net als een klik
ernaast.

**Eerste stappen opnieuw.** Instellen opnieuw liep vast op een lege pagina. Het heet nu **Eerste
stappen opnieuw** en opent het welkom weer, met wat je eerder invulde er al in.

**Eindscherm.** Je bewerkt het eindscherm nu op het scherm zelf. Klik op een tekst en typ,
precies waar je klikte. Slepen verplaatst hem, ook naar links of rechts. Een dubbelklik op een
lege plek geeft nieuwe tekst. Naam, diensttijden en Instagram staan als labels naast het
scherm, met wat er bij Gegevens is ingevuld; sleep er een naar een lege plek, of midden in een
tekst, achter "Elke zondag" bijvoorbeeld. Accolades typt niemand meer. De regelkaarten zijn
weg, en met hen het lettertype per regel, hoofdletters, letterafstand en de hoogte in cijfers.
Wie een tekst kiest, krijgt een klein balkje voor grootte, kleur, vet en weghalen. Het logo
sleep je ook op zijn plek.

**Clips van een dienst.** De gemaakte clips zaten ingeklapt in de balk onderaan, achter één
regel tekst. Ze hebben nu een eigen blok boven de dienst, met een kaart per fragment en een
knop **Bewerken**. Na het maken schuift de pagina erheen. De nieuwe hebben een groene rand.
Onderaan staat alleen nog wat er te doen is: hoeveel fragmenten je koos, en **Maak 3 clips**
waar eerst **Gekozen fragmenten verwerken** stond. Heb je niets gekozen en zijn er al clips,
dan verdwijnt die balk.

**Voorganger.** Op de kaart van een dienst staat **+ Voorganger**. Wie je daar invult, staat
daarna bij **Verder met een dienst** en in de lijst van Kerkdienstgemist. Veel kerken laten
dat veld op Kerkdienstgemist leeg, en dan heet elke week Kerkdienst ochtend. Het veld stelt
de namen voor die bij Woorden staan of die je eerder gebruikte. Het zoeken naar momenten
krijgt de naam ook mee.

**Verkeerd verstane woorden.** Na het uitschrijven leest Claude de ondertitels van een clip nog
een keer, met de zinnen eromheen, en verbetert een woord dat duidelijk verkeerd verstaan is. Dat
gebeurde alleen bij clips uit een dienst. Een losse clip krijgt het nu ook, net als een clip die
je in de editor opnieuw laat uitschrijven. Staat hetzelfde verkeerde woord twee keer in een
regel, dan worden beide verbeterd. Een lange clip mag meer verbeteringen krijgen dan een korte.
Claude let ook op woorden die niet bestaan, en op Engelse woorden die op zijn Nederlands zijn
opgeschreven.

## 0.19.0 — pilot

**De preek aanwijzen staat standaard aan.** Een kerk haalde een dienst op bij Kerkdienstgemist
en zag de hele dienst uitgeschreven worden, terwijl alleen de preek nodig was. Het vinkje stond
uit en zat onder de lijst met diensten, voorbij de knoppen **Ophalen**. **Zelf de preek
aanwijzen** staat nu aan en zit boven de lijst, onder de tabbladen voor de bron. De regel eronder
zegt wat er gebeurt, aan of uit. Tijdens het ophalen blijft het vinkje te zien, dus je kunt het
nog omzetten terwijl de opname binnenkomt.

Een opname korter dan drie kwartier is waarschijnlijk alleen de preek. Die wordt meteen
uitgeschreven. Wacht de app op jou, dan staat **Alleen de preek uitschrijven** bovenaan, en de
knop noemt wat hij doet: **Preek uitschrijven**, **Hele opname uitschrijven** of **Uitschrijven**.

**Een titel bij elke post.** Bij de teksten voor het delen schrijft Preekstof nu ook een titel
voor YouTube, één korte zin, en één woord als kop. Instagram en Facebook beginnen met dat woord
in hoofdletters en een punt erachter, zoals veel kerken hun posts openen: GENADE · en dan de
tekst. Wie dat niet wil zet het uit onder **Vaste regels bij elke post**, of in **Merk instellen**
bij **Delen**.

Er is een tabblad **YouTube** bij gekomen. Daar staat de titel in een eigen veld met een teller
en een eigen kopieerknop, met de beschrijving, de link en drie tags eronder. De titel pas je aan
zoals de andere teksten. Teksten die al gemaakt waren krijgen de titel van de clip als titel
voor YouTube.

**Een rustiger einde.** De spreker gaat in een halve tel over in het eindscherm en de stem sterft
mee weg. Eerst was dat een harde knip, soms midden in de galm. De laatste seconde loopt naar
zwart, beeld en geluid samen. De muziek zakt gelijkmatig weg en valt niet meer pas in de laatste
halve seconde stil. Zonder eindscherm krijgt de stem een heel korte fade, tegen een tik aan het
eind.

## 0.18.0 — pilot

**Een rustiger scherm.** Er stond veel tegelijk in beeld. De drie knoppen rechts in de balk
zitten nu samen onder **Instellingen**, en de systeemcontrole gaat niet meer vanzelf open.

Bij een hele dienst klapt de kaart van de dienst in tot één regel zodra er fragmenten zijn.
Daar staan **Instellingen** en **Andere dienst kiezen**. De tijdlijn en de speler blijven links
in beeld terwijl je rechts door de fragmenten scrolt.

Bij een losse clip staan de panelen in vier tabbladen: **Ondertitels**, **Beeld**, **Stijl** en
**Muziek**. De app onthoudt welk tabblad open stond. De muzieklijst klapt in tot het nummer dat
je koos, en op een laag scherm wordt het voorbeeld kleiner zodat de knoppen eronder te zien
blijven.

Elke optie zegt in één regel wat hij doet. Waarom, staat achter **Uitleg**.

Wat de zoektocht aanraadt heet nu **voorgesteld**. De rest staat onder **Ook gevonden, niet
voorgesteld**.

## 0.17.0 — pilot

**Een omslag bij elke clip.** Elk platform laat één stilstaand beeld zien voordat de video
speelt. Kies je dat op het platform zelf uit de video, dan is het vaak vaag: midden in een woord
of een gebaar. In het venster na **Video maken** staat nu **Omslag**. Preekstof kijkt de clip
door en zet de momenten klaar waarop de spreker het scherpst in beeld is, hooguit vijf. Klik er
een aan en download hem, in dezelfde formaten als de video.

De omslag komt uit de opname zelf, dus scherper dan een beeld uit de gemaakte video. Het
beeldkader en de kleur zijn die van de clip, en het logo staat op dezelfde plek. Er staat geen
ondertitel overheen.

Staat het goede moment er niet tussen, klap dan **Zelf een moment kiezen** open. Met de schuif
loop je door de clip, beeld voor beeld als je wilt.

Bij het plaatsen kies je het bestand als omslag of thumbnail. Instagram en Facebook laten je bij
een Reel een eigen beeld uploaden. Bij YouTube Shorts kan dat nog niet bij elk account.

Verschuif je later het beeldkader of kies je een ander logo, dan zegt het venster dat de omslag
van daarvoor is.

## 0.16.0 — pilot

**Alleen de preek uitschrijven.** Uitschrijven is het langste wachten, en het meeste daarvan gaat
naar zang en mededelingen waar toch geen clip uit komt. Je kunt nu aanwijzen waar de preek zit.
Op de kaart van de dienst staat **Alleen de preek uitschrijven**: zoek in de speler het begin
van de preek, klik op **Preek begint hier**, en doe hetzelfde voor het einde. De computer
luistert dan alleen naar dat deel. Een preek van een half uur uit een dienst van anderhalf uur
is in een derde van de tijd uitgeschreven.

Je hoeft de preek er dus niet meer zelf uit te knippen in een ander programma. De opname blijft
heel, en de clips worden nog steeds uit de opname zelf gesneden.

Normaal begint het uitschrijven vanzelf zodra de opname binnen is. Wil je eerst de preek
aanwijzen, vink dan op het startscherm **Eerst aanwijzen waar de preek zit** aan. De app wacht
dan op jou en onthoudt dat voor de volgende zondag. Is het uitschrijven al begonnen, klik dan op
**Stoppen**, wijs de preek aan en klik op **Uitschrijven**.

In de balk van de dienst is grijs gestreept wat niet is uitgeschreven. Wil je toch de hele
dienst, klik dan op **Toch de hele opname** en schrijf opnieuw uit.

**Stoppen blijft gestopt.** Stopte je het uitschrijven direct na het binnenhalen van een opname,
dan begon het meteen opnieuw.

## 0.15.2 — pilot

**Een clip met een hook klinkt nu ook op YouTube goed.** Na het uploaden klonk de eerste seconde
als een robot en viel het geluid daarna even weg. Op je eigen computer hoorde je daar niets van.
Het geluid in het bestand was goed, de tijd die erbij stond klopte niet: de eerste drie seconden
stonden op elkaar gepropt. Een speler op je computer kijkt daar niet naar, YouTube wel.

Clips met een hook die je al gemaakt had, hebben de fout nog. In het venster na **Video maken**
staat er nu "Gemaakt vóór je laatste wijziging aan de clip" bij. Klik daar op **Opnieuw maken**
voordat je zo'n clip plaatst. Clips zonder hook waren altijd goed.

De proef onderin het gereedheidspaneel kijkt voortaan ook of het geluid op de goede tijd staat,
en zegt het als dat op jouw computer misgaat.

**Deze opname is alleen de preek.** Wie zelf de preek al uit de dienst had geknipt, kreeg maar
een deel ervan doorzocht. Preekstof zocht in de preek naar een welkom, mededelingen en een zegen
en liet die stukken liggen. Bij de dienst staat nu een vinkje **Deze opname is alleen de preek**.
Staat het aan, dan telt alles mee wat er gezegd wordt. Bij een opname korter dan drie kwartier
staat het vanzelf aan, en je zet het uit als het toch een hele dienst is. Had je al gezocht,
klik dan op **Opnieuw zoeken**.

## 0.15.1 — pilot

**Een sleutel aanvragen.** Wie bij de eerste start nog geen sleutel voor Claude heeft en geen
account met tegoed wil regelen, vraagt er nu een aan met een knop. Er gaat een mail naar
Preekstof met de vragen er al in. De sleutel komt per mail terug, met een eigen maandlimiet per
kerk, en die plak je in hetzelfde scherm.

## 0.15.0 — pilot

**Nieuwe muziek: 25 nummers van Scott Buckley.** Rustige, bezinnende en hoopvolle muziek,
vooral piano en strijkers, gekozen om onder een preek te passen. Ze vervangen de zes nummers
die er eerst in zaten. Scott Buckley geeft zijn muziek vrij onder CC BY 4.0, op voorwaarde dat
hij in de beschrijving van de post genoemd wordt. Kies je een van zijn nummers, dan zie je in
het muziekpaneel welke regel dat is, en Preekstof zet die regel zelf onder de teksten voor
Instagram, Facebook en WhatsApp. Ook onder een tekst die je zelf hebt aangepast.

Had een clip een van de oude nummers, dan zegt het muziekpaneel dat het nummer er niet meer
is. Kies een ander, anders wordt de clip zonder muziek gemaakt.

## 0.14.0 — pilot

**Elke clip kan beginnen met een hook.** Vooraan zegt de predikant de kern, in één zin of in
twee of drie achter elkaar als de kern pas samen staat. Na een korte witte flits begint de clip
bij het begin. Wie voorbij scrolt, hoort zo meteen waar het om gaat.

Preekstof kiest de hook zelf uit de clip, op het moment dat de ondertitels worden uitgeschreven,
en zet de andere stukken die hij goed vond eronder. Bevalt de keuze niet, dan speel je die af en
neem je er een met één klik. Wil je nog meer, dan vraag je om andere zinnen; wat je al gezien
hebt komt dan niet terug. Staat het er niet tussen, zet dan **Zelf kiezen** aan en klik in de
tekst van de clip het eerste en het laatste woord aan. Je ziet meteen hoe lang de hook wordt, en
de app zegt het als hij erg kort of lang is of begint met een woord als "dat".

Clips die al gemaakt waren, blijven zoals ze waren tot je er zelf een hook bij zet.

## 0.13.4 — pilot

**Kerkdienstgemist en het volgen van de spreker werken nu ook in de Mac-app.** De zip deed
het al, de app niet. De app vroeg bij het opstarten eerst aan zichzelf of er nog een eerdere
Preekstof draaide, en die eerste vraag legde vast hoe alle latere verbindingen gecontroleerd
werden, nog voordat de goede controle klaarstond. Nu staat die controle als allereerste klaar.

## 0.13.3 — pilot

**Kerkdienstgemist en het volgen van de spreker werken nu echt op de Mac.** De vorige
versie loste het maar half op. De Mac controleert de beveiliging van een website nu zelf,
net als Safari. Lukte het in Safari, dan lukt het nu ook in Preekstof.

**Het startscherm blijft niet meer hangen.** Startte de app snel, dan bleef het venster soms
op "Preekstof start" staan tot je hem opnieuw opende.

**De app begint op het startscherm.** Hij opende bij elke start de dienst waar je de vorige
keer mee bezig was. Herlaad je de pagina terwijl de app open is, dan blijf je wel waar je was.

## 0.13.2 — pilot

**Kerkdienstgemist werkt weer in de Mac-app.** De app kon niet nagaan dat hij echt met
kerkdienstgemist.nl praatte en meldde daarom "geen verbinding", terwijl de site gewoon online
was. Hetzelfde hield de controle op updates en het ophalen van het model voor het volgen van
de spreker tegen. Gaat het toch mis met het certificaat, dan zegt de app dat nu ook zo.

**Mappen stond soms ten onrechte op rood** in het gereedheidspaneel, als twee controles
tegelijk liepen.

## 0.13.1 — pilot

**Minder verbeteren in de ondertitels.** Preekstof leest de ondertitels van een fragment nu na
met een stukje van de dienst eromheen: wat er vlak ervoor en erna gezegd werd, en de namen die
in de dienst vaker vallen. Daardoor gaan ook gewone woorden goed die in de zin geen betekenis
hadden, en verdwijnen vreemde namen waar de spreker iets heel anders zei. Een naam verzint hij
niet: die moet in de woordenlijst staan, in de dienst vallen of uit de Bijbel komen. Je ziet
in de editor gewoon de goede tekst.

**Geen melding meer over het zwarte venster.** De app op Windows meldde bij elke start dat het
zwarte venster nog oude code draaide, terwijl er geen zwart venster was.

## 0.13.0 — pilot

Preekstof is nu ook een gewone app. Op een Mac met Apple-chip installeer je hem uit
`Preekstof.dmg`, op Windows met `Preekstof-Setup.exe`, en daarna opent hij in een eigen venster.
Geen zwart venster ernaast, geen browser, en niets anders dat je eerst moet installeren:
FFmpeg zit erin.

Installeren gaat zoals bij elke app. Op de Mac sleep je Preekstof naar Programma's, op Windows
klik je een paar keer op Volgende, zonder wachtwoord van de beheerder. De eerste keer vragen de
Mac en Windows of je de app vertrouwt, omdat hij niet uit een winkel komt; de downloadpagina
laat zien waar je klikt. Je eigen werk blijft in de map `Preekstof` in je persoonlijke map,
ook als je de app verwijdert of opnieuw installeert. Bijwerken is de nieuwe versie over de
oude heen installeren; de app zegt wanneer er een is.

De zips blijven: met Preekstof in de browser, en als enige manier op een Mac met Intel-processor.

**Een apostrof in een mapnaam brak elke clip.** Staat je werk in een map met een apostrof,
zoals bij een gebruikersnaam als O'Brien, dan mislukte elke clip en elk eindscherm met een
foutmelding over het filter. Dat werkt nu, in de app en in de browser.

## 0.12.0 — pilot

Uitschrijven werkt weer op de Mac. Wie 0.11.0 op een Mac installeerde, kreeg bij elke dienst een
foutmelding over `metadata_errors` voordat er een woord gehoord was.

De download voor de Mac haalt bij de eerste start een onderdeel voor het geluid op, en kreeg de
nieuwste versie. Die kende een instelling niet meer die het spraakmodel meegeeft. De app leest het
geluid nu zelf in, dus dat onderdeel doet bij het uitschrijven niet meer mee, en het blijft
bovendien op een versie die werkt. Bijwerken gaat vanuit de app: klik in de balk op **nieuwe
versie** en dan op **Bijwerken**.

Voordat een versie online komt, schrijft elke download op een echte Windows-computer en op twee
echte Macs nu ook een zin uit. Daar zat deze fout, en daar werd niet naar gekeken.

## 0.11.0 — pilot

Een gemaakte video is nog geen geplaatste video. Deze versie gaat over de stap daartussen.

**Na Video maken opent Klaar om te delen.** Daar staat de clip, en ernaast wat je ermee kunt.
Het venster komt later terug onder **Delen en downloaden**, op de plek waar eerst alleen een
downloadlink stond.

**Dezelfde clip in drie vormen.** Staand 9:16 voor Reels, Shorts, TikTok en een WhatsApp-status.
Tijdlijn 4:5 voor Facebook en de tijdlijn van Instagram, waar een staande video wordt afgekapt.
Vierkant voor Facebook op de computer, de website en de nieuwsbrief. Het is steeds dezelfde clip:
de ondertitels, het beeldkader, het volgen van de spreker, het logo en de muziek gaan mee. In de
bredere vormen komt er meer van de kerk naast de spreker in beeld, en de ondertitels staan lager,
omdat er in een tijdlijn niets over de video heen ligt. De afsluiter wordt voor elke vorm opnieuw
getekend, met logo en regels in het midden. Een vorm die nog niet gemaakt is, laat meteen zien hoe
het beeld erin valt. Maken is één klik, en met **Voortaan altijd meemaken** gebeurt het daarna bij
elke clip vanzelf.

Wie na het maken nog een woord verbetert, ziet bij de vormen van daarvoor staan dat ze van vóór
die wijziging zijn.

**De tekst onder de post staat klaar.** Claude schrijft er drie: een korte voor Instagram, een
met iets meer context voor Facebook en een zin of twee om door te sturen via WhatsApp. Het
schrijft alleen de tekst zelf. Wat eronder hoort zet de app erbij, uit wat jullie één keer
instellen: de link naar de hele dienst met jullie vaste hashtags, en het bijbelgedeelte als de clip
er een noemt. Een link die een taalmodel zelf opschrijft kan verkeerd zijn, en een verkeerde link
onder een post van de kerk is erger dan geen link.

Wat Claude schrijft wordt nagelopen. Een citaat moet woord voor woord in de clip staan. Een
bijbeltekst moet in de clip genoemd zijn, of in wat jullie over de dienst invulden, en een
hoofdstuk of vers dat niemand uitsprak valt weg. Kopiëren is één knop. Wat je zelf aanpast blijft
staan.

Of een post je of u zegt, kies je in het venster zelf. Daar staan ook de vaste hashtags en de
link naar de diensten, en later vind je ze terug onder **Merk instellen → Delen**. Kost ongeveer een
tiende cent per clip. Zonder sleutel, of met `WRITE_POSTS=0` in config.env, maakt de app een
eenvoudige tekst uit de titel van de clip.

**Muziek kies je op het gehoor.** Elke track staat in een lijst met een afspeelknop ernaast.
Die speelt de eerste vijftien seconden, want daar begint de muziek ook onder je clip, en komt
zacht op en gaat zacht weg. Er speelt er steeds één tegelijk, en naast de naam staat hoe lang de
track duurt.

Er komt nu ook een standaardbibliotheek mee met de app: muziek die elke kerk meteen kan
gebruiken, onder **Standaard** in de lijst. Eigen muziek uploaden kan daarnaast, en staat onder
**Eigen muziek**. Een eigen nummer gooi je weg met het kruisje; de standaardnummers blijven staan.

**Ondertitels en logo stel je één keer in.** Wie vijf clips uit een dienst haalde, moest bij elke
clip opnieuw de letter, de kleur en het logo kiezen. Clips uit een dienst kregen de stijl van het
merk niet eens mee. Wat je nu in één clip verandert, gaat mee naar de andere clips die nog niet
gemaakt zijn, en elke nieuwe clip begint ermee. Een clip die al een video heeft blijft zoals hij
is. Moet één clip er anders uitzien, vink dan **Alleen voor deze clip** aan.

**Begin en einde bijstellen gaat op het gehoor.** Onder **Begin en einde bijstellen** staan de
woorden rond de knip, met een gouden streep op de plek waar hij nu valt. Klik op een woord en de
clip begint of eindigt daar, met een ademhaling ruimte zodat het woord niet wordt afgekapt. Met
**‹ zin** en **zin ›** spring je naar het vorige of volgende zinseinde. Na elke verandering hoor
je meteen de laatste drie seconden tot de knip, of de eerste drie erna, en de speler stopt precies
waar de clip ophoudt. Valt de knip midden in een woord, dan staat dat erbij.

**De clips van een dienst staan overzichtelijk onderin.** De balk onderaan liet de klaarstaande
clips zien als een rij titels waar je zijwaarts doorheen moest scrollen, en een fragment dat je
twee keer verwerkte stond er twee keer in, met dezelfde titel. Nu staat er hoeveel fragmenten
klaar zijn, en **Bekijken** opent een lijst met één regel per fragment, in de volgorde van de
dienst. Is een fragment vaker verwerkt, dan staan de versies onder de titel, de nieuwste bovenaan,
met begin en einde erbij. Twee versies met precies hetzelfde begin en einde staan zo gemarkeerd. Een
oude versie gooi je daar weg met **Weghalen**. Bij het fragment zelf staat nu ook dat het verwerkt
is, met een knop naar de clip, en wie het nog een keer kiest leest wat er dan gebeurt.

**Scherper beeld bij het uitsnijden.** Een staande video uit een brede opname is altijd een
vergroting. Uit een opname van 1280×720, zoals Kerkdienstgemist die vaak levert, wordt elke pixel
2,7 pixels in de clip, nog voor er ingezoomd wordt. De app rekte dat beeld op de eenvoudigste
manier op. Nu gebruikt hij een nauwkeurigere methode, haalt hij eerst wat compressieruis weg en
verscherpt hij daarna een beetje, meer naarmate het beeld verder vergroot is. Op een echte opname
van 1 Mbit/s zijn haar, ogen en stof duidelijk scherper. Het maken duurt ongeveer 7% langer.

Automatisch inzoomen op een kleine spreker gaat minder ver: tot 2,7 keer vergroot in plaats van
3,2. Uit een 720p-opname wordt dan niet meer ingezoomd, uit 1080p tot ongeveer anderhalf keer.
Onder de zoomschuif staat hoe groot de opname is en hoe ver hij vergroot wordt. Wordt het zichtbaar
zacht, dan staat dat er in rood bij.

**Kleur en contrast worden verbeterd.** Veel opnames uit de kerk zijn vlak: er zit geen echt zwart
en geen echt wit in, en weinig kleur. De app meet nu per clip op twaalf beeldjes hoe donker en hoe
licht het beeld echt gaat, rekt dat op tot het volle bereik en geeft een flets beeld tot een vijfde
meer kleur. Een opname die het bereik al gebruikt blijft zoals hij is, en er is een grens zodat het
nooit overdreven wordt. De witbalans blijft van de camera: een gekleurd kleed of beamerlicht stuurt
een automatische witbalans de verkeerde kant op. De schakelaar staat onder **Beeldkader**, staat
voor nieuwe clips aan en geldt, net als de ondertitelstijl, voor al je clips die nog niet gemaakt
zijn. Het voorbeeld doet de correctie na; helemaal gelijk aan de video is dat niet. Clips die al
een video hebben blijven zoals ze gemaakt zijn.

Een AI-upscaler is ook geprobeerd. Die maakt randen strakker, maar gezichten worden wasachtig, en
op een gewone computer kost hij vier seconden per beeldje: een uur voor een clip van een halve
minuut. Die zit er dus niet in.

**De spreker volgen gaat rustiger.** Het kader zette in één keer op volle snelheid aan en stond
net zo abrupt weer stil, vaak met de spreker nog aan de rand, zodat de volgende beweging een
moment later al begon. Nu trekt het kader langzaam op, haalt de spreker terug naar het midden en
komt zacht tot stilstand. Wie rustig over het podium loopt, wordt in één doorgaande beweging
gevolgd. Een enkele keer dat het gezicht verkeerd gezien wordt, verschuift het kader niet meer.
Dit geldt voor clips die je vanaf nu maakt.

**Het eindscherm ziet eruit zoals in het instellingenvenster.** Drie dingen weken af. De tekst
stond in de video veel kleiner dan in het voorbeeld; in Poppins bijna de helft. Het kleurverloop
kreeg bij elke keer opnieuw maken een andere richting. En met een camerabeweging zoomden tekst en
logo mee, waardoor het leek alsof alles anders in beeld stond. Nu beweegt alleen de achtergrond,
en dat zie je ook in het voorbeeld. Tekst en logo blijven staan waar je ze neerzet.

Hetzelfde verschil in lettergrootte zat in het voorbeeld van de ondertitels. De video zelf
verandert daar niet, het voorbeeld wel: dat laat de ondertitels nu even groot zien als ze in de
video komen.

**Alle diensten van Kerkdienstgemist in de lijst.** De lijst met diensten van je kerk liet alleen
de tien nieuwste zien. Kerkdienstgemist geeft ze per tien, en onderaan staat nu **Oudere diensten
laden**, met hoeveel er in totaal staan. Zo kom je tot de oudste dienst die Kerkdienstgemist nog
bewaart. Bij Nieuwe Kerk Utrecht zijn dat er nu 26, terug tot april.

**Geen vastgelopen scherm meer na bijwerken zonder herstart.** Werk je de app bij terwijl het
zwarte venster openstaat, dan draait de server nog de oude code terwijl het scherm al nieuw is. De
balk die daarvoor waarschuwt keek alleen naar het versienummer, en dat verandert pas bij een nieuwe
release. Daardoor liep het bewerken van een clip vast op een melding over `on`. Nu vergelijken
scherm en server ook een vingerafdruk van de code, dus de balk verschijnt meteen, en de editor
loopt niet meer vast op een veld dat de oude server niet meestuurt.

**Een download per computer, met alles erin.** Voor Windows, voor een Mac met Apple-chip en
voor een Mac met Intel-processor is er nu een eigen download. Python en alle onderdelen zitten
erin, dus uitpakken en dubbelklikken is genoeg: geen Python installeren, geen tweede keer starten.
Een paar dingen mag de download van hun licentie niet meebrengen. FFmpeg en één onderdeel voor
het geluid haalt Preekstof bij de eerste start op, zoals het dat met FFmpeg altijd al deed. De
installatiepagina zegt per computer welke knop het is en waar je klikt als Windows of de Mac
waarschuwt dat ze de app nog niet kennen.

Elke download is voordat hij online gaat uitgepakt en gestart op een echte Windows-computer en op
twee echte Macs, via start.bat en start.command, tot en met een proefclip met ondertitel. Daarbij
kwamen twee fouten boven die elke Mac geraakt zouden hebben. De server met FFmpeg voor de Mac
weigerde de app. En na uitpakken met een dubbelklik was start.command geen programma meer maar
een tekstbestand. Allebei opgelost.

**Je eigen werk staat in een eigen map.** Diensten, clips, het merk, logo's, muziek, het
eindscherm, de woordenlijst en de sleutel staan voortaan in de map `Preekstof` in je
persoonlijke map, los van de app. De app zelf kan zo in zijn geheel vervangen worden zonder dat
er iets van jullie verdwijnt. Bij de eerste start van deze versie verhuist de app wat er in de
oude map stond, één keer, zonder iets te overschrijven, en zegt in het zwarte venster waar het
staat. Niet in Documenten: die map wordt op veel laptops door OneDrive of iCloud bijgehouden, en
een opname van een dienst is twee gigabyte.

**Bijwerken vanuit de app.** Is er een nieuwe versie, dan staat er in de balk **nieuwe versie**.
In het paneel daaronder staat in één regel wat er verandert, met een knop **Bijwerken**. Die
haalt de download voor deze computer op en controleert hem. Daarna start **Nu opnieuw starten**
de app opnieuw met de nieuwe versie, en het scherm laadt vanzelf opnieuw zodra die draait. Er
gebeurt niets zonder dat iemand op de knop drukt.

**Een rustiger eerste start.** Het zwarte venster spreekt Nederlands en toont bij het installeren
één regel die meeloopt, in plaats van bladzijden Engels. Wat er precies gebeurde staat in een
logbestand, en komt alleen op het scherm als het misgaat. Het spraakmodel, zo'n 460 MB, komt
binnen terwijl je de app verkent, en het paneel rechtsboven laat zien hoe ver het is. Bij de
eerste dienst hoef je er dan niet meer op te wachten.

**Onder de motorkap.** Het eindscherm werd vlak voor het maken van een video al die tijd niet
bijgewerkt; dat gebeurde alleen bij het opstarten en bij het opslaan van het merk. Dat klopt nu.
Windows weigert een video te vervangen die nog openstaat in een speler. De app wacht daar nu even
op, in plaats van een render van een minuut weg te gooien.

## 0.10.0 — pilot

Alles wat er sinds de eerste pilotversie bij kwam: de app draait nu ook op een computer
waar niemand iets op hoeft te installeren, hij zegt wat hij doet terwijl hij het doet, en
hij weigert werk waar de schijf te klein voor is.

**Je ziet welke dienst je kiest.** De lijst van Kerkdienstgemist stond vol met vier keer
"Morgendienst" onder elkaar. Nu staat er een beeldje uit de opname naast, en wie er
voorging als je kerk dat invult op je eigen pagina. Dat beeldje loopt mee naar binnen: het
blijft bij de dienst staan in de app, ook nadat de opname is opgeruimd. Wie voorging gaat
ook mee naar Claude, als naam en verder niets, dus namen worden beter verstaan.

**De ondertitels worden nog een keer nagelezen.** Een spraakmodel hoort klanken en schrijft
"de brief aan de eveneers", omdat het niet weet dat daar maar één woord kan staan. Nadat een
fragment netjes is uitgeschreven leest Claude de ondertitels één keer na, met de hele
woordenlijst erbij en zonder ruimtegrens. Hij mag alleen een woord vervangen door een woord
dat al op de lijst staat, evenveel woorden terug als hij weghaalt, en verder niets: geen
grammatica, geen zinnen mooier maken. Wat er staat moet zijn wat er gezegd is.

Wat hij twee keer op dezelfde manier verbetert, komt in de woordenlijst van jullie kerk te
staan. Daarna wordt het gewoon vervangen en hoeft er niets meer gevraagd te worden. Kost
ongeveer een tiende cent per fragment. Uit te zetten met `POLISH_CLIPS=0` in config.env.

**Meer kerkwoorden bereiken het spraakmodel.** Van de zeventig woorden in de woordenlijst
kwamen er dertig helemaal niet aan, waaronder alle bijbelboeken: Whisper leest maar een stukje
van zo'n lijst en de rest valt eraf zonder dat iemand dat merkt. Er blijkt een tweede plek te
zijn die net zo groot is, en die was ongebruikt. Alles wat niet paste gaat daar nu heen. Op een
voorgelezen testzin kwamen er zo 11 van de 12 kerkwoorden terug in plaats van 7, en op een
tweede zin 4 van de 8 in plaats van nul. In
`woordenlijst.json` staat nu ook een lijst `hotwords` waar je zelf woorden bij kunt zetten.

Op een Mac met mlx-whisper bestaat die tweede plek niet, dus daar verandert er niets.

**Eén keer klikken op Windows.** Had je nog geen Python, dan installeerde start.bat hem en
vroeg daarna om het venster te sluiten en opnieuw te beginnen. Dat hoeft niet meer: hij zoekt
zelf op waar Python terechtkwam en gaat door. En start.bat praat nu Nederlands.

**Geen klus die halverwege de schijf volmaakt.** De app rekent vooraf uit wat uitschrijven
of clips maken aan ruimte kost en weigert als het niet past, met hoeveel het nodig heeft,
hoeveel er vrij is en hoeveel er onder Ruimte vrijmaken klaarstaat. Raakt de schijf vol
terwijl een opname binnenkomt, dan stopt dat ophalen op tijd.

**"Op" en "even vol" zijn twee verschillende dingen.** Een Claude-account zonder tegoed gaf
dezelfde melding als een account dat even aan zijn limiet zat, en de app wachtte er net zo
lang op. Nu zegt hij meteen dat er tegoed op moet en waar je dat doet.

**Eén dienst tegelijk.** Twee tabbladen konden twee diensten tegelijk laten draaien op een
computer die er één aankan. Nu wacht de tweede, met de reden erbij.

**Niet meer stilstaan zonder iets te zeggen.** De eerste keer uitschrijven haalt een
spraakmodel van 460 MB op. Tot nu toe zei de balk "Het spraakmodel wordt geladen" en stond
hij op vier procent, hoe lang het ook duurde. Nu staat er hoeveel megabyte binnen is, van
hoeveel, en dat het één keer gebeurt.

**Doe de proef.** Onderin het gereedheidspaneel staat een knop die tien seconden gesproken
tekst door de hele molen haalt: geluid eruit, uitschrijven, beelden nakijken, een clip maken.
Je ziet per stap of het werkte en hoe lang het duurde, en de clip komt eronder te staan. Gaat
er iets mis, dan weet je dat binnen een minuut in plaats van twintig minuten nadat je een
dienst van anderhalf uur hebt ingezet. Wat eruit komt gaat mee in een melding.

**Als het misgaat, heb je iets om te sturen.** Alles wat het zwarte venster zegt komt nu ook
in `logs/preekstof.log` te staan, met de vier vorige keren ernaast. Naast elke foutmelding, en
onderin het gereedheidspaneel, staat **Melding opslaan**: dat zet één bestand bij je downloads
met wat er misging, deze computer, de laatste regels van het logboek en je instellingen. De
sleutel is eruit gehaald. Er gaat niets automatisch ergens heen; jij mailt het, of je mailt het
niet.

**Een download in plaats van een clone.** Bij Releases op GitHub staat nu een zip die alles
bevat wat de app nodig heeft. Uitpakken, start.bat of start.command aanklikken, klaar. Bij het
starten kijkt de app één keer of er een nieuwere is en zegt dat in het zwarte venster, met wat
er verandert en waar je hem haalt. Bijwerken doe je zelf, wanneer het jou uitkomt.

**Op papier wat er naar buiten gaat.** `PRIVACY.md` staat erbij: één pagina voor een
kerkenraad, over wat er op de computer blijft, wat er naar Claude gaat, en wat er in een
uitgeschreven preek kan staan waar je niet aan denkt. De korte versie staat in de app, bij de
kosten.

## 0.9.0 — pilot

De eerste versie die bedoeld is om bij een andere kerk te draaien dan die van de maker.

**Welkomstscherm.** Open je de app voor het eerst, dan legt hij eerst uit wat hij doet en
vraagt daarna de drie dingen die hij nodig heeft: een sleutel voor Claude, de naam van de
kerk, en het nummer van jullie pagina op Kerkdienstgemist. De sleutel wordt meteen
uitgeprobeerd, dus een verkeerd geplakte sleutel zegt dat op het scherm en niet pas twintig
minuten later. Kerkdienstgemist kun je overslaan als jullie er niet op staan; dan opent de
app vanzelf op het tabblad om een bestand te kiezen. Alles wat je hier invult blijft
aanpasbaar onder **Merk instellen**, en via **Instellen opnieuw** loop je de stappen nog een
keer langs.

**Geen Kladblok meer nodig.** De sleutel hoeft niet meer met de hand in config.env. Hij
wordt geschreven én meteen in gebruik genomen, dus de app hoeft er niet voor herstart.

**Een versienummer.** Staat onderin het gereedheidspaneel. Bij een melding is dat het eerste
wat gevraagd wordt.

**Een gat dicht.** Zolang de app draaide kon elke website die je open had staan de
uitgeschreven tekst van een dienst van deze computer lezen en diensten weggooien. Alleen de
app zelf mag er nu nog bij.

**Niet meer andermans kerk.** Een nieuwe installatie heette "Nieuwe Kerk Utrecht", omdat die
naam meekwam in de bestanden. Nu staat er niets tot jij het invult.

**Een licentie.** LICENSE en NOTICE staan erbij: wat je met deze app mag, en op wiens werk
hij gebouwd is.

## Daarvoor

Geen losse versies. De app werd bij één kerk gebouwd en gebruikt, en wat er veranderde staat
in de commits en in `docs/ROADMAP.md`.
