// Schreibt projekt/index.html für einen Spot und eine Sprache aus spots.json.
// Aufruf: node werkzeuge/bauen.mjs <spot-id> <locale>
// Ausgabe auf stdout: "<Gesamtdauer> <Start Endkarte> <Format>" für Musik und Export.
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { execFileSync } from "node:child_process";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const projekt = join(root, "projekt");
const { common, spots } = JSON.parse(readFileSync(join(root, "spots.json"), "utf8"));
const [spotId, locale = "de-DE"] = process.argv.slice(2);
const spot = spots.find((s) => s.id === spotId);
if (!spot) throw new Error("Unbekannter Spot: " + spotId);
if (!spot.locales.includes(locale)) throw new Error(`Spot ${spotId} hat keine Sprache ${locale}`);

const pick = (v) => (v && !Array.isArray(v) && typeof v === "object" ? v[locale] : v);
const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const r3 = (n) => Math.round(n * 1000) / 1000;

// Raster je Format. Bildschirm-Inhalte liegen im Aufnahmeraster 640 × 1392.
const F = spot.format === "store"
  ? { w: 886, h: 1920, copyTop: 0, copyH: 440, side: 48, titleMax: 76, phone: { x: 107, y: 440, w: 672, h: 1424, bezel: 16, r: 100, sr: 84 }, kenBurns: false }
  : { w: 1080, h: 1920, copyTop: 150, copyH: 440, side: 70, titleMax: 112, phone: { x: 190, y: 620, w: 700, h: 1522, bezel: 18, r: 104, sr: 88 }, kenBurns: true };
const sw = F.phone.w - 2 * F.phone.bezel;
const sh = F.phone.h - 2 * F.phone.bezel;
const k = sw / 640;

const clipDur = (file) => Number(execFileSync("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", join(projekt, "assets", "clips", file)]).toString());

let t = 0;
const scenes = spot.scenes.map((s, i) => {
  const sc = { ...s, i, start: r3(t), lines: pick(s.lines) || [], tag: pick(s.tag) };
  t += s.dur;
  // Medien einer Szene laufen nacheinander; ohne len füllt das letzte Medium den Rest.
  let mt = sc.start;
  sc.media = (s.media || []).map((m, j, all) => {
    const len = m.len ?? r3(sc.start + s.dur - mt);
    const item = { ...m, start: r3(mt), len: r3(len) };
    if (m.clip && (m.from || 0) + len > clipDur(m.clip) + 0.02) throw new Error(`Aufnahme zu kurz: ${m.clip} in Szene ${i}`);
    if (m.shot && !existsSync(join(projekt, "assets", "shots", locale, m.shot))) throw new Error(`Aufnahme fehlt: ${locale}/${m.shot}`);
    mt += len;
    if (j === all.length - 1 && r3(mt) !== r3(sc.start + s.dur)) throw new Error(`Medienlängen passen nicht zur Szene ${i}`);
    return item;
  });
  return sc;
});
const total = r3(t);

const words = (lines) => lines.map(([text, accent]) =>
  `<span class="line${accent ? " accent" : ""}">${text.split(" ").map((w) => `<span class="w">${esc(w)}</span>`).join("")}${accent ? '<svg class="swoosh" viewBox="0 0 100 20" preserveAspectRatio="none"><path pathLength="1" d="M2 13 C 28 5, 64 5, 98 11"/></svg>' : ""}</span>`).join("");

let track = 1;
const media = scenes.flatMap((s) => s.media.map((m, j) => {
  const id = `m${s.i}_${j}`;
  if (m.clip) return `<video id="${id}" class="clip vid" src="assets/clips/${m.clip}" muted playsinline data-start="${m.start}" data-duration="${m.len}" data-media-start="${m.from || 0}" data-track-index="${track++}"></video>`;
  return `<img id="${id}" class="clip vid" src="assets/shots/${locale}/${m.shot}" alt="" data-start="${m.start}" data-duration="${m.len}" data-track-index="${track++}" />`;
})).join("\n          ");
const taps = scenes.flatMap((s) => (s.taps || []).map((p, j) =>
  `<div class="tap" id="tap${s.i}_${j}" style="left:${r3(p.x * k)}px;top:${r3(p.y * k)}px"><div class="wave"></div><div class="dot"></div></div>`)).join("\n          ");

