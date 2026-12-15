# Sikkerhetssjekkliste – API, innstillinger og invitasjonsbasert autentisering

**Versjon:** `1.0`  
**Dato:** 15. desember 2026  
**Scope:** Siste sikkerhets- og tilgangskontrolloppgave før oppstart av Session Planner Fase 1.

---

## 1. Sammendrag av gjennomførte tiltak

1. **P0 – Offentlige `/api/settings*`-endepunkter sikret:**
   - [app/api/settings/route.ts](file:///Users/ray/antigravity/Krs-VR-Arena-2026-06-11-3bfb1/app/api/settings/route.ts) (`GET`) benytter nå streng **allowlist** (`isPublicSettingKey`: kun `'general'` og `'pricing'`) slik at interne nøkler (`closed_day_notes`, `disabled_headsets`, `newsletter_drafts`, `tactical_arena_catalog` m.fl.) aldri eksponeres.
   - `PUT /api/settings` og `POST /api/settings/[key]` krever nå `requireStaffAuth(req, { allowedRoles: ['admin'] })` i tillegg til streng nøkkel-allowlist (`403` for interne/ikke-tillatte nøkler).
2. **Helhetlig RBAC (`requireStaffAuth()`) rullet ut på samtlige `/api/admin/*`- og tilhørende admin-skriveruter:**
   - Alle 38 eksisterende `route.ts`-filer under `app/api/admin/` + admin-skriveruter/Vipps-admin utenfor `/api/admin/` verifiserer nå gyldig Supabase-sesjon, aktiv `Employee`-rad (`isActive === true`), rolle (`admin` vs. `gamemaster`) og eierskap på ansattressurser.
   - Tidligere helt åpne endepunkter utenfor `/api/admin/` ([app/api/env-check/route.ts](file:///Users/ray/antigravity/Krs-VR-Arena-2026-06-11-3bfb1/app/api/env-check/route.ts) som lekket starten av `FIREBASE_SERVICE_ACCOUNT_KEY`, `/api/debug-vipps`, `/api/vipps/refund|capture|cancel|get-webhooks|register-webhook`, samt skrivemetodene i `/api/experiences*`, `/api/experience-types*`, `/api/testimonials*`, `/api/upload`) er nå sikret med `requireStaffAuth()`.
3. **Styrket invitasjons- og passordoppsettflyt:**
   - `krsvr_pw_setup` bruker HMAC-SHA256-signert token ([lib/pw-setup-token.ts](file:///Users/ray/antigravity/Krs-VR-Arena-2026-06-11-3bfb1/lib/pw-setup-token.ts)) bundet til `uid`, `flow` (`invite` | `recovery`), utløpstid (`900` sek) og server-lagret engangs-nonce (`app_metadata.pw_setup_nonce`).
   - [app/api/auth/set-password/route.ts](file:///Users/ray/antigravity/Krs-VR-Arena-2026-06-11-3bfb1/app/api/auth/set-password/route.ts) bruker nå in-process nonce-lås (`tryAcquireNonceLock` → `409` ved samtidig kall), henter fersk bruker direkte via `supabaseAdmin.auth.admin.getUserById()`, verifiserer `flow` mot `pw_setup_flow`, og konsumerer engangs-noncen i `app_metadata` **før** `updateUser({ password })` kjøres.

---

## 2. Komplett API- og endepunktsjekkliste

### 2.1 Globale innstillinger (`/api/settings*`) og autentisering (`/api/auth/*`, `/auth/*`)

| API-endepunkt | Metoder | Tillatte roller | Identifisert svakhet | Gjennomført rettelse | Testresultat | Merknad |
|---|---|---|---|---|---|---|
| `/api/settings` | `GET` | Offentlig (kun `'general'`, `'pricing'`) | Brukte denylist; kunne eksponere nye interne nøkler som `newsletter_drafts` / `tactical_arena_catalog` | Allowlist via `isPublicSettingKey()` i [lib/settings.ts](file:///Users/ray/antigravity/Krs-VR-Arena-2026-06-11-3bfb1/lib/settings.ts) | HTTP `200` (kun `general`/`pricing`); enhetstest bestått | Nødvendig for booking, priser, footer og Min booking |
| `/api/settings` | `PUT` | **Kun `admin`** | Helt uautentisert skriving til globale åpningstider, nødstopp og vilkår | `requireStaffAuth(req, { allowedRoles: ['admin'] })` + allowlist | HTTP `401` uautentisert; RBAC-test bestått | Globale systeminnstillinger er admin-eksklusive |
| `/api/settings/[key]` | `GET` | Offentlig (kun `'general'`, `'pricing'`) | Denylist kunne eksponere nye interne nøkler | Allowlist `isPublicSettingKey(key)` → `403` | HTTP `403` for interne nøkler (`newsletter_drafts`) | — |
| `/api/settings/[key]` | `POST` | **Kun `admin`** | Helt uautentisert `POST` til vilkårlige `Setting`-nøkler | `requireStaffAuth(req, { allowedRoles: ['admin'] })` + allowlist + validering av `general` | HTTP `401` uautentisert; RBAC-test bestått | — |
| `/api/auth/confirm` | `POST` | Engangs `token_hash` (`invite`\|`recovery`) | Manglet eksplisitt `flow`-binding i cookie/metadata | Lagrer `pw_setup_nonce`, `pw_setup_exp` (`900s`) og `pw_setup_flow` i server-only `app_metadata` + HMAC-cookie | HTTP `400` på ugyldig token; enhetstest bestått | Konsumerer ikke token på `GET` |
| `/auth/confirm` | `GET` | Offentlig redirect / PKCE `code` | Samme som over ved PKCE-grenen | Utsteder `flow`-bundet signert cookie + server-nonce ved gyldig `Employee` | Typecheck/build bestått | Videresender `token_hash` til `/admin/set-password` |
| `/api/auth/set-password` | `POST` | Autentisert sesjon + gyldig signert `krsvr_pw_setup` + aktiv `Employee` | Teoretisk race før sletting av nonce + manglet `flow`-sjekk | `tryAcquireNonceLock()` (`409` ved samtidig kall), `getUserById()`, `flow`-verifisering, og sletting av server-nonce **før** passordoppdatering | HTTP `401` med forfalsket cookie; enhetstest bestått | Cross-instance begrensning dokumentert i kap. 4 |
| `/api/auth/request-reset` | `POST` | Offentlig (rate-limited, kun aktive ansatte mottar e-post) | — | Generisk respons (ingen brukeropplisting) + IP- og e-post-cooldown | Typecheck/build bestått | In-memory rate limit (se kap. 4) |

---

### 2.2 Ansatte, økonomi, Fiken, systeminnstillinger og eksport (Administrator-eksklusive)

| API-endepunkt | Metoder | Tillatte roller | Identifisert svakhet | Gjennomført rettelse | Testresultat | Merknad / Avklaring |
|---|---|---|---|---|---|---|
| `/api/admin/employees` | `GET`, `POST` | **`admin`** | Tidligere kun middleware + klientside `signUp()` | `requireStaffAuth(['admin'])` + `supabaseAdmin.auth.admin.generateLink` + rollback | HTTP `401` uautentisert; enhetstest bestått | — |
| `/api/admin/employees/[id]` | `PATCH`, `DELETE` | **`admin`** | Manglet rolle-/deaktiverings- og selvsperre | `requireStaffAuth(['admin'])`, sperrer egen konto / `post@krsvr.no`, synker `ban_duration` | Enhetstest + RBAC-sjekk bestått | — |
| `/api/admin/employees/[id]/resend-invite` | `POST` | **`admin`** | Manglet tidligere | Ny rute med `requireStaffAuth(['admin'])` | RBAC-sjekk bestått | — |
| `/api/admin/fiken/customers` | `GET` | **`admin`** | Manglet `Employee.isActive` og `role === 'admin'` | `requireStaffAuth(req, { allowedRoles: ['admin'] })` | HTTP `401` uautentisert; RBAC-test bestått | — |
| `/api/admin/fiken/invoice-draft` | `POST` | **`admin`** | Manglet `Employee.isActive` og `role === 'admin'` | `requireStaffAuth(req, { allowedRoles: ['admin'] })` | RBAC-test bestått | — |
| `/api/admin/receipts` | `GET` | **`admin`** | Manglet `Employee.isActive` og `role === 'admin'` | `requireStaffAuth(req, { allowedRoles: ['admin'] })` | HTTP `401` uautentisert; RBAC-test bestått | — |
| `/api/admin/receipts/daily-summary` | `GET`, `POST` | **`admin`** | Manglet `Employee.isActive` og `role === 'admin'` | `requireStaffAuth(req, { allowedRoles: ['admin'] })` | RBAC-test bestått | Se rolleavklaring #2 i kap. 3 |
| `/api/admin/settings` | `GET`, `PUT`, `PATCH` | **`admin`** | Manglet `Employee.isActive` og `role === 'admin'` | `requireStaffAuth(req, { allowedRoles: ['admin'] })` | HTTP `401` uautentisert; RBAC-test bestått | Styrer MVA og bilagsepost (`StoreSettings`) |
| `/api/admin/gift-cards` | `GET` / `POST` | `GET`: **`admin`, `gamemaster`** · `POST`: **`admin`** | Manglet `Employee.isActive` og rolleskille | Gamemaster kan slå opp gavekort (`GET`), kun `admin` kan utstede manuelle/goodwill-gavekort (`POST`) | RBAC-test bestått | Se rolleavklaring #1 i kap. 3 |
| `/api/admin/gift-cards/[id]` | `GET`, `POST` / `PUT` | `GET`, `POST`: **`admin`, `gamemaster`** · `PUT`: **`admin`** | Manglet `Employee.isActive` og rolleskille | Gamemaster kan sende kvittering på nytt (`POST`), kun `admin` kan endre status/betalingstype (`PUT`) | RBAC-test bestått | Se rolleavklaring #1 i kap. 3 |
| `/api/admin/newsletter/subscribers` | `GET`, `POST` | `?format=csv` / `?all=true`: **`admin`** · øvrig `GET` & `POST`: **`admin`, `gamemaster`** | CSV-/kundelisteeksport var ikke avgrenset til `admin` | Full kundeliste-/CSV-eksport krever `admin`; opt-in nyhetsbrev-oversikt og Resend-synk tillater også `gamemaster` | RBAC-test bestått | I tråd med systemeiers presisering om nyhetsbrev vs. eksport av kundelister |
| `/api/vipps/refund` | `POST` | **`admin`** | **Kritisk:** Lå utenfor `/api/admin/`, manglet all autentisering | `requireStaffAuth(req, { allowedRoles: ['admin'] })` | HTTP `401` uautentisert; RBAC-test bestått | Se rolleavklaring #3 i kap. 3 |
| `/api/vipps/capture` | `POST` | **`admin`** | **Kritisk:** Lå utenfor `/api/admin/`, manglet all autentisering | `requireStaffAuth(req, { allowedRoles: ['admin'] })` | RBAC-test bestått | — |
| `/api/vipps/cancel` | `POST` | **`admin`** | **Kritisk:** Lå utenfor `/api/admin/`, manglet all autentisering | `requireStaffAuth(req, { allowedRoles: ['admin'] })` | RBAC-test bestått | — |
| `/api/vipps/get-webhooks` | `GET` | **`admin`** | Lå utenfor `/api/admin/`, manglet autentisering | `requireStaffAuth(req, { allowedRoles: ['admin'] })` | RBAC-test bestått | — |
| `/api/vipps/register-webhook` | `GET` | **`admin`** | Lå utenfor `/api/admin/`, manglet autentisering | `requireStaffAuth(req, { allowedRoles: ['admin'] })` | RBAC-test bestått | — |
| `/api/debug-vipps` | `GET` | **`admin`** | Lå utenfor `/api/admin/`, eksponerte Vipps-oppslag uten auth | `requireStaffAuth(req, { allowedRoles: ['admin'] })` | RBAC-test bestått | — |
| `/api/env-check` | `GET` | **`admin`** | **Kritisk:** Uautentisert endepunkt som returnerte `substring(0, 50)` av `FIREBASE_SERVICE_ACCOUNT_KEY` | `requireStaffAuth(req, { allowedRoles: ['admin'] })` og fjernet nøkkelprefiks fra responsen | RBAC-test bestått | Returnerer kun boolean `hasKey` |

---

### 2.3 Operative funksjoner, rabattkoder, nyhetsbrev, CMS og egne/andres data (`admin` + `gamemaster`)

| API-endepunkt | Metoder | Tillatte roller | Identifisert svakhet | Gjennomført rettelse | Testresultat | Merknad |
|---|---|---|---|---|---|---|
| `/api/admin/me` | `GET` | `admin`, `gamemaster` | — | Bruker `requireStaffAuth(req)` | Allerede verifisert | — |
| `/api/admin/bookings` | `GET`, `POST` | `admin`, `gamemaster` | Manglet `Employee.isActive`-sjekk | `requireStaffAuth(req, { allowedRoles: ['admin', 'gamemaster'] })` | HTTP `401` uautentisert; RBAC-test bestått | — |
| `/api/admin/bookings/[id]` | `PUT`, `DELETE` | `admin`, `gamemaster` | Manglet `Employee.isActive`-sjekk | `requireStaffAuth(req, { allowedRoles: ['admin', 'gamemaster'] })` | RBAC-test bestått | — |
| `/api/admin/bookings/[id]/extend` | `POST` | `admin`, `gamemaster` | Manglet `Employee.isActive`-sjekk | `requireStaffAuth(req, { allowedRoles: ['admin', 'gamemaster'] })` | RBAC-test bestått | — |
| `/api/admin/bookings/[id]/reduce` | `POST` | `admin`, `gamemaster` | Manglet `Employee.isActive`-sjekk | `requireStaffAuth(req, { allowedRoles: ['admin', 'gamemaster'] })` | RBAC-test bestått | — |
| `/api/admin/bookings/[id]/mark-paid` | `POST` | `admin`, `gamemaster` | Manglet `Employee.isActive`-sjekk | `requireStaffAuth(req, { allowedRoles: ['admin', 'gamemaster'] })` | RBAC-test bestått | — |
| `/api/admin/bookings/[id]/redeem-gift-card` | `POST` | `admin`, `gamemaster` | Manglet `Employee.isActive`-sjekk | `requireStaffAuth(req, { allowedRoles: ['admin', 'gamemaster'] })` | RBAC-test bestått | Operativ innløsning på booking |
| `/api/admin/bookings/[id]/send-confirmation` | `POST` | `admin`, `gamemaster` | Manglet `Employee.isActive`-sjekk | `requireStaffAuth(req, { allowedRoles: ['admin', 'gamemaster'] })` | RBAC-test bestått | — |
| `/api/admin/bookings/[id]/send-review-request` | `POST` | `admin`, `gamemaster` | Manglet `Employee.isActive`-sjekk | `requireStaffAuth(req, { allowedRoles: ['admin', 'gamemaster'] })` | RBAC-test bestått | — |
| `/api/admin/closed-notes` | `GET`, `PATCH` | `admin`, `gamemaster` | Manglet `Employee.isActive`-sjekk | `requireStaffAuth(req, { allowedRoles: ['admin', 'gamemaster'] })` | RBAC-test bestått | Årsaksnotater på stengte dager/bolker |
| `/api/admin/headsets` | `GET`, `PUT` | `admin`, `gamemaster` | Manglet `Employee.isActive`-sjekk | `requireStaffAuth(req, { allowedRoles: ['admin', 'gamemaster'] })` | RBAC-test bestått | Defektstatus for `VR1–VR10` |
| `/api/admin/slots/toggle-block` | `POST` | `admin`, `gamemaster` | Manglet `Employee.isActive`-sjekk | `requireStaffAuth(req, { allowedRoles: ['admin', 'gamemaster'] })` | RBAC-test bestått | — |
| `/api/admin/gift-cards/redeem` | `POST` | `admin`, `gamemaster` | Manglet `Employee.isActive`-sjekk | `requireStaffAuth(req, { allowedRoles: ['admin', 'gamemaster'] })` | RBAC-test bestått | Operativ innløsning over disk |
| `/api/admin/inquiries` & `[id]` | `GET`, `PUT`, `DELETE` | `admin`, `gamemaster` | Manglet `Employee.isActive`-sjekk | `requireStaffAuth(req, { allowedRoles: ['admin', 'gamemaster'] })` | RBAC-test bestått | Bedrifts- og eventforespørsler |
| `/api/admin/notifications` | `GET`, `PATCH`, `DELETE` | `admin`, `gamemaster` | Manglet `Employee.isActive`-sjekk | `requireStaffAuth(req, { allowedRoles: ['admin', 'gamemaster'] })` | RBAC-test bestått | — |
| `/api/admin/push/subscribe` & `/test` | `GET`, `POST`, `DELETE` | `admin`, `gamemaster` | Manglet `Employee.isActive`-sjekk | `requireStaffAuth(req, { allowedRoles: ['admin', 'gamemaster'] })` | RBAC-test bestått | — |
| `/api/admin/emails/preview` | `GET` | `admin`, `gamemaster` | Manglet `Employee.isActive`-sjekk | `requireStaffAuth(req, { allowedRoles: ['admin', 'gamemaster'] })` | RBAC-test bestått | — |
| `/api/admin/discount-codes` & `[id]` | `GET`, `POST`, `PUT`, `DELETE` | `admin`, `gamemaster` | Manglet `Employee.isActive`-sjekk | `requireStaffAuth(req, { allowedRoles: ['admin', 'gamemaster'] })` | RBAC-test bestått | I tråd med systemeiers presisering |
| `/api/admin/newsletter/drafts` & `/preview` | `GET`, `POST` | `admin`, `gamemaster` | Manglet `Employee.isActive`-sjekk | `requireStaffAuth(req, { allowedRoles: ['admin', 'gamemaster'] })` | RBAC-test bestått | I tråd med systemeiers presisering |
| `/api/admin/shifts` | `GET`, `POST` | `admin`, `gamemaster` (eierskap ved `POST`) | Enhver bruker kunne opprette vakt på vegne av en annen ansatt | `requireStaffAuth()`, og `gamemaster` kan kun poste med egen `employeeId` (`403` for andres) | Enhetstest + RBAC-test bestått | `admin` kan registrere vakter for alle |
| `/api/admin/shifts/[id]` | `DELETE` | `admin`, `gamemaster` (eierskap) | Enhver bruker kunne slette en annen ansatts vakt | `requireStaffAuth()`, og `gamemaster` kan kun slette egen vakt (`403` for andres) | Enhetstest + RBAC-test bestått | `admin` kan slette alle vakter |
| `/api/admin/time-entries` | `GET`, `POST` | `admin`, `gamemaster` (filtrert) | Sjekket kun hardkodet `post@krsvr.no` og ikke `Employee.isActive` | `requireStaffAuth()`: `admin` ser alle timer, `gamemaster` ser kun egne; `POST` logger kun til `auth.employee.id` | RBAC-test bestått | Se rolleavklaring #4 i kap. 3 |
| `/api/admin/time-entries/[id]` | `DELETE` | `admin`, `gamemaster` (eierskap) | Sjekket kun hardkodet `post@krsvr.no` og ikke `Employee.isActive` | `requireStaffAuth()`: `admin` kan slette alle, `gamemaster` kun egne (`403` for andres) | Enhetstest + RBAC-test bestått | — |
| `/api/experiences` & `[id]` | `POST`, `PUT`, `DELETE` (`GET` offentlig) | `admin`, `gamemaster` | **Kritisk:** Skrivemetoder lå utenfor `/api/admin/` uten autentisering | `requireStaffAuth()` på `POST`/`PUT`/`DELETE`; `GET` uendret for offentlig side/booking | HTTP `401` uautentisert `POST`, `200` `GET`; RBAC-test bestått | — |
| `/api/experience-types` & `[id]` | `POST`, `PUT`, `DELETE` (`GET` offentlig) | `admin`, `gamemaster` | Skrivemetoder uten autentisering | `requireStaffAuth()` på `POST`/`PUT`/`DELETE`; `GET` uendret | RBAC-test bestått | — |
| `/api/testimonials` & `[id]` | `POST`, `PUT`, `DELETE` (`GET` offentlig) | `admin`, `gamemaster` | Skrivemetoder uten autentisering | `requireStaffAuth()` på `POST`/`PUT`/`DELETE`; `GET` uendret | HTTP `200` `GET`; RBAC-test bestått | — |
| `/api/upload` | `POST` | `admin`, `gamemaster` | Uautentisert filopplasting til Supabase Storage (`krsvr-images`) | `requireStaffAuth(req, { allowedRoles: ['admin', 'gamemaster'] })` | RBAC-test bestått | — |
| `/api/admin/tactical-catalog` *(planlagt i Session Planner Fase 2)* | `GET`, `PUT` | `admin`, `gamemaster` | Tidligere planlagt med `admin`-eksklusiv `PUT` | Plan oppdatert til `v1.4`: både `admin` og `gamemaster` kan administrere maps/game modes | Plan oppdatert | Implementeres i Session Planner Fase 2–3 |

---

### 2.4 Offentlige endepunkter, webhooks og cron-jobber (urørt)
- **Offentlig booking & betaling:** `/api/booking*`, `/api/gift-cards/checkout|validate|verify|image/[code]`, `/api/discount-codes/validate`, `/api/contact`, `/api/vipps/checkout` (alle verifisert uendret).
- **Vipps webhook (`/api/vipps/callback`):** Beholder egen `VIPPS_CALLBACK_TOKEN`-signatur/auth-mekanisme.
- **Cron-jobber (`/api/cron/daily-settlement`, `/api/cron/player-names-reminder`, `/api/cron/weekly-summary`):** Beholder egne `CRON_SECRET`-autorisasjonsmekanismer og kaller ikke `/api/admin/*`.

---

## 3. Rolleavklaringer (til orientering før eventuell justering)

Følgende fire punkter er satt opp konservativt i tråd med reglene for økonomi/regnskap uten å ta bort daglig drift:

1. **Gavekort (`GET`/`POST /api/admin/gift-cards`, `/api/admin/gift-cards/[id]`, `/api/admin/gift-cards/redeem`):**
   - `gamemaster` har full tilgang til å slå opp gavekort (`GET`), sende gavekort-epost på nytt (`POST [id]`) og løse inn gavekort ved oppmøte (`/redeem` og `/bookings/[id]/redeem-gift-card`).
   - Kun `admin` kan manuelt utstede gratis/goodwill-gavekort (`POST /api/admin/gift-cards`) og overstyre betalingstype/status (`PUT /api/admin/gift-cards/[id]`). *Gi beskjed dersom en gamemaster skal ha rett til manuell gavekort-utstedelse.*
2. **Dagsoppgjør og kvitteringer (`/api/admin/receipts`, `/api/admin/receipts/daily-summary`):**
   - Begrenset til `admin` som del av regnskap/Fiken.
3. **Vipps refusjon, capture og kansellering (`/api/vipps/refund`, `/api/vipps/capture`, `/api/vipps/cancel`):**
   - Begrenset til `admin` fordi dette utløser reelle pengeoverføringer/kreditnotaer. *Gi beskjed dersom en gamemaster også trenger tilgang til «Refunder» / «Trekk» direkte i `/admin`.*
4. **Arbeidstidsregistrering (`/api/admin/time-entries*`):**
   - `gamemaster` ser, registrerer og sletter kun egne timer; `admin` (enhver aktiv ansatt med `role: 'admin'`) ser og administrerer alle timer (tidligere var manager-sjekken hardkodet kun til `'post@krsvr.no'`).

---

## 4. Teknisk gjeld og dokumenterte begrensninger

1. **In-memory rate-limiting i `/api/auth/request-reset`:** Benytter prosess-lokale `Map`-strukturer som nullstilles ved cold start og gjelder per serverless-instans. Bør flyttes til delt lagring (Redis/Upstash eller Postgres) ved behov for strengere global grense.
2. **In-memory lås for samtidig nonce-gjenbruk i `/api/auth/set-password`:** `tryAcquireNonceLock()` beskytter 100 % mot samtidige kall som treffer samme serverinstans, supplert med consume-before-use (`clearServerSetupNonce` før `updateUser`). En teoretisk sub-millisekunds race på tvers av to separate serverless-instanser vil kreve en atomisk database-rad (enkel `UPDATE ... WHERE usedAt IS NULL` i Postgres) dersom det skulle kreves.
3. **`Pricing` i `ExperiencesManager.tsx`:** `PUT /api/settings` (som inkluderer `'pricing'`) krever nå `admin`, i tråd med regelen om at globale systeminnstillinger styres av administrator. (Merk: `ExperiencesManager.tsx` sin «Lagre prisregler»-knapp brukte historisk `POST /api/settings`, mens ruten kun eksporterer `PUT`.)
4. **Live E2E mot Supabase Auth & Resend:** Ikke kjørt mot produksjonsprosjektet (`krsvr`) da det ikke finnes eget staging-miljø i Supabase og ingen testbrukere skal opprettes i produksjon uten godkjenning.
