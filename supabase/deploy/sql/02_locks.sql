-- Nur lesend: wer wartet, wer blockiert, lange Transaktionen.
-- Hängt eine eigene Deploy-Session (Management-API bricht nach ~100 s ab, die
-- Session läuft weiter!): select pg_terminate_backend(<pid>);
select a.pid,
       a.usename,
       a.application_name,
       a.state,
       a.wait_event_type,
       a.wait_event,
       round(extract(epoch from now() - a.xact_start)::numeric, 1) as tx_s,
       pg_blocking_pids(a.pid) as blocked_by,
       left(regexp_replace(a.query, '\s+', ' ', 'g'), 120) as query
from pg_stat_activity a
where a.pid <> pg_backend_pid()
  and a.backend_type = 'client backend'
  and (a.wait_event_type = 'Lock'
       or cardinality(pg_blocking_pids(a.pid)) > 0
       or a.xact_start < now() - interval '10 seconds')
order by a.xact_start nulls last
limit 50;