const layers = scenes.map((s) => {
  const attrs = `id="s${s.i}" data-start="${s.start}" data-duration="${s.dur}" data-track-index="${100 + s.i}"`;
  if (s.kind === "hook") return `<div class="clip hook ${s.theme || "dunkel"}" ${attrs}><h1>${words(s.lines)}</h1></div>`;
  if (s.kind === "app") return `<div class="clip copy" ${attrs}>${s.kicker ? `<div class="kicker">${esc(s.kicker)}</div>` : ""}<h1>${words(s.lines)}</h1></div>`;
  const note = common.note[locale];
  const cta = spot.format === "store" ? "" : `<div class="cta">${esc(common.cta[locale])}</div>`;
  return `<div class="clip end" ${attrs}><img class="icon" src="assets/brand/app-icon.png" alt="" /><div class="name">Lotti Baby</div><div class="tag">${esc(s.tag)}</div>${cta}<div class="note">${note.map((n) => `<span>${esc(n)}</span>`).join("")}</div></div>`;
}).join("\n      ");

const spec = { kenBurns: F.kenBurns, store: spot.format === "store", total, side: F.side, titleMax: F.titleMax,
  scenes: scenes.map((s) => ({ i: s.i, kind: s.kind, start: s.start, dur: s.dur, media: s.media.map((m) => m.start), taps: (s.taps || []).map((p) => r3(s.start + p.t)) })) };

