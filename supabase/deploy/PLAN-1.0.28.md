# Backend-Deploy-Plan für App 1.0.28 (Build 86)

Stand: 03.12.2026. Projekt `kwniiyayhzgjfqjsjcfu`. **Noch nichts eingespielt.** Jeder Schritt braucht Jans Freigabe.

Ziel: 1.0.28 (Build 86) läuft voll. 1.0.25 (Build 83, App Store, ~54 Nutzer/24 h, keine OTA-Updates) und 1.0.23 (Build 55, 4 Nutzer/24 h) laufen unverändert weiter.

## 1. Kurzfazit

- **1.0.28 braucht keine einzige Backend-Änderung, um zu funktionieren.** Die App greift auf dieselben Tabellen, Spalten, RPCs, Functions und Buckets zu wie 1.0.25. Einzige neue Zugriffe sind zwei Realtime-Abos (`inventory_items`, `shopping_list_items`), und beide Tabellen sind schon in der Publication. Was live fehlt, fehlt auch für 1.0.25, und beide Apps fangen es heute schon ab.
- **Empfohlen vor der Store-Freigabe:** der Consent-RLS-Fix (Schritt 1). Er behebt ~500 Statement-Timeouts am Tag (Schlaf-Verlauf, Personalisierung), und davon profitieren alle Versionen. Ohne den Fix trifft 1.0.28 dieselben 500er.
- **Optional:** neutraler Familien-Endpunkt (Schritt 2, ~1.000× 404 am Tag weniger) und `profiles.display_name` (Schritt 3, ~80× 400 am Tag weniger, betrifft nur 1.0.25/1.0.23).
- **Bewusst NICHT Teil dieses Plans:** der echte Familienabo-Rollout (20260912/20260924/20260929 + Backfill) und der Offline-Schlafvertrag (20261008101424). Begründung in Abschnitt 3.

## 2. Ergebnis: Objekte

Grundlage ist ein AST-Inventar aller Supabase-Zugriffe (`tools/extract-supabase-usage.cjs`) für 1.0.28 = `1aabd50c`, 1.0.25 = `04570cca` und 1.0.23 = `0adbccd7` (letztes iOS-OTA auf Runtime 1.0.23, Build 55 = `a50e958b`). Abgeglichen mit der **Live-DB** (information_schema, pg_proc, pg_policies, storage.buckets, Publication, Function-Liste) und mit edge_logs/postgres_logs der letzten 24 h. Neu ausführen: `supabase/deploy/tools/inventory.sh 1aabd50c 04570cca 0adbccd7`.

