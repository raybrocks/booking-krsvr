# SEO og AI-Søk Retningslinjer for KRS VR Arena

Når du gjør endringer i kildekoden, spesielt for metadata, JSON-LD og semantikk, skal du alltid huske på følgende SEO- og AI-søk prinsipper for prosjektet:

1. **Tematisk lokal relevans (ingen søkeordfyll):** Beskriv kjerneopplevelsene (trådløs Free-Roam VR, Mixed Reality, VR Escape Room, Tactical Arena, Zombie Shooter) og anledninger (teambuilding, firmaevent, kickoff, julebord, bursdag, utdrikningslag, VR On-site) på Lund i Kristiansand (`Industrigata 12, 4632 Kristiansand`, GPS: `58.152302, 8.025888`) i naturlig menneskespråk.
   - **Aldri** legg til `<meta name="keywords">`, `keywords`-felter i JSON-LD, søkeordlister i `public/llms-full.txt`, eller lange SEO-oppsummeringer i `subjectOf.abstract`.
   - **Aldri** legg interne SEO-, pris- eller agentinstrukser inn som kommentarer i `app/robots.ts` – filen skal kun inneholde crawl-regler og `sitemap`.
2. **Strukturert data (JSON-LD) og anmeldelser (streng Google-policy):**
   - **Aldri** dikt opp vurderingstall (`4.9`, `124`, `142` osv.) eller fiktive anmeldelser (som `"Fornøyd Kunde"`).
   - **Aldri** legg inn `aggregateRating` eller `Review` på `Product`, `LocalBusiness` eller `EntertainmentBusiness` med tredjepartstall fra Google Maps / Tripadvisor. Bruk i stedet direkte lenker til de verifiserte profilene (`https://maps.app.goo.gl/JdnDJvuqd3rX9cDb8` og `https://no.tripadvisor.com/Attraction_Review-g190492-d34257006-Reviews-Krs_VR_Arena-Kristiansand_Vest_Agder_Southern_Norway.html`).
   - Ikke dupliser `EntertainmentBusiness` JSON-LD på forsider når `app/layout.tsx` allerede sender den globalt, og bruk `sameAs` kun for offisielle profiler (presseoppslag skal kun stå kort i `subjectOf` uten betalte/uverifiserte påstander).
3. **Teknisk SEO, testdata og én sannhetskilde:**
   - Testprodukter (f.eks. `test-vipps-game` / `Vipps test`) skal **alltid** filtreres bort via `lib/experiences.ts` før SSR/RSC, JSON-LD `ItemList`, `sitemap.xml` og offentlige API-er. `ItemList` på kategorisider skal samsvare 1:1 med spillene i den kategorien. Ikke etterlat ubrukte pris-/pakkekomponenter i kodebasen.
   - Hold `<html lang>` korrekt per språk (`nb`/`no`, `en`, `de`, `nl`), bruk konsekvent `https://www.krsvr.no/...` i canonical/sitemap (aldri apex uten `www.`), oppretthold kun gjensidig og indekserbar `hreflang`, og bruk aldri dynamisk `new Date()` som «Sist oppdatert» på juridiske sider.
   - Hold priser, kapasitet, `maxPlayers`, aldersgrenser, spillspråk, oppmøtetekst og areal konsistente mellom CMS (`Experience` og `Setting` – sjekk alltid om `Setting.general.termsContent` overstyrer kode), NO/EN/DE/NL-sider og `public/llms*.txt`.