const html = `<!doctype html>
<html lang="${locale.slice(0, 2)}" data-resolution="custom">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=${F.w}, height=${F.h}" />
    <title>Lotti Baby – ${esc(spot.id)} (${locale})</title>
    <script src="assets/vendor/gsap.min.js"></script>
    <style>
      /* Erzeugt von werkzeuge/bauen.mjs – nicht von Hand bearbeiten, sondern spots.json ändern. */
      @font-face { font-family: "Inter"; src: url("assets/fonts/inter-latin-wght-normal.woff2") format("woff2"); font-weight: 100 900;
        unicode-range: U+0000-00FF, U+0131, U+0152-0153, U+02BB-02BC, U+02C6, U+02DA, U+02DC, U+0304, U+0308, U+0329, U+2000-206F, U+20AC, U+2122, U+2191, U+2193, U+2212, U+2215, U+FEFF, U+FFFD; }
      @font-face { font-family: "Inter"; src: url("assets/fonts/inter-latin-ext-wght-normal.woff2") format("woff2"); font-weight: 100 900;
        unicode-range: U+0100-02BA, U+02BD-02C5, U+02C7-02CC, U+02CE-02D7, U+02DD-02FF, U+0304, U+0308, U+0329, U+1D00-1DBF, U+1E00-1E9F, U+1EF2-1EFF, U+2020, U+20A0-20AB, U+20AD-20C0, U+2113, U+2C60-2C7F, U+A720-A7FF; }
      :root { --cream: #fcf7f1; --cream-2: #f7efea; --lavender: #eee5f3; --ink: #33263a; --accent: #75489e; --accent-soft: #a98bd0;
        --muted: #5e4f66; --frame: #2b2430; --frame-edge: #4a4150; --night-ink: #fcf4ee; --rose: #f2b8c6; }
      * { margin: 0; padding: 0; box-sizing: border-box; }
      html, body { width: ${F.w}px; height: ${F.h}px; overflow: hidden; background: var(--cream); }
      #root { position: relative; width: 100%; height: 100%; overflow: hidden; font-family: "Inter", sans-serif;
        -webkit-font-smoothing: antialiased; color: var(--ink); }
      .bg { position: absolute; inset: 0; background: linear-gradient(180deg, var(--cream) 0%, var(--cream-2) 48%, var(--lavender) 100%); }
      .blob { position: absolute; border-radius: 50%; filter: blur(80px); }
      #blob-a { width: 820px; height: 820px; left: -300px; top: -260px; background: rgba(238, 222, 246, 0.95); }
      #blob-b { width: 900px; height: 900px; left: 320px; top: 900px; background: rgba(205, 182, 232, 0.55); }

      #phone { position: absolute; left: ${F.phone.x}px; top: ${F.phone.y}px; width: ${F.phone.w}px; height: ${F.phone.h}px; transform-origin: 50% 0%; opacity: 0; }
      .shadow { position: absolute; left: 30px; right: 30px; top: 60px; bottom: -10px; border-radius: ${F.phone.r}px;
        box-shadow: 0 50px 110px rgba(58, 38, 72, 0.26), 0 14px 34px rgba(58, 38, 72, 0.16); }
      .bezel { position: absolute; inset: 0; border-radius: ${F.phone.r}px; background: var(--frame);
        box-shadow: inset 0 0 0 3px var(--frame-edge), inset 0 0 0 6px #1d1820; }
      .screen { position: absolute; left: ${F.phone.bezel}px; top: ${F.phone.bezel}px; width: ${sw}px; height: ${sh}px;
        border-radius: ${F.phone.sr}px; overflow: hidden; background: #fbf5f0; isolation: isolate; }
      .vid { position: absolute; left: 0; top: 0; width: ${sw}px; height: ${sh}px; object-fit: cover; }
      .island { position: absolute; left: ${r3((sw - 198 * k) / 2)}px; top: ${r3(23 * k)}px; width: ${r3(198 * k)}px; height: ${r3(57 * k)}px; border-radius: 30px; background: #000; }
      .dip { position: absolute; inset: 0; background: #fbf5f0; opacity: 0; }
      .tap { position: absolute; width: 0; height: 0; }
      .tap .dot, .tap .wave { position: absolute; left: -40px; top: -40px; width: 80px; height: 80px; border-radius: 50%; opacity: 0; }
      .tap .dot { background: rgba(255, 255, 255, 0.55); border: 4px solid rgba(117, 72, 158, 0.9); box-shadow: 0 6px 22px rgba(58, 38, 72, 0.28); }
      .tap .wave { border: 4px solid rgba(117, 72, 158, 0.75); }

      h1 { font-weight: 800; letter-spacing: -0.03em; line-height: 1.04; }
      h1 .line { display: block; white-space: nowrap; position: relative; width: max-content; margin: 0 auto; }
      h1 .w { display: inline-block; }
      h1 .w + .w { margin-left: 0.24em; }
      .swoosh { position: absolute; left: 2%; width: 96%; bottom: -0.16em; height: 0.2em; overflow: visible; }
      .swoosh path { fill: none; stroke-width: 3.2; stroke-linecap: round; stroke-dasharray: 1 1; stroke-dashoffset: 1; }

      .copy { position: absolute; left: ${F.side}px; right: ${F.side}px; top: ${F.copyTop}px; height: ${F.copyH}px;
        display: flex; flex-direction: column; align-items: center; justify-content: center; text-align: center; z-index: 5; }
      .copy h1 { color: var(--ink); }
      .copy .accent { color: var(--accent); }
      .copy .swoosh path { stroke: var(--accent-soft); }
      .kicker { font-size: 34px; font-weight: 700; letter-spacing: 0.18em; color: var(--accent); margin-bottom: 18px; opacity: 0.85; }

      .hook { position: absolute; inset: 0; z-index: 10; display: flex; align-items: center; justify-content: center; text-align: center; padding: 0 ${F.side}px; }
      .hook.dunkel { background: radial-gradient(ellipse 80% 50% at 50% 60%, rgba(242, 184, 198, 0.22), transparent 70%), linear-gradient(180deg, #4b2c5e 0%, #3a2149 55%, #2a1736 100%); color: var(--night-ink); }
      .hook.dunkel .accent { color: var(--rose); }
      .hook.dunkel .swoosh path { stroke: rgba(242, 184, 198, 0.75); }
      .hook.hell { background: linear-gradient(180deg, var(--cream) 0%, var(--lavender) 100%); color: var(--ink); }
      .hook.hell .accent { color: var(--accent); }
      .hook.hell .swoosh path { stroke: var(--accent-soft); }

      .end { position: absolute; inset: 0; z-index: 10; display: flex; flex-direction: column; align-items: center; justify-content: center; text-align: center;
        background: radial-gradient(ellipse 70% 40% at 50% 46%, rgba(205, 182, 232, 0.55), transparent 70%), linear-gradient(180deg, var(--cream) 0%, var(--lavender) 100%); }
      .end .icon { width: 230px; height: 230px; border-radius: 52px; box-shadow: 0 24px 60px rgba(58, 38, 72, 0.22); }
      .end .name { margin-top: 44px; font-size: 118px; font-weight: 800; letter-spacing: -0.03em; color: var(--ink); }
      .end .tag { margin-top: 16px; font-size: 46px; font-weight: 600; color: var(--muted); padding: 0 ${F.side}px; }
      .end .cta { margin-top: 64px; padding: 30px 64px; border-radius: 999px; background: var(--accent); color: #fff; font-size: 48px; font-weight: 750;
        box-shadow: 0 18px 40px rgba(117, 72, 158, 0.35); }
      .end .note { position: absolute; bottom: 120px; left: 0; right: 0; display: flex; flex-direction: column; gap: 6px; font-size: 32px; font-weight: 600; color: var(--muted); }
    </style>
  </head>
  <body>
    <div id="root" data-composition-id="main" data-start="0" data-duration="${total}" data-width="${F.w}" data-height="${F.h}">
      <div class="bg"><div class="blob" id="blob-a" data-layout-allow-overflow></div><div class="blob" id="blob-b" data-layout-allow-overflow></div></div>
      <div id="phone" data-layout-allow-overflow>
        <div class="shadow"></div><div class="bezel"></div>
        <div class="screen">
          ${media}
          <div class="dip" id="dip"></div>
          <div class="island"></div>
          ${taps}
        </div>
      </div>
      ${layers}
      <audio id="score" src="assets/audio/spot.wav" data-start="0" data-duration="${total}" data-track-index="99" data-volume="1"></audio>
    </div>
    <script>
      const SPEC = ${JSON.stringify(spec)};
      // Schrift so lange verkleinern, bis die breiteste Zeile in den Satzspiegel passt (deterministisch).
      function fit(h1, maxW, size) {
        h1.style.fontSize = size + "px";
        const widest = () => Math.max(...[...h1.querySelectorAll(".line")].map((l) => l.scrollWidth));
        while (widest() > maxW && size > 30) { size -= 2; h1.style.fontSize = size + "px"; }
      }
      function build() {
        const W = ${F.w};
        for (const s of SPEC.scenes) {
          const h1 = document.querySelector("#s" + s.i + " h1");
          if (!h1) continue;
          const n = h1.querySelectorAll(".line").length;
          fit(h1, W - 2 * SPEC.side, s.kind === "hook" ? (n > 1 ? 168 : 184) : SPEC.titleMax);
        }
        const tl = gsap.timeline({ paused: true });
        // Szenen ohne Kicker, Akzent oder CTA: fehlende Ziele überspringen statt GSAP-Warnungen zu erzeugen.
        const exists = (sel) => typeof sel !== "string" || document.querySelectorAll(sel).length > 0;
        for (const m of ["fromTo", "to", "set"]) {
          const orig = tl[m].bind(tl);
          tl[m] = (sel, ...rest) => (exists(sel) ? orig(sel, ...rest) : tl);
        }
        tl.fromTo("#blob-a", { x: 0, y: 0 }, { x: 140, y: 90, duration: SPEC.total, ease: "sine.inOut" }, 0);
        tl.fromTo("#blob-b", { x: 0, y: 0 }, { x: -170, y: -70, duration: SPEC.total, ease: "sine.inOut" }, 0);

        let prevApp = false;
        for (const s of SPEC.scenes) {
          const id = "#s" + s.i;
          const end = s.start + s.dur;
          if (s.kind === "hook") {
            tl.fromTo(id + " .w", { opacity: 0, y: 46, scale: 0.72 }, { opacity: 1, y: 0, scale: 1, duration: 0.3, ease: "back.out(1.8)", stagger: 0.07 }, s.start + 0.02);
            tl.fromTo(id + " h1", { scale: 1 }, { scale: 1.05, duration: s.dur, ease: "none" }, s.start);
            tl.fromTo(id + " .swoosh path", { strokeDashoffset: 1 }, { strokeDashoffset: 0, duration: 0.3, ease: "power2.out" }, s.start + 0.28);
            prevApp = false;
          } else if (s.kind === "app") {
            if (!prevApp) {
              tl.set("#phone", { opacity: 1 }, s.start);
              if (!SPEC.store) tl.fromTo("#phone", { y: 260, scale: 0.94 }, { y: 0, scale: 1, duration: 0.45, ease: "power3.out" }, s.start);
              else if (s.start === 0) tl.fromTo("#phone", { y: 26 }, { y: 0, duration: 0.8, ease: "power3.out" }, 0);
            }
            // Schneller Schnitt im Gerät: kurzer heller Blitz an jeder Mediengrenze.
            s.media.forEach((mt, j) => {
              if (!prevApp && j === 0) return;
              tl.fromTo("#dip", { opacity: 0 }, { opacity: 0.9, duration: 0.06, ease: "power1.in", immediateRender: false }, mt - 0.06);
              tl.to("#dip", { opacity: 0, duration: 0.14, ease: "power1.out" }, mt);
            });
            if (SPEC.kenBurns) tl.fromTo("#phone", { scale: 1 }, { scale: 1.03, duration: s.dur, ease: "none", immediateRender: false }, s.start + (prevApp ? 0 : 0.45));
            tl.fromTo(id + " .kicker", { opacity: 0, y: 16 }, { opacity: 0.85, y: 0, duration: 0.25, ease: "power3.out" }, s.start);
            tl.fromTo(id + " .w", { opacity: 0, y: 44, filter: "blur(8px)" }, { opacity: 1, y: 0, filter: "blur(0px)", duration: 0.36, ease: "power3.out", stagger: 0.045 }, s.start + 0.03);
            tl.fromTo(id + " .swoosh path", { strokeDashoffset: 1 }, { strokeDashoffset: 0, duration: 0.4, ease: "power2.inOut" }, s.start + 0.3);
            s.taps.forEach((tt, j) => {
              const tp = "#tap" + s.i + "_" + j;
              tl.fromTo(tp + " .dot", { scale: 0.5, opacity: 0 }, { scale: 1, opacity: 1, duration: 0.2, ease: "power2.out" }, tt - 0.22);
              tl.fromTo(tp + " .wave", { scale: 0.8, opacity: 0.9 }, { scale: 2.3, opacity: 0, duration: 0.55, ease: "power2.out", immediateRender: false }, tt);
              tl.to(tp + " .dot", { scale: 1.1, opacity: 0, duration: 0.25, ease: "sine.inOut" }, tt + 0.16);
            });
            prevApp = true;
          } else {
            tl.fromTo(id + " .icon", { opacity: 0, y: 40, scale: 0.8 }, { opacity: 1, y: 0, scale: 1, duration: 0.5, ease: "back.out(1.7)" }, s.start + 0.02);
            tl.fromTo(id + " .name", { opacity: 0, y: 36, filter: "blur(10px)" }, { opacity: 1, y: 0, filter: "blur(0px)", duration: 0.45, ease: "power3.out" }, s.start + 0.12);
            tl.fromTo(id + " .tag", { opacity: 0, y: 20 }, { opacity: 1, y: 0, duration: 0.4, ease: "power3.out" }, s.start + 0.25);
            tl.fromTo(id + " .cta", { opacity: 0, scale: 0.8 }, { opacity: 1, scale: 1, duration: 0.4, ease: "back.out(2)" }, s.start + 0.4);
            tl.to(id + " .cta", { scale: 1.06, duration: 0.25, ease: "sine.inOut", yoyo: true, repeat: 1 }, s.start + 1.2);
            tl.fromTo(id + " .note", { opacity: 0 }, { opacity: 1, duration: 0.35, ease: "sine.out" }, s.start + 0.4);
            prevApp = false;
          }
          if (s.kind !== "app") tl.set("#phone", { opacity: 0 }, s.start);
        }
        window.__timelines["main"] = tl;
      }
      document.fonts.ready.then(build);
    </script>
  </body>
</html>
`;
writeFileSync(join(projekt, "index.html"), html);
const endStart = scenes.find((s) => s.kind === "end")?.start ?? total;
process.stdout.write(`${total} ${endStart} ${spot.format}`);