| Objekt | fehlt live? | braucht 1.0.28? | Auswirkung auf 1.0.25 (und 1.0.23) | vorbereitet in | getestet |
|---|---|---|---|---|---|
| Consent-Policies `data_consent_health` (44 Tabellen), langsame USING-Klausel | Fix fehlt | nein, aber sonst dieselben Timeouts (500 auf `sleep_entries`, `sleep_personalization`, `get_all_visible_sleep_entries`) | heute ~525 Timeouts/24 h, fast alle 1.0.25 → **wird besser**; Ergebnisse identisch (am 01.12. belegt: 44 Tabellen × 3 Modi, 459 Replay-Abfragen, Realtime) | `migrations/20270903000000_fast_consent_row_check.sql`, Rückweg `rollback/20270903000000_*.rollback.sql` | ja (01.12.); heute zusätzlich Drift-Check: Live-Policies = Rückweg-Datei, 44/44 |
| Indizes `sleep_entries(baby_id,start_time)`, `baby_care_entries(baby_id,entry_type,start_time)` | ja | nein | keine (nur schneller) | `migrations/20270903000001_*` (CONCURRENTLY) | nein, nicht nötig |
| RPC `get_family_subscription_access` | ja (~1.000× 404/24 h, nur Build 83) | nein (404 → „unsupported“, wird abgefangen) | Neutral-Stub liefert `status:none`, das der Client genau wie heute behandelt → **kein Zugang freigeschaltet, keiner gesperrt** | `migrations/20270903100000_family_access_neutral_stub.sql` | ja, heute in Prod-Transaktion mit Abbruch: PASS (Schema-Fingerprint unverändert, 3 Nutzer → exakt `{schemaVersion:1,userId,status:none}`, anon ohne EXECUTE) |
| Function `family-subscription-access` | ja | nein (wird nur nach `family_verification_required` oder bei einer ablaufenden `active`-Antwort gerufen; beides kommt nie) | keine | – (bewusst nicht deployen) | – |
| Function `reconcile-family-subscriptions`, Cron | ja | nein | keine | – (Teil des Familien-Rollouts) | – |
| Familien-Migrationen 20260912185037 / 20260924074150 / 20260929074500 / Backfill 20261127120000 | ja | nein | **nicht additiv**: ersetzt alle `account_links`-Policies, entzieht Rechte auf Einladungs-RPCs, prüft den Aufrufer in `accept_invitation`, `get_linked_users_with_info` usw., prüft den Tarif serverseitig in `consume_lotti_ai_quota` und teilt das Kontingent → kann Einladen/Einlösen und Frag Lotti in alten Versionen ändern (offener Fall G10) | nicht Teil dieses Plans | – |
| Offline-Schlafvertrag 20261008101424 (`sleep_sync_*`, 6 RPCs) | ja | **nein**: `EXPO_PUBLIC_SLEEP_OFFLINE_ENABLED` ist in eas.json bei `1aabd50c` nicht gesetzt → `SLEEP_OFFLINE_ENABLED=false`, jeder Aufruf ist dahinter gesperrt | keine (1.0.25 ebenso gesperrt; 1.0.23 kennt die RPCs nicht) | nicht nötig | Code geprüft |
| Spalte `profiles.display_name` | ja (~79× 42703/24 h) | nein (1.0.28 fragt sie seit `2455d065` nicht mehr ab) | 1.0.25/1.0.23 bekommen heute 400 und fragen danach ohne die Spalte erneut. Mit Spalte (immer NULL) ist der Anzeigename identisch, der Fehler entfällt | `migrations/20270903100001_profiles_display_name_compat.sql` | ja, heute in Prod-Transaktion mit Abbruch: PASS (Fingerprint unverändert, 5 Partnerpaare gleicher Name wie Fallback, `select *` = alt + `display_name`) |
| RPC `create_sleep_personalization_table` | ja | nein (toter Code, nirgends importiert) | keine | – | Code geprüft |
| RPC `get_daily_entries_for_date_range` | ja | nein (Fallback, 0 Aufrufe in 24 h) | keine | – | Logs |
| Realtime `user_settings`, `baby_daily` nicht in der Publication | ja | nein (es kommen nur keine Live-Events; Daten werden normal geladen) | unverändert wie heute | – (bewusst nicht ändern) | – |
| Alle anderen 92 Tabellen inkl. Spalten in select/insert/update/upsert/Filtern, 64 RPCs inkl. Parameternamen, 8 aufgerufene Functions, 4 Buckets, 17 Realtime-Tabellen | vorhanden | – | – | – | Inventar-Abgleich |
| `voice-log-parse` typed-Modus (neu genutzt von 1.0.28) | vorhanden (live-Quelltext enthält `source === 'typed'`) | ja | keine | – | Live-Quelltext geprüft |

Weitere 4xx-Posten in den Logs (401 abgelaufene Tokens, 406 bei `.single()` ohne Zeile, 409 doppelter Push-Token) sind harmlos und für alle Versionen gleich.

## 3. Bewertung der bekannten Lücken

### Familienabo

- **Wer ruft die RPC auf?** 1.0.25 und 1.0.28: Polling im Vordergrund (15 s), beim Start, auf Abo- und Paywall-Screen und vor jedem Kauf. Der Code (`lib/familySubscriptionAccess.ts` und alle Verbraucher) ist in beiden Versionen **byte-identisch**. 1.0.23 (`0adbccd7`) ruft sie nicht auf.
- **Was passiert bei einer echten Antwort?**
  - `{"schemaVersion":1,"userId":<eigene id>,"status":"none"}` → Status `none`. Wird überall genau wie heute `unsupported` (404) behandelt: Kauf erlaubt, kein Familien-Tarif, gleiche Paywall-Logik. **Neutral.**
  - `status:"active"` mit Tarif → der Partner bekommt den Tarif ohne eigenes Abo, **auch in 1.0.25**. Das ist eine Freischaltung und darf heute nicht passieren.
  - Fehler (außer 404), Timeout oder eine unpassende Antwort → `unavailable`: Kauf wird blockiert, „Status unbekannt“. Nach einer ersten echten Antwort gilt auch ein späterer 404 als Ausfall (bis zum App-Neustart).
- **Folgerung:** Ein Version-Guard würde nichts bringen. Weil der Client-Code identisch ist, kann das Backend 1.0.25 und 1.0.28 nur über den User-Agent unterscheiden (`LottiBaby/1.0.83` bzw. `/1.0.86`, lesbar über `current_setting('request.headers')`), und das Verhalten wäre ohnehin dasselbe. Der sichere Weg ist deshalb: **Endpunkt live, Antwort immer `none`** (Schritt 2). Den echten Familienzugang schaltet später der eigentliche Rollout frei, und zwar für alle Versionen zugleich, als bewusste Produktentscheidung (siehe `docs/familienabo-rollout-plan-20261127.md`).
  Soll er damals doch nur für ≥ 1.0.28 gelten, bekommt die echte Funktion einen User-Agent-Guard (`build >= 86`, sonst `none`).