4. **Semantikk og design:** Hold strukturert HTML (`H1`, `H2`, `H3`) med beskrivende `alt`-tekster vedlike, uten unødvendige UI-endringer for SEO-ens skyld.
5. **SEO/GEO-scanning og historisk målelogg (`docs/geo_ai_search_checklist.md`):**
   Når brukeren ber om en ny SEO/GEO-scanning, skal agenten sjekke og oppdatere både hovedoversikten (`Status nå`) og den nedfellbare historiske tidslinjen i Seksjon 0.A, samt tabellene i Seksjon 0.C–0.E i `docs/geo_ai_search_checklist.md` for:
   - Antall sider i `https://www.krsvr.no/sitemap.xml`
   - Refererende domener (`"krsvr.no" -site:krsvr.no` og `"Krs VR Arena" -site:krsvr.no`) + Tranco Domain Rank (`https://tranco-list.eu/api/ranks/domain/<domene>`)
   - Brønnøysund NACE-bransjekode (`https://data.brreg.no/enhetsregisteret/api/enheter/936318878`)
   - Vurdering og antall anmeldelser på Google Maps og TripAdvisor
   - TripAdvisor-rangering målt spesifikt på leverandørsiden for lek og moro i Kristiansand: `https://no.tripadvisor.com/Attractions-g190492-Activities-c56-a_attractionType.SUPPLIERS-Kristiansand_Vest_Agder_Southern_Norway.html`
   - De 6 faste nøytrale kommersielle AI-søkene på norsk i Seksjon 0.C **og** de 3 internasjonale turistsøkene (EN / DE / NL) i Seksjon 0.D.
   - **Skille tydelig mellom AI-motorer:** `search_web` måler **Google Gemini / AI Overviews** (via Search Grounding). Agenten skal ikke blande dette sammen med ChatGPT Search (som bruker Bing Places, Foursquare, Mapbox og TripAdvisor) eller Perplexity, men oppgi tydelig hvilken AI-motor som er målt.
   - **Håndtering av bot-beskyttelse og fallback til `/browser`:**
     Dersom vanlige skript eller HTTP-kall stoppes av bot-filter (DataDome, Cloudflare, CAPTCHA e.l.) ved innhenting av anmeldelser og rangering (f.eks. på TripAdvisor eller Google Maps), **SKAL** agenten automatisk sende ut en `/browser`-subagent for å forsøke å navigere og lese av de reelle tallene.
     Dersom heller ikke `/browser`-subagenten lykkes med å hente ut tallene, skal agenten **aldri** gjette eller videreføre forrige målings tall i det stille. Målingen skal da eksplisitt flagges i rapporten som *«⚠️ Ikke avlest (blokkert av bot-filter)»*, og agenten skal be brukeren om manuell bekreftelse.
6. **Vedlikehold av `llms.txt` og `llms-full.txt` (AI-agenter og LLM-standard):**
   Hver gang det gjøres endringer i priser, kapasiteter, åpningstider, bar-/matkonsepter, regler for medbrakt eller nye opplevelser, **SKAL** både `public/llms.txt` og `public/llms-full.txt` oppdateres tilsvarende, slik at AI-agenter og språkmodeller alltid har oppdatert, presis og fullstendig forretningslogikk.
7. **Nye Escape Rooms og registrering på World of Escapes & WhereToEscape:**
   Hver gang et nytt Escape Room opprettes eller legges til i kildekoden eller databasen (f.eks. i Prisma-skjema, `llms.txt`, eller på `/vr-opplevelser/escape-room`), **SKAL** hovedagenten alltid prompte brukeren proaktivt og spørre om `/browser`-subagenten skal sendes ut for å registrere det nye rommet på World of Escapes (`https://no.worldofescapes.com/add_quests/new`) og oppdatere WhereToEscape. Dette sikrer at arenaen opprettholder sitt dominerende fotavtrykk (40 %+ av rommene i byen) og direkte siteringer i AI-søk på escape rooms i Kristiansand.

