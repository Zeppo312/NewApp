#!/usr/bin/env node
// Vergleicht die Ausgabe von extract-supabase-usage.cjs mit Live-Schnappschüssen
// (erzeugt von inventory.sh). Aufruf: node compare-with-live.cjs <live-ordner> <usage.json>
const fs=require('fs');const S=process.argv[2];const U=require(process.argv[3]);
const rows=f=>JSON.parse(fs.readFileSync(S+'/'+f,'utf8')).rows;
const cols={};for(const r of rows('live_cols.json'))cols[r.t]=new Set(r.cols);
const procs={};for(const r of rows('live_procs.json')){(procs[r.s+'.'+r.f]||=[]).push(r)}
const buckets=rows('live_buckets.json').map(r=>r.id);
const pub=new Set(rows('live_pub.json').map(r=>r.schemaname+'.'+r.tablename));
let fns; try{const j=JSON.parse(fs.readFileSync(S+'/live_fns.json','utf8'));fns=(Array.isArray(j)?j:j.functions).map(f=>f.slug)}catch{fns=[]}
const issues=[];
function selCols(s){ // top-level column names
  let depth=0,cur='',parts=[];for(const ch of s){if(ch==='(')depth++;if(ch===')')depth--;if(ch===','&&depth===0){parts.push(cur);cur=''}else cur+=ch}parts.push(cur);
  const res=[];for(let p of parts){p=p.trim();if(!p||p==='*'||p.includes('('))continue; // embed
    if(p.includes(':'))p=p.split(':').pop().trim(); p=p.split('::')[0].replace(/->.*/,'').trim(); if(p.startsWith('<dyn'))continue; res.push(p)}
  return res;}
function embeds(s){const r=[];const re=/([A-Za-z_]+:)?([A-Za-z_]+)(![A-Za-z_]+)?\s*\(/g;let m;while((m=re.exec(s)))r.push(m[2]);return r}
for(const [t,u] of Object.entries(U.tables)){
  const key=t.includes('.')?t:'public.'+t; const c=cols[key];
  if(!c){issues.push(['TABLE_MISSING',t,u.files.slice(0,3).join(' ')]);continue}
  for(const s of u.selects){for(const col of selCols(s))if(!c.has(col))issues.push(['COL_MISSING_SELECT',t,col,s]);for(const e of embeds(s))if(!cols['public.'+e]&&!c.has(e))issues.push(['EMBED_UNKNOWN',t,e,s])}
  for(const [op,ks] of Object.entries(u.writes))for(const k of ks){if(k.startsWith('<')||k.startsWith('...')||k.startsWith('[')||k.startsWith('opts:'))continue;if(!c.has(k))issues.push(['COL_MISSING_'+op.toUpperCase(),t,k])}
  for(const f of u.filters){const col=f.split(':')[1];if(!col||col.startsWith('<')||col.includes('.'))continue;const cc=col.split('->')[0];if(!c.has(cc))issues.push(['COL_MISSING_FILTER',t,f])}
}
for(const [r,u] of Object.entries(U.rpcs)){
  const ps=procs['public.'+r];if(!ps){issues.push(['RPC_MISSING',r,u.params.join(','),u.files.slice(0,2).join(' ')]);continue}
  const given=u.params.filter(p=>!p.startsWith('<')&&!p.startsWith('...'));
  const ok=ps.some(p=>{const names=p.args?p.args.split(',').map(a=>a.trim().split(/\s+/)[0]):[];return given.every(g=>names.includes(g))});
  if(!ok)issues.push(['RPC_PARAM_MISMATCH',r,'app:'+given.join(','),'live:'+ps.map(p=>p.args).join(' | ')]);
  if(!ps.some(p=>p.auth_exec))issues.push(['RPC_NO_AUTH_EXEC',r]);
}
for(const f of Object.keys(U.functions))if(!fns.includes(f))issues.push(['FUNCTION_MISSING',f,U.functions[f].files.join(' ')]);
for(const b of Object.keys(U.buckets))if(!buckets.includes(b))issues.push(['BUCKET_MISSING',b]);
for(const r of U.realtime){const k=(r.schema||'public')+'.'+r.table;if(r.table&&!r.table.startsWith('<')&&!pub.has(k))issues.push(['REALTIME_NOT_PUBLISHED',k,r.file])}
console.log('live buckets:',buckets.join(','));console.log('live edge functions:',fns.length);if(!fns.length)console.log('WARNUNG: Function-Liste leer – FUNCTION_MISSING ignorieren');
for(const i of issues)console.log(i.join(' | '));