- **Wichtig für den späteren Rollout:** In `20260912185037` steht `CREATE FUNCTION public.get_family_subscription_access()`. Nach Schritt 2 muss das `CREATE OR REPLACE` sein.

### Offline-Schlafvertrag 20261008101424

Wird von 1.0.28 nicht gebraucht. Das Flag ist im Build aus, alle `sleep_sync_*`-Aufrufe (Mutate, Keep, Stop, Snapshot, Capability, Receipts im Datenexport) hängen an `SLEEP_OFFLINE_ENABLED`. Erst einspielen, wenn eine App-Version das Flag setzt.

## 4. Reihenfolge und Zeitpunkt

Keine dieser Änderungen muss nach der Store-Freigabe passieren. **Empfehlung: alles vor der Freigabe von 1.0.28**, dann ist die Fehlerbasis beim Release sauber, und ein Problem lässt sich eindeutig dem Backend oder dem neuen Build zuordnen.

Zeit: **ab 22:30 Uhr** (dann ~2.000 Anfragen/h statt ~3.500 tagsüber; am ruhigsten ist es 03–05 Uhr). Cron-Jobs laufen jede Minute (`check-baby-reminder-notifications`, `check-planner-notifications`). Kurze Sperren stören sie nicht, lange schon.

| # | Schritt | Befehl (aus Repo-Root) | Sperren | Pflicht? |
|---|---|---|---|---|
| 0 | Preflight (nur lesend, alles muss `ok: true` sein) | `supabase/deploy/run-step.sh preflight` | keine | ja |
| 1 | Consent-Fix | `run-step.sh consent-apply`, dann `consent-postcheck` | 44 Tabellen kurz exklusiv, lock_timeout 3 s, eine Transaktion | **empfohlen** |
| – | 30 min beobachten (Abschnitt 6) | | | |
| 2 | Familien-Stub | `run-step.sh family-stub-test`, dann `family-stub-apply`, dann `family-stub-postcheck` | keine Tabellensperren | optional |
| 3 | display_name | `run-step.sh display-name-test`, dann `display-name-apply`, dann `display-name-postcheck` | `profiles` kurz exklusiv (Katalog), lock_timeout 2 s | optional |
| 4 | Indizes | `run-step.sh consent-index` | CONCURRENTLY, keine Schreibsperre | optional, nur wenn nach Schritt 1 noch langsam |

Nach **jedem** schreibenden Schritt: `run-step.sh locks` (muss leer sein) und `run-step.sh status`.

Regeln:
- **Kein `supabase db push`.** `run-step.sh` spielt nur die eine Datei per `supabase db query --linked -f` ein, in einer Transaktion, und trägt sie selbst in `supabase_migrations.schema_migrations` ein.
- Bei `lock timeout`: einfach erneut ausführen. Es wird nichts halb angewendet.
- Bricht der CLI-Aufruf nach ~100 s ab, läuft die Session weiter. Dann `run-step.sh locks` ausführen und die eigene Session mit `select pg_terminate_backend(<pid>)` beenden.
- `consent-dryrun` gibt es zusätzlich, er ist aber nicht nötig: `consent-apply` ist genauso atomar. Falls er doch läuft, nur nachts, weil er dieselben 44 Sperren nimmt.

## 5. Rückweg pro Schritt

| Schritt | Rückweg | Wirkung |
|---|---|---|
| 1 Consent | `run-step.sh consent-rollback` (Policies exakt auf den Live-Stand vom 01.12., Hilfsfunktionen weg, Registereintrag weg) | Timeouts kommen zurück, sonst wie vorher |
| 2 Familien-Stub | **Nicht zurückdrehen.** Bei einem echten Fehler stattdessen den Funktionskörper reparieren. `family-stub-rollback` (DROP) nur, wenn die Funktion selbst Schaden anrichtet | Nach einem DROP gilt der 404 bei laufenden Apps als Ausfall (`unavailable`, Kauf gesperrt), bis zum Neustart. Deshalb bleibt die Funktion stehen |
| 3 display_name | `run-step.sh display-name-rollback` (DROP COLUMN) | 1.0.25 fällt wieder auf 400 + Fallback zurück, wie heute |
| 4 Indizes | `DROP INDEX CONCURRENTLY IF EXISTS public.sleep_entries_baby_start_idx; DROP INDEX CONCURRENTLY IF EXISTS public.baby_care_entries_baby_type_start_idx;` (einzeln, ohne Transaktion) | keine |

