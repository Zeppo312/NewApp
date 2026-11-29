# Familienabo: Plan für den Produktions-Rollout

Stand: 27.11.2026. Grundlage: Live-Prüfung der Produktionsdatenbank (`kwniiyayhzgjfqjsjcfu`), Quellcode im Repo und die QA-Berichte vom September. Es wurde noch nichts ausgerollt.

**Ziel:** Eine Person schließt das Abo ab, egal ob über Apple oder Google. Der verknüpfte Partner erhält denselben Tarif ohne eigenes Abo.

## 1. Ausgangslage

| Baustein | Produktion heute |
| --- | --- |
| App-Code (Abfrage des Familienzugangs, alle 15 s im Vordergrund) | ausgeliefert |
| RPC `get_family_subscription_access` | fehlt; gestern 1.154 Antworten mit 404, die App wertet das als „kein Familienabo“ |
| Migrationen `20260912185037`, `20260924074150`, `20260929074500` | nicht eingespielt |
| Edge Functions `family-subscription-access`, `reconcile-family-subscriptions` | nicht deployt |
| `revenuecat-webhook` | deployt am 02.10. aus einem Zwischenstand; Familienlogik nicht bestätigt |
| Minütlicher Abgleich per Cronjob | fehlt |
| QA-Testbereich | am 27.11. gelöscht |

Daten in Produktion: 156 Einladungen, davon 55 angenommene Partnerverknüpfungen. **8 Nutzer stecken in mehr als einer angenommenen Verknüpfung.** In `lotti_subscription_entitlements` stehen 216 Zeilen: 84 Standard, 9 Lite, 123 ohne Tarif.

## 2. Was vor dem Rollout entschieden oder repariert werden muss

**A. Bestehende Paare: Entscheidung vom 27.11.2026 = automatisch übernehmen.**
Die Migration vom 12.09. übernimmt bewusst keine bestehenden Verknüpfungen, weil alte Verknüpfungen über unsichere Alt-Funktionen entstehen konnten. Die Übernahme erledigt deshalb eine eigene Migration: [`20261127120000_family_backfill_existing_partners.sql`](../supabase/migrations/20261127120000_family_backfill_existing_partners.sql). Sie übernimmt nur Paare, die
- genau ein Paar bilden,
- sich zusätzlich ein Baby über `baby_members` teilen (das ist der Echtheitsnachweis) und
- nicht zur Löschung gesperrt sind.

Trockenlauf gegen Produktion am 27.11., nur lesend: **51 Paare werden übernommen (102 Familienplätze), 0 übersprungen.**

**B. Die „8 Mehrfachfälle“ sind 4 Paare mit doppelter Verknüpfung zum selben Partner.**
Die Übernahme behält jeweils die jüngste Verknüpfung und setzt die ältere auf `rejected`. Ohne das könnte jemand in der App das Duplikat trennen, und der Partner behielte trotzdem den Familienzugang. Die Babyfreigaben hängen an `baby_members` und bleiben unberührt.

**C. Die Rechte auf `account_links` werden stark verschärft.**
Die Migration löscht alle 6 bestehenden Zugriffsregeln und ersetzt sie. Danach gilt:
- Einfügen ist nur noch für `creator_id`, `invitation_code` und `relationship_type` erlaubt.
- Ändern ist nur noch für `status → rejected` erlaubt.
- Ein neuer Trigger prüft jeden Schreibvorgang.

Abgleich mit der aktuellen App:
- Einladung erstellen (`lib/supabase.ts:1838`) setzt nur diese drei Spalten und ist damit kompatibel.
- Einlösen läuft über `redeemInvitationCodeFixed` → RPC `redeem_invitation_code_and_sync_due_date`. Die RPC bleibt freigegeben.
- Trennen setzt `status: 'rejected'` (`lib/supabase.ts:1919`) und ist kompatibel.
- `get_linked_users_with_info` und `get_user_invitations_with_info` prüfen danach, ob der Aufrufer sein eigenes Konto abfragt. Die App übergibt die eigene ID; das ist vor dem Rollout zu bestätigen.
- Alte Pfade (`lib/redeemInvitationCode.ts` mit direktem Update und `direct_update_invitation`, `lib/redeemInvitationCodeDirect.ts` mit `debug_find_invitation_code`) funktionieren danach nicht mehr. Die aktuelle App nutzt sie nicht. **Ältere App-Versionen bei Nutzern könnten betroffen sein** (offener Fall G10).

**D. Die Migration ist von September; die Produktion hat sich seitdem verändert.**
`consume_lotti_ai_quota` wird komplett ersetzt, die Prüfregel von `lotti_ai_usage_buckets` neu gesetzt, `caretaker_private.has_premium` und `subscription_private.quota_owner` ebenfalls. Vor dem Einspielen muss die heutige Produktionsdefinition dieser Funktionen mit der Migration verglichen werden. Spätere Änderungen, etwa für das Sprach-Logging oder für Frag Lotti, dürfen nicht überschrieben werden.