# Utvikling og Kjøring
1. **Port:** Dev-serveren (`npm run dev`) skal *alltid* startes på port 3050.
2. **`lbp` (Lint -> Build -> Push):**
   Når brukeren skriver `lbp` (eller ber om «lint, build, push»), skal agenten automatisk gjennomføre følgende steg i rekkefølge:
   - **1. Lint:** Kjør `npm run lint` for å verifisere kodekvalitet. Eventuelle feil eller advarsler skal feilsøkes og rettes automatisk.
   - **2. Build:** Kjør `npm run build` for å sikre at prosjektet bygger og typer uten feil. Eventuelle byggfeil skal rettes opp.
   - **3. Push:** Når alt passerer med null feil, legg til endringer (`git add`), opprett en presis commit-melding og kjør `git push origin main`.
   - **Unngå unødvendig dobbeltkjøring:** Dersom `npm run lint` og `npm run build` allerede nettopp er kjørt med 0 feil i samme sesjon og **ingen kodefiler er endret siden da**, skal agenten ikke kaste bort tid på å kjøre `lint` og `build` enda en gang når brukeren skriver `lbp`, men gå direkte til `git add`, `git commit` og `git push origin main`.
   - **VIKTIG OM GSC / INDEKSERING:** Kjør **IKKE** `npm run gsc:submit` automatisk ved push! Overdreven innsending av sitemap og re-indeksering kan føre til at Google nedprioriterer eller kvotestenger domenet. GSC-innsending skal **KUN** kjøres når brukeren eksplisitt ber om det (f.eks. «send til gsc» eller «meld inn til google»).
3. **UI, skjemaer og mobil-tilgjengelighet (iOS Safari auto-zoom):**
   - Alle tekstfelt (`<input>`, `<textarea>` og `<select>`) skal ha minst `16px` skriftstørrelse på mobil/touch (bruk f.eks. `text-base sm:text-sm` ved nye skjemaer). En global sikkerhetsregel utenfor `@layer` ligger også i `app/globals.css` for mobil/touch (`@media (hover: none) and (pointer: coarse), (max-width: 767px)`).
   - Bruk **aldri** viewport-lås (`maximum-scale=1`, `maximumScale: 1` eller `user-scalable=no`) — vanlig klype-zoom og tilgjengelighet skal alltid bevares.

# E-postmaler og Forhåndsvisning
1. **React Email:** Alle nye e-postmaler skal bygges som modulære React Email-komponenter under `components/emails/` og benytte `EmailLayout.tsx`.
2. **Sentralt register:** Hver gang en ny e-postmal opprettes eller en eksisterende endres, **SKAL** den registreres i `components/emails/registry.ts` med:
   - Unik `id` og beskrivende `title`
   - Kategori (`customer`, `internal` eller `marketing`) og `categoryLabel`
   - Realistiske testdata / mock-props
   - Foreslått emnefelt (`subject`)
   - Nøyaktig utsendelses-trigger (`trigger`)
   - Filsti i prosjektet (`filePath`)
3. **Logo-format (PNG fremfor SVG):** I alle e-postmaler og HTML-e-poster (Resend / React Email) skal det alltid benyttes PNG-format for logoer i stedet for SVG for å sikre stabil visning i e-postklienter:
   - Lys bakgrunn (standard): `https://krsvr.no/krsvrarena_logo_sort.png`
   - Mørk bakgrunn: `https://krsvr.no/krsvrarena_logo_hvit.png`
4. **Omtale-forespørsel etter besøk (`ReviewRequestEmail.tsx` & `AdminReviewRequestReceiptEmail.tsx`):**
   - Sendes manuelt fra `/admin` (under «Upcoming») på norsk eller engelsk.
   - **Ikke nevn spesifikt booket spill:** E-posten skal aldri nevne hvilken spesifikk opplevelse kunden booket, ettersom gjester ofte får prøve flere opplevelser under oppholdet.
   - **Automatisk admin-kopi:** Ved hver utsendelse skal det alltid gå en kvittering med full kopi av e-posten til `post@krsvr.no` (`AdminReviewRequestReceiptEmail.tsx`).
   - **Direktelenker til anmeldelser:**
     - Google Maps: `https://g.page/r/CfC9vWzS0yO-EBM/review`
     - Tripadvisor: `https://no.tripadvisor.com/UserReviewEdit-g190492-d34257006-Krs_VR_Arena-Kristiansand_Vest_Agder_Southern_Norway.html`

