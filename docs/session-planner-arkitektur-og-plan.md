# Feature Discovery: Session Planner – KRS VR Arena Admin

**Versjon:** `v1.4` – Godkjent implementeringsplan (Fase 0 + avsluttende sikkerhetsoppgave fullført; klar for Fase 1)  
**Status:** Klar for Fase 1 (sikkerhetsoppgave for `/api/settings*`, `/api/admin/*` og RBAC utført; Session Planner-kode og DB-migrering ikke påbegynt ennå)  
**Dato:** 15. desember 2026  
**Mål:** Utvide `/admin` med en regelbasert, deterministisk **Session Planner** i TypeScript (uten AI eller eksterne API-kall) slik at enhver gamemaster selvstendig kan planlegge VR-turneringer og større gruppearrangementer fra A til Å.

---

## 1. Sammendrag og avgrensning

KRS VR Arena har allerede grunnmuren for manuelle gruppearrangementer, laginndeling (2–20 lag), registrering av defekte VR-headset (`VR1`–`VR10`), per-spiller overstyring mellom fast og rullerende headset, samt JSON-eksport til **XRcade Hall Manager**. Det som mangler er selve **økt- og turneringsplanleggingen**: anbefaling av antall lag og turneringsformat for 2–20 lag og opptil 64 deltakere, konkret kamprekkefølge med individuell spillerdeltakelse og realistisk overgangs-/pausetid, konfliktfri og bytteminimerende headset-optimalisering (inkludert støtte for delte faste headset mellom lag som aldri møtes), en admin-/gamemaster-redigerbar map- og game mode-katalog uten kodeendringer eller redeploy, og printervennlige PDF-er til arenaen.

Dette dokumentet (`v1.4`) samler kartlegging av dagens arkitektur og den reviderte implementeringsplanen med alle **12 operative justeringer**, fullførte **Fase 0-avklaringer** og den **avsluttende sikkerhetsoppgaven** på plass, inkludert bruk av stabile spiller-ID-er (`playerIds`) + `sourceSnapshot`-validering i MVP og felles `admin`/`gamemaster`-tilgang til Tactical Arena-katalogen.

---

## 2. Kartlegging av dagens arkitektur