**Ergebnis des Abgleichs vom 27.11.2026:** Es wird keine neuere Produktionsänderung überschrieben.

| Objekt | Produktion heute | Migration ändert | Bewertung |
| --- | --- | --- | --- |
| `consume_lotti_ai_quota` | September-Vorgänger, bis auf die neue Prüfung identisch | prüft den Tarif serverseitig (`fragLotti`, nur Premium) und rechnet bei Familien das Kontingent auf den zahlenden Partner | passt; **Folge: Ein Paar teilt sich 20 Fragen am Tag bzw. 300 im Monat** |
| `caretaker_private.has_premium` | Vorgänger ohne Familie | ergänzt Familie und Löschsperre | passt |
| `accept_invitation` | alte Version ohne Prüfung des Aufrufers | prüft den Aufrufer | passt; der App-Pfad `redeem_invitation_code_and_sync_due_date` → `accept_invitation_and_sync_due_date` → `accept_invitation` übergibt die eigene ID |
| `get_linked_users_with_info`, `get_user_invitations_with_info` | Parameter `p_user_id` | Prüfung des Aufrufers am Anfang | passt |
| `lotti_ai_usage_buckets` | nur `ask_lotti` erlaubt, 26 Zeilen, alle `ask_lotti` | erlaubt zusätzlich `advisor` | passt |
| `lotti_subscription_entitlements` | `authenticated` hat schon heute keine Rechte; einzige Regel `account_deletion_deny` | `REVOKE` ohne Wirkung, neue `paid_*`-Spalten | passt |
| Regeln auf `account_links` | 6 Regeln | ersetzt nur die permissiven; die Löschsperre bleibt | passt |

**Live-Fehler, den die Migration nebenbei behebt:** Die seit 03.10. deployte `advisor-generate` (Lottis Fürsorge) ruft `consume_advisor_ai_quota` auf. Diese Funktion kommt erst mit dieser Migration. Wer KI eingeschaltet und eingewilligt hat, bekommt deshalb seit dem 03.10. einen Fehler 503 statt einer Fürsorge-Nachricht. Wer keine KI nutzt, bekommt weiter Regel-Texte. In den letzten 12 Wochen gab es nur 8 Fürsorge-Nachrichten.
Vorgezogene Behebung: [`20261127111201_advisor_quota_standalone.sql`](../supabase/migrations/20261127111201_advisor_quota_standalone.sql) legt die Funktion ohne Familienlogik an. Dafür verwendet `20260912185037` jetzt `CREATE OR REPLACE` für `consume_advisor_ai_quota`. Ist die Einzelmigration schon eingespielt, ersetzt der Familien-Rollout sie einfach.

**E. Offene QA-Fälle (aus `docs/android-play/release-entscheidung-20260928.md`).**
Für jeden Fall entweder echt testen oder das Risiko ausdrücklich annehmen, mit Datum:

| Fall | Kurz | Risiko |
| --- | --- | --- |
| G01–G03 | Apple-Familienfreigabe im Zusammenspiel | Bestandsfamilien falsch eingestuft |
| G04 | weitere Tarif-/Laufzeit-Kombinationen | einzelne Kombination ungeprüft |
| G05 | beide Partner haben ein eigenes Abo | falscher Tarif angezeigt |
| G06 | Erstattung und Kulanzfrist bei Apple | Entzug kommt verzögert |
| G07 | Kontowechsel bzw. Trennen auf dem iPhone | Reaktion auf dem iPhone ungeprüft |
| G08 | Offline länger als 5 Minuten | Partner verliert offline den Zugang |
| G09 | Abo-Verlängerung | **ca. 40 s Paywall beim Partner gemessen** |
| G10 | ältere App-Versionen | Einladen und Einlösen könnten brechen |

## 3. Ablauf

**Phase 0: Vorbereitung (ohne Wirkung auf Nutzer)**
1. Entscheidung E treffen (A ist entschieden).
2. Prüfung D: Produktionsdefinitionen der betroffenen Funktionen sichern und mit der Migration vergleichen. Die Migration bei Bedarf auf den heutigen Stand anpassen.
3. Rückweg-Skript schreiben und sichern: die alten Zugriffsregeln für `account_links`, die alten Funktionsdefinitionen, das Entfernen von Trigger, Tabelle und neuen Funktionen.
4. Secrets in Produktion prüfen: `REVENUECAT_SECRET_API_KEY`, `REVENUECAT_PROJECT_ID`, die drei `REVENUECAT_*_ENTITLEMENT_ID`, `REVENUECAT_WEBHOOK_AUTHORIZATION`, `REVENUECAT_WEBHOOK_SIGNING_SECRET`. **`FAMILY_QA_MODE` darf in Produktion nicht gesetzt sein.**
5. Optional, für einen echten Test vorher: einen neuen Testbereich anlegen (ca. 10 $ im Monat, danach wieder löschen) und die offenen Fälle dort durchspielen.