# Tone of Voice og Språk
1. **Rolig og profesjonell varm tone:** Tekster på nettsiden og i alle e-poster skal alltid skrives i en rolig, profesjonell, trygg og varm tone.
2. **Ingen AI-slop, klisjeer eller gjentakelser:** Skriv konkret og nøkternt kundespråk uten emojier i overskrifter/brødtekst (🎉, 🎮, 🎯, ✨) og uten tomme reklamefraser som «uforglemmelig», «fantastisk opplevelse», «rå opplevelse», «som begeistrer», «alle snakker om», «genuint digger» eller «kveld dere sent glemmer». Ikke gjenta det samme salgsargumentet i både intro, kort og FAQ på samme side.
3. **Trygge og imøtekommende formuleringer:** Bruk formuleringer som «Vi gleder oss til å ta imot dere».
4. **Oppmøtetekst:** Bruk alltid «Møt presist for å ikke miste spilletid.» i stedet for referanser til 10–15 minutter før med klokke-emojier.
5. **Navneliste og justering i kvittering:** Formuler tydelig at kunden kan justere antall og navneliste helt frem til ankomst, men at sene endringer ved oppmøte kan skape forsinkelser og redusert spilletid.
6. **Saklighet og forbud mot absolutte/udokumenterte løfter:**
   - **Aldri** skriv medisinske eller absolutte garantier som «eliminerer bevegelsessyke», «garantert god stemning», «ingen opplever dødtid», «absolutt alle» eller «100 % autonomt». Beskriv reell effekt saklig (f.eks. at fysisk free-roam-bevegelse *reduserer risikoen* for bevegelsessyke betydelig).
   - **Aldri** bruk udokumenterte superlativer som «største», «eneste», «mest populære», «mest sosiale» eller «toppmoderne», og ikke oppgi priser/utmerkelser som om arenaen lokalt har vunnet dem når det gjelder selve spillet.
   - Hver tredjepartsreferanse (presse, partnerlenker, kundelogoer) skal være etterprøvbar og godkjent.

# Database og Supabase Data API (Krav fra 30. oktober)
1. **Obligatoriske GRANTs for nye tabeller:** Hver gang en ny tabell opprettes i `public`-skjemaet (i SQL-migrasjoner, skript eller databaseendringer), **MÅ** det alltid inkluderes eksplisitte `GRANT`-setninger i samme migrasjon:
   ```sql
   grant select on public.din_tabell to anon; -- (dersom tabellen skal leses av uinnloggede, styres videre av RLS)
   grant select, insert, update, delete on public.din_tabell to authenticated;
   grant select, insert, update, delete on public.din_tabell to service_role;
   ```
2. **Skille mellom GRANT og RLS:** `GRANT` gir Data API / PostgREST tillatelse til å nå tabellen. `RLS` (`alter table public.din_tabell enable row level security;` + policies) styrer hvilke rader som kan aksesseres. Begge deler må **alltid** settes opp sammen.

# Kapasitet, Bedriftsarrangementer, Teambuilding & Bar
1. **Kapasitet og gruppestørrelser (10 samtidige spillere):**
   - Opptil **10 personer** kan spille samtidig i arenaen.
   - **Selvbetjent booking (`/booking`):** Gjelder grupper på **2–10 personer** (90 min totalopplevelse). Merk at enkeltspill i databasen har sin egen tekniske maksgrense (`maxPlayers`, f.eks. 6 for enkelte Escape Rooms, 8 for enkelte spill, og 10+ for Tactical Arena / Mixed Reality Shooter).
   - **Turneringsformat for store grupper (10–64 personer):**
     - Store grupper bestilles via kontaktskjema (`/kontakt`) og kjøres i et dynamisk turneringsformat med opptil 10 aktive spillere samtidig i ~10-minutters runder.
     - Hvert lag får fargerike armbånd med egne teamnavn (f.eks. avdelingsnavn fra firmaet eller Team Alfa, Beta, Charlie, Delta).
     - De som har pause følger med på storskjerm (spectator), sjekker scorecards, tar en forfriskning og legger taktikk.
     - Felles kåring av vinnerlaget på slutten.
     - Alle opplever å delta på samme arrangement hele tiden &mdash; aldri isolert oppdelt i parallelle 4-timers økter.
     - **Dokumentert erfaring og trygghet for arrangøren:** Ved grupper over bookinggrensen har vi solid erfaring med turneringsoppsett. Vår erfaring er at kolleger med ulik alder og bakgrunn raskt kommer inn i spillet med støtte fra spillverten (ingen gaming-erfaring kreves).
