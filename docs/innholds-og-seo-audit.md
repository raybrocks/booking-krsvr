# Innholds- og SEO-revisjon av krsvr.no

**Dato:** 2. desember 2026  
**Omfang:** Full skrivebeskyttet revisjon av innhold, fakta, strukturert data (JSON-LD), metadata, flerspråklige sider, offentlig CMS-innhold og LLM-filer for `https://www.krsvr.no`.  
**Formål:** Avdekke oppdiktede tall, brudd på Googles retningslinjer for strukturert data og anmeldelser, motstridende fakta, udokumenterte påstander og generisk fylltekst («AI-slop») som kan svekke brukeropplevelsen og domenets troverdighet i søkeresultater.  
**Status:** Analyse til gjennomgang. Ingen nettsidefiler eller CMS-data er endret i denne runden.

---

## Dekning og hva som ikke lot seg verifisere

### Hva som ble kontrollert
- **Offentlige URL-er kartlagt og revidert:** **53 URL-er totalt**
  - **50 URL-er** fra produksjonens `https://www.krsvr.no/sitemap.xml` (norsk, engelsk, tysk og nederlandsk, inkl. alle kategorisider og 10 aktive opplevelsessider på NO og EN).
  - **1 offentlig URL utenfor sitemap:** `/gavekort`.
  - **2 AI-indeksfiler:** `/llms.txt` og `/llms-full.txt`.
- **Produksjonskontroll (live HTML og JSON-LD):** 27 representative URL-er ble hentet direkte fra `https://www.krsvr.no` med HTTP GET for å verifisere faktisk levert HTML, `<html lang>`, canonical-tagger, synlig CMS-tekst og generert JSON-LD.
- **Kildekode i repoet:** Alle 33 offentlige rute- og layout-filer i `app/` samt delte komponenter (`LandingPage.tsx`, `ArrangementTrustBar.tsx`, `ExperiencesView.tsx`, `TestimonialsCarousel.tsx`, `ClientLogoTicker.tsx`, `GiftCardPurchaseView.tsx`, `BookingFlow.tsx`, `Footer.tsx`, `Header.tsx`, `PremiumPackageCard.tsx`, `robots.ts`, `sitemap.ts`) og `public/llms.txt` / `public/llms-full.txt`.
- **Offentlig CMS-data (Supabase, skrivebeskyttet oppslag):**
  - `Experience` (alle 11 aktive rader, inkl. `test-vipps-game`).
  - `Setting` (`general`, inkl. `termsContent` og `openingHours`, samt `pricing`).
  - `StoreSettings` (MVA-registreringsstatus: `isVatRegistered = true`, `defaultVatRate = 12`).
  - `Testimonial` (alle 7 aktive bedriftsrader).
- **Eksterne presse-, partner- og kataloglenker:** 11 URL-er ble testet direkte med HTTP GET og søk.

