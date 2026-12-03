#!/usr/bin/env node
/*
 * Sammelt alle Supabase-Zugriffe eines App-Quellstands per TypeScript-AST.
 *
 * Aufruf:
 *   node supabase/deploy/tools/extract-supabase-usage.cjs <quellordner> > usage.json
 *
 * Den Quellordner erzeugt man ohne Checkout, z. B.:
 *   git archive <commit> app lib components hooks contexts services store constants types | tar -x -C /tmp/src
 *
 * Ausgabe (JSON):
 *   tables:    { name: { selects:[...], writes:{insert|update|upsert|delete: [spalten]}, filters:[spalten], files:[...] } }
 *   rpcs:      { name: { params:[...], files:[...] } }
 *   functions: { name: { files:[...] } }
 *   buckets:   { name: { ops:[...], files:[...] } }
 *   realtime:  [ { channel, table, schema, event, filter, file } ]
 *   dynamic:   Aufrufe mit nicht-literalen Namen (von Hand prüfen)
 */
const path = require('path');
const fs = require('fs');
const ts = require(require.resolve('typescript', { paths: [process.cwd(), path.resolve(__dirname, '../../..')] }));

const root = process.argv[2];
if (!root) {
  console.error('Quellordner fehlt');
  process.exit(1);
}

const FILTERS = new Set([
  'eq', 'neq', 'gt', 'gte', 'lt', 'lte', 'like', 'ilike', 'is', 'in', 'contains', 'containedBy',
  'overlaps', 'match', 'not', 'or', 'filter', 'order', 'textSearch', 'rangeGt', 'rangeLt',
]);
const WRITES = new Set(['insert', 'update', 'upsert', 'delete']);

const out = { tables: {}, rpcs: {}, functions: {}, buckets: {}, realtime: [], dynamic: [] };

function walkDir(dir, acc) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    if (e.name === 'node_modules' || e.name === '__tests__' || e.name.startsWith('.')) continue;
    const p = path.join(dir, e.name);
    if (e.isDirectory()) walkDir(p, acc);
    else if (/\.(ts|tsx|js|jsx)$/.test(e.name) && !/\.(test|spec)\./.test(e.name) && !e.name.endsWith('.d.ts')) acc.push(p);
  }
  return acc;
}

const lit = (n) => (n && (ts.isStringLiteral(n) || ts.isNoSubstitutionTemplateLiteral(n)) ? n.text : null);
const add = (arr, v) => { if (v != null && !arr.includes(v)) arr.push(v); };

function objKeys(node, sf) {
  if (!node) return ['<leer>'];
  if (ts.isArrayLiteralExpression(node)) return node.elements.flatMap((e) => objKeys(e, sf));
  if (ts.isObjectLiteralExpression(node)) {
    const keys = [];
    for (const p of node.properties) {
      if (ts.isSpreadAssignment(p)) keys.push(`...${p.expression.getText(sf).slice(0, 40)}`);
      else if (p.name) keys.push(ts.isComputedPropertyName(p.name) ? `[${p.name.expression.getText(sf)}]` : p.name.text ?? p.name.getText(sf));
    }
    return keys;
  }
  return [`<dyn:${node.getText(sf).slice(0, 50)}>`];
}

// Kette nach oben: x.from('t').select(...).eq(...) – liefert [{name,args}] ab dem Startaufruf
function chainUp(call) {
  const chain = [];
  let cur = call;
  while (cur.parent && ts.isPropertyAccessExpression(cur.parent) && cur.parent.expression === cur
    && cur.parent.parent && ts.isCallExpression(cur.parent.parent) && cur.parent.parent.expression === cur.parent) {
    const c = cur.parent.parent;
    chain.push({ name: cur.parent.name.text, args: c.arguments });
    cur = c;
  }
  return chain;
}