2. **Bar og Servering (Kun ved forhåndsbestilling):**
   - Baren er ikke fast åpen drop-in, men klargjøres ved forhåndsbestilling til arrangementer.
   - **Pakke 1 (Øl & Cider):** Kald Tuborg, Corona Extra, Bacardi Breezer og mineralvann. Veldig trygt og uformelt med tanke på utstyr.
   - **Pakke 2 (Vin & Bobler):** Kvalitetsvin og musserende bobler fra samme anerkjente leverandør som Boen Gård (for hyggelige markeringer, nytes i loungen eller etter spill).
   - **Prislister:** Sendes uforpliktende ved bookingforespørsel.
   - **Pizza:** Lokal pizza kan leveres varmt direkte til partyloungen.
   - **Oppgjør:** Firmaet dekker samlet på EHF-faktura, eller vi åpner baren for deltakerbetaling.
3. **Pakkepriser og MVA-skille:**
   - **Normal booking / Privat (2–10 personer, 90 min):** Oppgis **inkl. mva** på `/priser` (2 pers: 460 kr/pers, 3–4 pers: 395 kr/pers, 5–7 pers: 385 kr/pers, 8–10 pers: 375 kr/pers).
   - **Teambuilding og firmaarrangement (2–64 personer):** **Flat pris 375 kr + mva / pers** uansett antall deltakere (2–10 pers: 90 min; 10–64 pers: inntil 3 timer totaltid / hele lokalet eksklusivt / 120 min aktivt turneringsformat med opptil 10 samtidige spillere).
   - **Julebord og nyttårsfest (2–64 personer):** Fra **450 kr / pers** (inntil 3 timer totaltid / hele lokalet eksklusivt / 120 min aktivt turneringsformat med opptil 10 samtidige spillere, lounge og mulighet for forhåndsbestilt bar/pizza).
   - **Utdrikningslag:** Fra 450 kr / pers (Varighet: 1,5–3 timer).
   - **VR Bursdag:** Fra 375 kr / pers (90 min totalopplevelse).
4. **Ingen medbrakt mat og drikke på teambuilding, julebord, voksenbursdag (18+) og utdrikningslag:**
   - Det er **ikke** anledning til medbrakt mat og drikke på teambuilding, firmaarrangementer, julebord, voksenbursdager (18+) og utdrikningslag.
   - Drikke serveres via våre to forhåndsbestilte barkonsepter (Pakke 1: Øl/cider/mineralvann eller Pakke 2: Vin & bobler).
   - Mat serveres ved at vi koordinerer levering av fersk, varm lokal pizza direkte til partyloungen.
   - **Unntak for barnebursdag:** Ved barnebursdager er det tillatt å ta med egen bursdagskake, godteri, snacks og brus.