### 2.1 Booking og bookingvarighet
- **Databasemodell:** `Booking` i [prisma/schema.prisma](file:///Users/ray/antigravity/Krs-VR-Arena-2026-06-11-3bfb1/prisma/schema.prisma#L62-L107) lagrer `experienceId`, `date` (`YYYY-MM-DD`), `time` (`HH:mm`), `duration` (`Int`, default `90`), `players` (`Int`), `bookingType` (`"private" | "corporate"`), `status`, og `parentBookingId` (`String?`).
- **Multi-bolk og skyggebookinger (`parentBookingId`):**
  - Når en manuell booking varer lenger enn 90 minutter (`180`, `270`, `360` min) i [ManualBookingManager.tsx](file:///Users/ray/antigravity/Krs-VR-Arena-2026-06-11-3bfb1/components/ManualBookingManager.tsx#L450-L464), oppretter [app/api/admin/bookings/route.ts](file:///Users/ray/antigravity/Krs-VR-Arena-2026-06-11-3bfb1/app/api/admin/bookings/route.ts#L285-L315) én hovedbooking (`parentBookingId: null`) og 1–3 skyggebookinger med `parentBookingId: booking.id`, `players: 0`, `email: "system@sperret"`, `bookingType: "system"`, `paymentType: "system"`.
  - Admin kan utvide/redusere varighet med ±90 minutter via [app/api/admin/bookings/[id]/extend/route.ts](file:///Users/ray/antigravity/Krs-VR-Arena-2026-06-11-3bfb1/app/api/admin/bookings/%5Bid%5D/extend/route.ts) og [app/api/admin/bookings/[id]/reduce/route.ts](file:///Users/ray/antigravity/Krs-VR-Arena-2026-06-11-3bfb1/app/api/admin/bookings/%5Bid%5D/reduce/route.ts).
  - [EditBookingModal.tsx](file:///Users/ray/antigravity/Krs-VR-Arena-2026-06-11-3bfb1/components/EditBookingModal.tsx#L559-L570) støtter også `60` og `120` min i tillegg til `90`, `180` og `270` min.
  - `isSystemBlockedBooking()` i [lib/booking-utils.ts](file:///Users/ray/antigravity/Krs-VR-Arena-2026-06-11-3bfb1/lib/booking-utils.ts#L20-L42) identifiserer skyggebookinger og manuelle sperrer (`parentBookingId != null`, `bookingType === "system"`, `paymentType === "system"`, `email.includes("system@sperret")`, `experienceId === "system-slot-block"`).

### 2.2 Manuelle gruppearrangementer
- **De 6 manuelle arrangementstypene** er definert i `MANUAL_ARRANGEMENT_IDS` i [lib/tactical-arena.ts](file:///Users/ray/antigravity/Krs-VR-Arena-2026-06-11-3bfb1/lib/tactical-arena.ts#L31-L38):
  - `teambuilding`, `bursdag`, `utdrikningslag`, `julebord`, `vr-on-site`, `arrangement`.
- Ved opprettelse i `POST /api/admin/bookings` sikres det via `prisma.experience.upsert()` at disse finnes som inaktive `Experience`-rader (`type: "Arrangement"`, `isActive: false`, `maxPlayers: 64` — `vr-on-site` har `100` i databasen).
- I tillegg støttes ordinær **Tactical Arena** (`id: "ztiASgjjGIQsoUXCdNIk"`, `maxPlayers: 50` i DB, `TACTICAL_ARENA_ONLINE_MAX_PLAYERS = 12` ved selvbetjent nettbooking).

### 2.3 Deltakerregistrering
- **Felter:** `Booking.players` (`Int`) og `Booking.playerNames` (`String[]`).
- **Kundeportal (`/booking/manage/[id]`):** [ManageBookingClient.tsx](file:///Users/ray/antigravity/Krs-VR-Arena-2026-06-11-3bfb1/app/booking/manage/%5Bid%5D/ManageBookingClient.tsx) og [app/api/booking/[id]/manage/route.ts](file:///Users/ray/antigravity/Krs-VR-Arena-2026-06-11-3bfb1/app/api/booking/%5Bid%5D/manage/route.ts) gir kunden selvbetjent tilgang via unik `manageToken` (ingen brukerkonto).
- **Sperrer for manuelle arrangementer:**
  - Dato, tidspunkt, opplevelse og selvbetjent avbestilling er **låst** både i UI og API (`403 Forbidden`).
  - Kunden kan justere deltakerantall (`1–64`), mens navneliste og laginndeling holdes stengt frem til admin har satt antall lag og merket bookingen klar (`readyForRoster: true`).
  - Når laginndeling er åpnet, vises kundevarsel om at endring av antall deltakere kan føre til at spillverten justerer antall lag for best mulig rullering.

### 2.4 Laginndeling og klargjøringsstatus
- **Lagringssted i DB:** `Booking.playerTeams` (`Json?` i PostgreSQL).
- **Datastruktur (`PlayerTeamsConfig` i [lib/tactical-arena.ts](file:///Users/ray/antigravity/Krs-VR-Arena-2026-06-11-3bfb1/lib/tactical-arena.ts#L45-L53)):**
  - `enabled?: boolean` — aktivert laginndeling (default `true` på nye manuelle arrangementer; `false`/fraværende når `playerTeams === null` på legacy-bookinger).
  - `readyForRoster?: boolean` — om kunden har tilgang til å registrere navn og fordele lag.
  - `squadCount: number` — støtter `2–20` lag (`MIN_SQUAD_COUNT = 2`, `MAX_SQUAD_COUNT = 20`). Standardnavn `ALFA`–`LIMA`, deretter `LAG 13`–`LAG 20`.
  - `squadNames: string[]` — egendefinerte lagnavn (maks 24 tegn).
  - `assignments: number[]` — lagindeks (`0..squadCount-1`) per spillerplass.
  - `headsetOverrides?: Record<string, "fixed" | "rotating">` — i dag knyttet til numerisk spillerindeks (`"0"`, `"1"`, ...). Utvides bakoverkompatibelt i Session Planner MVP med stabile **`playerIds?: string[]`** og `playerId`-nøkler/kobling slik at headset-overstyringer og kampdeltakelse alltid følger riktig spiller ved omstokking eller sletting (se kap. 7.3, 8 og 10).
  - `prepReminderDates?: string[]` — `YYYY-MM-DD`-logg for deduplisering av daglige admin push-varsler.
- **Klargjøring & varsling:**
  - I [BookingInspectorSheet.tsx](file:///Users/ray/antigravity/Krs-VR-Arena-2026-06-11-3bfb1/components/BookingInspectorSheet.tsx) velger admin antall lag, kan bruke **`Merk klar & send e-post`** ([RosterReadyEmail.tsx](file:///Users/ray/antigravity/Krs-VR-Arena-2026-06-11-3bfb1/components/emails/RosterReadyEmail.tsx)) eller **`Merk klar (uten e-post)`**, se alle lag inkludert tomme lag, og klikke **`Fordel jevnt`** eller **`Trekk tilfeldig`**.
  - Daglig cron [app/api/cron/player-names-reminder/route.ts](file:///Users/ray/antigravity/Krs-VR-Arena-2026-06-11-3bfb1/app/api/cron/player-names-reminder/route.ts) sender admin push-varsler 5 og 4 dager før (`lib/push.ts`), samt haste-push ved `<= 3` dager før (mens kundens 3-dagers e-postpurring holdes tilbake inntil bookingen er merket klar).

### 2.5 Headset inventory og defekte headset
- **Kanoni:** `ALL_HEADSETS = ["VR1", ..., "VR10"]` (`lib/tactical-arena.ts`).
- **Global status for defekte headset:** Lagres i `Setting`-tabellen under `key = "disabled_headsets"` (`string[]`), administrert via [app/api/admin/headsets/route.ts](file:///Users/ray/antigravity/Krs-VR-Arena-2026-06-11-3bfb1/app/api/admin/headsets/route.ts).
- Det offentlige endepunktet [app/api/settings/route.ts](file:///Users/ray/antigravity/Krs-VR-Arena-2026-06-11-3bfb1/app/api/settings/route.ts#L34-L39) filtrerer bort og blokkerer (`403`) `disabled_headsets` og `closed_day_notes`.

### 2.6 Fast headset vs. rullerende headset (nåværende baselogikk)
Implementert i `buildTacticalArenaAssignments()` og `togglePlayerHeadsetOverride()` i [lib/tactical-arena.ts](file:///Users/ray/antigravity/Krs-VR-Arena-2026-06-11-3bfb1/lib/tactical-arena.ts):
- Defekte headset i `disabled_headsets` hoppes alltid over.
- **Ved 2 lag (uten Session Plan):** Opptil `K` (antall fungerende headset) spillere får fast headset i lagrekkefølge; overflyt mister fast headset fra bakerste spiller på største lag.
- **Ved 3+ lag (uten Session Plan):** Ved `> K` spillere starter alle som `Rullerer` (`preferredHeadset` utelatt) med 1-klikks manuell tildeling opp til maks `K` spillere; ved `<= K` spillere starter alle med fast headset og kan settes til `Rullerer`.
- **Begrensning i dag:** Dagens logikk kjenner ikke til den faktiske kamprekkefølgen, og tillater derfor maks `K` faste headset totalt på hele bookingen. Med Session Planner oppheves denne begrensningen når en validert kampplan dokumenterer konfliktfri deling av samme headsetnummer på spillere som aldri spiller samtidig.

### 2.7 JSON-eksport til XRcade Hall Manager
- `buildTacticalArenaExportJson()` i [lib/tactical-arena.ts](file:///Users/ray/antigravity/Krs-VR-Arena-2026-06-11-3bfb1/lib/tactical-arena.ts) eksporterer:
  ```json
  [
    { "displayName": "Jacob", "squad": "ALFA", "preferredHeadset": "VR5" },
    { "displayName": "Espen", "squad": "CHARLIE", "preferredHeadset": "VR5" },
    { "displayName": "Kari", "squad": "BRAVO" }
  ]
  ```
- **Fysisk bekreftet av operatør:** XRcade Hall Manager **aksepterer flere spillere med samme `preferredHeadset` i JSON-importen**.
- Spillere som rullerer mellom ulike headsetnummer i ulike kamper skal **utelate `preferredHeadset` fullstendig**, slik at XRcade Hall Manager lar feltet stå blankt og gamemaster tildeler headset manuelt når hver enkelt kamp settes opp.
- Dagens `Kopier JSON`-flyt i [AdminDashboard.tsx](file:///Users/ray/antigravity/Krs-VR-Arena-2026-06-11-3bfb1/components/AdminDashboard.tsx), [BookingInspectorSheet.tsx](file:///Users/ray/antigravity/Krs-VR-Arena-2026-06-11-3bfb1/components/BookingInspectorSheet.tsx) og [EditBookingModal.tsx](file:///Users/ray/antigravity/Krs-VR-Arena-2026-06-11-3bfb1/components/EditBookingModal.tsx) utvides i MVP slik at en gyldig og oppdatert Session Plan brukes som kilde.

### 2.8 Eksisterende PDF-generering
- **`pdf-lib` (`^1.17.1`)** er allerede installert i [package.json](file:///Users/ray/antigravity/Krs-VR-Arena-2026-06-11-3bfb1/package.json#L31).
- Produksjonsmønster finnes i [lib/daily-settlement-pdf.ts](file:///Users/ray/antigravity/Krs-VR-Arena-2026-06-11-3bfb1/lib/daily-settlement-pdf.ts) og [app/api/admin/receipts/daily-summary/route.ts](file:///Users/ray/antigravity/Krs-VR-Arena-2026-06-11-3bfb1/app/api/admin/receipts/daily-summary/route.ts#L38-L64): `PDFDocument.create()`, `safePdfText()`, A4-paginering og `application/pdf` med `Cache-Control: no-store`.
- `public/krsvrarena_logo_sort.png` (for lys bakgrunn) og `assets/fonts/Inter-*.ttf` er tilgjengelige i repoet uten nye pakkeavhengigheter.

### 2.9 Adminroller og autentiseringsmodell
- **Avklart autentiseringsmodell fra systemeier:**
  - KRS VR Arena har **ingen brukerkontoer for kunder** og **ingen offentlig selvregistrering**. Kunder bruker kun unike bookinglenker med `manageToken`.
  - Kun inviterte administratorer og gamemasters har Supabase Auth-kontoer, og registreres/administreres i `Employee`-tabellen i [prisma/schema.prisma](file:///Users/ray/antigravity/Krs-VR-Arena-2026-06-11-3bfb1/prisma/schema.prisma#L297-L309) (`email @unique`, `name`, `role` default `"admin"`, `isActive`).
  - [EmployeesManager.tsx](file:///Users/ray/antigravity/Krs-VR-Arena-2026-06-11-3bfb1/components/EmployeesManager.tsx) oppretter `Employee`-rad og utsteder sikker engangs-invitasjon via [app/api/admin/employees/route.ts](file:///Users/ray/antigravity/Krs-VR-Arena-2026-06-11-3bfb1/app/api/admin/employees/route.ts) (`supabaseAdmin.auth.admin.generateLink` + Resend [EmployeeInviteEmail.tsx](file:///Users/ray/antigravity/Krs-VR-Arena-2026-06-11-3bfb1/components/emails/EmployeeInviteEmail.tsx)), med server-side OTP-bekreftelse i `/api/auth/confirm` og passordoppsett i `/admin/set-password` + `/api/auth/set-password`. `krsvr_pw_setup`-cookien er HMAC-SHA256-signert (`lib/pw-setup-token.ts`), bundet til bruker-ID og utløpstid (`900` sek), og knyttet til en server-lagret engangs-nonce (`app_metadata.pw_setup_nonce`) som slettes umiddelbart etter passordoppsett.
  - `requireStaffAuth()` er etablert i [lib/admin-auth.ts](file:///Users/ray/antigravity/Krs-VR-Arena-2026-06-11-3bfb1/lib/admin-auth.ts) (med ren kjerne i [lib/admin-auth-core.ts](file:///Users/ray/antigravity/Krs-VR-Arena-2026-06-11-3bfb1/lib/admin-auth-core.ts)) og er nå **rullet ut til samtlige `/api/admin/*`-endepunkter, `/api/settings*` og tilhørende skriveruter**, dokumentert i [sikkerhetssjekkliste-api-og-auth.md](file:///Users/ray/antigravity/Krs-VR-Arena-2026-06-11-3bfb1/docs/sikkerhetssjekkliste-api-og-auth.md).
- **Sikkerhetskrav for Session Planner (uten å bygge om eksisterende auth-modell):**
  - Alle nye Session Planner API-ruter skal kalle den eksisterende felles server-side guarden `requireStaffAuth()` i [lib/admin-auth.ts](file:///Users/ray/antigravity/Krs-VR-Arena-2026-06-11-3bfb1/lib/admin-auth.ts) som krever både gyldig Supabase-sesjon **og** aktiv `Employee`-rad (`isActive === true`, med støtte for `role: 'admin' | 'gamemaster'`). Deaktiverte ansatte avvises med `403` selv om de fortsatt har en gyldig Supabase-sesjon.
  - Primæreadmin-fallback (`post@krsvr.no`) kan ikke omgå tilgangskontroll dersom denne kontoen eksplisitt er markert `isActive: false` i `Employee` (fallback gjelder kun dersom raden ikke finnes i `Employee`, aldri når den finnes og er deaktivert).
  - `SessionPlan`-tabellen skal **ikke** være lesbar eller skrivbar via Supabase Data API (`anon` eller `authenticated`), kun via server-side Prisma med `service_role`.
  - Offentlig selvregistrering er **verifisert deaktivert i produksjon** (*Allow new users to sign up*: `OFF`, *Allow manual linking*: `OFF`, *Allow anonymous sign-ins*: `OFF`, *Confirm email*: `ON`, *Email provider*: `Enabled`) og gammel `?register=true`-flyt + `/api/admin/employees/check` er fjernet.
- **Gjenværende teknisk gjeld & rolleavklaringer utenfor Session Planner:**
  - Full API-oversikt, rolleavklaringer (gavekort, dagsoppgjør, refusjoner, timeføring) og gjenværende skaleringstiltak (delt lagring for rate-limit i `/api/auth/request-reset` og eventuell atomisk DB-lås for `pw_setup_nonce` på tvers av serverless-instanser) er dokumentert i [sikkerhetssjekkliste-api-og-auth.md](file:///Users/ray/antigravity/Krs-VR-Arena-2026-06-11-3bfb1/docs/sikkerhetssjekkliste-api-og-auth.md).

### 2.10 Eksisterende turnerings- og scoreboard-funksjonalitet
- Det finnes ingen kode for kampplaner, turneringstrær eller scoreboard i dag — kun markedsføringstekst på offentlige sider.

### 2.11 Eksisterende testrammeverk
- [tests/opening-hours.test.mjs](file:///Users/ray/antigravity/Krs-VR-Arena-2026-06-11-3bfb1/tests/opening-hours.test.mjs) bruker Node.js innebygde `node:test` og `node:assert/strict` (`node --test`).

---

## 3. Oversikt over relevante filer, komponenter og databasefelter

| Område | Fil / Modell | Relevante symboler / felter |
|---|---|---|
| Schema | [prisma/schema.prisma](file:///Users/ray/antigravity/Krs-VR-Arena-2026-06-11-3bfb1/prisma/schema.prisma) | `Booking` (`duration`, `parentBookingId`, `players`, `playerNames`, `playerTeams`), `Setting`, `Employee` (`role`, `isActive`), `Experience` |
| SQL-migrasjoner | `prisma/sql/*.sql` | Mønster for `GRANT` + `RLS` på nye `public`-tabeller |
| Lag & headset | [lib/tactical-arena.ts](file:///Users/ray/antigravity/Krs-VR-Arena-2026-06-11-3bfb1/lib/tactical-arena.ts) | `ALL_HEADSETS`, `MANUAL_ARRANGEMENT_IDS`, `PlayerTeamsConfig`, `isSquadModuleEnabled`, `buildTacticalArenaAssignments`, `buildTacticalArenaExportJson`, `togglePlayerHeadsetOverride`, `rebalancePlayerTeams` |
| Booking-hjelpere | [lib/booking-utils.ts](file:///Users/ray/antigravity/Krs-VR-Arena-2026-06-11-3bfb1/lib/booking-utils.ts) | `isSystemBlockedBooking()` |
| PDF-generator | [lib/daily-settlement-pdf.ts](file:///Users/ray/antigravity/Krs-VR-Arena-2026-06-11-3bfb1/lib/daily-settlement-pdf.ts) | `pdf-lib` (`PDFDocument`, `safePdfText()`, A4-mønster) |
| Headset API | [app/api/admin/headsets/route.ts](file:///Users/ray/antigravity/Krs-VR-Arena-2026-06-11-3bfb1/app/api/admin/headsets/route.ts) | `GET` / `PUT` for `Setting("disabled_headsets")` |
| Innstillinger & katalog | [lib/settings.ts](file:///Users/ray/antigravity/Krs-VR-Arena-2026-06-11-3bfb1/lib/settings.ts), [app/api/settings/route.ts](file:///Users/ray/antigravity/Krs-VR-Arena-2026-06-11-3bfb1/app/api/settings/route.ts), [app/api/settings/[key]/route.ts](file:///Users/ray/antigravity/Krs-VR-Arena-2026-06-11-3bfb1/app/api/settings/%5Bkey%5D/route.ts), [SettingsManager.tsx](file:///Users/ray/antigravity/Krs-VR-Arena-2026-06-11-3bfb1/components/SettingsManager.tsx) | `DISABLED_HEADSETS_SETTING_KEY`, `CLOSED_DAY_NOTES_SETTING_KEY` (utvides med `TACTICAL_ARENA_CATALOG_SETTING_KEY`), offentlig `403`-sperre, `SettingsSubTab` (`"hours" \| "general" \| "push" \| "discounts" \| "emails"` → utvides med `"tactical"`) |
| Admin Booking API | [app/api/admin/bookings/route.ts](file:///Users/ray/antigravity/Krs-VR-Arena-2026-06-11-3bfb1/app/api/admin/bookings/route.ts) & `[id]/route.ts` | Opprettelse med `parentBookingId`, oppdatering av `playerTeams`, `silent`-flagg |
| Varighet API | `extend/route.ts` & `reduce/route.ts` | Justering av `duration` ±90 min + skyggebookinger |
| Kundeportal API/UI | [ManageBookingClient.tsx](file:///Users/ray/antigravity/Krs-VR-Arena-2026-06-11-3bfb1/app/booking/manage/%5Bid%5D/ManageBookingClient.tsx) & `manage/route.ts` | Oppdaterer `players`, `playerNames`, `playerTeams` (låst `squadCount`) |
| Admin UI | [BookingInspectorSheet.tsx](file:///Users/ray/antigravity/Krs-VR-Arena-2026-06-11-3bfb1/components/BookingInspectorSheet.tsx), [AdminDashboard.tsx](file:///Users/ray/antigravity/Krs-VR-Arena-2026-06-11-3bfb1/components/AdminDashboard.tsx), [EditBookingModal.tsx](file:///Users/ray/antigravity/Krs-VR-Arena-2026-06-11-3bfb1/components/EditBookingModal.tsx), [TacticalSquadEditor.tsx](file:///Users/ray/antigravity/Krs-VR-Arena-2026-06-11-3bfb1/components/TacticalSquadEditor.tsx) | Laginndeling & klargjøring, headset-oversikt, `Kopier JSON` |
| Auth | [middleware.ts](file:///Users/ray/antigravity/Krs-VR-Arena-2026-06-11-3bfb1/middleware.ts), [lib/admin-auth.ts](file:///Users/ray/antigravity/Krs-VR-Arena-2026-06-11-3bfb1/lib/admin-auth.ts), [lib/admin-auth-core.ts](file:///Users/ray/antigravity/Krs-VR-Arena-2026-06-11-3bfb1/lib/admin-auth-core.ts), [lib/employee-invite.ts](file:///Users/ray/antigravity/Krs-VR-Arena-2026-06-11-3bfb1/lib/employee-invite.ts), [app/api/admin/me/route.ts](file:///Users/ray/antigravity/Krs-VR-Arena-2026-06-11-3bfb1/app/api/admin/me/route.ts), [app/api/admin/employees/route.ts](file:///Users/ray/antigravity/Krs-VR-Arena-2026-06-11-3bfb1/app/api/admin/employees/route.ts), [AdminAuthWrapper.tsx](file:///Users/ray/antigravity/Krs-VR-Arena-2026-06-11-3bfb1/components/AdminAuthWrapper.tsx), [app/admin/set-password/page.tsx](file:///Users/ray/antigravity/Krs-VR-Arena-2026-06-11-3bfb1/app/admin/set-password/page.tsx) | Supabase Auth Admin API + `Employee` + `requireStaffAuth()` |
| Tester | [tests/opening-hours.test.mjs](file:///Users/ray/antigravity/Krs-VR-Arena-2026-06-11-3bfb1/tests/opening-hours.test.mjs) | Native `node:test` + `node:assert/strict` |

---

## 4. Funksjonalitet som gjenbrukes direkte

1. **Headset-inventory og defekte headset:** `ALL_HEADSETS`, `normalizeDisabledHeadsets()` og `disabled_headsets` via `/api/admin/headsets`.
2. **Lagdata som én sannhetskilde:** `Booking.players`, `Booking.playerNames` og `Booking.playerTeams` (`squadCount`, `squadNames`, `assignments`, `headsetOverrides`).
3. **JSON-eksport til XRcade Hall Manager:** Utvid eksisterende `buildTacticalArenaExportJson()` med støtte for valgfri validert `SessionPlanData`, og gjenbruk `Kopier JSON`-flyten i `AdminDashboard`, `BookingInspectorSheet` og `EditBookingModal`.
4. **Skyggebooking-filteret:** `isSystemBlockedBooking()` for å avvise session-plan-operasjoner mot skyggebookinger (`parentBookingId != null`).
5. **PDF-motor og grafikk:** `pdf-lib` (`^1.17.1`), `public/krsvrarena_logo_sort.png` og mønsteret fra `lib/daily-settlement-pdf.ts`.
6. **Invitasjonsbasert Auth & `Employee`:** Gjenbruk eksisterende Supabase-invitasjonsflyt og `Employee`-tabell via `requireStaffAuth()`.
7. **Admin UI & testrammeverk:** Monokrom Apple Dark-klasser (`.apple-surface`, `.apple-chrome`, `.apple-press`) og `node --test` under `tests/`.
8. **Eksisterende `Setting`-modell og `/admin` → Innstillinger:** Gjenbruk `Setting`-tabellen, `403`-filtreringen for interne nøkler i `/api/settings*`, og underfane-strukturen i [SettingsManager.tsx](file:///Users/ray/antigravity/Krs-VR-Arena-2026-06-11-3bfb1/components/SettingsManager.tsx) til å administrere Tactical Arena maps og game modes uten ny databasetabell eller redeploy.

---

## 5. Forslag til arkitektur

### 5.1 Deterministisk Session Planning Engine (`lib/session-planner/`)
Motoren bygges i ren TypeScript uten avhengighet til React, Prisma eller nettverk, med avgrenset kjøretid (polynomisk tid, typisk `< 20 ms` selv for 64 deltakere og 20 lag).

```text
lib/session-planner/
├── types.ts              # Config, Format, MatchSlot, RosterSlot, TimelineItem, HeadsetMetrics, ValidationIssue
├── catalog.ts            # Skjema, normalisering, standard-seed (Blaze, De Dust; TDM/CTF/Domination/Co-op Survival) og map/mode-kompatibilitetssjekk
├── formats.ts            # Deterministiske kampgeneratorer for alle 7 formater (2–20 lag)
├── scheduler.ts          # Tidslinje, overgangstid, innbytterplan, individuell spilletid, sluttspill & validering
├── recommendations.ts    # Regelbasert anbefaling av lagantall og topp 2–4 forslag til sammenligning
├── headset-optimizer.ts  # Deterministisk konfliktfri headset-fordeling (fast/rullerer + manuelle tildelinger)
├── fingerprint.ts        # SHA-256 fingerprint + felt-for-felt diff og spilleridentitets-validering
└── pdf-export.ts         # Genererer Kampplan-PDF og Lagoppstilling & headset-PDF med pdf-lib
```

#### Operative standardverdier (redigerbare per økt)
| Parameter | Standardverdi | Hurtigvalg / regler |
|---|---|---|
| **Kamplengde** | `10 min` | Hurtigvalg: `5`, `7`, `8`, `10`, `15 min` + egendefinert |
| **Briefing & lobby** | `12 min` (`<= 90` min booking) / `15 min` (`> 90` min) | Redigerbar |
| **Overgang uten headsetbytte** | `3 min` | Brukes mellom kamper der alle spillerne på neste kamp beholder sine egne headset (f.eks. 2 lag som bytter map, eller lag i rekkefølge med uavbrutt personlig headset) |
| **Overgang med headsetbytte** | `8 min` | Brukes når minst én spiller i neste kamp må overta et fysisk headset fra en tidligere spiller; kan skaleres/redigeres ut fra hvor mange headset som faktisk overleveres |
| **Avslutning & sikkerhetsbuffer** | `10 min` | Kåring, avrunding og tidsmargin på slutten av bookingen |
| **Systembytte (fremtidig)** | `~10 min` | Reservert parameter dersom fremtidige planer kombinerer ulike kalibreringssystemer / spilltitler |

**Regler for pauser, overganger og hvile:**
- **Ingen dobbeltelling av pauser:** En planlagt pause (f.eks. 20 min pizzapause) ligger som egen tidsblokk.
- **Matpause erstatter ikke rigging/headsetbytte:** Dersom det skjer fysisk headsetbytte over pausen, legges fortsatt påkrevd overleverings-/tørketid (`switchWithChangeMinutes`, eller redigerbar byttebuffer inn i/ut av pausen) eksplisitt til, eller markeres tydelig hvis pausen utvider sluttiden — antas aldri gratis.
- **Hvile ved lange økter & 3-lags back-to-back:** Ved 15-minutterskamper eller mange sammenhengende runder legges det inn advarsel eller foreslått drikkepause dersom sammenhengende spilletid overstiger f.eks. 30 min uten pustepause. Ved **3 lag** (hvor `Round Robin` / `Double Round Robin` matematisk tvinger ett lag til å spille to kamper på rad), aksepterer motoren formatet og legger inn tilstrekkelig overgang/kort pause fremfor å avvise formatet.
- **Rom for sosiale arrangementer:** Motoren skal aldri tvangsfylle all ledig tid med kamper. Hvis gamemaster setter inn 45 min mat/mingling eller velger kortere turnering på en 180-min booking, vises gjenværende sosial-/buffer-tid positivt uten falske feil.

#### Dynamisk Map- og Game Mode-katalog (`catalog.ts`)
KRS VR Arena utvikler fortløpende egne maps til Tactical Arena. Katalogen administreres derfor dynamisk i `/admin` → Innstillinger (`Setting("tactical_arena_catalog")`) og krever verken kodeendring eller redeploy:
- **Startkatalog (seed / fallback i `catalog.ts`):**
  - **Maps:** `Blaze`, `De Dust` (startseedet aktive, med `Blaze` som standardmap `isDefault: true`).
  - **Game modes:** `Team Deathmatch (TDM)`, `Capture the Flag (CTF)`, `Domination` (`category: "competitive"`), og `Co-op Survival` (`category: "cooperative"`).
- **Kompatibilitet og automatisk generering (`isValidMapModePair`):**
  - Hvert map angir eksplisitt hvilke `gameModeId`-er det støtter (`supportedGameModeIds[]`).
  - Automatisk turneringsgenerering bruker **kun aktive maps** (`isActive: true`), foretrekker det aktive standardmapet (`isDefault: true`) der det er aktuelt, og velger **kun aktive `competitive`-moduser** som faktisk støttes av det valgte mapet.
  - Motoren genererer **aldri** ugyldige kombinasjoner av map og game mode. `Co-op Survival` (og eventuelle andre `cooperative`-moduser) ekskluderes alltid fra automatisk konkurransegenerering, men kan velges manuelt dersom det valgte mapet støtter modusen.
- **Integrasjon i redigering og historiske planer:**
  - Nye maps og game modes lagret av administrator blir tilgjengelige **umiddelbart** i Session Planner.
  - I kampeditoren viser map-velgeren aktive maps (samt bevart historisk snapshot-verdi dersom eldre kamp bruker et senere deaktivert map), og nedtrekksmenyen for game mode tilpasses dynamisk til det valgte mapet. Gamemaster kan fortsatt velge map og game mode manuelt per kamp.
  - Hver kamp i `SessionPlan.planData.matches[]` lagrer både **stabile ID-er** (`mapId`, `gameModeId`) og **visnings-snapshots** (`mapNameSnapshot`, `gameModeNameSnapshot`), slik at deaktivering eller navneendring aldri ødelegger historiske kampplaner eller PDF-er.
  - Dersom et map, en game mode eller støtten mellom dem deaktiveres *etter* at en fremtidig kampplan er lagret, får gamemaster et tydelig varsel (`warning`) ved revalidering.

#### Turneringsformater (`formats.ts` – støtter `2–20` lag og opptil `64` deltakere)
| Format-ID | Navn | Støttede lag | Viktige regler |
|---|---|---|---|
| `fixed_duel` | Fast lagduell | `2` | Samme to lag i `N` runder med variasjon i map/game mode. |
| `round_robin` | Round Robin | `3–12` (praktisk opp til `12` avhengig av tid) | Alle møter alle 1 gang via *Circle Method* (Berger-tabell). |
| `double_round_robin` | Double Round Robin | `3–6` | Alle møter alle 2 ganger (retur/sidebytte). |
| `reduced_round_robin` | Reduced Round Robin | `4–20` | Støtter eksplisitt **4 lag** (f.eks. 1: ALFA–BRAVO, 2: CHARLIE–DELTA, 3: ALFA–CHARLIE, 4: BRAVO–DELTA → 2 kamper hver) og større grupper opptil 20 lag med ønsket antall kamper `k` per lag via deterministisk *k*-regulær sirkulantgraf. Dersom `lagCount * k` er oddetall eller ikke matematisk rettferdig, **forklarer motoren hvorfor** og foreslår nærmeste rettferdige `k` (f.eks. `k-1` eller `k+1`, eller annet lagantall) — gir aldri noen lag færre kamper i det stille. |
| `group_stage` | Group Stage | `4–20` | Fordeler `4–20` lag i `G` puljer (2–5 puljer à 2–5 lag) med Round Robin innad i hver pulje. |
| `group_stage_finals` | Group Stage + Finals | `4–20` | Puljespill + dynamiske sluttspillkamper (semifinaler / bronsefinale / finale / plasseringskamper). |
| `knockout_placement` | Knockout med plasseringskamper | `4`, `8` (evt. `16`) | Cup-tre der tapere går til B-sluttspill/plasseringskamper slik at alle lag får like mange kamper. |

**Viktig skille i kravene og støtte for `2–20` lag:**
- Motoren skiller eksplisitt mellom tre ulike konsepter: **(1) Alle møter alle**, **(2) Alle får like mange kamper**, og **(3) Alle får ønsket minimumsspilletid**.
- Selv om anbefalingsheurstikken for vanlige tidsrammer ofte havner mellom 2 og 12 lag, **skal motoren og formatgeneratorene akseptere alle gyldige grupper fra `2` til `20` lag og opptil `64` deltakere** (f.eks. via `group_stage`, `group_stage_finals` eller `reduced_round_robin`).

#### Faktisk individuell spilletid og innbytterrotasjon (`scheduler.ts`)
For hver kamp `m` genererer motoren ikke bare lag mot lag, men den **eksakte listen over aktive spillere og eventuelle innbyttere**:
- `maxTeamSizeInMatch = 5`, `maxConcurrentPlayers = min(activeHeadsets.length, 10)`.
- **Ujevne lag (f.eks. 3v4, 4v5):** Tillatt direkte uten innbyttere når `teamA + teamB <= maxConcurrentPlayers`. Motoren oppretter **ikke** kunstige innbyttere bare for å utjevne 3v4 til 3v3.
- **Innbytterrotasjon ved `teamSize > activeSlotsForTeam` (f.eks. 6 spillere per lag i 5v5, eller 5 spillere per lag når kun 8 headset virker):**
  - Standard er **innbytterrotasjon mellom hele kamper** (ikke bytte midt i en kamp).
  - En deterministisk rundepeker velger de `activeSlots` spillerne på laget som har færrest spilte minutter/kamper til nå (tie-break på spillerindeks), slik at forskjellen mellom min og maks spilletid på laget blir minimal (typisk maks 1 kamps forskjell, f.eks. 40 min vs. 50 min i Scenario med 12 pers / 2 lag à 6 / 5 kamper à 10 min).
- **Rapportert metrikk (alltid beregnet ut fra faktisk deltakelse i kampene):**
  - `actualMinutesPerPlayer` og `actualMatchesPerPlayer` for hver enkelt spiller.
  - `minPlayMinutes`, `avgPlayMinutes`, `maxPlayMinutes`.
  - Eksplisitt skille mellom **innbytterrotasjon** (står over en kamp på benken) og **fysisk headsetrotasjon** (spiller alle lagets kamper, men bytter mellom f.eks. `VR5` og `VR10`).

#### Dynamiske sluttspillkamper (`group_stage_finals` & `knockout_placement`)
I puljespill med sluttspill og knockout-formater er lagene i senere kamper ukjent ved start:
- Kampobjektene bruker eksplisitte lagkilder:
  - Fixed team: `{ kind: 'squad', squadIndex }`
  - Placeholder: `{ kind: 'placement', sourceLabel: 'Vinner Gruppe A', candidateSquadIndices: [0, 1, 2], dependsOnMatchIds: [...] }`
- **Ingen antagelser om puljevinnere:** Headsetmotoren genererer **aldri** faste headset-tildelinger basert på «antatt vinner» (f.eks. å gjette at Gruppe A vinner nr. 1). I stedet gjelder én av to eksplisitte moduser:
  1. Hvis sluttspilloppgjøret er garantert konfliktfritt for **alle** mulige kombinasjoner av `candidateSquadIndices` (fordi alle spillere på de aktuelle lagene allerede har distinkte headsetnumre fra gruppespillet), kan headset forhåndsvises som konfliktfri.
  2. Hvis to lag fra *ulike* grupper som delte headsetnummer i gruppespillet **kan** møtes i semifinalen/finalen (f.eks. `VR1` i Gruppe A mot `VR1` i Gruppe B), **markeres sluttspillkampen eksplisitt** (`requiresLiveHeadsetReassignment: true` — «Ny headsetfordeling kreves når deltakerlagene er kjent»).
- **Garantert vs. potensiell tid og valgfrie kamper:**
  - Hver kamp har `isMandatory: boolean` (`obligatorisk` vs. `valgfri bonuskamp` som kan utgå ved forsinkelser, f.eks. ekstra plasseringskamp eller bronsefinale).
  - Motoren viser alltid **Garantert minimumsspilletid** (obligatoriske kamper) separat fra **Potensiell ekstra spilletid** (for lag som går videre).
- **Validering ved manuell omflytting:** Hvis gamemaster flytter en sluttspillkamp *før* kampen den avhenger av (`dependsOnMatchIds`), flagges en hard valideringsfeil (`error`) umiddelbart.

---

### 5.2 Headsetoptimalisering (`headset-optimizer.ts`)
Gitt fungerende headset `activeHeadsets = ALL_HEADSETS \ disabledHeadsets`, den konkrete deltakerlisten per kamp og den faktiske kamprekkefølgen:

#### Harde krav (valideres alltid som `error` ved brudd)
1. **Ingen samtidige headsetkonflikter:** Ingen to spillere i samme kamp kan tildeles samme headsetnummer.
2. **Ingen bruk av defekte headset:** Headset i `disabled_headsets` brukes aldri.
3. **Kapasitetsgrenser:** Maks `5` aktive spillere per lag i en kamp, og maks `min(activeHeadsets.length, 10)` samtidige spillere i samme kamp.
4. **Respekter manuelle headsetvalg:** Eksplisitt manuelt låste headset (`fixed` med eller uten foretrukket nummer) og manuell status som `rotating` overstyres aldri av motoren. Hvis to manuelt låste spillere møtes i samme kamp med samme headsetnummer (eller et manuelt låst headset er satt defekt), meldes en eksplisitt `error`-konflikt fremfor stille overskriving.

#### Prioriterte optimaliseringsmål (deterministisk, avgrenset kjøretid for opptil 64 pers)
1. **Færrest mulig spillere som må rullere** (maksimer antall spillere som kan bruke ett og samme headsetnummer gjennom hele arrangementet — inklusive gjenbruk av samme nummer mellom spillere som aldri møtes samtidig).
2. **Færrest mulig manuelle headset-tildelinger i XRcade** gjennom arrangementet (antall ganger en rullerende spiller trenger manuell tildeling i XRcade per kamp).
3. **Færrest mulig faktiske fysiske headsetbytter per spiller** på tvers av kamprekkefølgen.
4. **Beholde reserveheadset når mulig og hensiktsmessig** (hvis alle mål 1–3 kan oppfylles like godt med `K-1` headset, f.eks. 8 av 9 headset for et 4v4-opplegg, holdes det siste i reserve mot batteri/teknisk feil).

#### Eksplisitt skille mellom headset-nøkkeltall
Session Planner beregner og viser alltid disse **fem adskilte størrelsene** (blandes aldri sammen):
1. `fixedHeadsetPlayerCount` — antall spillere som har nøyaktig ett fast headset gjennom alle sine kamper (`preferredHeadset` inkludert i JSON).
2. `uniqueHeadsetsUsedCount` — antall ulike fysiske enheter (`VR1..VR10`) som faktisk tas i bruk (f.eks. 9 av 9, eller 8 med 1 reserve).
3. `rotatingPlayerCount` — antall spillere som bruker mer enn ett headsetnummer eller ikke har fast headset (`preferredHeadset` utelatt i JSON; vises med eksisterende semantisk amber-status).
4. `totalHeadsetSwitchesCount` — totalt antall ganger en spiller bytter til et *annet* headsetnummer enn i sin forrige kamp.
5. `xrcadeManualAssignmentsCount` — totalt antall manuelle tildelinger gamemaster må gjøre i XRcade Hall Manager (én per rullerende spiller per kamp de deltar i, samt evt. dynamisk sluttspillkamp der tildeling skjer når lagene er klare).

#### Algoritme (avgrenset kjøretid, ingen eksponentiell søking)
1. **Konfliktgraf `G = (V, E)`:**
   - Noder `V` = spillere (`<= 64`).
   - Kant `(u, v) ∈ E` legges til hvis `u` og `v` deltar aktivt i **minst én felles kamp**, eller dersom begge kan møtes i en dynamisk sluttspillkamp med fast tildeling.
2. **Fast-headset-tildeling (konfliktgraf-farging med DSATUR / gradsortert grådig farging i `O(V^2)`):**
   - Start med manuelle låsninger (verifiser at de er konfliktfrie i `G`).
   - Sorter resterende spillere deterministisk etter: høyest grad i `G` (antall konfliktnaboer), deretter antall kamper, deretter lagindeks og spillerindeks.
   - Tildel laveste gyldige headset i `activeHeadsets` som ikke brukes av noen nabo i `G`. For å maksimere reserveheadset foretrekkes headsetnummer som allerede er brukt i andre uavhengige puljer fremfor å åpne et nytt reserveheadset, så lenge antall bytter/konflikter ikke øker.
   - Spillere som ikke får ett felles gyldig headset for alle sine kamper, markeres som `rotating` (kandidat for per-kamp tildeling).
3. **Per-kamp headset-tildeling for rullerende spillere (`O(M * K)`):**
   - Gå gjennom kamp `m = 1..M` kronologisk.
   - Faste spillere i kampen reserverer sitt faste `VRx`.
   - Rullerende spillere i kampen får ledige `VRy` i rekkefølge etter: (a) samme headset som spilleren brukte i sin forrige kamp hvis ledig (minimerer fysiske bytter!), (b) ledig headset som ikke tilhører en fast spiller i neste umiddelbare kamp, (c) øvrig ledig fungerende headset.

#### Integrasjon med `buildTacticalArenaExportJson()`
- Når en booking har en **gyldig og oppdatert `SessionPlan`** (`status !== 'archived'`, ingen `error`-valideringsfeil og `sourceFingerprint` matcher):
  - `buildTacticalArenaExportJson()` kan lese headset-tildelingen fra planen:
    - Spillere med samme `VRx` i alle sine planlagte kamper → `{ displayName, squad, preferredHeadset: "VRx" }` (**inkluderer delte faste headset på spillere som aldri møtes** — f.eks. Jacob `VR5` og Espen `VR5`).
    - Rullerende spillere (flere ulike headset på tvers av kamper, eller dynamisk sluttspill uten fast lås) → `{ displayName, squad }` (**uten** `preferredHeadset`).
- **Når planen mangler:** Dagens `buildTacticalArenaExportJson()`-oppførsel bevares 100 % uendret.
- **Når planen er utdatert (`isStale`) eller ugyldig (`hasErrors`):** Systemet **skal aldri stille eksportere gamle headset-tildelinger**. Ved klikk på `Kopier JSON` får gamemaster en tydelig varslingsdialog med valg mellom: (1) «Åpne Session Planner & revalider», eller (2) eksplisitt overstyring «Bruk enkel standardeksport uten øktplan».

---

### 5.3 Visuell designprofil: `/admin` vs. PDF-avgrensning
- **I `/admin` (UI):** Følger strengt **Monokrom Apple Dark** (`#000000` / `#141417`, hvite primærknapper `bg-white text-black`, semantisk amber for `Rullerer` og `Utdatert`, emerald for `Klar`, red for defekte headset/feil — **null lilla**). Alle `<input>`, `<select>` og `<textarea>` følger 16px-regelen på mobil (`text-base sm:text-sm`).
- **I PDF-eksport (`pdf-lib`):** Lys, printervennlig bakgrunn (`#FFFFFF` + `#F8F7FC`), sort logo (`public/krsvrarena_logo_sort.png`) og moderate lilla detaljer (`#6D28D9` / `#EDE9FE`).

#### Streng PDF-avgrensning (kun disse 2 PDF-ene — ikke resepsjons- eller scoreboard-PDF)
1. **Kampplan-PDF** *(enkel, kundevennlig oversikt)*:
   - Inneholder **kun:** Kundenavn (ev. bedrift), dato og bookingtid dersom kjent, kampnummer og kamprekkefølge, lag mot lag, veiledende kamptidspunkt, kamplengde, map og game mode, samt avtalte større pauser (f.eks. pizzapause).
   - Inneholder **ikke** interne sikkerhetsbuffere, interne varsler/avvik eller full operativ resepsjonsplan.
2. **Lagoppstilling & headset-PDF** *(operativt oppslag for gamemaster / arena)*:
   - Inneholder **kun:** Lagnavn, spillernavn, fast headsetnummer, tydelig markering av rullerende spillere, konkret headsetnummer per kamp for rullerende spillere, samt antall og oversikt over nødvendige manuelle XRcade-tildelinger.
   - Ingen separat resepsjons-PDF og ingen scoreboard-PDF.

---

### 5.4 Nye API-endepunkter
Alle nye endepunkter bruker `requireStaffAuth()` (`admin` og `gamemaster` der ikke strengere rolle er oppgitt) og avviser skyggebookinger (`isSystemBlockedBooking`) for booking-ruter.

| Metode & sti | Tilgang | Formål |
|---|---|---|
| `GET /api/admin/bookings/[id]/session-plan` | `admin`, `gamemaster` | Henter hovedbooking, gjeldende `disabled_headsets`, aktiv `tactical_arena_catalog`, evt. lagret `SessionPlan`, live `sourceFingerprint` + feltvis `driftReasons`, og ferske forslag |
| `PUT /api/admin/bookings/[id]/session-plan` | `admin`, `gamemaster` | Re-validerer planen server-side mot **ferske** booking-, headset- og katalogdata, sjekker optimistisk låsing (`expectedVersion`), avviser `status: 'ready'` dersom planen har `error`-valideringsfeil eller alvorlig drift, og lagrer oppdatert `SessionPlan` |
| `DELETE /api/admin/bookings/[id]/session-plan` | `admin`, `gamemaster` | Sletter eller arkiverer lagret `SessionPlan` |
| `GET /api/admin/bookings/[id]/session-plan/pdf?type=schedule\|roster` | `admin`, `gamemaster` | Genererer valgt PDF server-side via `pdf-lib` (`Content-Type: application/pdf`, `Cache-Control: no-store`) |
| `GET /api/admin/tactical-catalog` | `admin`, `gamemaster` | Henter normalisert map- og game mode-katalog fra `Setting("tactical_arena_catalog")` (med standard fallback-seed dersom nøkkelen ikke finnes ennå) |
| `PUT /api/admin/tactical-catalog` | `admin`, `gamemaster` | Validerer unike stabile ID-er, gyldige `supportedGameModeIds`, minst ett aktivt map med minst én aktiv konkurransemodus og eksakt én aktiv `isDefault` map, og lagrer katalogen til `Setting("tactical_arena_catalog")` |

> **Sikkerhet på `/api/settings*`:** Offentlig `GET /api/settings` og `GET /api/settings/[key]` benytter streng allowlist (`isPublicSettingKey` — kun `'general'` og `'pricing'`) i [app/api/settings/route.ts](file:///Users/ray/antigravity/Krs-VR-Arena-2026-06-11-3bfb1/app/api/settings/route.ts) og [app/api/settings/[key]/route.ts](file:///Users/ray/antigravity/Krs-VR-Arena-2026-06-11-3bfb1/app/api/settings/%5Bkey%5D/route.ts), slik at `tactical_arena_catalog` og øvrige interne nøkler aldri eksponeres offentlig (`403`). Skriving (`PUT` / `POST`) krever `requireStaffAuth(['admin'])`.

---

## 6. Forslag til databaseendringer og tilgangskontroll

### 6.1 Ny modell: `SessionPlan` (med optimistic concurrency)
Egen 1:1-tabell knyttet til hovedbookingen sikrer streng separasjon mellom kundens status (`Booking.playerTeams.readyForRoster`) og gamemasterens planleggingsstatus (`SessionPlan.status`), hindrer tunge JSON-payloads i listevisningen i `/admin`, og beskytter mot at skyggebookinger får egne planer.

```prisma
// Forslag til tillegg i prisma/schema.prisma
model Booking {
  // ... eksisterende felter ...
  sessionPlan       SessionPlan?
}

model SessionPlan {
  id                String   @id @default(cuid())
  bookingId         String   @unique
  version           Int      @default(1) // Optimistic concurrency (inkrementeres ved hver lagring)
  status            String   @default("draft") // 'draft' | 'ready' | 'archived'
  schemaVersion     Int      @default(1)
  sourceFingerprint String   // SHA-256 over booking.date, time, duration, players, playerTeams, disabledHeadsets
  config            Json     // SessionPlanConfig
  planData          Json     // SessionPlanData (matches, rosterSlots, timeline, headsetAssignments, metrics, validation)
  createdByEmail    String?
  updatedByEmail    String?
  createdAt         DateTime @default(now())
  updatedAt         DateTime @updatedAt

  booking           Booking  @relation(fields: [bookingId], references: [id], onDelete: Cascade)

  @@index([status])
}
```

### 6.2 Revidert Supabase-tilgang og RLS (`prisma/sql/session_plan.sql`)
**Korrigering fra v1.0:** Tidligere forslag hadde `authenticated` med `using (true)` / `with check (true)`, noe som ville tillate direkte lesing/skriving via Supabase Data API utenom server-side `Employee`-kontroll. I `v1.1` sperres `anon` og `authenticated` **fullstendig** fra Supabase Data API for `SessionPlan`, slik at all tilgang går utelukkende gjennom autorisert server-side Prisma (`service_role` + `requireStaffAuth()`):

```sql
create table if not exists public."SessionPlan" (
  "id" text not null primary key,
  "bookingId" text not null unique references public."Booking"("id") on delete cascade,
  "version" integer not null default 1,
  "status" text not null default 'draft',
  "schemaVersion" integer not null default 1,
  "sourceFingerprint" text not null,
  "config" jsonb not null,
  "planData" jsonb not null,
  "createdByEmail" text,
  "updatedByEmail" text,
  "createdAt" timestamp(3) without time zone not null default current_timestamp,
  "updatedAt" timestamp(3) without time zone not null default current_timestamp
);

create index if not exists "SessionPlan_status_idx" on public."SessionPlan"("status");

-- Ingen direkte Data API-tilgang for anon eller authenticated (kun server-side Prisma / service_role)
revoke all on table public."SessionPlan" from anon;
revoke all on table public."SessionPlan" from authenticated;
grant select, insert, update, delete on table public."SessionPlan" to service_role;

alter table public."SessionPlan" enable row level security;

drop policy if exists "Service role can manage SessionPlan" on public."SessionPlan";
create policy "Service role can manage SessionPlan"
  on public."SessionPlan"
  for all
  to service_role
  using (true)
  with check (true);
```

### 6.3 `requireStaffAuth()` (`lib/admin-auth.ts`)
- Henter Supabase-bruker via cookie eller Bearer-token.
- Slår opp `Employee` på `user.email.toLowerCase()`:
  - Finnes raden og `employee.isActive === false` → **`403 Forbidden`** (gjelder **også** dersom primæreadmin skulle bli deaktivert; ingen hardkodet fallback får omgå eksplisitt deaktivering).
  - Finnes ikke raden → **`403 Forbidden`** (kun unntak for `post@krsvr.no` dersom rad ikke er seedet i `Employee`, så systemeier ikke kan låses ute ved tomt register).
  - Kontrollerer at `employee.role` er autorisert (`allowedRoles`, som default `['admin', 'gamemaster']` for operativ drift/katalog/rabattkoder/nyhetsbrev, og `['admin']` for ansattstyring, økonomi/Fiken, regnskap og globale systeminnstillinger).
- Eksisterende invitasjonsbaserte autentiseringsmodell og `Employee`-register gjenbrukes uendret.

### 6.4 Dynamisk katalog i eksisterende `Setting`-tabell (`tactical_arena_catalog`)
Ingen ny databasetabell trengs for map- og game mode-katalogen. Den lagres i eksisterende `Setting`-tabell under `key = "tactical_arena_catalog"` etter samme sikre mønster som `disabled_headsets` og `closed_day_notes`:

```ts
export interface TacticalGameMode {
  id: string;        // Stabil ID/slug, f.eks. "tdm", "ctf", "domination", "coop-survival"
  name: string;      // Visningsnavn, f.eks. "Team Deathmatch (TDM)"
  shortLabel?: string; // Kortnavn til trange pille-/PDF-flater, f.eks. "TDM"
  category: "competitive" | "cooperative";
  isActive: boolean;
  order: number;
}

export interface TacticalMap {
  id: string;        // Stabil ID/slug, f.eks. "blaze", "de-dust"
  name: string;      // Visningsnavn, f.eks. "Blaze"
  isActive: boolean;
  isDefault: boolean; // Eksakt én aktiv map markeres som standard for automatisk kampgenerering
  order: number;
  supportedGameModeIds: string[]; // Referanser til TacticalGameMode.id
}

export interface TacticalArenaCatalog {
  schemaVersion: 1;
  maps: TacticalMap[];
  gameModes: TacticalGameMode[];
}
```

- **Snapshot-lagring i `SessionPlan.planData`:** Hver kamp i `matches[]` lagrer `{ mapId, mapNameSnapshot, gameModeId, gameModeNameSnapshot }` slik at historiske øktplaner og PDF-er alltid kan rendres korrekt selv om et map senere blir omdøpt eller deaktivert.
- **Tilgangskontroll:** Både administrator (`role: 'admin'`) og gamemaster (`role: 'gamemaster'`) har full tilgang til å lese og administrere katalogen (`GET` og `PUT /api/admin/tactical-catalog`) og bruke den i Session Planner, i tråd med systemeiers presisering.

---

## 7. Forslag til brukerflyt, sammenligning av forslag & synkronisering

### 7.1 Inngang i `BookingInspectorSheet.tsx`
Under **«Laginndeling & klargjøring»** vises en kompakt statusrad for **Session Plan** (med tydelig adskilt status fra kundens navnelistestatus):
- Merke: `Ikke planlagt` (grå), `Utkast` (grå/hvit), `Plan klar · X kamper` (emerald), eller `Utdatert` (amber).
- Knapper: **`Åpne Session Planner`** + hurtiglenker til **`Kampplan PDF`** og **`Lagoppstilling PDF`** når en plan finnes.

### 7.2 Sammenligning av turneringsforslag i `SessionPlannerModal.tsx`
Når gamemaster åpner Session Planner, kan vedkommende både velge anbefalt forslag eller et annet gyldig forslag (inkludert oppsett med mye tid til mat og sosialt samvær). Hvert forslagskort viser alle **11 nøkkeltall**:
1. **Antall lag og lagstørrelser** (f.eks. `4 lag · 4 / 4 / 3 / 3`)
2. **Turneringsformat** (f.eks. `Redusert serie` / `Puljespill + Finale`)
3. **Antall kamper** (evt. `6 obligatoriske + 2 valgfrie`)
4. **Kamplengde** (f.eks. `10 min`)
5. **Garantert minimumsspilletid per person** (og evt. potensiell ekstra spilletid)
6. **Beregnet sluttid** (f.eks. `14:20`)
7. **Sikkerhetsbuffer** (f.eks. `10 min margin`)
8. **Antall spillere med fast headset** (`preferredHeadset` satt)
9. **Antall rullerende spillere** (uten fast `preferredHeadset`, amber)
10. **Antall manuelle tildelinger i XRcade** (på tvers av kampene)
11. **Kapasitets- eller rettferdighetsadvarsler** (tydelige ikoner/tekst, f.eks. «1 innbytter per lag», «3v4 ujevnt oppgjør», eller «Buffer under 5 min»)

### 7.3 Synkronisering, spilleridentitet og samtidige endringer
Planleggeren må håndtere at bookingdata, kundens navneliste og aktive headset endres etter at en øktplan er lagret:

| Endringstype | Klassifisering | Håndtering i `SessionPlan` & UI |
|---|---|---|
| Endring av **lagnavn** (`squadNames`) | Kosmetisk | Oppdaterer visning i tidslinje/PDF uten å markere kampplan eller headsetfordeling som ugyldig. |
| Endring av **spillernavn på samme plass** (uten å flytte/bytte rekkefølge) | Kosmetisk | Nytt navn vises automatisk i plan og PDF; eksisterende headset-tildeling beholdes på plassen. |
| **Omstokking / endret rekkefølge** i `playerNames` | Strukturell (sikres med `playerIds` + `sourceSnapshot`) | **Godkjent MVP-løsning:** `PlayerTeamsConfig` utvides bakoverkompatibelt med stabile **`playerIds?: string[]`** som **faktisk brukes** til å knytte `headsetOverrides` og kampdeltakelse til riktig spiller (med indeks-fallback for eksisterende bookinger som mangler `playerIds`). I tillegg lagrer `SessionPlan` et `sourceSnapshot` med `(playerId, index, displayName, squadIndex, override)` slik at dersom en legacy-booking uten `playerIds` stokkes om og har låst `override`, flagges eksakt varsel (`Spiller #3 endret navn fra «Per» til «Ola» med låst VR5 – bekreft eller fjern lås`). |
| **Flytting av spiller mellom lag** | Strukturell | Trigger `isStale`; beregner lagstørrelser, innbytterrotasjon og headsetkonflikter på nytt med bevaring av gamemasters manuelle kamprekkefølge og pauser der lagtall fortsatt stemmer. |
| **Tilføyelse / sletting av spillere** (`players`) | Strukturell | Trigger `isStale`; ny `players`-verdi kan kreve nye lagstørrelser, innbyttere eller endret format (f.eks. advarsel hvis lag passerer 5 spillere). |
| Endrede **manuelle headset-overstyringer** (`headsetOverrides`) | Strukturell | Trigger `isStale`; re-kjører konfliktvalidering umiddelbart og markerer konflikt i stedet for å overskrive manuelt valg. |
| Endret **aktive/defekte headset** (`disabled_headsets`) | Strukturell | Trigger `isStale`; varsler hvis en kamp eller fast tildeling nå bruker et defekt headset eller bryter maks samtidig kapasitet. |
| Endret **bookingdato, starttid eller varighet** | Strukturell | Oppdaterer klokkeslett på tidslinjen / trigger `isStale` og sjekker om sluttid nå gir negativ sikkerhetsbuffer. |
| **Navneendring** på aktivt map eller game mode i katalogen | Kosmetisk for eksisterende planer | Historiske planer bevarer lagret `mapNameSnapshot`/`gameModeNameSnapshot` uendret; fremtidige planer beholder samme `mapId`/`gameModeId` uten brudd (evt. med oppdatert visningsnavn ved åpning/revalidering). |
| **Deaktivering** av map/game mode eller **fjernet støtte** i `supportedGameModeIds` | Påvirker fremtidige planer | Historiske planer forblir intakte via snapshot. For fremtidige planer gir revalidering et tydelig `warning`-varsel (f.eks. «Mapet «Blaze» er deaktivert i katalogen») slik at gamemaster kan bytte til et aktivt alternativ før arrangementet. |

#### Optimistic concurrency & server-side validering
- Hver `PUT /api/admin/bookings/[id]/session-plan` tar med `expectedVersion`. Dersom databasen har `version !== expectedVersion` (fordi en annen gamemaster lagret nyere endringer først), returnerer API-et **`409 Conflict`** med nyeste plan/metadata slik at den første gamemasteren ikke kan overskrive nyere endringer i det stille.
- Før serveren tillater `status = 'ready'`, kjører serveren hele valideringen (`scheduler.ts` + `headset-optimizer.ts` + katalogsjekk) på nytt mot **ferske** `Booking`-, `Setting("disabled_headsets")`- og `Setting("tactical_arena_catalog")`-data fra PostgreSQL. Ved `error` eller alvorlig drift nektes `status = 'ready'` med beskrivende feilmelding.

### 7.4 Katalogadministrasjon i `/admin` → Innstillinger (`SettingsManager.tsx`)
Under `/admin` → Innstillinger legges underfanen **`Tactical Arena`** (`SettingsSubTab = ... | "tactical"`) i Monokrom Apple Dark-stil, tilgjengelig og redigerbar for både `admin` og `gamemaster` (i tråd med systemeiers presisering):
- **Maps:** Liste med sorteringspiler (`order`), aktiver/deaktiver-bryter, navnredigering, radio/merke for **Standardmap** (`isDefault`, automatisk kampgenerering), sjekkbokser for hvilke **game modes** hvert map støtter, og skjema for å legge til nytt map. Starter med `Blaze` (default) og `De Dust`.
- **Game modes:** Liste med sorteringspiler (`order`), aktiver/deaktiver-bryter, navn- og kortnavn-redigering, kategorivalg (**`Konkurranse`** vs. **`Samarbeid`**), og skjema for å legge til ny modus. Starter med `Team Deathmatch (TDM)`, `Capture the Flag (CTF)`, `Domination` (konkurranse) og `Co-op Survival` (samarbeid).
- **Umiddelbar tilgjengelighet:** Når admin eller gamemaster klikker lagre, oppdateres `Setting("tactical_arena_catalog")` via `PUT /api/admin/tactical-catalog` og nye maps/moduser er tilgjengelige i Session Planner uten reload eller redeploy. Alle `<input>`/`<select>` følger 16px-regelen på mobil (`text-base sm:text-sm`).

---

## 8. Identifiserte risikoer og edge cases

| # | Risiko / Edge case | Konsekvens uten håndtering | Anbefalt håndtering |
|---|---|---|---|
| 1 | **Indeksbasert `headsetOverrides` ved omstokking** | Ved sletting/omsortering av navn kan `headsetOverrides["2"]` havne på feil person | Bruk stabile `playerIds?: string[]` i `Booking.playerTeams` aktivt for å binde `headsetOverrides` og kampdeltakelse til riktig spiller (bakoverkompatibel fallback for eksisterende bookinger) **samt** `sourceSnapshot`-validering i `SessionPlan` |
| 2 | **Booking-drift (stale plan) ved JSON-eksport** | Gamemaster eksporterer gamle eller konfliktende headset etter at kunden økte antall eller et headset gikk i stykker | `buildTacticalArenaExportJson()` nekter stille eksport når planen er `isStale` eller har valideringsfeil; viser varsel med valg om å åpne planner / revalidere eller velge standard fallback |
| 3 | **Samtidig redigering av to gamemasters** | Gamemaster A overskriver endringer fra Gamemaster B | Optimistic concurrency med `SessionPlan.version` (`409 Conflict` ved mismatch) |
| 4 | **Dynamisk sluttspill med headsetkonflikt på mulige finalister** | To lag fra pulje A og B deler `VR1`, men møtes i finalen | Forby fast antagelse om puljevinnere; krev konfliktfri tildeling for alle relevante oppgjør eller merk finalen som «Krever ny tildeling når finalelag er klare» |
| 5 | **Kobling mot skyggebookinger (`parentBookingId`)** | Plan knyttes til 90-min skyggeslot i stedet for hovedbookingen | API avviser `isSystemBlockedBooking(booking)` med `400`, FK kun mot hovedbooking |
| 6 | **Oddetall eller lavt antall aktive headset (f.eks. 9)** | 5v5 er fysisk umulig; gir krasj i arenaen | Kapasitet beregnes fra faktiske fungerende headset; 4v5 godtas, 5v5 gir `error` |
| 7 | **Lag med >5 spillere (f.eks. 2×6 = 12 pers)** | Snittberegning skjuler hvem som spiller 40 vs 50 min | Eksplisitt innbytterplan per kamp mellom hele kamper; vis `min`/`avg`/`max` og timer per spiller |
| 8 | **Urettferdig k-regulær kampfordeling i `reduced_round_robin`** | Noen lag får i det stille én kamp færre enn andre | Valider `lagCount * k` for rettferdig fordeling; forklar matematisk begrensning og foreslå gyldige alternativer |
| 9 | **Offentlig selvregistrering eller deaktivert ansatt i Supabase Auth** | Uønsket konto eller gammel ansatt med aktiv sesjon får API-tilgang | Offentlig selvregistrering er `OFF` i produksjon og ny `supabaseAdmin.auth.admin`-invitasjonsflyt er implementert (`lib/admin-auth.ts`, `/api/auth/*`); steng `SessionPlan` for `anon`/`authenticated` i Data API (kun `service_role`) og krev `requireStaffAuth()` på alle Session Planner-ruter |
| 10 | **Store grupper (opptil 64 pers / 20 lag) i motor & PDF** | Treg nettleser eller avkuttede A4-sider | Polynomisk deterministisk algoritme (`< 20 ms`), automatisk paginering i `pdf-lib`, testing med 64 deltakere og `ÆØÅæøå` |
| 11 | **Deaktiverte/omdøpte maps eller tom/ugyldig katalogtilstand** | Historiske øktplaner feiler ved visning, automatisk generering mangler konkurransemoduser eller velger ugyldig map+mode-par | Lagre stabile ID-er (`mapId`, `gameModeId`) + snapshots i `SessionPlan.planData`; vis tydelig revalideringsvarsel på fremtidige planer; blokker i `PUT /api/admin/tactical-catalog` hvis siste aktive map deaktiveres eller ingen aktive map har minst én aktiv konkurransemodus |

---

## 9. Anbefalt MVP-avgrensning

| Funksjon | MVP (Fase 1–4) | Utsettes til Fase 5+ |
|---|---|---|
| Deterministisk motor + forslag for 2–20 lag og alle 7 formater (inkl. `reduced_round_robin` fra 4 lag) | **Ja** | — |
| Konkret spillerdeltakelse per kamp + individuell spilletid (`min`/`avg`/`max`, skille mellom innbytter og headsetrotasjon) | **Ja** | — |
| Dynamiske sluttspillkamper (avhengighetsvalidering, garantert vs. potensiell tid, valgfrie bonuskamper) | **Ja** | — |
| Headset-optimalisering med **delte faste headset** + manuelle overstyringer + avgrenset kjøretid (opptil 64 pers) | **Ja** | — |
| Oppdatert `buildTacticalArenaExportJson()` med støtte for gyldig Session Plan (inkl. duplikate `preferredHeadset`) og sperre ved utdatert plan | **Ja** | — |
| Redigerbar tidslinje (kamprekkefølge, +/- kamp, map, mode, kamplengde, briefing, 3/8-min overganger, pauser, 10-min buffer) | **Ja** | — |
| Persistens i `SessionPlan` (`version`, `sourceFingerprint`, `service_role`-only RLS) + `requireStaffAuth()` | **Ja** | — |
| Integrasjon i `BookingInspectorSheet.tsx` + `SessionPlannerModal.tsx` (11 felter per forslagskort) | **Ja** | — |
| Enkel kundevennlig **Kampplan-PDF** & **Lagoppstilling & headset-PDF** (`pdf-lib`, lys + moderat lilla, ingen resepsjons-/scoreboard-PDF) | **Ja** | — |
| Stabile spiller-ID-er (`playerIds` i `Booking.playerTeams` til aktiv binding av `headsetOverrides` + kampdeltakelse) + `sourceSnapshot`-validering | **Ja** *(godkjent, bakoverkompatibel)* | — |
| Dynamisk, admin-/gamemaster-redigerbar map- (`Blaze`, `De Dust`) og game mode-katalog (`TDM`, `CTF`, `Domination`, `Co-op Survival`) i `/admin` → Innstillinger (`Setting`), med kompatibilitetsmatrise, stabile ID-er + snapshots og revalideringsvarsel | **Ja** | — |
| Utrulling av `requireStaffAuth()` på samtlige eldre `/api/admin/*`-ruter og sikring av offentlige `/api/settings*`-ruter | **Allerede utført før Fase 1** | — |
| E-postutsending av kampplan eller live kamp-timer under arrangementet | — | Fase 5+ |

---

## 10. Faseinndelt implementeringsplan med avkryssingspunkter

### Fase 0: Verifiseringer og avklaringer (før Fase 1 starter)
- [x] **Bekreftet fysisk i XRcade Hall Manager:** Import-JSON støtter duplikate `preferredHeadset`-verdier på spillere som ikke spiller samtidig (flyttet inn i MVP).
- [x] **Bekreftet standardverdier for tider og pauser:** 10 min kamp (hurtigvalg 5/7/8/10/15 + egendefinert), 12/15 min briefing, 3 min overgang uten bytte, 8 min overgang med headsetbytte, 10 min avslutning/buffer.
- [x] **Bekreftet maps & game modes for startkatalog:** `Blaze`, `De Dust`; `Team Deathmatch (TDM)`, `Capture the Flag (CTF)`, `Domination`, `Co-op Survival` (`Co-op Survival` merket `cooperative` og unntatt fra auto-turnering); administreres dynamisk i `/admin` → Innstillinger som del av MVP (Fase 3).
- [x] **Verifisert i Supabase Auth i produksjon og oppgradert invitasjonsflyt (separat sikkerhetsoppgave fullført):** *Allow new users to sign up* = `OFF`, *Allow manual linking* = `OFF`, *Allow anonymous sign-ins* = `OFF`, *Confirm email* = `ON`, *Email provider* = `Enabled`. Invitasjonsflyten er oppgradert til `supabaseAdmin.auth.admin.generateLink` (`invite`/`recovery`) + server-side `/api/auth/confirm` & `/api/auth/set-password` + `requireStaffAuth()` i [lib/admin-auth.ts](file:///Users/ray/antigravity/Krs-VR-Arena-2026-06-11-3bfb1/lib/admin-auth.ts), og gammel `?register=true`-flyt / `/api/admin/employees/check` er fjernet.
- [x] **Avklart og godkjent for Session Planner MVP (`playerIds` + `sourceSnapshot`):** Begge deler tas inn i MVP. Stabile spiller-ID-er (`playerIds?: string[]` i `Booking.playerTeams`) skal **faktisk brukes** til å knytte `headsetOverrides` og kampdeltakelse til riktig spiller (med bakoverkompatibel fallback for eldre bookinger uten `playerIds`), kombinert med `sourceSnapshot`-validering i `SessionPlan`.

- [x] **Siste sikkerhetsoppgave fullført før Fase 1:** Offentlige `PUT /api/settings` og `POST /api/settings/[key]` er sikret (`admin`-only + allowlist i [lib/settings.ts](file:///Users/ray/antigravity/Krs-VR-Arena-2026-06-11-3bfb1/lib/settings.ts)), og `requireStaffAuth()` er rullet ut på samtlige `/api/admin/*`-ruter, Vipps-admin-ruter og CMS-skriveruter (se [sikkerhetssjekkliste-api-og-auth.md](file:///Users/ray/antigravity/Krs-VR-Arena-2026-06-11-3bfb1/docs/sikkerhetssjekkliste-api-og-auth.md)).

### Fase 1: Session Planning Engine & Headsetoptimalisering (`lib/session-planner/`)
- [ ] Opprett `types.ts`, `catalog.ts` (skjema, normalisering, default-seed for `Blaze`/`De Dust` + 4 moduser, skille mellom `competitive`/`cooperative`, kompatibilitetssjekk `isValidMapModePair`), og `fingerprint.ts`.
- [ ] Utvid `PlayerTeamsConfig` i [lib/tactical-arena.ts](file:///Users/ray/antigravity/Krs-VR-Arena-2026-06-11-3bfb1/lib/tactical-arena.ts) bakoverkompatibelt med `playerIds?: string[]`, og oppdater `headsetOverrides`-kobling og kampdeltakelse slik at både `playerId` og legacy indeks-fallback støttes sømløst.
- [ ] Implementer `formats.ts` (alle 7 formater for `2–20` lag / opptil `64` pers, inkl. `reduced_round_robin` fra `4` lag med matematisk rettferdighetssjekk, sluttspillavhengigheter og valgfrie bonuskamper; bruker kun aktive maps, `isDefault`-prioritering og støttede `competitive`-moduser fra katalogen).
- [ ] Implementer `scheduler.ts` (konkret kampoppstilling per kamp basert på `playerId`/spillerplass, innbytterrotasjon mellom hele kamper, individuell `min`/`avg`/`max` spilletid, 3/8 min overganger, matpauser uten dobbeltelling, 3-lags back-to-back pausehåndtering, snapshot-lagring av map/mode og live `ValidationIssue[]` inkl. katalogkompatibilitet og deaktiveringsvarsel).
- [ ] Implementer `recommendations.ts` (sammenlignbare forslag med alle 11 nøkkeltall, støtte for romslig sosial tid).
- [ ] Implementer `headset-optimizer.ts` (4 harde krav, 4 prioriterte mål, konfliktfri deling, manuelle overstyringer, 5 adskilte metrikker, dynamisk sluttspillhåndtering, avgrenset polynomisk kjøretid for 64 pers).
- [ ] Utvid `buildTacticalArenaExportJson()` i [lib/tactical-arena.ts](file:///Users/ray/antigravity/Krs-VR-Arena-2026-06-11-3bfb1/lib/tactical-arena.ts) for å ta valgfri `SessionPlanData` med støtte for delte faste headset og streng sperre mot stille eksport ved utdatert/ugyldig plan.
- [ ] Implementer alle automatiserte regresjonstester (Scenario A–K) med `node --test`.

### Fase 2: Database, tilgangskontroll & API
- [ ] Legg til `SessionPlan` (med `version Int @default(1)`) i `prisma/schema.prisma`.
- [ ] Opprett `prisma/sql/session_plan.sql` med revidert `service_role`-only `GRANT` + `RLS` (uten `anon`/`authenticated`-tilgang i Supabase Data API).
- [ ] Kjør SQL-migrasjon og regenerer Prisma Client.
- [x] `lib/admin-auth.ts` (`requireStaffAuth()` med rollestøtte og eksplisitt blokkering av deaktiverte `Employee`-rader) — *allerede opprettet i separat auth-oppgave og klar til gjenbruk*.
- [x] `TACTICAL_ARENA_CATALOG_SETTING_KEY = "tactical_arena_catalog"` lagt til i [lib/settings.ts](file:///Users/ray/antigravity/Krs-VR-Arena-2026-06-11-3bfb1/lib/settings.ts) og beskyttet via allowlist (`403`) i [app/api/settings/route.ts](file:///Users/ray/antigravity/Krs-VR-Arena-2026-06-11-3bfb1/app/api/settings/route.ts) og [app/api/settings/[key]/route.ts](file:///Users/ray/antigravity/Krs-VR-Arena-2026-06-11-3bfb1/app/api/settings/%5Bkey%5D/route.ts) — *allerede utført i avsluttende sikkerhetsoppgave*.
- [ ] Implementer `GET`/`PUT /api/admin/tactical-catalog` (`admin` + `gamemaster` på både `GET` og `PUT`, med streng validering av ID-er, støttede moduser og minst én aktiv konkurransekombinasjon).
- [ ] Implementer `GET`/`PUT`/`DELETE /api/admin/bookings/[id]/session-plan` (med `isSystemBlockedBooking`, server-side revalidering mot ferske booking-, headset- og katalogdata, og `409 Conflict` ved versjonskonflikt).
- [ ] Utvid `GET /api/admin/bookings` med lettvekts `sessionPlan`-sammendrag.

### Fase 3: Admin UI-integrasjon (Monokrom Apple Dark)
- [ ] Legg til ny underfane **`Tactical Arena`** i [SettingsManager.tsx](file:///Users/ray/antigravity/Krs-VR-Arena-2026-06-11-3bfb1/components/SettingsManager.tsx) (tilgjengelig for både `admin` og `gamemaster`, Monokrom Apple Dark): opprett/rediger/aktiver/deaktiver/sorter maps, velg støttede game modes per map, sett standardmap, og administrer game modes med konkurranse/samarbeid-kategori.
- [ ] Legg til `Session Plan`-rad (status, hurtigknapper for åpning & PDF) i [BookingInspectorSheet.tsx](file:///Users/ray/antigravity/Krs-VR-Arena-2026-06-11-3bfb1/components/BookingInspectorSheet.tsx) + statusmerke i [AdminDashboard.tsx](file:///Users/ray/antigravity/Krs-VR-Arena-2026-06-11-3bfb1/components/AdminDashboard.tsx).
- [ ] Oppdater `Kopier JSON`-flyten slik at utdatert eller ugyldig Session Plan gir tydelig varsel og valg før eksport.
- [ ] Bygg `components/SessionPlannerModal.tsx` (11-felts forslagskort, redigerbar tidslinje, katalogstyrt map-velger med kun aktive maps ved nye planer og dynamisk filtrert game mode-dropdown per valgt map, revalideringsvarsel dersom et brukt map/mode senere er deaktivert, innbytter- og headsetoversikt med amber `Rullerer`-status og antall manuelle XRcade-tildelinger, synkroniseringsbanner med konfliktvarsel ved omstokking, versjonskonflikt-varsel).
- [ ] Verifiser Monokrom Apple Dark (0 forekomster av lilla i `/admin`), mobilvennlighet og 16px-regel.

### Fase 4: PDF-eksport (`pdf-lib`)
- [ ] Implementer `lib/session-planner/pdf-export.ts` for:
  1. **Kampplan-PDF** (kundevennlig oversikt: kundenavn, dato/tid, kampnr/rekkefølge, lag mot lag, veiledende tidspunkt, lengde, map, mode, større pauser — ingen intern resepsjonsplan/buffere).
  2. **Lagoppstilling & headset-PDF** (lagnavn, spillernavn, fast headset, amber/tydelig markering av rullerende spillere, konkret headsetnummer per kamp for rullerende spillere, manuelle XRcade-tildelinger).
- [ ] Implementer `GET /api/admin/bookings/[id]/session-plan/pdf?type=schedule|roster` bak `requireStaffAuth()`.
- [ ] Verifiser lys bakgrunn, sort logo, moderate lilla detaljer, A4-paginering opp til 64 pers og manuell utskriftstest.

### Fase 5: Videreutvikling (etter MVP)
- [x] Separat sikkerhetsoppgave (P0/P1): `requireStaffAuth()` er nå rullet ut til samtlige eksisterende `/api/admin/*`-ruter, `/api/settings*`, Vipps-admin-ruter og CMS-skriveruter (se [sikkerhetssjekkliste-api-og-auth.md](file:///Users/ray/antigravity/Krs-VR-Arena-2026-06-11-3bfb1/docs/sikkerhetssjekkliste-api-og-auth.md)).
- [ ] Teknisk gjeld (skalering): flytt in-memory rate-limiting i `app/api/auth/request-reset/route.ts` til delt lagring (Redis/Postgres) ved behov for global grense på tvers av serverless-instanser.
- [ ] Eventuell støtte for ulike VR-opplevelser med ~10 min kalibreringssyklusbytte og e-postutsending av kampplan.

---

## 11. Automatiserte tester og regresjonsscenarier (Scenario A–K)

Alle tester legges i `tests/` og kjøres deterministisk med `node --test`. I tillegg til generelle enhetstester for formater, fingerprint-diff og PDF-rendring (`%PDF-`, paginering, norske tegn `ÆØÅæøå`), skal **samtlige 11 praktiske regresjonsscenarier** verifiseres automatisk:

| Scenario | Oppsett | Forventet verifisert utfall |
|---|---|---|
| **Scenario A** | `9` deltakere, `3` lag à `3`, `9` fungerende headset, `90` min, `double_round_robin`, `6` kamper à `8` min | Alle `9` får eksakt `32` min gameplay; alle `9` kan ha fast headset (`preferredHeadset` satt); `0` konflikter; gyldig sluttbuffer |
| **Scenario B** | `14` deltakere, `4` lag (`3/3/4/4`), `9` fungerende headset, `90` min, `reduced_round_robin` (`4` kamper à `10` min) | Alle `14` får `20` min gameplay; konfliktfri deling gir alle `14` fast headsetnummer; JSON-eksport inneholder gyldige duplikate `preferredHeadset`-verdier |
| **Scenario C** | `20` deltakere, `4` lag à `5`, `10` fungerende headset, `180` min, `round_robin` (`6` kamper à `10` min) | Alle `20` får `30` min gameplay; headsetmotoren håndterer nødvendige rotasjoner uten konflikter; `uniqueHeadsetsUsedCount = 10`, `0` reserveheadset |
| **Scenario D** | `30` deltakere, `6` lag à `5`, `10` fungerende headset, `180` min, `group_stage_finals` (`2` puljer à `3` lag: `6` puljekamper à `10` min + valgfri bronsefinale & finale) | Alle `30` har **garantert** `20` min gameplay; dynamiske sluttspilloppgjør genererer ikke fast headset basert på antatte vinnere og markerer manuell/ny tildeling ved behov |
| **Scenario E** | `9` deltakere, `2` lag (`4/5`), `9` fungerende headset, `5` kamper à `10` min | `0` innbyttere (3v4/4v5 tillates uten kunstig innbytterrotasjon); alle `9` får fast headset og `50` min gameplay dersom tidsbudsjettet tillater det |
| **Scenario F** | En spiller bruker `VR5` i kamp 1 og `VR10` i kamp 3 | Begge kampene i tidslinjen og PDF-en viser eksakt headset (`VR5` / `VR10`); spilleren er `rotating`; `preferredHeadset` utelates fullstendig fra JSON; `xrcadeManualAssignmentsCount` teller nødvendige manuelle tildelinger |
| **Scenario G** | To spillere fra lag som aldri møtes har samme faste headset (`VR5`). Gamemaster legger så til en kamp der de møtes | Før tillegg: begge eksporteres med `preferredHeadset: "VR5"`. Etter tillegg: revalidering oppdager headsetkonflikten umiddelbart (`error`) og blokkerer `status = 'ready'` / stille eksport |
| **Scenario H** | Autentisert Supabase-bruker uten aktiv `Employee`-rad (eller deaktivert `Employee`) forsøker `GET`/`PUT`/`DELETE` mot `SessionPlan`-API eller direkte mot DB-API | Avvises (`403`) i alle Session Planner-ruter og avvises (`permission denied`) via Supabase Data API (`anon` & `authenticated` har ingen grants) |
| **Scenario I** | `64` deltakere, opptil `20` lag | Motoren beregner kampplan, individuell spilletid og headsetfordeling innen avgrenset tid (`< 100 ms`) uten å henge; urealistiske tidskrav gir tydelige valideringsfeil fremfor ugyldige planer |
| **Scenario J** | Dynamisk map- og game mode-katalog (inaktivt map, `isDefault`, `Co-op Survival`, begrenset `supportedGameModeIds`) | Kun aktive maps og `competitive`-moduser støttet av valgt map brukes ved automatisk generering; `isDefault`-map foretrekkes; inaktive maps og `Co-op Survival` genereres aldri automatisk; manuell ugyldig kombinasjon fanges i validering |
| **Scenario K** | Historisk øktplan når map omdøpes/deaktiveres + rolle- og API-tilgang på katalogen | Eldre plan bevarer historisk `mapNameSnapshot`/`gameModeNameSnapshot` uendret; fremtidig plan får tydelig varsel ved revalidering hvis brukt map/mode er deaktivert; både `admin` og `gamemaster` får lese og oppdatere `/api/admin/tactical-catalog` (`200`), mens uautentisert/deaktivert avvises (`401`/`403`); offentlig `/api/settings*` eksponerer aldri `tactical_arena_catalog` (`403`) |

---

## 12. Endringslogg

- **`v1.4` (15. desember 2026):** Fullført avsluttende sikkerhetsoppgave før Fase 1 + presisert gamemaster-tilgang:
  - Oppdatert Tactical Arena-katalogen (`GET`/`PUT /api/admin/tactical-catalog` og `SettingsManager.tsx`) til å tillate både `admin` og `gamemaster` (erstatter tidligere admin-eksklusiv begrensning, i tråd med systemeiers presisering).
  - Markert sikkerhetsoppgaven som utført: offentlige `/api/settings*` er sikret med allowlist og `admin`-sperre, `requireStaffAuth()` er rullet ut til samtlige 38 `/api/admin/*`-ruter samt Vipps-admin- og CMS-skriveruter, `pw_setup`-token er bundet til `flow` og engangs-nonce-lås (`tryAcquireNonceLock`), og full oversikt er dokumentert i [sikkerhetssjekkliste-api-og-auth.md](file:///Users/ray/antigravity/Krs-VR-Arena-2026-06-11-3bfb1/docs/sikkerhetssjekkliste-api-og-auth.md).
- **`v1.3.1` (15. desember 2026):** Styrket sikkerheten i invitasjons- og gjenopprettingsflyten etter målrettet sikkerhetskontroll:
  - Erstattet statisk `krsvr_pw_setup=1` med HMAC-SHA256-signert, brukerbundet (`uid`) og engangs (`app_metadata.pw_setup_nonce`) token i [lib/pw-setup-token.ts](file:///Users/ray/antigravity/Krs-VR-Arena-2026-06-11-3bfb1/lib/pw-setup-token.ts) med 15 min utløpstid (`900` sek) og automatisk invalidering etter passordoppsett.
  - Justert `resolveAppOrigin()` til å prioritere `NEXT_PUBLIC_BASE_URL` (satt på Vercel) før `NEXT_PUBLIC_SITE_URL`, og dokumentert P0/P1-liste for eldre admin-ruter samt in-memory rate-limit som teknisk gjeld.
- **`v1.3` (15. desember 2026):** Fullført siste Fase 0-avklaring og separert sikkerhetsoppgave for invitasjonsbasert Auth:
  - Godkjent bruk av både stabile spiller-ID-er (`playerIds` i `Booking.playerTeams` aktivt knyttet til `headsetOverrides` og kampdeltakelse, med bakoverkompatibel fallback) og `sourceSnapshot`-validering i Session Planner MVP; markert punktet `[x]` i Fase 0 og innarbeidet i Kap. 2.4, 7.3, 8 (#1), 9 og Fase 1.
  - Reflektert gjennomført oppgradering til sikker server-side ansattinvitasjon (`supabaseAdmin.auth.admin.generateLink`, `/api/auth/confirm`, `/api/auth/set-password`, `/admin/set-password`, `/api/auth/request-reset`) og etablert `requireStaffAuth()` i [lib/admin-auth.ts](file:///Users/ray/antigravity/Krs-VR-Arena-2026-06-11-3bfb1/lib/admin-auth.ts).
- **`v1.2.1` (15. desember 2026):** Verifisert produksjonsinnstillinger i Supabase Auth og avdekket oppfølgingspunkt på eksisterende invitasjonsflyt:
  - Bekreftet i produksjon at *Allow new users to sign up* = `OFF`, *Allow manual linking* = `OFF`, *Allow anonymous sign-ins* = `OFF`, *Confirm email* = `ON` og *Email provider* = `Enabled`; markert relevant punkt i Fase 0 som utført (`[x]`).
  - Dokumentert i Kap. 2.9, Kap. 8 og Fase 5 at dagens `POST /api/admin/employees` + `AdminAuthWrapper.tsx` bruker klientside `supabase.auth.signUp()` fremfor Auth Admin API, slik at nye ansatte inntil videre må opprettes/inviteres via Supabase Auth Dashboard frem til invitasjonsflyten oppgraderes til `supabaseAdmin.auth.admin`.
- **`v1.2` (15. desember 2026):** Innarbeidet **Justering 12** – dynamisk map- og game mode-katalog flyttet fra Fase 5 til MVP (Fase 1–3):
  - Lagret i eksisterende `Setting("tactical_arena_catalog")` med `403`-sperre på offentlig `/api/settings*` og nytt endepunkt `GET`/`PUT /api/admin/tactical-catalog` (lesetilgang for `admin` + `gamemaster`, redigering kun for `admin`).
  - Ny `Tactical Arena`-seksjon i `/admin` → Innstillinger (`SettingsManager.tsx`, Monokrom Apple Dark) for full map- og game mode-administrasjon uten kodeendringer eller redeploy (startseedet med `Blaze`, `De Dust` og `TDM`/`CTF`/`Domination`/`Co-op Survival`).
  - Stabile ID-er (`mapId`, `gameModeId`) og visnings-snapshots (`mapNameSnapshot`, `gameModeNameSnapshot`) i `SessionPlan.planData` slik at historiske planer ikke ødelegges ved navneendring eller deaktivering, samt tydelig revalideringsvarsel på fremtidige planer og nye regresjonstest-scenarier J–K.

- **`v1.1` (15. desember 2026):** Innarbeidet operativ gjennomgang og justeringene 1–11:
  - Bekreftet fysisk at XRcade Hall Manager støtter duplikate `preferredHeadset`; flyttet støtte for delte faste headset inn i MVP (Fase 1 & 3) og oppdatert forretningsreglene for fast vs. rullerende og `buildTacticalArenaExportJson()`.
  - Tydeliggjort harde krav, 4 prioriteringsnivåer, 5 adskilte headset-metrikker og deterministisk avgrenset kjøretid (opptil 64 pers / 20 lag).
  - Tilpasset autentiserings- og RLS-design til faktisk driftsmodell (ingen kundekontoer; kun server-side `service_role`-tilgang til `SessionPlan`, ingen `using (true)` for `authenticated`, `requireStaffAuth()` på nye ruter, og separat oppfølging av eksisterende `middleware.ts`).
  - Utvidet `reduced_round_robin` til `4–20` lag og sikret full `2–20` lags / `64` deltaker-støtte.
  - Lagt til konkret spillerdeltakelse per kamp (`min`/`avg`/`max` individuell spilletid), innbytterrotasjon mellom hele kamper, og håndtering av dynamiske sluttspilloppgjør + valgfrie bonuskamper.
  - Festet operative standardverdier (`10 min` kamp, `12/15 min` briefing, `3/8 min` overganger, `10 min` buffer), kjente maps (`Blaze`, `De Dust`) og game modes (`TDM`, `CTF`, `Domination`, `Co-op Survival`).
  - Spesifisert 11-felts forslagskort, håndtering av indeksbasert `headsetOverrides`-risiko ved navneomstokking, `SessionPlan.version` (optimistic concurrency) og forenklet, kundevennlig avgrensning av de 2 PDF-rapportene.
  - Lagt til 9 konkrete regresjonstest-scenarier (Scenario A–I).
- **`v1.0` (15. desember 2026):** Første fullstendige arkitekturkartlegging og faseinndelte implementeringsplan.
