# Session Planner MVP – Manuell Akseptansesjekkliste

**Formål:** Samlet sjekkliste for fysisk godkjenning på utviklingsmaskin/mobil før endelig produksjonsdeploy (`lbp`) og oppstart av eventuell Fase 5.  
**Tilhørende arkitekturplan:** [`docs/session-planner-arkitektur-og-plan.md`](./session-planner-arkitektur-og-plan.md) (`v1.9.1`)

---

## 1. Chrome Remote Debugging & Visuell UI-kontroll (Desktop + Mobil)

- [x] Aktiver Chrome remote debugging (`chrome://inspect/#remote-debugging` / godkjenn «Allow remote debugging?» i Chrome), eller åpne lokal dev-server (`npm run dev` på port `3050`) / preview-URL direkte.
- [ ] Logg inn i `/admin` som **administrator** og deretter som **gamemaster** *(verifisert i Chrome som innlogget hovedkonto; egen runde med separat gamemaster-konto gjenstår eventuelt)*.
- [x] Kontroller **Desktop (`1440×900`)** og **Mobil (`390×844`)** skrivebeskyttet i følgende flater:
  - [x] `/admin` → Innstillinger → `Tactical Arena` (maps, standardmap, aktiver/deaktiver, rekkefølge, game modes inkl. «Krever like store lag», map/mode-matrise — desktop + mobil)
  - [x] `BookingInspectorSheet` → `Laginndeling & klargjøring` og `Øktplan (Session Planner)` (statusbadge og `Planlegg økt` verifisert på reell booking `#cmxepoei` uten lagret plan; klikk på live `Kampplan PDF` / `Lagoppstilling PDF` på lagret plan står igjen i punkt 3)
  - [x] `SessionPlannerModal` (planleggingsprioriteringer, forslagskort, redigerbar kampplan, pauser/briefing/overganger, headsetfordeling, `Kopier XRcade JSON` — desktop + mobil)
  - [x] `EditBookingModal` (layout, laginndeling og `Kopier JSON`-kobling — desktop `1440×900`, lukket uten å lagre)
- [x] Verifiser visuell kvalitet i Chrome:
  - [x] Monokrom Apple Dark gjennomgående i `/admin` (`0` lilla elementer)
  - [x] Ingen horisontal overflow eller klipping på desktop (`1440×900`) og mobil (`390×844`)
  - [x] Alle tekst-/valgfelt (`<input>`, `<textarea>`, `<select>`) bruker `text-base sm:text-sm` (`16px` på mobil, ingen iOS Safari auto-zoom)

---

## 2. Funksjonell flyt & Rollekontroll (Admin vs. Gamemaster vs. Kunde)

- [x] **Syntetisk testbooking (uten å røre ekte kundebookinger):**
  - [x] Opprettet isolert testbooking (`e2e_sp_test_2099`, 14 spillere, 4 lag), verifisert ende-til-ende i Chrome og slettet etterpå (`125` kundebookinger urørt, `0` rader igjen i `SessionPlan`).
  - [ ] Åpne Session Planner **før** spillernavn er fylt ut i kundeportalen (`/booking/manage/[id]`), og kontroller `playerIds` via live kundeportal *(verifisert automatisk i `session-planner-phase2.test.mjs`; ikke klikket manuelt i `/booking/manage/[id]`)*.
  - [ ] Marker et headset defekt (`VR3`), kontroller at planen varsles som utdatert/konflikt, og revalider *(verifisert i `BookingInspectorSheet`/`SessionPlannerModal` med `VR8` ute; endret global headset-setting ikke rørt i prod under E2E som avtalt)*.
  - [x] Verifisert stale-varsling ved endring av antall spillere (`14 -> 15` på `e2e_sp_test_2099`): `Utdatert · v2`, sperret PDF (`409 PLAN_STALE_OR_INVALID`) og sperret `Kopier XRcade JSON`.
  - [x] Testet `Kopier JSON`-varseldialog og `Kopier XRcade JSON` i kontrollerte flyter:
    - Ulagret eller utdatert plan → `Kopier XRcade JSON` deaktivert; `Kopier JSON` på `BookingInspectorSheet` åpner varseldialog (*Åpne Session Planner & revalider* / *Bruk enkel standardeksport uten øktplan*).
    - Lagret gyldig plan (`v1`) → eksporterer gyldig XRcade JSON og synkroniserer headset-badges på tvers av kort, `BookingInspectorSheet` og `EditBookingModal`.