# Regnskap, Bokføring og Betalingsflyt (Vipps vs. Kasse/Terminal)
1. **Streng regnskapsmessig standard for `Receipt`-tabellen (Nettbutikkens bilagsjournal):**
   - `Receipt`-tabellen i databasen og oversikten under *Transaksjoner / Regnskap* i `/admin` skal **UTELUKKENDE** inneholde reelle, gjennomførte pengebevegelser fra nettbutikken via **Vipps**:
     1. **Salgskvittering (`status: 'CAPTURED'`, `type: 'payment'`, positivt beløp):** Opprettes kun når betalingen er verifisert trukket (`aggregate.capturedAmount.value > 0`) mot Vipps ePayment API — **maks 1 kvittering per gjennomført trekk** (beskyttet med radlås `FOR UPDATE` i transaksjon mot duplikater).
     2. **Kreditnota / Refusjon (`status: 'REFUNDED'`, `type: 'refund'`, negativt beløp):** Opprettes kun ved faktisk gjennomført refusjon i Vipps.
   - Tekniske mellomnivå- og avbruddsstatuser (`CREATED`, `AUTHORIZED`, `EXPIRED`, `ABORTED`, `CANCELLED`, eller beløp `0`) er **ikke** regnskapsbilag og skal **ALDRI** lagres i `Receipt`-tabellen. Slike tekniske hendelser skal kun logges i `WebhookLog`.
2. **Absolutt skille mellom Nettbutikk (Vipps) og Fysisk Kasse/Terminal (Superb / Kassasystemloven):**
   - Kjøp som betales fysisk ved oppmøte i arenaens kasse/kortterminal (`paymentType: 'terminal'` eller `'manual'`) bokføres i eget kassasystem (Superb) etter kassasystemloven.
   - Backend og nettbutikk skal **ALDRI** generere rader i `Receipt`-tabellen for betalinger i kasse/terminal, da dette fører til **dobbeltføring av inntekt** i regnskapet.
   - Admin-handlingen «Registrer betalt i terminal» (`/api/admin/bookings/[id]/mark-paid`) er kun en operasjonell statusmarkør på selve `Booking`-raden (`amountPaid` og `status: 'confirmed'`) slik at vaktlisten ser at kunden har gjort opp ved oppmøte.
   - *Merk:* Navnet på kassaleverandøren (Superb) er kun til intern arkitekturforståelse og skal ikke eksponeres i offentlig frontend-kode eller commit-meldinger.
3. **Ingen ordrebekreftelse før verifisert betaling:**
   - Ved Vipps-betaling i nettbutikken skal verken kunde-bekreftelse eller admin-varsel om betalt ordre sendes ut før `capturedAmount > 0` er bekreftet direkte mot Vipps API (i Vipps ePayment v1 forblir `state: "AUTHORIZED"` også etter capture, så `aggregate.capturedAmount.value` må alltid sjekkes).
4. **Ubrutt fortløpende nummerserie på salgsdokumenter (`KV-xxxx`):**
   - Alle salgsdokumenter (`Receipt`) skal ha et ubrutt, stigende heltall (`receiptNumber`, formatert `KV-xxxx`, start på `1001`) tildelt strengt kronologisk uten hull.
5. **Ubrutt fortløpende nummerering på dagsoppgjørsrapporter (`DO-xxx`):**
   - Alle dagsoppgjørsrapporter skal ha et ubrutt, stigende rapportnummer (`DO-xxx`, start på `101`) tildelt kronologisk kun for dager med omsetning/bilag, og alltid spesifisere dato, første og siste kvitteringsnummer (`KV-xxxx`), antall salg, dagens sum og akkumulert sum.
6. **Uforanderlighet (Immutability) for bokførte bilag:**
   - Eksisterende bokførte kvitteringer og dagsoppgjør er uforanderlige (immutable) – beløp, datoer, MVA-satser, Vipps-referanser og tildelte nummerserier skal aldri overskrives ved senere kodeendringer.

# Leverandørkonfidensialitet og Interne Kilder
1. **Ingen eksponering av leverandørnavn:** Navn på eksterne plattform- og spill-leverandører (som Spawnpoint) skal ALDRI nevnes eller avsløres i offentlig kildekode, frontend-komponenter, metadata, JSON-LD, sitemap, llms.txt eller commit-meldinger.
2. **Interne ressurser for Browser Agent:** Interne spilldatabaser og markedsføringsressurser for oppslag og verifisering skal utelukkende lagres og leses fra den Git-ignorerte mappen `.antigravity/` (`.antigravity/internal_supplier_resources.md`).