function handle(sf, file) {
  const rel = path.relative(root, file);
  const visit = (node) => {
    if (ts.isCallExpression(node) && ts.isPropertyAccessExpression(node.expression)) {
      const m = node.expression.name.text;
      const recvText = node.expression.expression.getText(sf);
      const a0 = node.arguments[0];
      const name = lit(a0);
      if (m === 'from' && /storage\s*$/.test(recvText.replace(/\?/g, ''))) {
        if (!name) out.dynamic.push({ kind: 'bucket', file: rel, text: node.getText(sf).slice(0, 120) });
        else {
          const b = (out.buckets[name] ||= { ops: [], files: [] });
          add(b.files, rel);
          for (const c of chainUp(node)) add(b.ops, c.name);
        }
      } else if (m === 'from' && node.arguments.length === 1 && !/Array|Buffer|Object|Date/.test(recvText)) {
        if (!name) out.dynamic.push({ kind: 'table', file: rel, text: node.getText(sf).slice(0, 120) });
        else {
          const schemaCall = /\.schema\(\s*['"]([^'"]+)/.exec(recvText);
          const key = schemaCall ? `${schemaCall[1]}.${name}` : name;
          const t = (out.tables[key] ||= { selects: [], writes: {}, filters: [], files: [] });
          add(t.files, rel);
          for (const c of chainUp(node)) {
            if (c.name === 'select') add(t.selects, lit(c.args[0]) ?? (c.args[0] ? `<dyn:${c.args[0].getText(sf).slice(0, 60)}>` : '*'));
            else if (WRITES.has(c.name)) {
              const w = (t.writes[c.name] ||= []);
              if (c.name !== 'delete') for (const k of objKeys(c.args[0], sf)) add(w, k);
              if (c.name === 'upsert' && c.args[1]) add(w, `opts:${c.args[1].getText(sf).replace(/\s+/g, ' ')}`);
            } else if (FILTERS.has(c.name)) {
              const col = lit(c.args[0]);
              add(t.filters, col ? `${c.name}:${col}` : `${c.name}:<dyn>`);
            }
          }
        }
      } else if (m === 'rpc' && a0) {
        if (!name) out.dynamic.push({ kind: 'rpc', file: rel, text: node.getText(sf).slice(0, 120) });
        else {
          const r = (out.rpcs[name] ||= { params: [], files: [] });
          add(r.files, rel);
          for (const k of node.arguments[1] ? objKeys(node.arguments[1], sf) : ['<keine>']) add(r.params, k);
        }
      } else if (m === 'invoke' && /functions\s*$/.test(recvText.replace(/\?/g, ''))) {
        if (!name) out.dynamic.push({ kind: 'function', file: rel, text: node.getText(sf).slice(0, 120) });
        else add((out.functions[name] ||= { files: [] }).files, rel);
      } else if (m === 'on' && lit(a0) === 'postgres_changes' && node.arguments[1] && ts.isObjectLiteralExpression(node.arguments[1])) {
        const o = {};
        for (const p of node.arguments[1].properties) if (ts.isPropertyAssignment(p)) o[p.name.getText(sf)] = lit(p.initializer) ?? `<dyn:${p.initializer.getText(sf).slice(0, 50)}>`;
        out.realtime.push({ ...o, file: rel });
      }
    }
    // fetch(`${...}/functions/v1/<name>`) und /rest/v1/
    if (ts.isTemplateExpression(node) || ts.isNoSubstitutionTemplateLiteral(node) || ts.isStringLiteral(node)) {
      const txt = node.getText(sf);
      let mm;
      const re = /\/functions\/v1\/([A-Za-z0-9_-]+)/g;
      while ((mm = re.exec(txt))) add((out.functions[mm[1]] ||= { files: [] }).files, `${rel} (fetch)`);
      const re2 = /\/rest\/v1\/(rpc\/)?([A-Za-z0-9_]+)/g;
      while ((mm = re2.exec(txt))) {
        if (mm[1]) add((out.rpcs[mm[2]] ||= { params: [], files: [] }).files, `${rel} (fetch)`);
        else add((out.tables[mm[2]] ||= { selects: [], writes: {}, filters: [], files: [] }).files, `${rel} (fetch)`);
      }
    }
    ts.forEachChild(node, visit);
  };
  visit(sf);
}

for (const f of walkDir(root, [])) {
  const src = fs.readFileSync(f, 'utf8');
  if (!/supabase|\.rpc\(|functions|storage|postgres_changes/.test(src)) continue;
  const sf = ts.createSourceFile(f, src, ts.ScriptTarget.Latest, true, f.endsWith('x') ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
  handle(sf, f);
}

const sortObj = (o) => Object.fromEntries(Object.keys(o).sort().map((k) => [k, o[k]]));
out.tables = sortObj(out.tables);
out.rpcs = sortObj(out.rpcs);
out.functions = sortObj(out.functions);
out.buckets = sortObj(out.buckets);
process.stdout.write(JSON.stringify(out, null, 1));