Zusätzlich vorher den PITR-Zeitpunkt notieren (Dashboard → Database → Backups).

## 6. Beobachtung nach jedem Schritt und nach dem Store-Release

Basis (24 h bis 03.12., 11:40 Uhr):

| Kennzahl | Basis | Erwartung nach Schritt |
|---|---|---|
| edge_logs 5xx, Build 83 (1.0.25) | 168 (v. a. `get_all_visible_sleep_entries` 103, `sleep_entries` 36, `sleep_personalization` 29) | nach 1: nahe 0 |
| edge_logs 4xx, Build 83 | 1.146 (davon 938 Familien-404, 79 `profiles` 400) | nach 2: −~940; nach 3: −~80 |
| edge_logs 4xx/5xx, Build 55 (1.0.23) | 5 / 2 | nicht höher |
| postgres_logs `statement timeout` | 525 | nach 1: nahe 0 |
| `consent-postcheck`: `sleep_entries` des größten Babys als Mitglied | 1.977 Zeilen in 1.667 ms | nach 1: < 500 ms |
| postgres_logs `does not exist` | 79 | nach 3: 0 |
| postgres_logs `lock timeout` / `deadlock` | 0 / 0 | 0 |
| function_edge_logs ≥ 400 | 0 (240× 200) | 0 |

Abfragen (Supabase-Logs bzw. MCP `query_logs`, Zeitfenster jeweils 30 min vor/nach dem Schritt):

```sql
-- Fehler pro Build und Pfad
select extract(log_attributes['request.headers.user_agent'], 'LottiBaby/([0-9.]+)') build,
       log_attributes['request.path'] path, log_attributes['response.status_code'] st, count() n
from logs where source = 'edge_logs' and toInt32OrZero(log_attributes['response.status_code']) >= 400
group by build, path, st order by n desc limit 50;

-- Timeouts / fehlende Objekte / Sperren
select countIf(event_message ilike '%statement timeout%') timeouts,
       countIf(event_message ilike '%lock timeout%') lock_timeouts,
       countIf(event_message ilike '%does not exist%') not_exist,
       countIf(event_message ilike '%permission denied%') denied
from logs where source = 'postgres_logs';

-- Familien-RPC: muss nach Schritt 2 auf 200 wechseln
select log_attributes['response.status_code'] st, count() n from logs
where source = 'edge_logs' and log_attributes['request.path'] = '/rest/v1/rpc/get_family_subscription_access' group by st;
```

Sentry (Projekt `lotti-baby`): Releases `com.LottiBaby.app@1.0.25+1.0.83` und `com.LottiBaby.app@1.0.28+86`. Auf neue Issues achten, vor allem auf Paywall/Abo (`familySubscription`, `RevenueCatPurchaseBlockedError`), Schlaf-Verlauf und Partner-Verknüpfung. Abbruchkriterium: neue 5xx/`permission denied`/`does not exist`, die vorher nicht da waren, oder ein neues Sentry-Issue im Abo-Pfad → Rückweg des letzten Schritts.

Nach dem Store-Release von 1.0.28 sieben Tage täglich dieselben Abfragen laufen lassen, getrennt nach `1.0.83` und `1.0.86`.

## 7. Was Jan freigeben muss

1. **Schritt 1 (Consent-Fix):** Einspielen an einem Abend ab 22:30, vor der Store-Freigabe. *Empfohlen.*
2. **Schritt 2 (Familien-Stub):** ja/nein. Er ist neutral. Danach gilt: Ein späteres Entfernen ist schlechter als Stehenlassen, und der echte Familien-Rollout muss `CREATE OR REPLACE` verwenden.
3. **Schritt 3 (display_name):** ja/nein. Rein kosmetisch für die Logs von 1.0.25/1.0.23.
4. Bestätigen, dass **Familien-Rollout und Offline-Schlafvertrag** ausdrücklich **nicht** mit 1.0.28 live gehen.

## Dateien

- `run-step.sh`: alle Schritte, Tests, Postchecks und Rückwege
- `sql/00_preflight.sql`, `sql/01_status.sql`, `sql/02_locks.sql`: nur lesend
- `sql/_fingerprint.sql`: Schema-Fingerprint (Policies, Funktionen, Spalten, Rechte, Trigger, RLS) als Additivitätsbeweis in der Testtransaktion
- `sql/family_stub.test.sql`, `sql/display_name.test.sql` (+ `.pre.sql`): Tests in einer Transaktion, die immer mit `RAISE` endet und damit verworfen wird
- `sql/*.postcheck.sql`: nach dem Einspielen
- `tools/extract-supabase-usage.cjs`, `tools/compare-with-live.cjs`, `tools/inventory.sh`: Inventar eines App-Stands gegen Live