- [ ] **Samtidig redigering (optimistic concurrency):**
  - [ ] Åpne samme booking i to faner/brukere i Chrome *(verifisert atomisk mot ekte `krsvr`-DB i Fase 2-migrasjonstesten og enhetstester)*.
- [x] **Tilgangskontroll for Gamemaster:**
  - [x] Verifisert programmatisk mot ekte `krsvr`-DB + tjenestelag for aktiv `gamemaster` (`evaluateStaffAccess`, `getSessionPlanForBooking`, `saveSessionPlanForBooking` → `v2`, `buildSessionPlanPdfPayload` for begge PDF-er, og `getTacticalCatalog`, samt avvisning av deaktivert/uautentisert/admin-only). *(Separat fysisk innlogging som egen gamemaster-bruker i Chrome kan tas ved behov uten å endre eksisterende admin-roller i DB.)*

---

## 3. Visuell PDF-kontroll & Fysisk A4-utskriftstest

### Genererte lokale PDF-eksempler (syntetiske testdata, uten kundedata)

Åpne og kontroller visuelt samt skriv ut representative eksempler på A4:

- **7 deltakere / 2 lag:**
  - [01-7pers-2lag-kampplan.pdf](file:///Users/ray/.gemini/antigravity/brain/a203630b-0fda-4003-9e9c-4c28634a3a2c/pdf-samples/01-7pers-2lag-kampplan.pdf)
  - [01-7pers-2lag-lagoppstilling.pdf](file:///Users/ray/.gemini/antigravity/brain/a203630b-0fda-4003-9e9c-4c28634a3a2c/pdf-samples/01-7pers-2lag-lagoppstilling.pdf)
- **9 deltakere / 3 lag:**
  - [02-9pers-3lag-kampplan.pdf](file:///Users/ray/.gemini/antigravity/brain/a203630b-0fda-4003-9e9c-4c28634a3a2c/pdf-samples/02-9pers-3lag-kampplan.pdf)
  - [02-9pers-3lag-lagoppstilling.pdf](file:///Users/ray/.gemini/antigravity/brain/a203630b-0fda-4003-9e9c-4c28634a3a2c/pdf-samples/02-9pers-3lag-lagoppstilling.pdf)
- **11 deltakere / rullerende headset og pizzapause:**
  - [03-11pers-rullering-pizza-kampplan.pdf](file:///Users/ray/.gemini/antigravity/brain/a203630b-0fda-4003-9e9c-4c28634a3a2c/pdf-samples/03-11pers-rullering-pizza-kampplan.pdf)
  - [03-11pers-rullering-pizza-lagoppstilling.pdf](file:///Users/ray/.gemini/antigravity/brain/a203630b-0fda-4003-9e9c-4c28634a3a2c/pdf-samples/03-11pers-rullering-pizza-lagoppstilling.pdf)
- **14 deltakere / delte faste headset:**
  - [04-14pers-delte-faste-kampplan.pdf](file:///Users/ray/.gemini/antigravity/brain/a203630b-0fda-4003-9e9c-4c28634a3a2c/pdf-samples/04-14pers-delte-faste-kampplan.pdf)
  - [04-14pers-delte-faste-lagoppstilling.pdf](file:///Users/ray/.gemini/antigravity/brain/a203630b-0fda-4003-9e9c-4c28634a3a2c/pdf-samples/04-14pers-delte-faste-lagoppstilling.pdf)
- **20 deltakere / full Round Robin:**
  - [05-20pers-round-robin-kampplan.pdf](file:///Users/ray/.gemini/antigravity/brain/a203630b-0fda-4003-9e9c-4c28634a3a2c/pdf-samples/05-20pers-round-robin-kampplan.pdf)
  - [05-20pers-round-robin-lagoppstilling.pdf](file:///Users/ray/.gemini/antigravity/brain/a203630b-0fda-4003-9e9c-4c28634a3a2c/pdf-samples/05-20pers-round-robin-lagoppstilling.pdf)
- **30 deltakere / puljespill og dynamisk sluttspill:**
  - [06-30pers-puljer-sluttspill-kampplan.pdf](file:///Users/ray/.gemini/antigravity/brain/a203630b-0fda-4003-9e9c-4c28634a3a2c/pdf-samples/06-30pers-puljer-sluttspill-kampplan.pdf)
  - [06-30pers-puljer-sluttspill-lagoppstilling.pdf](file:///Users/ray/.gemini/antigravity/brain/a203630b-0fda-4003-9e9c-4c28634a3a2c/pdf-samples/06-30pers-puljer-sluttspill-lagoppstilling.pdf)
- **64 deltakere / flersidig A4-paginering:**
  - [07-64pers-flersidig-kampplan.pdf](file:///Users/ray/.gemini/antigravity/brain/a203630b-0fda-4003-9e9c-4c28634a3a2c/pdf-samples/07-64pers-flersidig-kampplan.pdf)
  - [07-64pers-flersidig-lagoppstilling.pdf](file:///Users/ray/.gemini/antigravity/brain/a203630b-0fda-4003-9e9c-4c28634a3a2c/pdf-samples/07-64pers-flersidig-lagoppstilling.pdf)

### Sjekkpunkter ved visning og utskrift

- [x] Sort KRS VR Arena-logo øverst fremstår skarp og riktig proporsjonert på hvit bakgrunn *(verifisert visuelt på PDF-eksemplene)*.
- [x] Moderate lilla detaljer skaper tydelig hierarki uten høy toner-/blekkbruk på utskrift *(verifisert visuelt på PDF-eksemplene)*.
- [x] **Kampplan-PDF** egner seg for oppheng i arenaen (god lesbarhet på avstand, tydelige kampnummer, `Valgfri kamp`-markering, større pauser, ingen interne buffere/headsetdetaljer, full `Team Deathmatch (TDM)` uten avkutting).
- [x] **Lagoppstilling & headset-PDF** gir gamemaster rask oversikt under arrangement (faste vs. `RULLERER`, manuelle XRcade-tildelinger per kamp, innbytterbenk, dynamiske sluttspill/overstyringer).
- [x] Norske tegn (`ÆØÅæøå`) og lange lag-/spillernavn brytes pent uten overlapp eller avkuttede bokstaver *(inkludert fet-font-måling på dynamisk sluttspilltekst i seksjon 2)*.
- [x] Flersidig utskrift (30/64 deltakere) beholder god sideflyt uten oppsplittede rader/lagbokser *(verifisert visuelt på `06` og `07`)*.
- [x] Live PDF-lenker i `BookingInspectorSheet` og `SessionPlannerModal` åpner fersk PDF fra innlogget økt (`200 OK`, `application/pdf` verifisert for begge PDF-typer på `e2e_sp_test_2099` `v1`), mens utdatert/ulagret/ugyldig fremtidig plan blokkeres med `409` (`PLAN_STALE_OR_INVALID`) og skjulte/deaktiverte lenker.
- [ ] Test praktisk A4-utskrift fra macOS/nettleser på minst én Kampplan-PDF og én Lagoppstilling-PDF.

---

## 4. UX-vurdering før produksjonsdeploy

- [ ] Vurder om visning av naturlig hviletid mellom egne kamper / lengste sammenhengende spillsekvens føles passe informativ uten å gjøre grensesnittet rotete.
- [ ] Når sjekklisten over er godkjent: rydd opp eventuell syntetisk testbooking, og kjør `lbp` (`npm run lint`, `npm run build`, `git push origin main`).