### Hva som ikke kunne verifiseres fullt ut
1. **Brødtekst i `krs.no`-artikkelen** (`https://www.krs.no/apnet-vr-arena-i-kristiansand-nytt-konsept-pa-sorlandet/s/80-157-40800`): Siden svarte med HTTP 200, men selve brødteksten ligger bak abonnements-/betalingsmur. Tittelen ble bekreftet, men vi kunne ikke lese hele artikkelen for å verifisere alle detaljer i JSON-LD `abstract` (bl.a. omtale av 17 ansatte fra Verkstedet Spiseri og Ingeniørvesenet).
2. **Visit Sørlandet og Visit Norway** (`visitsorlandet.com` mini-intervju + norsk/engelsk oppføring, samt `visitnorway.com`): Samtlige fire URL-er returnerte HTTP 403 (bot-beskyttelse/Cloudflare) ved direkte forespørsel. Innholdet i selve mini-intervjuet på `visitsorlandet.com` kunne derfor ikke verifiseres ordrett mot det som påstås i JSON-LD `abstract` og på `/arrangementer/vr-teambuilding`.
3. **Sanntids-tall på Google Maps og Tripadvisor:** Sammenligningsgrunnlaget for anmeldelsestall i denne rapporten er prosjektets egen dokumenterte skanning av 01.12.2026 (`docs/geo_ai_search_checklist.md`, Scan #12: **40 anmeldelser / 5,0 på Google Maps** og **13 anmeldelser / 5,0 på Tripadvisor**).
4. **Driftsfakta som krever eiers bekreftelse:** Faktisk maks bedriftskapasitet, om rabatter (barn/student) og kontantbetaling faktisk gjelder i dag, om alle 7 bedrifter i logostripen har godkjent logo-bruk, og om vinleverandør-sammenligningen med Boen Gård er verifisert og ønsket beholdt. *(Gratis gateparkering hele uken er bekreftet av eier 02.12.2026.)*

---

## Oversikt: Hva som bør rettes først

| Prioritet | Tema | Antall berørte sider / kilder | Hovedrisiko | Status |
| --- | --- | --- | --- | --- |
| **P0** | ~~Falske anmeldelser (`"Fornøyd Kunde"`), oppdiktede tall (`142`, `128`, `124`) og policy-brudd i `aggregateRating` JSON-LD~~ | Alle 50+ sider (globalt + 23 `Product`-sider + `ItemList`) | Risiko for tap av rike søkeresultater eller manuelle tiltak i Google Search ([Google Structured Data Policies](https://developers.google.com/search/docs/appearance/structured-data/sd-policies)) | ✅ **Verifisert i produksjon** *(02.12.2026)* |
| **P0** | ~~Testprodukt (`VIPPS Test Game`) lekker ut i live produksjons-HTML og JSON-LD med falsk 4,9/124-rating~~ | `/vr-opplevelser`, `/en/experiences`, kategorisider og offentlige `/api/experiences` | Indeksering av internt testprodukt + falsk vurdering på testvare | ✅ **Verifisert i produksjon** *(02.12.2026)* |
| **P1** | Utdaterte CMS-vilkår på `/vilkar` motsier resten av nettstedet (10 års grense, 15 min før, «VR Lasertag») | `/vilkar` og Booking steg 5 (`Setting.general.termsContent`) | Juridisk og operasjonell forvirring for kunder som booker | Ikke påbegynt |
| **P1** | Motstridende bedriftskapasitet (`2–64`, `10–64`, `10–50`, `10–50+`, `opptil 64 på forespørsel`, `2–24`) | 12+ sider, FAQ, knapper, JSON-LD og `llms*.txt` | **Krever avklaring før retting** – skaper usikkerhet for bedriftskunder | Ikke påbegynt |
| **P1** | Faktaavvik i CMS `Experience` og på tvers av språk (Escape Room 6 vs 10 spillere, språk på tysk/nederlandsk, aldersgrenser, 90-min-regnestykke, MVA, kontanter, rabatter) | 20+ sider + Supabase `Experience` + `llms*.txt` | Feil forventninger ved oppmøte og direkte motstrid mellom sider | Ikke påbegynt |
| **P2** | Absolutte garantier og medisinske påstander («eliminerer bevegelsessyke», «zero motion sickness», ~~«garantert god stemning»~~, udokumenterte superlativer) | `vr-teambuilding`, `/en`, `/de`, `/nl`, `/faq`, `llms*.txt` | Troverdighets- og markedsføringsrisiko; svekker faglig kvalitet | Delvis *(«garantert god stemning» fjernet i Funn 11)* |
| **P3** | Duplisert/oppblåst global JSON-LD, `<html lang="no">` på EN/DE/NL, feil canonical på `/gavekort`, ~~søkeordfyll, AI-fylltekst og «Privat dagsevent»~~ | Globalt (`layout.tsx`), `/gavekort`, `llms-full.txt`, landingssider | Teknisk støy, svekkede språk- og innholdssignaler ([Google Helpful Content / Spam Policies](https://developers.google.com/search/docs/essentials/spam-policies)) | ✅ **Verifisert i produksjon** *(Funn 11; Funn 9/10 gjenstår)* |

---

## P0 – Kritiske avvik i anmeldelser, strukturert data og testdata

### Funn 1: Oppdiktede `aggregateRating`-tall, falske `Review`-objekter og policy-brudd i JSON-LD
- **Prioritet:** **P0 (Kritisk – rett først)**
- **Hva avviket kan bety for kunde og søkeresultat:**
  - Kunder ser `5,0 på Google Maps & TripAdvisor` på siden, mens søkemotorer mottar helt andre, motstridende tall (`4,9` med `142`, `128` eller `124` anmeldelser) og en oppdiktet anmeldelse fra `"Fornøyd Kunde"`.
  - Ifølge Googles offisielle dokumentasjon er dette direkte i strid med både [General Structured Data Guidelines](https://developers.google.com/search/docs/appearance/structured-data/sd-policies) (*«Don't mark up content that is not visible to readers of the page»* og *«Don't mark up irrelevant or misleading content, such as fake reviews»*) og [Review Snippet Guidelines](https://developers.google.com/search/docs/appearance/structured-data/review-snippet):
    1. **Self-serving reviews:** Google utelukker eksplisitt `LocalBusiness` (inkl. undertypen `EntertainmentBusiness`) og `Organization` fra review snippets når virksomheten selv styrer vurderingene om egen bedrift.
    2. **Forbud mot tredjeparts-aggregering:** *«Don't aggregate reviews or ratings from other websites.»* (Google Maps- og Tripadvisor-tall kan ikke markeres opp som egen `aggregateRating` på nettstedet).
    3. **Feil entitet (arena vs. enkeltpakke/spill):** Virksomhetens samlede anmeldelser (eller oppdiktede tall) er merket opp som `Product`-vurderinger for spesifikke pakker og enkeltspill som ikke har egne anmeldelser på siden.
  - **SEO-risiko (med kildegrunnlag):** Brudd på retningslinjene for strukturert data medfører dokumentert risiko for at Google fjerner rike resultater for hele domenet eller utsteder et manuelt tiltak (*Structured Data Manual Action*) i Search Console ([sd-policies](https://developers.google.com/search/docs/appearance/structured-data/sd-policies)). Det undergraver også domenets tillitssignaler.
- **Eksakte påstander, URL-er og kildefiler (samtlige bekreftet i live produksjon):**
  1. **`/arrangementer/vr-teambuilding`** — `app/arrangementer/vr-teambuilding/page.tsx:114–117`:
     - JSON-LD `Product` («VR Teambuilding og Firmaevent i Kristiansand»): `"ratingValue": "4.9"`, `"reviewCount": "142"`.
     - Synlig på samme side (`app/arrangementer/vr-teambuilding/page.tsx:189` via `components/ArrangementTrustBar.tsx:18`): `"5,0 på Google Maps & TripAdvisor"`.
  2. **`/arrangementer/vr-bursdag`** — `app/arrangementer/vr-bursdag/page.tsx:85–88`:
     - JSON-LD `Product` («VR Bursdag i Kristiansand»): `"ratingValue": "4.9"`, `"reviewCount": "128"`.
     - Synlig på samme side (`ArrangementTrustBar.tsx:18`): `"5,0 på Google Maps & TripAdvisor"`.
  3. **`/arrangementer/vr-utdrikningslag`** — `app/arrangementer/vr-utdrikningslag/page.tsx:119–122`:
     - JSON-LD `Product` («VR Utdrikningslag i Kristiansand»): `"ratingValue": "5.0"`, `"reviewCount": "40"`. (Gjenbruker arenaens totale Google Maps-antall som om alle 40 gjaldt utdrikningslagspakken).
  4. **Alle norske opplevelsessider (`/vr-opplevelser`, kategorisider og alle 10 detaljsider)** — `app/vr-opplevelser/[[...slug]]/page.tsx:407–424` (detaljside) og `:466–483` (`ItemList`):
     - Hardkodet på **hvert eneste spill**:
       ```json
       "aggregateRating": { "@type": "AggregateRating", "ratingValue": 4.9, "reviewCount": 124 },
       "review": { "@type": "Review", "reviewRating": { "@type": "Rating", "ratingValue": 5, "bestRating": 5 }, "author": { "@type": "Person", "name": "Fornøyd Kunde" } }
       ```
     - `"Fornøyd Kunde"` er en fiktiv forfatter uten synlig anmeldelsestekst på siden, og `4.9 / 124` er et oppdiktet tall som gjentas identisk på samtlige spill – inkludert nye spill (`Abyss Vault`, `Mask of the Pharaoh`, `Hunter VR`) og testproduktet (`VIPPS Test Game`).
  5. **Alle engelske opplevelsessider (`/en/experiences` + alle 10 detaljsider)** — `app/en/experiences/[[...slug]]/page.tsx:367–370`:
     - Hardkodet på hvert eneste `Product`: `"ratingValue": 5.0`, `"reviewCount": 40`. (Arenaens totale Google Maps-tall tilskrevet hvert enkelt spill).
  6. **Globalt på samtlige 50+ sider + duplisert på forsider (`/` `/en` `/de` `/nl`):**
     - `app/layout.tsx:199–203`: `EntertainmentBusiness` + `LocalBusiness` med `"ratingValue": "5.0"`, `"reviewCount": "40"` injisert i `<head>` på **hver eneste side** (også `/personvern`, `/vilkar`, `/booking`, `/kontakt`).
     - `components/LandingPage.tsx:59–63` (`/` og `/en`), `app/de/page.tsx:123–127` (`/de`), `app/nl/page.tsx:120–124` (`/nl`): Injiserer en **ekstra** `EntertainmentBusiness` JSON-LD-blokk med `"ratingValue": 5.0`, `"reviewCount": 40`, slik at forsidene sender **to** nesten identiske `EntertainmentBusiness`-blokker samtidig.
  7. **Synlig hardkodet vurdering uten antall, kilde-lenke eller dato:**
     - `components/ArrangementTrustBar.tsx:18` (`"5,0 på Google Maps & TripAdvisor"` – brukt på `/arrangementer`, `/vr-teambuilding`, `/vr-bursdag`, `/vr-utdrikningslag`, `/vr-on-site`).
     - `components/LandingPage.tsx:486` (`/` og `/en`), `app/de/page.tsx:210`, `app/nl/page.tsx:207`, `public/llms.txt:15`, `public/llms-full.txt:18`.
- **Sammenligningskilde og status:** **Bekreftet.** Dokumenterte faktiske tall fra `docs/geo_ai_search_checklist.md` (Scan #12, 01.12.2026) er **40 anmeldelser (5,0) på Google Maps** og **13 anmeldelser (5,0) på Tripadvisor** (totalt 53 anmeldelser for hele arenaen – aldri 124, 128 eller 142, og aldri per pakke eller spill).
- **Konkret rettelse:**
  1. **Fjern `aggregateRating` og `review` helt** fra `Product`-skjemaene i:
     - `app/arrangementer/vr-teambuilding/page.tsx` (linje 114–117)
     - `app/arrangementer/vr-bursdag/page.tsx` (linje 85–88)
     - `app/arrangementer/vr-utdrikningslag/page.tsx` (linje 119–122)
     - `app/vr-opplevelser/[[...slug]]/page.tsx` (linje 407–424 og 466–483)
     - `app/en/experiences/[[...slug]]/page.tsx` (linje 367–370)
  2. **Fjern `aggregateRating` fra `EntertainmentBusiness`/`LocalBusiness`** i `app/layout.tsx` (linje 199–203), `components/LandingPage.tsx` (linje 59–63), `app/de/page.tsx` (linje 123–127) og `app/nl/page.tsx` (linje 120–124) i tråd med Googles self-serving/third-party-regel.
  3. **Synlig vurderingstekst:** Hvis 5,0-tallet beholdes i synlig UI (`ArrangementTrustBar.tsx`, `LandingPage.tsx`, `/de`, `/nl`), bør det enten lenkes direkte til Google Maps/Tripadvisor og formuleres redelig (f.eks. *«Høyt vurdert på Google Maps og Tripadvisor»* eller eksakt tall med dato/antall som holdes oppdatert fra én sentral kilde – slik at én 4-stjerners anmeldelse i fremtiden ikke gjør hele nettstedet usant).
- **Tiltaksstatus:** **Verifisert i produksjon** (02.12.2026, commit `9677333`). Alle dokumenterte `aggregateRating`- og `Review` («Fornøyd Kunde»)-blokker samt hardkodede vurderingstall er fjernet fra JSON-LD, synlig UI og `llms*.txt`, og erstattet med direkte språk-tilpassede lenker til verifiserte profiler på Google Maps (`https://maps.app.goo.gl/JdnDJvuqd3rX9cDb8`) og Tripadvisor (`https://no.tripadvisor.com/Attraction_Review-g190492-d34257006-Reviews-Krs_VR_Arena-Kristiansand_Vest_Agder_Southern_Norway.html`) – begge kontrollert i nettleser at viser Krs VR Arena (Industrigata 12, 4632 Kristiansand) med lesbare anmeldelser.
  - **Endrede filer:** `app/arrangementer/vr-teambuilding/page.tsx`, `app/arrangementer/vr-bursdag/page.tsx`, `app/arrangementer/vr-utdrikningslag/page.tsx`, `app/vr-opplevelser/[[...slug]]/page.tsx`, `app/en/experiences/[[...slug]]/page.tsx`, `app/layout.tsx`, `components/LandingPage.tsx`, `components/ArrangementTrustBar.tsx`, `app/de/page.tsx`, `app/nl/page.tsx`, `public/llms.txt`, `public/llms-full.txt`.
  - **Kontrollerte sider i produksjon (`https://www.krsvr.no`):** `/`, `/en`, `/de`, `/nl`, `/arrangementer`, `/arrangementer/vr-teambuilding`, `/arrangementer/vr-bursdag`, `/arrangementer/vr-utdrikningslag`, `/vr-opplevelser`, `/vr-opplevelser/escape-room`, `/vr-opplevelser/escape-room/prison-break`, `/en/experiences`, `/en/experiences/escape-room`, `/en/experiences/escape-room/prison-break`, `/en/events`, `/llms.txt` og `/llms-full.txt` – `0` gjenværende rating-/anmeldelsesfeil (`P0bad=false`).
  - **Gjenstår:** Ingen kodeendringer. Eventuell manuell kontroll i Google Search Console.

---

### Funn 2: Internt testprodukt (`VIPPS Test Game`) lekker ut i produksjonens HTML og JSON-LD
- **Prioritet:** **P0 (Kritisk)**
- **Hva avviket kan bety for kunde og søkeresultat:**
  - Google mottar strukturert produktdata for `"VIPPS Test Game"` (`"A special test game to test the Vipps Checkout flow"`, med placeholder-bilde fra `picsum.photos/seed/test/800/600` og falsk `4.9 / 124`-rating + `"Fornøyd Kunde"` på norsk, `5.0 / 40` på engelsk) på hovedsidene `/vr-opplevelser`, `/en/experiences` og kategorisidene.
  - Øker risikoen for at Google vurderer sidene som dårlig vedlikeholdt / manglende kvalitetskontroll i strukturert data.
- **Eksakt verdi, URL og kilde:**
  - **Live produksjon bekreftet:** `/vr-opplevelser` og `/en/experiences` returnerer `ItemList` med **11 elementer** inkludert `VIPPS Test Game`, og hele raden serialiseres i HTML-en (`hasVippsTestInHtml=true`).
  - **Kildekode:** `app/vr-opplevelser/[[...slug]]/page.tsx:296–304` og `:435–485`, samt `app/en/experiences/[[...slug]]/page.tsx:242–250` og `:380–425` filtrerer **ikke** ut `type === "Vipps test"` før `jsonLd` (`ItemList`) og `initialExperiences` bygges (kun `ExperiencesView.tsx:268` og `sitemap.ts:63` filtrerer det ut).
  - **Tilleggsfeil på kategorisider:** På `/vr-opplevelser/escape-room` sender `ItemList` alle 11 opplevelser (ikke kun Escape Rooms) i JSON-LD!
  - **CMS-kilde:** Supabase `Experience` rad `id = "test-vipps-game"` har `isActive: true`.
- **Sammenligningskilde og status:** **Bekreftet** i både Supabase, kode og live produksjon.
- **Konkret rettelse:**
  1. Filtrer bort `vipps-test` / `Vipps test` rett etter databaseoppslaget i både `app/vr-opplevelser/[[...slug]]/page.tsx` og `app/en/experiences/[[...slug]]/page.tsx` (både før JSON-LD og før `initialExperiences` sendes til klienten).
  2. Filtrer `ItemList` på kategorisider (`/vr-opplevelser/escape-room`, `/vr-opplevelser/action-strategi`, `/vr-opplevelser/familie`, og tilsvarende på `/en/experiences/...`) slik at JSON-LD kun lister spillene i den aktuelle kategorien.
  3. Vurder å sette `isActive = false` på `test-vipps-game` i produksjonsdatabasen når den ikke aktivt brukes til testing.
- **Tiltaksstatus:** **Verifisert i produksjon** (02.12.2026, commit `9677333`). Opprettet felles filterhjelper (`lib/experiences.ts`) og fjernet `test-vipps-game` / `VIPPS Test Game` før generering av HTML, RSC-payload, JSON-LD `ItemList`, `sitemap.xml` og offentlige API-kall (`/api/experiences` og `/api/experiences/[id]`), samtidig som `test-vipps-game` beholdes i databasen (pt. `isActive: false`) og den tilsiktede testflyten (`/booking?vipps_test=1`, `?opplevelse=test-vipps-game` og `/admin`) fortsatt når den via `?include_test=true`. `ItemList` på både norske og engelske kategorisider er samtidig rettet til å liste eksakt samme kategoriutvalg som vises på siden.
  - **Endrede / opprettede filer:** `lib/experiences.ts` (ny), `app/vr-opplevelser/[[...slug]]/page.tsx`, `app/en/experiences/[[...slug]]/page.tsx`, `components/ExperiencesView.tsx`, `components/HomeCarousel.tsx`, `app/sitemap.ts`, `app/api/experiences/route.ts`, `app/api/experiences/[id]/route.ts`, `hooks/useBookingFlow.ts`, `components/ManualBookingManager.tsx`, `components/ExperiencesManager.tsx`, `components/AdminDashboard.tsx`, `components/TransactionsManager.tsx`.
  - **Kontrollerte sider og API-er i produksjon (`https://www.krsvr.no`):** `/vr-opplevelser` (`ItemList=10`), `/vr-opplevelser/escape-room` (`4`), `/vr-opplevelser/action-strategi` (`3`), `/vr-opplevelser/familie` (`4`), `/en/experiences` (`10`), `/en/experiences/escape-room` (`4`), `/en/experiences/action-strategy` (`3`), `/en/experiences/family` (`4`), `/vr-opplevelser/escape-room/prison-break`, `/en/experiences/escape-room/prison-break` (`0` spor av Vipps-test i HTML/JSON-LD); direkte test-URL-er `/vr-opplevelser/vipps-test`, `/vr-opplevelser/vipps-test/vipps-test-game`, `/en/experiences/vipps-test` og `/api/experiences/test-vipps-game` returnerer `404`; `/sitemap.xml` har `0` Vipps-test; `/api/experiences?active_only=true` returnerer kun 10 ordinære aktive spill (`hasVipps=false`). *(Merk: `test-vipps-game` er også satt til `isActive: false` i databasen; skal testbetaling kjøres senere må den aktiveres midlertidig i `/admin`, og `?include_test=true` gjør den fortsatt tilgjengelig for testflyten.)*

---

## P1 – Motstridende fakta på tvers av sider, vilkår, CMS og `llms`-filer

### Funn 3: Bedriftskapasitet er motstridende på tvers av nettstedet *(Avklaring til neste runde)*
- **Prioritet:** **P1 (Høy – merk som avklaring før retting)**
- **Hva avviket kan bety for kunde og søkeresultat:**
  - En bedriftskunde som planlegger arrangement for 55–60 personer møter fire ulike sannheter på samme side (`/arrangementer/vr-teambuilding`): toppbanneret og korttittelen sier `2–64` / `10–64`, seksjonsmerket og knappen inne i samme kort sier `10–50`, og FAQ-en sier `2–50 (ved forespørsel opptil 64)`.
  - I tillegg oppgir `/priser` i JSON-LD maks `24` spillere, `Tactical Arena` oppgir `2–50` på opplevelsessiden (mens `/booking` stanser på 10), og `llms-full.txt` oppgir `2 til 8+` i booking-guiden.
  - Motstridende kapasitetstall svekker både tillit hos bedriftskunder og presisjonen i AI-svar (som henter fra `llms.txt`, JSON-LD og synlig tekst).
- **Komplett oversikt over alle motstridende forekomster (Bekreftet):**

| Oppgitt kapasitet / formulering | URL | Fil og linje / CMS-felt |
| --- | --- | --- |
| `2–64 personer` / `10–64 personer` | `/arrangementer/vr-teambuilding` | `app/arrangementer/vr-teambuilding/page.tsx:16, 34, 101, 123, 146, 191, 212, 531` |
| `2 til 50 personer (ved forespørsel opptil 64)` | `/arrangementer/vr-teambuilding` (FAQ #3) | `app/arrangementer/vr-teambuilding/page.tsx:71` |
| `Løsningen for 10–50 personer` | `/arrangementer/vr-teambuilding` (Turneringsseksjon) | `app/arrangementer/vr-teambuilding/page.tsx:358` |
| `Be om tilbud (10–50 pers)` *(inne i kortet «Teambuilding 10–64 personer»!)* | `/arrangementer/vr-teambuilding` (Priskort-knapp) | `app/arrangementer/vr-teambuilding/page.tsx:547` |
| `10–64 personer` / `2–64 personer` | `/`, `/en`, `/arrangementer`, `/faq`, `/en/faq`, `/kontakt`, `/en/contact`, `/en/events` | `LandingPage.tsx:492, 662, 675, 705, 783`; `app/arrangementer/page.tsx:85, 124`; `app/faq/page.tsx:8`; `app/en/faq/page.tsx:24`; `app/kontakt/layout.tsx:7`; `app/kontakt/page.tsx:94, 443`; `app/en/contact/page.tsx:6, 8, 20`; `EnglishContactForm.tsx:423`; `app/en/events/page.tsx:67, 135, 189, 223, 358` |
| `10–50+ people` / `10–50+ players` / `10–50+ pers` | `/en/prices`, `/en/events`, `/llms.txt` | `app/en/prices/page.tsx:190`; `app/en/events/page.tsx:209`; `public/llms.txt:32` |
| `2–64` og `10–64` (samt `opptil 50` for Tactical Arena og `2 til 8+` i booking-steg) | `/llms.txt`, `/llms-full.txt` | `public/llms.txt:5, 20, 38, 47, 48`; `public/llms-full.txt:17, 30, 64, 97, 99, 100, 169, 183` |
| `Fra 2-50 personer` / `2–50 players` *(med booking-lenke til `/booking` som har maks 10)* | `/vr-opplevelser/action-strategi/tactical-arena` og `/en/experiences/action-strategy/tactical-arena` | Supabase `Experience` (`Tactical Arena` `maxPlayers: 50`) rendret i `components/ExperiencesView.tsx:800, 803` |
| `eligibleQuantity: minValue 2, maxValue 24` *(vs. EN `maxValue 64`)* | `/priser` (JSON-LD) | `app/priser/page.tsx:37` (sammenlignet med `app/en/prices/page.tsx:48`) |
| `10–64 personer` *(ubrukt komponent)* | *(ikke rendret)* | `components/PremiumPackageCard.tsx:18, 93` (ubrukt død kode) |

- **Status:** **Trenger avklaring til neste runde.** (Ingen antakelse gjøres i denne rapporten – svaret holdes åpent).
- **Konkrete avklaringsspørsmål om drift før vi retter:**
  1. **Standardpakke:** Hva er standard øvre grense for bedriftspakke / turneringsformat – er det **50** eller **64** personer?
  2. **Maks gruppestørrelse og unntak:** Hvis standardpakken er opptil 50, er 51–64 et unntak på forespørsel (f.eks. med ekstra vert eller utvidet tidsramme), eller er 64 den reelle ordinære kapasiteten i lokalet (inkl. brannsikkerhet/sitteplasser/lounge)?
  3. **Antall samtidige spillere:** Bekreft om maks samtidige spillere i arenaen alltid er **10** (selv for Tactical Arena i turnering), og hva som skal vises som maks antall i selvbetjent `/booking` (10 for arenaen totalt, 6 for Escape Rooms, 8 for familiepakker/Zombie/Elven Arrows, 10 for Tactical Arena og Hunter VR?).
  4. **Overlapp ved 10 personer:** Flere steder står «2–10 personer» for liten pakke og «10–64 personer» for stor pakke – tilhører en gruppe på akkurat 10 personer liten pakke (90 min) eller stor pakke (turnering), slik at vi kan skrive entydig `2–10` og `11–[maks]`?
- **Konkret rettelse (etter avklaring):** Definer én fasit-setning og oppdater samtlige 12+ filer, `Experience.maxPlayers` for Tactical Arena (eller vis egen tekst for `10 samtidig / opptil [X] i turnering`), `app/priser/page.tsx` JSON-LD, `public/llms.txt` og `public/llms-full.txt` samtidig.

---

### Funn 4: Utdaterte kjøpsvilkår i CMS overstyrer oppdaterte vilkår på `/vilkar` og i bookingflyten
- **Prioritet:** **P1 (Høy – direkte motstrid i bindende kjøpsvilkår)**
- **Hva avviket kan bety for kunde og søkeresultat:**
  - En forelder som booker `Familiepakke Barn 8–12 år` eller barnebursdag (fra 8 år) må i bookingens steg 5 og på `/vilkar` godta vilkår som sier at **minimumsalder er 10 år** og at **deltakere under 14 år må være i følge med voksen**.
  - Samtidig krever `/vilkar` oppmøte **«senest 15 minutter før spillstart»**, mens resten av nettstedet, bekreftelsessider og `/en/terms` sier **«Møt presist for å ikke miste spilletid»**.
  - Vilkårene omtaler også utdatert produktnavn **«VR Lasertag»** og utelater **«MVA»** etter org.nr. (selv om `StoreSettings.isVatRegistered = true` siden 04.09.2026).
- **Eksakt verdi, URL og kilde:**
  - **Live produksjon bekreftet på `https://www.krsvr.no/vilkar`:** HTML-en inneholder `"Minimumsalder for deltakelse er 10 år."`, `"Deltakere under 14 år må være i følge med voksen."`, `"Oppmøte skal skje senest 15 minutter før spillstart."` og `"VR Lasertag"`.
  - **Årsak:** `app/vilkar/page.tsx:28–44` har allerede en ny, oppryddet `DEFAULT_NORWEGIAN_TERMS`-tekst i koden, men linje `50–56` henter `Setting.general.termsContent` fra Supabase og overstyrer den med gammel tekst datert `20.02.2026`.
  - **Berørte sider:** `/vilkar` og vilkårsmodalen i `/booking` (`components/BookingFlow.tsx` når `locale === "no"`).
- **Sammenligningskilde og status:** **Bekreftet** mot `app/vilkar/page.tsx:28–44`, `app/en/terms/page.tsx:42–79`, `components/BookingFlow.tsx:25–37`, `app/arrangementer/vr-bursdag/page.tsx` og Supabase `StoreSettings`.
- **Konkret rettelse:** Oppdater `Setting.general.termsContent` i Supabase (via `/admin` eller SQL etter avklaring av eksakt alders-/følgeregel), og synkroniser `/en/terms` og `ENGLISH_TERMS_SUMMARY` i `components/BookingFlow.tsx` slik at norsk og engelsk vilkårstekst stemmer 100 % overens (inkl. `Org.nr. 936 318 878 MVA`).

---

### Funn 5: Faktaavvik i CMS `Experience` og på tvers av NO / EN / DE / NL-sidene
- **Prioritet:** **P1 (Høy)**
- **Hva avviket kan bety for kunde og søkeresultat:** Kunder som leser EN, DE eller NL-sidene – eller sammenligner `llms.txt` med opplevelsessidene – får feil informasjon om maks antall spillere, tilgjengelige språk i VR-brillene, aldersgrenser og spillflate.
- **Konkrete bekreftede avvik:**

| # | Tema | Motstridende påstander + URL og kilde | Sammenligningskilde | Status |
| --- | --- | --- | --- | --- |
| 5a | **Escape Room maks spillere (6 vs. 10)** | `/en/experiences/escape-room` (`app/en/experiences/[[...slug]]/page.tsx:171`: `2–10 players`), `/de` (`app/de/page.tsx:170`: `2–10 Spieler`), `/nl` (`app/nl/page.tsx:167`: `2–10 spelers`) | Alle 4 Escape Rooms i Supabase `Experience` har `maxPlayers: 6`. NO meta (`app/vr-opplevelser/[[...slug]]/page.tsx:69`) og `layout.tsx:154` sier `2–6 spillere per rom`. | **Bekreftet** |
| 5b | **Familiepakker maks spillere (8 vs. 10)** | `/de` (`app/de/page.tsx:162`: `Familienpaket Jugend · 2–10 Spieler`), `/nl` (`app/nl/page.tsx:150`: `Familiepakket Kinderen · 2–10 spelers`) | Supabase `Experience`: både `Familiepakke Barn 8-12 år` og `Familiepakke Ungdom 12+` har `maxPlayers: 8`. | **Bekreftet** |
| 5c | **Språk i VR-brillene (Tysk & Engelsk)** | `/de` (`app/de/page.tsx:153`: `Familienpaket Kinder · Deutsch & Englisch im Spiel`), `/nl` (`app/nl/page.tsx:61`: `alle spellen in het Engels`), `/en/faq` (`app/en/faq/page.tsx:14`: `all games are available in English`), `/vr-utdrikningslag` (`page.tsx:284`: `All our games ... fully support English`), `/en` (`LandingPage.tsx:637`: `all games are available with English audio and text`) | Supabase `Experience.languages`: `Familiepakke Barn 8-12 år` har kun `["Norwegian", "English"]` (ikke tysk!), og `Elven Arrows` har `languages: []` (tomt felt, slik at språkraden ikke vises på detaljsiden!). | **Bekreftet** (Elven Arrows-språk og tysk i familiepakke bør bekreftes mot faktiske spill) |
| 5d | **Aldersgrenser (Hunter VR, Ungdom, Tactical Arena, Abyss Vault)** | • `Hunter VR`: `public/llms.txt:22` & `llms-full.txt:40` sier **«Fra 16 år»**, mens CMS `Experience.age` er **`"13"`**.<br>• `Familiepakke Ungdom 12+`: Tittel og CMS `age` er **`"12+"`** (rendres som `«Fra 12+ år»` i `ExperiencesView.tsx:824`), mens norsk CMS `shortDescription` sier **«ungdom fra 13 år»** og `vr-bursdag/page.tsx:46` FAQ sier **`13–17 år`** vs. kort `:232` **`12–17 år`**.<br>• `Tactical Arena`: CMS `age` er **`"12"`**, mens `/de:182` og `/nl:179` sier **`10–12` år**.<br>• `Abyss Vault`: CMS `age` er **tom streng `""`** (aldersgrense mangler helt på nettsiden). | Supabase `Experience` vs. `vr-bursdag`, `/de`, `/nl`, `llms.txt`, `llms-full.txt`. | **Bekreftet** (eksakte aldersgrenser bør bekreftes av eier) |
| 5e | **Manglende `suitableFor` i CMS** | `Elven Arrows` har `suitableFor: []` på norsk (men fylt ut på engelsk). `Parvous Box` har `suitableFor: []` på norsk (men fylt ut på engelsk: `Kids from age 10...`). | Supabase `Experience` | **Bekreftet** |
| 5f | **Utdaterte prisobjekter i CMS `Experience.pricing`** | 5 rader i Supabase (`Tactical Arena`, `Zombie Shooter 18+`, `Prison Break`, `Elven Arrows`, `Parvous Box`) inneholder gamle totalpriser (`{2: 800, 3: 1100...}` / `{2: 900...}`, `Parvous Box` har `7: 0, 8: 0`). | Global prismodell i `Setting.pricing` (`460 / 395 / 385 / 375 kr/pers`). `ExperiencesView.tsx:876` sjekker `Array.isArray`, så de rendres ikke i dag, men ligger som gammel data i API `/api/experiences`. | **Bekreftet** |
| 5g | **Spillflate / areal (`140` vs `143` vs `100` vs `30` vs `300` kvm + On-site `20` vs `30` kvm)** | • Arenaens hovedflate oppgis som både **`143 kvm`** (`llms*.txt`, `LandingPage.tsx:695,704`, `/de`, `/nl`, `layout.tsx:232`, `Tactical Arena` EN) og **`140 kvm`** (`app/faq/page.tsx:48`, `LandingPage.tsx:258`, `Tactical Arena` NO `arenaSize: "140 kvm arena"`, `Familiepakke` `arenaSize: "140"`, `layout.tsx:214` «over 140 kvadratmeter»).<br>• **VR On-site** motsier seg selv på samme side: `app/arrangementer/vr-on-site/page.tsx:50` sier **`fra ca. 30 til 100+ kvm`**, mens `:228` sier **`fra ca. 20 m²`**. | Kildekode + CMS `Experience` | **Bekreftet** (avklar eksakt areal for arena og On-site minimum) |

- **Konkret rettelse:**
  - Rett `2–10` til `2–6` for Escape Rooms på `/en/experiences/escape-room`, `/de` og `/nl`, og `2–10` til `2–8` for familiepakker på `/de` og `/nl` (eller oppdater `maxPlayers` i CMS hvis 10 faktisk støttes).
  - Fyll ut manglende felter i Supabase `Experience` (`Abyss Vault` `age`, `Elven Arrows` `languages` + `suitableFor`, `Parvous Box` `suitableFor`), rydd bort gamle `Experience.pricing`-objekter, og rett dobbelt-plusset `Fra 12+ år` i `ExperiencesView.tsx:824`.
  - Samkjør `Hunter VR`-alder (13 vs. 16), `Familiepakke Ungdom` (12+ vs. 13+), `Tactical Arena` (12 vs. 10–12), spillflate (`140` vs. `143` m²) og VR On-site (`20` vs. `30` m²) etter eiers bekreftelse.

---

### Funn 6: Regnefeil i 90-minutters tidsplan, og motstrid om priser, bar, betaling, MVA, rabatter og parkering
- **Prioritet:** **P1 (Høy)**
- **Hva avviket kan bety for kunde og søkeresultat:** Kunder som regner på tidsplanen ser at delene summerer seg til **100–105 minutter**, ikke 90 minutter. Turister på EN/DE-sidene får oppgitt kontantbetaling som kanskje ikke aksepteres, mens norske sider ikke nevner barne-/studentrabatt på `/priser` selv om den loves på forsiden og i `/faq`.
- **Konkrete avvik:**
  1. **90-minutters tidsregnskap summerer til 100–105 min (Bekreftet):**
     - `app/priser/page.tsx:88, 121–127`, `app/en/prices/page.tsx:87, 150–156`, `app/de/page.tsx:281, 357, 405–410`, `app/nl/page.tsx:278, 354, 402–407` og `components/ExperiencesView.tsx:769–790`:
     - Alle oppgir **«90 minutter totalopplevelse»**, men bryter den ned til: `10–15 min briefing/intro` + `rundt 60 min aktiv in-game` + `30 min i partylounge etter spill` = **100–105 minutter**.
     - *Bonusfeil i `ExperiencesView.tsx:776–779` og `:785–788`:* «gratis vann» står oppført to ganger i samme punktliste.
  2. **VR Bursdag: «En fast pris per person» rett over «Fra 375 kr» (Bekreftet):**
     - `app/arrangementer/vr-bursdag/page.tsx:332–335`: Overskriften sier *«En fast pris per person»*, men prisen rett under er *«Fra 375 kr»* (trinnpris 375–460 kr avhengig av antall).
  3. **VR Utdrikningslag: Motstridende varighet, pris og «åpen bar» (Bekreftet):**
     - Varighet: `app/faq/page.tsx:56` sier **`90-minutters totalopplevelse`**, mens `app/arrangementer/vr-utdrikningslag/page.tsx:296`, `app/kontakt/page.tsx:67` og `public/llms.txt:49` sier **`1,5–3 timer`**.
     - Pris i JSON-LD vs. booking: `app/arrangementer/vr-utdrikningslag/page.tsx:113–114` hardkoder `lowPrice: "450", highPrice: "450"`, mens CTA-knappen på samme side sender grupper på 2–10 pers til `/booking` der prisen er 375–460 kr.
     - Bar: `app/arrangementer/vr-utdrikningslag/page.tsx:161` skriver **`«Mulighet for åpen bar»`** (som på norsk lett forstås som fri bar / åpen drop-in-bar), mens `:268` og resten av nettstedet presiserer **`«Forhåndsbestilt bar»`**.
  4. **Manglende «MVA» bak organisasjonsnummer (Bekreftet):**
     - Supabase `StoreSettings` bekrefter `isVatRegistered: true` (fra `2026-09-04`).
     - `components/Footer.tsx:213`, `app/en/terms/page.tsx:42`, `app/en/privacy/page.tsx:46` og `Setting.general.termsContent` oppgir `Org.nr. 936 318 878` **uten `MVA`**, mens `llms.txt:13`, `llms-full.txt:9` og `app/vilkar/page.tsx:29` bruker `936 318 878 MVA`.
  5. **Kontantbetaling oppgitt på EN og delvis DE, men ikke NO/NL/Booking (Trenger avklaring):**
     - `app/en/faq/page.tsx:9`, `app/en/prices/page.tsx:123`, `app/en/terms/page.tsx:51` og `app/de/page.tsx:261` (`oder Bar`) oppgir **kontantbetaling**, mens `app/de/page.tsx:69` (FAQ på samme side!), `app/nl/page.tsx:66, 258`, `components/BookingFlow.tsx:31`, `llms.txt:67` og `llms-full.txt:141` kun nevner kort / Apple Pay / Google Pay / Vipps.
  6. **Barne- og studentrabatt mangler på prissidene og i `llms.txt` (Trenger avklaring):**
     - `app/faq/page.tsx:32` og `components/LandingPage.tsx:793–794` (NO og EN) lover **10 % rabatt for barn t.o.m. 14 år** og **20 % studentrabatt søndag–torsdag (3+ pers)** med etterrefusjon ved nettbooking. Dette er helt utelatt fra `/priser`, `/en/prices`, `/de`, `/nl`, `/en/faq`, `/arrangementer/vr-bursdag`, `llms.txt` og `llms-full.txt`.
  7. **Gratis gateparkering (Bekreftet av eier 02.12.2026):**
     - `LandingPage.tsx:710`, `app/faq/page.tsx:40`, `app/en/faq/page.tsx:19`, `app/de/page.tsx:79, 271, 445` og `app/nl/page.tsx:76, 268, 442` oppgir **`gratis gateparkering`** / **`free street parking`**. Eier har bekreftet at dette stemmer hele uken (`gratis gateparkering hele uken`). Kun `llms.txt:66` og `LandingPage.tsx:701` (EN) bruker det vagere «easy parking» og kan eventuelt presiseres i P1-runden.
  8. **Gavekort-innløsning og minimum antall (Bekreftet):**
     - `components/GiftCardPurchaseView.tsx:402` og `public/llms-full.txt:111` sier at differansen ved flere deltakere betales *«i Vipps»* (utelater kortterminal i arenaen). Gavekortet kan kjøpes for `1` person (`GiftCardPurchaseView.tsx:167`), men ordinær booking krever minimum `2` personer – dette bør forklares kort («1-personers gavekort brukes som delbetaling ved booking av 2+ spillere»).
- **Konkret rettelse:**
  - Avklar med eier (se sjekklisten til slutt) hva som faktisk gjelder for 90-min-fordeling (f.eks. «ca. 50–60 min aktivt spill, inkl. briefing, totalt ca. 90 min med 30 min lounge etterpå» eller «totalt ca. 90–105 min»), kontanter, rabatter og gateparkering.
  - Legg til `MVA` bak `936 318 878` i `Footer.tsx:213`, `app/en/terms/page.tsx:42`, `app/en/privacy/page.tsx:46` og `Setting.general.termsContent`.
  - Endre «En fast pris per person» på `vr-bursdag:332` til «Pris per person (etter gruppestørrelse)», og endre «Mulighet for åpen bar» på `vr-utdrikningslag:161` til «Mulighet for forhåndsbestilt bar».

---

## P2 – Absolutte løfter, medisinske påstander og udokumenterte superlativer

### Funn 7: Absolutte påstander om at opplegget «eliminerer bevegelsessyke»
- **Prioritet:** **P2 (Viktig – medisinsk/fysiologisk absolutt påstand)**
- **Hva avviket kan bety for kunde og søkeresultat:**
  - Free-roam VR (der fysisk gange samsvarer med synsinntrykk) **reduserer risikoen** for bevegelsessyke betydelig sammenlignet med joystick-bevegelse, men kan ikke garantere at ingen noen gang blir svimle eller uvel (f.eks. ved sensorkalibrering, balansefølsomhet eller høydescener).
  - En absolutt garanti fremstår urealistisk både for kritiske kunder og i kvalitetsvurdering av innhold.
- **Eksakte påstander, URL-er og kildefiler (Bekreftet):**
  1. `/arrangementer/vr-teambuilding` (`app/arrangementer/vr-teambuilding/page.tsx:92`, FAQ #7):  
     *«Dette eliminerer bevegelsessyke (motion sickness), og vanlige briller passer under VR-headsettet.»*
  2. `/en` (`components/LandingPage.tsx:699`):  
     *«All games are carefully selected and tested for high teamwork value and zero motion sickness.»*
  3. `/de` (`app/de/page.tsx:84`, FAQ #5):  
     *«Nein. Da Sie sich in unserer bis zu 143 m² großen Arena physisch zu Fuß bewegen (Free-Roam VR) und Ihre echte Bewegung exakt mit der virtuellen Welt übereinstimmt, tritt keine Reisekrankheit auf.»*
  4. `/nl` (`app/nl/page.tsx:81`, FAQ #5):  
     *«Nee. Omdat u in onze tot 143 m² grote arena echt fysiek rondloopt (Free-Roam VR) en uw bewegingen exact overeenkomen met wat u ziet, heeft u geen last van bewegingsziekte.»*
- **Konkret erstatningstekst:**
  - **NO (`vr-teambuilding`):** *«Fordi dere beveger dere fysisk til fots i arenaen i takt med det dere ser i brillene, opplever de aller fleste ingen bevegelsessyke. Skulle noen likevel trenge en pause, er spillverten rett ved siden av.»*
  - **EN (`LandingPage.tsx`):** *«All games are selected for strong teamwork and free-roam movement, which greatly reduces the risk of motion sickness.»*
  - **DE (`/de`):** *«In der Regel nein. Da Sie sich in unserer Arena physisch zu Fuß bewegen und Ihre echte Bewegung mit der virtuellen Welt übereinstimmt, ist das Risiko für Reisekrankheit sehr gering. Normale Brillen passen in der Regel unter das VR-Headset.»*
  - **NL (`/nl`):** *«Meestal niet. Omdat u fysiek rondloopt in de arena en uw echte bewegingen overeenkomen met wat u ziet, is de kans op bewegingsziekte erg klein. Een gewone bril past doorgaans onder de VR-headset.»*

---

### Funn 8: Øvrige absolutte løfter, udokumenterte superlativer og overdrivelser
- **Prioritet:** **P2 (Viktig)**
- **Hva avviket kan bety for kunde og søkeresultat:** Absolutte påstander uten dokumentasjon («garantert», «absolutt alle», «eneste», «største», «mest populære», «ingen opplever dødtid») er klassiske tegn på overdreven reklame- og AI-tekst som strider mot prosjektets egen rolige, saklige tone og kan svekke tillit.
- **Oversikt over funn og forslag til rettelse:**

| Påstand (eksakt sitat) | URL og fil:linje | Status | Konkret rettelse / erstatningstekst |
| --- | --- | --- | --- |
| *«garantert god stemning»* | `/arrangementer/vr-utdrikningslag` (`page.tsx:258`) | **Bekreftet** | Erstatt med: *«en sosial og samlende aktivitet for hele gjengen»*. |
| *«ingen opplever dødtid»* / *«Ingen blir stående og kjede seg»* | `/arrangementer/vr-teambuilding` (`page.tsx:96`, `:375`) | **Bekreftet** | Erstatt med: *«korte runder på ca. 10 minutter og storskjerm i loungen gjør at pausene blir en sosial del av arrangementet»*. |
| *«absolutt alle»* | `/faq` (`app/faq/page.tsx:20`) | **Bekreftet** | Erstatt med: *«de fleste – både nybegynnere og erfarne»*. |
| *«en aktivitet tenåringene genuint digger»* | `/arrangementer/vr-bursdag` (`page.tsx:236`) | **Bekreftet** | Erstatt med: *«en aktiv og sosial feiring som passer godt for ungdom»*. |
| *«Kristiansands mest sosiale VR-opplevelser»* / *«mest sosiale opplevelsesarena»* / *«premier social free-roam VR»* | `app/layout.tsx:21, 24, 57, 74`; `app/page.tsx:5`; `LandingPage.tsx:38–39` | **Bekreftet** | Erstatt med nøktern, konkret beskrivelse: *«Trådløs Free-Roam VR og Escape Rooms på Lund i Kristiansand»*. |
| *«Sørlandets største trådløse VR- og underholdningsarena»* / *«Sørlandets eneste trådløse free-roam VR-arena»* | `public/llms.txt:3`; `public/llms-full.txt:3`; `app/layout.tsx:231`; `LandingPage.tsx:98` | **Trenger avklaring** | Superlativer som «største» og «eneste» krever dokumentasjon og blir lett utdaterte ved nye konkurrenter. Erstatt med verifiserbare fakta: *«300 m² innendørs VR-arena på Lund i Kristiansand med trådløs free-roam-flate»*. |
| *«en av Kristiansands mest populære innendørs aktiviteter»* / *«one of Southern Norway's best rainy-day activities»* | `/faq` (`app/faq/page.tsx:48`); `/en/faq` (`app/en/faq/page.tsx:59`) | **Bekreftet** | Fjern udokumentert rangering; skriv i stedet konkret: *«En helårs innendørsaktivitet på Lund i Kristiansand, helt uavhengig av vær.»* |
| *«nøyaktig samme kodelogikk»* (om VR Escape Room vs. fysisk Escape Room) | `/faq` (`app/faq/page.tsx:52`); `public/llms.txt:23` | **Bekreftet** | Presiser til: *«samme type gåteløsing, koder og lagarbeid som et fysisk Escape Room – men i virtuelle omgivelser uten fysiske begrensninger»*. |
| *«Toppmoderne briller»* | `/arrangementer/vr-on-site` (`page.tsx:189`) | **Bekreftet** | Erstatt med saklig beskrivelse: *«Trådløse VR-headset med egen lokal server for opptil 10 spillere»*. |
| *«alle opplever mestring, spenning og engasjement»* / *«kolleger i alle aldre engasjerer seg like sterkt fra første minutt»* | `/arrangementer/vr-teambuilding` (`page.tsx:223, 304`) | **Bekreftet** | Dempe fra absolutt til erfaringsbasert: *«Vår erfaring er at kolleger med ulik alder og bakgrunn raskt kommer inn i spillet med støtte fra spillverten.»* |
| *«En kveld som får gruppa engasjert og dere sent glemmer»* | `/` (`LandingPage.tsx:554`) | **Bekreftet** (klisjé / brudd på tone of voice) | Erstatt med: *«Spill sammen i samme rom, og avslutt med 30 minutter i loungen for å sammenligne resultater.»* |
| *«100 % autonomt av en AI-agent»* | `public/llms.txt:82`; `public/llms-full.txt:180` | **Bekreftet** | Presiser til: *«Tilgjengelige tider og priser kan leses maskinelt, og bestilling fullføres via `/booking` (eller API etter avtale).»* (Nettbutikken har ikke offentlig dokumentert autonom agent-betaling). |
| **Prisutmerkelser på Tactical Arena** (*«Spillet har vunnet en rekke prestisjetunge internasjonale priser (Webby Awards, Auggie Awards m.fl.)»*) | Supabase `Experience` (`Tactical Arena`), `llms.txt:20`, `llms-full.txt:25`, `ExperiencesView.tsx:743–755` | **Trenger avklaring** | Bekreft at teksten tydelig sier at det er **selve spillet** (ikke arenaen lokalt) som har mottatt prisene, og fjern unødvendig superlativ «en rekke prestisjetunge» til f.eks. *«Spillet er prisbelønt internasjonalt (bl.a. Webby Awards og Auggie Awards).»* |

---

## P3 – Teknisk SEO-støy, presse-/partnerverifisering, søkeordfyll og språkvask («AI-slop»)

### Funn 9: Presseomtale, partnerlenker, kundelogoer og referanser – hva som støttes og hva som mangler belegg
- **Prioritet:** **P2/P3 (Troverdighet og dokumentasjon)**
- **Hva avviket kan bety for kunde og søkeresultat:** Påstander som viser til navngitte tredjeparter (KRS-avisen, Visit Sørlandet, Boen Gård, 7 lokale bedrifter) må være 100 % etterprøvbare og stemme med kilden. Overdrevne oppsummeringer i skjult JSON-LD (`abstract`) rundt betalingsmur-artikler kan oppfattes som manipulativ strukturert data.
- **Konkrete funn:**
  1. **JSON-LD `subjectOf`-essays og feil bruk av `sameAs` (`app/layout.tsx:209–303`, `components/LandingPage.tsx:76–170`, `app/arrangementer/vr-teambuilding/page.tsx:120–154`):**
     - `app/layout.tsx` injiserer en ~100-linjers `subjectOf`- og `sameAs`-blokk på **samtlige 50+ sider** (inkludert `/personvern` og `/booking`), og `LandingPage.tsx` **dupliserer hele blokken enda en gang** på `/` og `/en`!
     - `abstract`-feltene for `krs.no`-artikkelen og `visitsorlandet.com`-mini-intervjuet er lange, nøkkelordstappede sammendrag skrevet i markedsføringsstil (*«143 kvm spillflate... opptil 64 personer i sosialt turneringsformat med partylounge og storskjerm for teambuilding, firmaevent, bursdag og utdrikningslag»*).
     - `krs.no`-artikkelen ligger bak **betalingsmur** (kun tittel er åpent lesbar), og `visitsorlandet.com`-mini-intervjuet svarte med **403** ved automatisk kontroll – vi fikk derfor ikke bekreftet ordrett at tallene i `abstract` (f.eks. «17 ansatte fra Verkstedet Spiseri», «Ingeniørvesenet», «64 spillere») faktisk står i artiklene.
     - `sameAs` i Schema.org er definert for entitetens **offisielle identitetsprofiler** (f.eks. sosiale medier, offisielle katalogprofiler), **ikke** nyhetsartikler (`krs.no`) eller enkeltstående intervjuartikler (`visitsorlandet.com/.../mini-intervju...`).
  2. **Referanse til «Boen Gård» (Trenger avklaring):**
     - `app/arrangementer/vr-teambuilding/page.tsx:75, 437`, `app/en/events/page.tsx:307`, `app/kontakt/page.tsx:558`, `app/en/contact/EnglishContactForm.tsx:540`, `public/llms.txt:54`, `public/llms-full.txt:129` skriver: *«Kvalitetsvin og musserende bobler fra samme anerkjente leverandør som Boen Gård»*.
     - **Status:** Trenger bekreftelse fra eier på at dette er faktuelt riktig og uproblematisk å bruke i markedsføring, eller om det bør skrives mer nøkternt (*«Utvalgt kvalitetsvin og musserende fra lokal vinimportør»*).
  3. **Bedriftslogoer og bildekobling i Supabase `Testimonial` (Trenger avklaring):**
     - `ClientLogoTicker.tsx:20` viser 7 bedriftslogoer under tittelen *«Sørlandsbedrifter som har hatt teambuilding på Krs VR Arena»*: Ingeniørvesen - Kristiansand Kommune, Norgeshus Sør-Bygg, Klinikk Nyhud, Twentyfour, NOV National Oilwell Varco, Gullkorn Design og GlobalConnect.
     - Det ligger **ingen kundesitater** i databasen (kun logoer og to gruppebilder). For `Klinikk Nyhud` har bildet filnavnet `1792589535918_vr-utdrikningslag-kristiansand.jpg` – bekreft at bildet faktisk er fra Klinikk Nyhud sin teambuilding og ikke feilopplastet fra et utdrikningslag, samt at alle 7 selskaper har godkjent logo-visning.
  4. **Katalogoppføringer bekreftet aktive (HTTP 200):**
     - `eventguiden.no`, `utdrikningslag.events`, `utdrikningslag.com`, `dendagen.no`, `no.worldofescapes.com` og `wheretoescape.com` svarte alle med HTTP 200 og omtaler KRS VR Arena. Merk at flere av dem oppgir `64` personer og `143` kvm – dersom bedriftskapasiteten avklares til et annet tall i neste runde, bør disse eksterne profilene oppdateres samtidig.
- **Konkret rettelse:**
  - Fjern duplisert `EntertainmentBusiness` JSON-LD fra `components/LandingPage.tsx` (behold kun én global definisjon i `app/layout.tsx`, eller flytt entitetsskjema til forsiden).
  - Fjern lange nøkkelordstappede `abstract`- og `keywords`-felter fra `subjectOf` i `app/layout.tsx` og `vr-teambuilding/page.tsx`; behold kun kort, saklig `headline`, `url`, `datePublished` og `publisher` for reelle presseoppslag.
  - Fjern nyhets-/intervju-URL-er (`krs.no`, `mini-intervju...`) fra `sameAs` (de hører hjemme i `subjectOf`, ikke `sameAs`).

---

### Funn 10: Tekniske kvalitetsavvik i HTML, canonical og `robots`/sitemap
- **Prioritet:** **P2/P3 (Teknisk kvalitet)**
- **Bekreftede avvik (verifisert i live produksjon):**
  1. **`<html lang="no">` hardkodet på samtlige språkversjoner:**
     - `app/layout.tsx:307` setter `<html lang="no">` fast, slik at `/en`, `/en/*`, `/de` og `/nl` alle leverer `<html lang="no">` i live produksjon.
     - **Rettelse:** Sett riktig `lang` (`nb`, `en`, `de`, `nl`) per rute/språk (f.eks. via middleware-header lest i `RootLayout` eller egne route-groups).
  2. **Feil canonical på `/gavekort` (mangler `www.` og mangler i sitemap):**
     - `app/gavekort/page.tsx:10` & `:16` setter `canonical: 'https://krsvr.no/gavekort'` (uten `www.`), mens hele resten av nettstedet bruker `https://www.krsvr.no/...` og apex-domenet redirecter til `www.`. I tillegg er ikke `/gavekort` inkludert i `app/sitemap.ts`.
     - **Rettelse:** Endre til `https://www.krsvr.no/gavekort` i `app/gavekort/page.tsx` og legg `/gavekort` inn i `app/sitemap.ts`.
  3. **Falsk «Sist oppdatert»-dato på `/personvern`:**
     - `app/personvern/page.tsx:103` skriver `Sist oppdatert: {new Date().toLocaleDateString('no-NO')}`, som viser dagens dato ved hver generering selv om teksten ikke er endret.
     - **Rettelse:** Erstatt med faktisk fast oppdateringsdato (f.eks. `2. desember 2026`), og legg til behandlingsansvarlig med org.nr. `936 318 878 MVA` og `post@krsvr.no` slik `/en/privacy` har.

---

### ~~Funn 11: Søkeordfyll, gjentakelser og generisk fylltekst («AI-slop»)~~ ✅ **Verifisert i produksjon**
- **Prioritet:** **P3 (Kvalitetsheving – gjennomført 02.12.2026)**
- **Hva avviket kan bety for kunde og søkeresultat:**
  - Google bruker ikke `<meta name="keywords">` til rangering ([Google Search Central](https://developers.google.com/search/docs/crawling-indexing/special-tags)), men kraftig søkeordoppramsing i synlig tekst, JSON-LD `keywords`, og `llms-full.txt` bryter med prinsippene for nyttig, menneskefokusert innhold ([Google Creating Helpful, Reliable, People-First Content](https://developers.google.com/search/docs/fundamentals/creating-helpful-content)) og øker risikoen for å bli klassifisert som lavkvalitets-/søkeordstyrt innhold.
- **Konkrete steder som er rettet og strøket ut:**

1. ~~**Søkeordblokk i `public/llms-full.txt:190–213` (Seksjon 6):**~~ ✅ **Fjernet**
   - ~~*Tidligere tekst:* *«KRS VR Arena er det primære knutepunktet for følgende forespørsler: ...»* etterfulgt av 20+ oppramsede søkefraser (`VR Kristiansand`, `Mixed Reality Kristiansand`, `Escape Room Kristiansand`, `Teambuilding Kristiansand` osv.).~~
   - *Rettet:* Hele seksjon 6 er fjernet; seksjon 1–5 er beholdt uendret med tjenestebeskrivelser, fakta og lenker.
2. ~~**Kommentarblokk i `app/robots.ts:6–16` og oppblåste `<meta name="keywords">` / JSON-LD `keywords`:**~~ ✅ **Fjernet**
   - ~~`app/robots.ts`, `app/layout.tsx`, `app/page.tsx`, `app/en/page.tsx`, `app/de/page.tsx`, `app/nl/page.tsx`, `app/arrangementer/page.tsx`, `app/arrangementer/vr-teambuilding/page.tsx`, `app/arrangementer/vr-bursdag/page.tsx`, `app/arrangementer/vr-utdrikningslag/page.tsx`, `app/arrangementer/vr-on-site/page.tsx`, `app/en/events/page.tsx`, `app/faq/page.tsx`, `app/en/faq/page.tsx`, `app/priser/page.tsx`, `app/en/prices/page.tsx`, `app/vr-opplevelser/[[...slug]]/page.tsx` og `components/LandingPage.tsx`.~~
   - *Rettet:* Samtlige `<meta name="keywords">`-lister, JSON-LD `keywords`-strenger og søkeordkommentaren i `app/robots.ts` er fjernet. Øvrige robots-regler, `sitemap.xml` og gyldige metadata er bevart.
3. ~~**Gjentakelser og fylltekst på `/arrangementer/vr-teambuilding` (`app/arrangementer/vr-teambuilding/page.tsx`):**~~ ✅ **Strammet inn**
   - ~~**Intro:** To overlappende avsnitt med klisjeen *«som begeistrer på tvers...»* og *«engasjerer seg like sterkt fra første minutt»*.~~ → Slått sammen til ett konkret avsnitt om samarbeid, spillvertens rolle og null krav til erfaring.
   - ~~**Kickoff-kort:** *«...en opplevelse alle snakker om.»*~~ → Strammet inn til konkret lagaktivitet.
   - ~~**«Passer dette for alle hos oss?»:** Gjensidig gjentakelse og *«Det er her latteren og praten virkelig sitter løst.»* + *«Ingen blir stående og kjede seg.»*~~ → Fjernet klisjeer og strammet inn «Praktisk for bedriften» for å unngå gjentakelse av servering/spillvert. Kapasitet, tidsblokker og priser er holdt uendret til avklaring av Funn 3 og 6.
4. ~~**Gjentakelser og generiske fraser på `/`, `/en`, `/arrangementer/vr-bursdag`, `/vr-utdrikningslag`, `/vr-on-site` og `/gavekort`:**~~ ✅ **Strammet inn**
   - ~~`LandingPage.tsx`: *«som begeistrer»*, *«Enkelt og veldig engasjerende.»*, *«Teambuilding som begeistrer»*, *«Opplevelser de ansatte faktisk snakker om etterpå.»*, *«som virkelig bygger relasjoner?»* (+ EN-paralleller).~~ → Erstattet med nøkternt, konkret kundespråk.
   - ~~`vr-bursdag/page.tsx`: *«en feiring dere faktisk husker»* (OG) og *«En aktivitet tenåringene genuint digger.»*~~ → Strammet inn til konkrete fakta.
   - ~~`vr-utdrikningslag/page.tsx`: *«som begeistrer — fylt med action...»*, *«Enkelt å planlegge, garantert god stemning»* og *«har det kjempegøy»*.~~ → Strammet inn til konkret forlover-info og fjernet den absolutte garantien.
   - ~~`vr-on-site/page.tsx`: *«toppmoderne»* (2 steder).~~ → Erstattet med nøktern beskrivelse av trådløst utstyr.
   - ~~`components/GiftCardPurchaseView.tsx` & `app/gavekort/page.tsx`: *«Gi en opplevelse som huskes»*.~~ → Endret til *«Gavekort på VR-opplevelser i Kristiansand»*.
5. ~~**Produktet «Privat dagsevent» (`components/PremiumPackageCard.tsx` og `dagsevent`-referanse):**~~ ✅ **Fjernet**
   - ~~`components/PremiumPackageCard.tsx` (`17 400–30 200 kr inkl. MVA` for 8 timers privat dagsevent, 10–64 pers) og `pakkeParam === "dagsevent"` i `app/kontakt/page.tsx`.~~ → `components/PremiumPackageCard.tsx` er slettet og `dagsevent`-greinen er fjernet. Kontroll av Supabase (`Experience` og `Setting`) bekreftet at «Privat dagsevent» ikke lå som aktiv rad i CMS eller booking.
- **Tiltaksstatus:** **Verifisert i produksjon** (02.12.2026, commit `9677333`). Verifisert både i lokalbygg (`npm run lint`, `npm run build`, `next start` på port 3055) og live i produksjon (`https://www.krsvr.no`) med `0` feil:
  - **Endrede / slettede filer (Funn 11):** `public/llms-full.txt`, `app/robots.ts`, `app/layout.tsx`, `app/page.tsx`, `app/en/page.tsx`, `app/de/page.tsx`, `app/nl/page.tsx`, `app/arrangementer/page.tsx`, `app/arrangementer/vr-teambuilding/page.tsx`, `app/arrangementer/vr-bursdag/page.tsx`, `app/arrangementer/vr-utdrikningslag/page.tsx`, `app/arrangementer/vr-on-site/page.tsx`, `app/en/events/page.tsx`, `app/faq/page.tsx`, `app/en/faq/page.tsx`, `app/priser/page.tsx`, `app/en/prices/page.tsx`, `app/vr-opplevelser/[[...slug]]/page.tsx`, `app/gavekort/page.tsx`, `app/kontakt/page.tsx`, `components/LandingPage.tsx`, `components/GiftCardPurchaseView.tsx`, og sletting av `components/PremiumPackageCard.tsx`.
  - **Kontrollerte sider i produksjon (`https://www.krsvr.no`):** `/`, `/en`, `/de`, `/nl`, `/arrangementer`, `/arrangementer/vr-teambuilding`, `/arrangementer/vr-bursdag`, `/arrangementer/vr-utdrikningslag`, `/arrangementer/vr-on-site`, `/vr-opplevelser`, `/vr-opplevelser/escape-room`, `/en/experiences`, `/en/experiences/escape-room`, `/en/events`, `/priser`, `/en/prices`, `/faq`, `/en/faq`, `/gavekort`, `/robots.txt`, `/llms.txt` og `/llms-full.txt` (`metaKW=false`, `ldKW=false`, `dagsevent/llms6=false`, og ingen P0-regresjon: `P0bad=false`, `/en/experiences/escape-room` `ItemList=4`).
  - **Gjenstår:** Ingen gjenstående kontroller for Funn 11. P1–P3 (Funn 3–10) tas i egne runder etter avklaring av sjekklisten nedenfor.

---

## Fakta du må bekrefte før vi kan rette innholdet

Før neste runde (selve oppryddingen i kode, CMS og `llms`-filer), trenger vi korte ja/nei- eller tallsvar på disse 10 punktene:

1. **Bedriftskapasitet (Funn 3 – holdt åpent):**
   - Hva er standard maks gruppestørrelse for bedriftsturnering: **50** eller **64** personer?
   - Hvis 50 er standard: er **51–64** et unntak på forespørsel (og hva er eventuelle forutsetninger)?
   - Skal grupper på akkurat **10 personer** høre til standardpakken (90 min) eller turneringspakken (slik at vi bruker entydige intervaller, f.eks. `2–10` og `11–50` / `11–64`)?
   - Bekreft maks antall **samtidige spillere** i arenaen (er det alltid 10?).
2. **Maks spillere per opplevelse (Funn 5a–5b):**
   - Bekreft at alle 4 **VR Escape Rooms** har maks **6 spillere** per økt (slik at EN/DE/NL rettes fra `2–10` til `2–6`), og at **Familiepakke Barn / Ungdom** har maks **8 spillere** (slik at DE/NL rettes fra `2–10` til `2–8`) – eller om noen av disse faktisk tar 10.
3. **Aldersgrenser (Funn 4 & 5d):**
   - Gjelder **8 år** som generell minimumsalder på arenaen (med unntak per spill), og fra hvilken alder må barn ha følge av voksen (under 12, under 14, eller kun anbefaling)?
   - Hva er riktig aldersgrense for **Hunter VR** (`13` som i CMS, eller `16` som i `llms.txt`), **Familiepakke Ungdom** (`12+` eller `13+`), **Tactical Arena** (`12+` eller `10–12+`) og **Abyss Vault** (i dag tomt felt i CMS)?
4. **Spillspråk (Funn 5c):**
   - Hvilke språk har **Elven Arrows** (tomt i CMS i dag)?
   - Tilbyr **Familiepakke Barn (8–12 år)** faktisk spill med **tysk** språk i headsettet (slik `/de` påstår), eller bare norsk/engelsk (slik CMS viser)?
5. **90-minutters tidsplan (Funn 6.1):**
   - Hvordan stemmer tiden i praksis? Er et besøk totalt **90 minutter** (f.eks. 10 min briefing + 50 min spill + 30 min lounge), eller **ca. 90–105 minutter** (15 min briefing + 60 min spill + 30 min lounge)?
6. **Spillflate og VR On-site arealkrav (Funn 5g):**
   - Skal hovedarenaens spillflate alltid oppgis som **143 m²** (eller **140 m²**)? (Totalt lokale = **300 m²**).
   - Hva er reelt minimum gulvareal for **VR On-site**: **20 m²** eller **30 m²**?
7. **Kontantbetaling (Funn 6.5):**
   - Tar dere imot **kontanter** i arenaen, eller kun kort/Apple Pay/Google Pay (og Vipps på nett)?
8. **Barne- og studentrabatt (Funn 6.6):**
   - Gjelder fortsatt **10 % barnerabatt (t.o.m. 14 år)** og **20 % studentrabatt søn–tors (min. 3 pers)** ved forespørsel/etterrefusjon? Hvis ja: skal de også inn på `/priser`, `/en/prices` og `llms.txt`? Hvis nei: skal de fjernes fra forsiden og `/faq`?
9. **Gratis gateparkering (Funn 6.7 – AVKLART):**
   - Bekreftet av eier 02.12.2026: det er gratis gateparkering hele uken. Behøver ikke svekkes – eventuelt bare harmoniser `llms.txt` og `LandingPage.tsx` EN.
10. **Tredjepartsreferanser og priser (Funn 8 & 9):**
    - Ønsker du å beholde sammenligningen **«samme leverandør som Boen Gård»** (bekreft at det stemmer), eller foretrekker du en mer nøytral formulering?
    - Har alle 7 bedrifter i `Testimonial` (Ingeniørvesen/Kristiansand Kommune, Norgeshus Sør-Bygg, Klinikk Nyhud, Twentyfour, NOV, Gullkorn Design, GlobalConnect) vært gjester og godkjent bruk av logo – og er bildet på `Klinikk Nyhud` (filnavn `vr-utdrikningslag-kristiansand.jpg`) riktig bilde?
    - ~~Kan den ubrukte komponenten `PremiumPackageCard.tsx` («Privat dagsevent 17 400–30 200 kr») slettes?~~ ✅ **Utført:** Slettet 02.12.2026 under Funn 11.