**Phase 1: Datenbank (ruhige Uhrzeit, z. B. abends)**
1. Backup bzw. Point-in-Time-Zeitpunkt notieren.
2. Die drei Migrationen in Reihenfolge einspielen (12.09. → 24.09. → 29.09.), jede in einer eigenen Transaktion.
3. Übernahme der Bestandspaare: `20261127120000_family_backfill_existing_partners.sql` einspielen. Im Protokoll muss stehen: „51 Paare übernommen, 4 Duplikate beendet, 0 übersprungen“. Die Zahlen können sich bis dahin leicht verschieben, „übersprungen“ sollte aber 0 bleiben.
4. Sofort prüfen:
   - Mit einem Testkonto: Einladung erstellen, einlösen, trennen.
   - Partneransicht, Fälligkeitsdatum und Babys des Partners laden.
   - Frag Lotti mit eigenem Kontingent.
   - Logs: keine neuen 4xx/5xx auf `account_links`, Einladungs-RPCs und `get_linked_users_with_info`.
   - Ab jetzt antwortet `get_family_subscription_access` mit 200 statt 404.

**Phase 2: Edge Functions**
1. `revenuecat-webhook` aus dem aktuellen Repo neu deployen. Erst nach Phase 1, denn er schreibt die neuen `paid_*`-Spalten.
2. `family-subscription-access` und `reconcile-family-subscriptions` deployen.
3. In RevenueCat einen Testkauf (Sandbox) auslösen und prüfen, dass `paid_tier` und `paid_verified_at` beim Käufer gesetzt werden.

**Phase 3: Abgleich-Job**
1. Den Cronjob einrichten, der jede Minute `reconcile-family-subscriptions` aufruft (wie zuvor im QA-Bereich).
2. Prüfen: HTTP 200 im Function-Log, `paid_reconcile_attempted_at` wird fortgeschrieben.

**Phase 4: Echter End-to-End-Test in Produktion**
Mit zwei eigenen Konten, eines auf iPhone, eines auf Android:
1. Neu verknüpfen. Ein Konto schließt ein Abo ab, Sandbox oder eigenes echtes Abo.
2. Der Partner sieht innerhalb von etwa einer Minute Premium bzw. den Tarif, ohne Paywall.
3. Trennen: Der Partner verliert den Zugang.
4. Das Abo laufen lassen bzw. kündigen: Der Partner verliert den Zugang nach Ablauf.

**Phase 5: Beobachtung (erste 7 Tage)**
- Täglich: Fehler im Function-Log, 4xx/5xx auf Einladungen, Supportanfragen zu Partnerzugang oder Paywall.
- Kosten: Der minütliche Cronjob und die zusätzlichen Function-Aufrufe liegen weit unter den Inklusivmengen. Heute sind es ca. 53.000 von 2 Mio. Aufrufen im Monat; etwa 43.000 Cron-Aufrufe kommen dazu.

## 4. Rückweg

| Problem | Maßnahme |
| --- | --- |
| Einladen, Einlösen oder Partneransicht bricht nach Phase 1 | Rückweg-Skript aus Phase 0 einspielen, also alte Regeln und Funktionen. Die App fällt automatisch auf „kein Familienabo“ zurück. |
| Falscher oder zu großzügiger Zugang | Cronjob stoppen, `get_family_subscription_access` so ändern, dass sie immer `status: none` liefert. Die App behandelt das wie heute. |
| Übernahme der Bestandspaare falsch | `DELETE FROM subscription_private.members` für die betroffenen `link_id`. Die 4 beendeten Duplikate stehen mit altem Zustand in `account_links_audit_log` und lassen sich von dort zurücksetzen. |
| Webhook-Fehler | Vorherige Webhook-Version erneut deployen. In RevenueCat bleiben die Events zum Nachsenden erhalten. |

Kein Store-Build nötig: Der App-Code ist bereits ausgeliefert. Damit wirkt aber auch jeder Fehler im Backend sofort bei allen Nutzern. Deshalb gehören Phase 1 und der Test direkt danach zusammen.

## 5. Unabhängig davon

Solange das Familienabo nicht live ist, fragt die App rund 1.100-mal am Tag vergeblich nach. Wenn sich der Rollout verzögert, lohnt sich ein kleiner App-Fix: nach einem 404 erst beim nächsten App-Start erneut fragen.
