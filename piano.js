/* piano.js — Pianificazione orario a blocchi (ITSApp)
   Sostituisce la vista "Pianifica orario": giorni da oggi, slot 14:30–19:30,
   lezioni trascinabili/ridimensionabili a passi di 30 minuti, Monte ore dal foglio dedicato. */
(function () {
  "use strict";

  var STEP = 30, PX = 22;                         // 30 minuti = 30 px
  var DEF_DAL = 14 * 60 + 30, DEF_AL = 19 * 60 + 30, CAP = 23 * 60 + 30;
  var GIORNI = ["dom", "lun", "mar", "mer", "gio", "ven", "sab"];

  // ---------- LOGICA PURA (testabile) ----------
  function clone(a) { return a.map(function (l) { return Object.assign({}, l); }); }

  // Sposta la lezione i a nuovo inizio; le adiacenti vengono spinte. null = non valido.
  function poMove(lez, i, start, win) {
    var L = clone(lez), d = L[i].alleMin - L[i].dalleMin;
    start = Math.max(win.dal, Math.min(start, CAP - d));
    L[i].dalleMin = start; L[i].alleMin = start + d;
    return spingi(L, i, win);
  }
  // Ridimensiona: edge "b" = fine, "t" = inizio
  function poResize(lez, i, edge, v, win) {
    var L = clone(lez);
    if (edge === "b") L[i].alleMin = Math.max(L[i].dalleMin + STEP, Math.min(v, CAP));
    else L[i].dalleMin = Math.min(L[i].alleMin - STEP, Math.max(v, win.dal));
    return spingi(L, i, win);
  }
  function spingi(L, i, win) {
    var j, d, sh;
    for (j = i + 1; j < L.length; j++) {
      if (L[j].dalleMin >= L[j - 1].alleMin) break;
      sh = L[j - 1].alleMin - L[j].dalleMin; L[j].dalleMin += sh; L[j].alleMin += sh;
      if (L[j].alleMin > CAP) return null;
    }
    for (j = i - 1; j >= 0; j--) {
      if (L[j].alleMin <= L[j + 1].dalleMin) break;
      d = L[j].alleMin - L[j].dalleMin;
      L[j].alleMin = L[j + 1].dalleMin; L[j].dalleMin = L[j].alleMin - d;
      if (L[j].dalleMin < win.dal) return null;
    }
    return L;
  }
  function ufNum(m) { var x = String(m || "").match(/UF\s*(\d{1,2})/i); return x ? parseInt(x[1], 10) : 0; }
  // Ore cumulate per UF su TUTTO il piano (parte dalle ore già pianificate prima di oggi)
  function poCum(giorni, prima) {
    var c = {}; Object.keys(prima || {}).forEach(function (k) { c[k] = prima[k]; });
    giorni.forEach(function (g) {
      g.lezioni.forEach(function (l) {
        var n = ufNum(l.modulo); if (!n) { l._c0 = l._c1 = 0; return; }
        l._c0 = (c[n] || 0); c[n] = l._c0 + (l.alleMin - l.dalleMin); l._c1 = c[n];
      });
    });
    return c;
  }
  var hh = function (m) { return ("0" + Math.floor(m / 60)).slice(-2) + ":" + ("0" + (m % 60)).slice(-2); };
  var fmtH = function (m) { return (Math.round(m / 60 * 10) / 10).toString().replace(".", ","); };

  if (typeof module !== "undefined") { module.exports = { poMove: poMove, poResize: poResize, poCum: poCum, ufNum: ufNum }; }
  if (typeof document === "undefined") return;

  // ---------- STATO ----------
  var PO = { ann: "2", giorni: [], prima: {}, totali: {}, previste: {}, docenti: [], ambienti: [], ufs: {}, undo: [],
             weekend: false, wk: "", vista: "sett", mese: "", q: Promise.resolve(), drag: null, stato: "", pendingScroll: true };

  function $id(i) { return document.getElementById(i); }
  function E(s) { return String(s == null ? "" : s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;"); }
  function toast(msg, warn) {
    var t = document.createElement("div");
    t.textContent = msg;
    t.style.cssText = "position:fixed;left:50%;transform:translateX(-50%);bottom:5.5rem;z-index:9999;max-width:90vw;padding:.6rem 1rem;border-radius:10px;font-size:.85rem;color:#fff;box-shadow:0 6px 24px rgba(0,0,0,.4);background:" + (warn ? "#b45309" : "#065f46");
    document.body.appendChild(t); setTimeout(function () { t.remove(); }, warn ? 6000 : 2200);
  }

  // ---------- CSS ----------
  function css() {
    if ($id("po-css")) return;
    var s = document.createElement("style"); s.id = "po-css";
    s.textContent = [
      ".po-bar{display:flex;flex-wrap:wrap;gap:.45rem;align-items:center;margin-bottom:.7rem}",
      ".po-bar .btn{padding:.4rem .75rem;font-size:.8rem}",
      ".po-seg{display:inline-flex;border:1px solid var(--border);border-radius:9px;overflow:hidden}",
      ".po-seg button{background:transparent;border:0;color:var(--muted);padding:.4rem .8rem;font-size:.8rem;cursor:pointer}",
      ".po-seg button.on{background:var(--accent);color:#fff}",
      ".po-stato{font-size:.75rem;color:var(--muted);margin-left:auto}",
      ".po-wrap{display:flex;overflow-x:auto;gap:.3rem;padding-bottom:.4rem;-webkit-overflow-scrolling:touch}",
      ".po-axis{position:sticky;left:0;z-index:5;flex:0 0 40px;background:var(--bg);padding-top:34px}",
      ".po-axis div{height:" + (PX * 2) + "px;font-size:.66rem;color:var(--muted);text-align:right;padding-right:6px;transform:translateY(-7px)}",
      ".po-day{flex:1 1 0;min-width:104px;background:var(--surface);border:1px solid var(--border);border-radius:12px;overflow:hidden}",
      ".po-day.oggi{border-color:var(--gold)}",
      ".po-day.past{opacity:.6}",
      ".po-dh{display:flex;align-items:center;gap:.4rem;height:34px;padding:0 .4rem;border-bottom:1px solid var(--border);font-size:.72rem;font-weight:600}",
      ".po-dh .po-ore{margin-left:auto;font-weight:500;color:var(--muted);font-size:.72rem}",
      ".po-dh button{background:none;border:0;color:var(--muted);cursor:pointer;font-size:.95rem;padding:2px 4px}",
      ".po-body{position:relative;background-image:repeating-linear-gradient(to bottom,transparent 0,transparent " + (PX * 2 - 1) + "px,rgba(255,255,255,.07) " + (PX * 2 - 1) + "px," + "rgba(255,255,255,.07) " + (PX * 2) + "px);touch-action:pan-x pan-y;user-select:none;-webkit-user-select:none}",
      ".po-off{position:absolute;left:0;right:0;background:repeating-linear-gradient(45deg,rgba(255,255,255,.03),rgba(255,255,255,.03) 6px,transparent 6px,transparent 12px);pointer-events:none}",
      ".po-free{position:absolute;left:0;right:0;cursor:copy}",
      ".po-free:hover{background:rgba(59,130,246,.08)}",
      ".po-les{position:absolute;left:3px;right:3px;border-radius:6px;padding:2px 4px;overflow:hidden;color:#fff;font-size:.64rem;line-height:1.2;cursor:grab;border-left:4px solid rgba(255,255,255,.35);box-shadow:0 2px 8px rgba(0,0,0,.35);touch-action:pan-x pan-y}",
      ".po-les.conf{border-left-color:#34d399}",
      ".po-les.mov{opacity:.9;box-shadow:0 8px 24px rgba(0,0,0,.6);z-index:4;cursor:grabbing;touch-action:none}",
      ".po-les b{display:block;font-size:.68rem;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}",
      ".po-les span{display:block;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;opacity:.9}",
      ".po-les .po-cum{opacity:.85;font-variant-numeric:tabular-nums}",
      ".po-les .po-w{position:absolute;right:4px;top:2px;font-size:.8rem}",
      ".po-h{position:absolute;left:0;right:0;height:11px;cursor:ns-resize;touch-action:none;z-index:2}",
      ".po-h.t{top:0}.po-h.b{bottom:0}",
      ".po-h::after{content:'';position:absolute;left:50%;width:22px;margin-left:-11px;height:3px;border-radius:2px;background:rgba(255,255,255,.55);opacity:0}",
      ".po-h.t::after{top:3px}.po-h.b::after{bottom:3px}",
      ".po-les:hover .po-h::after,.po-les.mov .po-h::after{opacity:1}",
      ".po-modal{position:fixed;inset:0;z-index:9000;background:rgba(0,0,0,.72);display:flex;align-items:center;justify-content:center;padding:1rem}",
      ".po-box{background:var(--surface);border:1px solid var(--border);border-radius:16px;width:100%;max-width:440px;max-height:92vh;overflow-y:auto;padding:1.1rem}",
      ".po-box h3{font-size:1rem;margin-bottom:.8rem}",
      ".po-row{display:grid;grid-template-columns:1fr 1fr;gap:.6rem}",
      ".po-box .form-group{margin-bottom:.7rem}",
      ".po-nav{display:flex;align-items:center;gap:.4rem;margin-bottom:.5rem;font-size:.85rem;font-weight:600}",
      ".po-ghost{position:absolute;left:3px;right:3px;border-radius:6px;background:rgba(59,130,246,.35);border:2px dashed var(--accent);pointer-events:none;z-index:6;font-size:.64rem;color:#fff;padding:2px 4px;overflow:hidden}",
      ".po-day.drop{border-color:var(--accent)}",
      ".pm-grid{display:grid;gap:4px;overflow-x:auto}",
      ".pm-dn{text-align:center;font-size:.72rem;font-weight:600;color:var(--muted);padding:.2rem 0}",
      ".pm-c{min-height:92px;background:var(--surface);border:1px solid var(--border);border-radius:10px;padding:3px;cursor:pointer;min-width:0}",
      ".pm-c:hover{border-color:var(--accent)}",
      ".pm-c.alt{opacity:.45}",
      ".pm-c.oggi{border-color:var(--gold)}",
      ".pm-n{display:flex;justify-content:space-between;align-items:baseline;font-size:.72rem;font-weight:700;padding:0 2px 2px}",
      ".pm-n span{font-weight:500;color:var(--muted);font-size:.64rem}",
      ".pm-l{color:#fff;border-radius:5px;padding:1px 4px;margin-bottom:2px;font-size:.62rem;line-height:1.25;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;cursor:pointer}"
    ].join("\n");
    document.head.appendChild(s);
  }

  // ---------- CARICAMENTO ----------
  function oggiISO() { var d = new Date(); return d.getFullYear() + "-" + ("0" + (d.getMonth() + 1)).slice(-2) + "-" + ("0" + d.getDate()).slice(-2); }

  function isoDi(d) { return d.getFullYear() + "-" + ("0" + (d.getMonth() + 1)).slice(-2) + "-" + ("0" + d.getDate()).slice(-2); }
  function spostaSett(iso, n) { var d = new Date(iso + "T12:00:00"); d.setDate(d.getDate() + n); return isoDi(d); }
  function lunedi(iso) { var d = new Date(iso + "T12:00:00"); d.setDate(d.getDate() - ((d.getDay() + 6) % 7)); return isoDi(d); }

  function meseRange() {
    var d = new Date(PO.mese + "T12:00:00"), ult = isoDi(new Date(d.getFullYear(), d.getMonth() + 1, 0, 12));
    return { dal: lunedi(PO.mese), al: spostaSett(lunedi(ult), 6) };
  }
  function rangeCarica() { return PO.vista === "mese" ? meseRange() : { dal: PO.wk, al: spostaSett(PO.wk, 6) }; }
  function spostaMese(n) { var d = new Date(PO.mese + "T12:00:00"); d.setMonth(d.getMonth() + n, 1); PO.mese = isoDi(d); }
  function meseDi(iso) { return iso.slice(0, 8) + "01"; }
  function segnaVista() { var b = document.querySelectorAll("#po-vista button"); for (var i = 0; i < b.length; i++) b[i].classList.toggle("on", b[i].dataset.v === PO.vista); }

  async function carica() {
    var pane = $id("go-pane-pianifica"); if (!pane) return;
    if (!PO.wk) PO.wk = lunedi(oggiISO());
    if (!PO.mese) PO.mese = meseDi(oggiISO());
    var rg = rangeCarica();
    stato("Caricamento…");
    var r;
    try {
      var res = await Promise.all([
        api("getPianoOrario", { annualita: PO.ann, dal: rg.dal, al: rg.al }),
        PO.ufs[PO.ann] ? Promise.resolve(null) : api("getUF", { annualita: PO.ann })
      ]);
      r = res[0];
      if (res[1] && res[1].success) PO.ufs[PO.ann] = res[1].uf || [];
    } catch (e) { pane.querySelector("#po-main").innerHTML = '<div class="alert alert-danger">' + E(e.message) + "</div>"; return; }
    if (!r.success) { pane.querySelector("#po-main").innerHTML = '<div class="alert alert-danger">' + E(r.message || "Errore") + "</div>"; return; }
    PO.giorni = r.giorni; PO.giorni.forEach(compatta); PO.prima = r.prima || {}; PO.totali = r.totali || {}; PO.previste = r.previste || {};
    PO.docenti = r.docenti || []; PO.ambienti = r.ambienti || [];
    stato(""); disegna();
  }

  function stato(t) { PO.stato = t; var e = $id("po-stato"); if (e) e.textContent = t; }

  // ---------- DISEGNO ----------
  function giorniVisibili() { return PO.giorni.filter(function (g) { var dow = new Date(g.data + "T12:00:00").getDay(); return PO.weekend || (dow >= 1 && dow <= 5) || g.lezioni.length; }); }

  function range(gs) {
    var a = DEF_DAL, b = DEF_AL;
    gs.forEach(function (g) {
      a = Math.min(a, g.finestraDal); b = Math.max(b, g.finestraAl);
      g.lezioni.forEach(function (l) { a = Math.min(a, l.dalleMin); b = Math.max(b, l.alleMin); });
    });
    return { a: Math.floor(a / 60) * 60, b: Math.ceil(b / 60) * 60 };
  }

  function hue(n) { return (n * 47) % 360; }
  function warnings(g) {
    var w = {};
    g.lezioni.forEach(function (l, i) {
      var m = [];
      if (l.alleMin > DEF_AL) m.push("Finisce dopo le " + hh(DEF_AL));
      (g.altroAnno || []).forEach(function (o) {
        if (o.dalleMin < l.alleMin && o.alleMin > l.dalleMin) {
          if (l.docente && o.docente && o.docente === l.docente) m.push("Docente già impegnato nell'altro anno (" + hh(o.dalleMin) + "–" + hh(o.alleMin) + ")");
          if (l.ambiente && o.ambiente && o.ambiente === l.ambiente) m.push("Aula occupata dall'altro anno (" + hh(o.dalleMin) + "–" + hh(o.alleMin) + ")");
        }
      });
      var n = ufNum(l.modulo), prev = PO.previste[n];
      if (n && prev && l._c1 > prev) m.push("UF oltre le ore previste (" + fmtH(l._c1) + "/" + fmtH(prev) + ")");
      if (m.length) w[i] = m;
    });
    return w;
  }

  function corpoGiorno(g, R) {
    var h = (R.b - R.a) / STEP * PX, html = "";
    html += '<div class="po-off" style="top:0;height:' + ((g.finestraDal - R.a) / STEP * PX) + 'px"></div>';
    html += '<div class="po-off" style="top:' + ((g.finestraAl - R.a) / STEP * PX) + "px;height:" + Math.max(0, (R.b - g.finestraAl) / STEP * PX) + 'px"></div>';
    var cur = g.finestraDal;
    var sorted = g.lezioni;
    function libero(da, a) { if (a > da) html += '<div class="po-free" data-free="' + da + '" data-end="' + a + '" style="top:' + ((da - R.a) / STEP * PX) + "px;height:" + ((a - da) / STEP * PX) + 'px"></div>'; }
    sorted.forEach(function (l) { libero(cur, Math.min(l.dalleMin, g.finestraAl)); cur = Math.max(cur, l.alleMin); });
    libero(cur, g.finestraAl);
    var w = warnings(g);
    sorted.forEach(function (l, i) {
      var n = ufNum(l.modulo), top = (l.dalleMin - R.a) / STEP * PX, ht = (l.alleMin - l.dalleMin) / STEP * PX - 2;
      var nome = String(l.modulo || "").replace(/^UF\s*\d+\s*[-–]\s*/i, ""), sigla = (String(l.modulo || "").match(/UF\s*\d+/i) || [""])[0];
      var prev = PO.previste[n];
      var righe = ["<b>" + E(sigla) + " " + E(nome) + "</b>"];
      if (ht >= 26) righe.push("<span>" + hh(l.dalleMin) + "–" + hh(l.alleMin) + "</span>");
      if (ht >= 38 && l.docente) righe.push("<span>" + E(l.docente) + "</span>");
      if (ht >= 52 && l.ambiente) righe.push("<span>" + E(l.ambiente) + "</span>");
      if (ht >= 64 && n) righe.push('<span class="po-cum">ore ' + fmtH(l._c0) + "–" + fmtH(l._c1) + (prev ? " / " + fmtH(prev) : "") + "</span>");
      html += '<div class="po-les' + (l.confermato ? " conf" : "") + '" data-i="' + i + '" style="top:' + top + "px;height:" + ht + "px;background:hsl(" + hue(n) + ' 55% 30%)" title="' + E(l.modulo + (l.docente ? " · " + l.docente : "") + ((w[i] || []).length ? "\n⚠ " + w[i].join("\n⚠ ") : "")) + '">' +
        '<div class="po-h t" data-h="t"></div><div class="po-h b" data-h="b"></div>' +
        (w[i] ? '<i class="po-w">⚠️</i>' : "") + righe.join("") + "</div>";
    });
    return { html: html, h: h };
  }

  function colonna(g, R) {
    var d = new Date(g.data + "T12:00:00"), c = corpoGiorno(g, R);
    var min = g.lezioni.reduce(function (s, l) { return s + l.alleMin - l.dalleMin; }, 0);
    return '<div class="po-day' + (g.data === oggiISO() ? " oggi" : g.data < oggiISO() ? " past" : "") + '" data-d="' + g.data + '">' +
      '<div class="po-dh"><span>' + GIORNI[d.getDay()] + " " + ("0" + d.getDate()).slice(-2) + "/" + ("0" + (d.getMonth() + 1)).slice(-2) + '</span><span class="po-ore">' + fmtH(min) + 'h</span><button data-fin="1" title="Orario della giornata">⚙️</button></div>' +
      '<div class="po-body" style="height:' + c.h + 'px">' + c.html + "</div></div>";
  }

  function disegna() {
    var main = $id("po-main"); if (!main) return;
    if (PO.vista === "mese") { disegnaMese(main); return; }
    var gs = giorniVisibili(); poCum(PO.giorni, PO.prima);
    var R = range(gs), axis = "";
    for (var m = R.a; m < R.b; m += 60) axis += "<div>" + hh(m) + "</div>";
    var lab = $id("po-wlab"), itd = function (s) { var p = s.split("-"); return p[2] + "/" + p[1]; };
    if (lab && PO.wk) lab.textContent = "Settimana " + itd(PO.wk) + " – " + itd(spostaSett(PO.wk, 4));
    main.innerHTML = '<div class="po-wrap"><div class="po-axis">' + axis + "</div>" + gs.map(function (g) { return colonna(g, R); }).join("") + "</div>";
    PO.R = R; aggiornaBarra();
  }

  function disegnaMese(main) {
    var mn = ["Gennaio", "Febbraio", "Marzo", "Aprile", "Maggio", "Giugno", "Luglio", "Agosto", "Settembre", "Ottobre", "Novembre", "Dicembre"], nomi = ["Lun", "Mar", "Mer", "Gio", "Ven", "Sab", "Dom"];
    var d0 = new Date(PO.mese + "T12:00:00"), lab = $id("po-wlab"); if (lab) lab.textContent = mn[d0.getMonth()] + " " + d0.getFullYear();
    var rg = meseRange(), byD = {}, we = PO.weekend;
    PO.giorni.forEach(function (g) { byD[g.data] = g; if (g.lezioni.length) { var w = new Date(g.data + "T12:00:00").getDay(); if (w === 0 || w === 6) we = true; } });
    var cols = we ? 7 : 5, oggi = oggiISO(), html = '<div class="pm-grid" style="grid-template-columns:repeat(' + cols + ',minmax(84px,1fr))">';
    for (var k = 0; k < cols; k++) html += '<div class="pm-dn">' + nomi[k] + "</div>";
    for (var iso = rg.dal; iso <= rg.al; iso = spostaSett(iso, 1)) {
      var dt = new Date(iso + "T12:00:00"); if ((dt.getDay() + 6) % 7 >= cols) continue;
      var g = byD[iso], tot = g ? g.lezioni.reduce(function (t, l) { return t + l.alleMin - l.dalleMin; }, 0) : 0;
      html += '<div class="pm-c' + (iso.slice(0, 7) !== PO.mese.slice(0, 7) ? " alt" : "") + (iso === oggi ? " oggi" : "") + '" data-d="' + iso + '"><div class="pm-n">' + dt.getDate() + (tot ? "<span>" + fmtH(tot) + " h</span>" : "") + "</div>";
      if (g) g.lezioni.forEach(function (l, i) {
        var n = ufNum(l.modulo);
        html += '<div class="pm-l" data-d="' + iso + '" data-i="' + i + '" style="background:hsl(' + hue(n) + ' 55% 30%)" title="' + E(l.modulo + (l.docente ? " · " + l.docente : "") + (l.ambiente ? " · " + l.ambiente : "") + " " + hh(l.dalleMin) + "–" + hh(l.alleMin)) + '">' + hh(l.dalleMin) + " " + (n ? "UF" + ("0" + n).slice(-2) : E(l.modulo)) + (l.docente ? " · " + E(l.docente.split(" ")[0]) : "") + "</div>";
      });
      html += "</div>";
    }
    main.innerHTML = html + "</div>"; aggiornaBarra();
  }

  function ridisegnaGiorno(g) {
    if (PO.vista === "mese") { disegna(); return; }
    var gs = giorniVisibili(), R = range(gs);
    if (R.a !== PO.R.a || R.b !== PO.R.b) { disegna(); return; }
    poCum(PO.giorni, PO.prima);
    var el = document.querySelector('.po-day[data-d="' + g.data + '"]'); if (!el) { disegna(); return; }
    var tmp = document.createElement("div"); tmp.innerHTML = colonna(g, R); el.replaceWith(tmp.firstChild);
    // le colonne successive cambiano le ore cumulate: aggiorno solo l'etichetta con un ridisegno completo a fine azione
  }

  function aggiornaBarra() {
    var u = $id("po-undo"); if (u) u.disabled = !PO.undo.length;
  }

  // ---------- SALVATAGGIO / ANNULLA ----------
  function snap(g) { return { data: g.data, lezioni: clone(g.lezioni.map(function (l) { return { dalleMin: l.dalleMin, alleMin: l.alleMin, modulo: l.modulo, ambiente: l.ambiente, docente: l.docente, note: l.note, confermato: l.confermato }; })), finestraDal: g.finestraDal, finestraAl: g.finestraAl, inFoglio: g.inFoglio }; }
  // toglie gli slot vuoti oltre l'ultima lezione (ma mai sotto la fine predefinita 19:30)
  function compatta(g) {
    var fine = g.lezioni.reduce(function (m, l) { return Math.max(m, l.alleMin); }, 0), nuovo = Math.max(DEF_AL, fine);
    if (g.finestraAl > nuovo) g.finestraAl = nuovo;
  }
  function ripristina(g, s) { g.lezioni = clone(s.lezioni); g.finestraDal = s.finestraDal; g.finestraAl = s.finestraAl; g.inFoglio = s.inFoglio; }

  function salva(g) {
    var payload = { annualita: PO.ann, data: g.data, finestra: { dalMin: g.finestraDal, alMin: g.finestraAl },
      lezioni: g.lezioni.map(function (l) { return { dalleMin: l.dalleMin, alleMin: l.alleMin, modulo: l.modulo, ambiente: l.ambiente, docente: l.docente, note: l.note, confermato: l.confermato }; }) };
    stato("💾 Salvataggio…");
    PO.q = PO.q.then(function () { return api("salvaGiornoOrario", payload); }).then(function (r) {
      if (!r.success) throw new Error(r.message || "Errore di salvataggio");
      g.inFoglio = true; stato("✓ Salvato"); setTimeout(function () { if (PO.stato === "✓ Salvato") stato(""); }, 2500);
    }).catch(function (e) { stato(""); toast("Non salvato: " + e.message + " — ricarico dal foglio", true); carica(); });
    return PO.q;
  }

  // applica una modifica a uno o più giorni: salva lo stato precedente per "Annulla"
  function commit(modifiche, noCompatta) {      // [{g, prima(snap), dopo: fn(g)}]
    PO.undo.push({ ann: PO.ann, snaps: modifiche.map(function (m) { return m.prima; }) });
    if (PO.undo.length > 40) PO.undo.shift();
    if (!noCompatta) modifiche.forEach(function (m) { compatta(m.g); });
    modifiche.forEach(function (m) { salva(m.g); });
    aggiornaBarra();
    var msgs = [];
    modifiche.forEach(function (m) { var w = warnings(m.g); Object.keys(w).forEach(function (i) { msgs.push(hh(m.g.lezioni[i].dalleMin) + " " + w[i][0]); }); });
    if (msgs.length) toast("⚠️ " + msgs.slice(0, 2).join(" · "), true);
  }

  function annulla() {
    var u = PO.undo.pop(); if (!u) return;
    if (u.ann !== PO.ann) { PO.undo.push(u); toast("L'ultima modifica era sull'altro anno: cambia anno per annullarla.", true); return; }
    u.snaps.forEach(function (s) {
      var g = PO.giorni.filter(function (x) { return x.data === s.data; })[0]; if (!g) return;
      ripristina(g, s); salva(g);
    });
    disegna(); toast("Modifica annullata");
  }

  // ---------- DRAG & RESIZE ----------
  function dayOf(el) { var d = el.closest(".po-day"); return d ? PO.giorni.filter(function (g) { return g.data === d.dataset.d; })[0] : null; }

  function onDown(e) {
    var main = $id("po-main"); if (!main || e.button > 0) return;
    var les = e.target.closest(".po-les"); if (!les) return;
    var g = dayOf(les); if (!g) return;
    var h = e.target.closest(".po-h");
    PO.drag = { g: g, i: +les.dataset.i, mode: h ? h.dataset.h : "m", y0: e.clientY, x0: e.clientX, el: les, pid: e.pointerId, attivo: false, orig: snap(g), grab: e.clientY - les.getBoundingClientRect().top, cross: null,
                pending: null, touch: e.pointerType !== "mouse", ultimo: g.lezioni };
    var d = PO.drag;
    if (d.touch && d.mode === "m") {           // sul touch: pressione prolungata per trascinare (lo scroll resta libero)
      d.pending = setTimeout(function () { if (PO.drag === d) { d.attivo = true; les.classList.add("mov"); if (navigator.vibrate) navigator.vibrate(15); } }, 320);
    } else if (d.touch) { d.attivo = true; les.classList.add("mov"); }
    try { les.setPointerCapture(e.pointerId); } catch (x) { }
  }

  function onMove(e) {
    var d = PO.drag; if (!d || e.pointerId !== d.pid) return;
    var dy = e.clientY - d.y0, dx = e.clientX - d.x0;
    if (!d.attivo) {
      if (d.touch) { if (Math.abs(dy) > 8 || Math.abs(dx) > 8) { clearTimeout(d.pending); PO.drag = null; } return; }
      if (Math.abs(dy) < 4) return;
      d.attivo = true; d.el.classList.add("mov");
    }
    e.preventDefault();
    if (d.mode === "m") {                       // trascinamento su un altro giorno
      var under = document.elementFromPoint(e.clientX, e.clientY), dayEl = under && under.closest ? under.closest(".po-day") : null;
      if (dayEl && dayEl.dataset.d !== d.g.data) {
        var tg = PO.giorni.filter(function (x) { return x.data === dayEl.dataset.d; })[0], bd = dayEl.querySelector(".po-body");
        if (tg && bd) {
          var l0 = d.orig.lezioni[d.i], dur = l0.alleMin - l0.dalleMin, R0 = PO.R;
          var st = R0.a + Math.round((e.clientY - bd.getBoundingClientRect().top - d.grab) / PX) * STEP;
          st = Math.max(tg.finestraDal, Math.min(st, CAP - dur));
          pulisciDrop(); dayEl.classList.add("drop");
          var gh = document.createElement("div"); gh.className = "po-ghost";
          gh.style.top = ((st - R0.a) / STEP * PX) + "px"; gh.style.height = (dur / STEP * PX) + "px";
          gh.textContent = hh(st) + "–" + hh(st + dur) + " " + l0.modulo; bd.appendChild(gh);
          d.cross = { data: tg.data, start: st }; d.el.style.opacity = ".35";
          return;
        }
      }
      if (d.cross) { d.cross = null; pulisciDrop(); d.el.style.opacity = ""; }
    }
    var rows = Math.round(dy / PX), delta = rows * STEP, l = d.orig.lezioni[d.i], win = { dal: d.g.finestraDal, al: d.g.finestraAl }, nuovo;
    if (d.mode === "m") nuovo = poMove(d.orig.lezioni, d.i, l.dalleMin + delta, win);
    else if (d.mode === "b") nuovo = poResize(d.orig.lezioni, d.i, "b", l.alleMin + delta, win);
    else nuovo = poResize(d.orig.lezioni, d.i, "t", l.dalleMin + delta, win);
    if (!nuovo) return;                         // movimento non valido: resta l'ultima posizione buona
    d.g.lezioni = nuovo; d.ultimo = nuovo;
    var main = $id("po-main"), body = d.el.closest(".po-body"), R = PO.R;
    poCum(PO.giorni, PO.prima);
    var maxEnd = Math.max.apply(null, nuovo.map(function (x) { return x.alleMin; }));
    if (maxEnd > R.b) { disegna(); var again = document.querySelector('.po-day[data-d="' + d.g.data + '"] .po-les[data-i="' + d.i + '"]'); if (again) { d.el = again; again.classList.add("mov"); try { again.setPointerCapture(d.pid); } catch (x) { } } return; }
    body.innerHTML = corpoGiorno(d.g, R).html;
    var nuovoEl = body.querySelector('.po-les[data-i="' + d.i + '"]'); if (nuovoEl) { nuovoEl.classList.add("mov"); d.el = nuovoEl; try { nuovoEl.setPointerCapture(d.pid); } catch (x) { } }
  }

  function pulisciDrop() {
    var a = document.querySelectorAll(".po-ghost"), b = document.querySelectorAll(".po-day.drop"), i;
    for (i = 0; i < a.length; i++) a[i].remove();
    for (i = 0; i < b.length; i++) b[i].classList.remove("drop");
  }

  function onUp(e) {
    var d = PO.drag; if (!d || e.pointerId !== d.pid) return;
    clearTimeout(d.pending); PO.drag = null; pulisciDrop();
    if (!d.attivo) { if (e.type === "pointerup") apriLezione(d.g, d.i); return; }
    if (d.cross && e.type === "pointerup") {
      var src = d.g, tg = PO.giorni.filter(function (x) { return x.data === d.cross.data; })[0];
      if (!tg) { ripristina(src, d.orig); disegna(); return; }
      var l = Object.assign({}, d.orig.lezioni[d.i]), dur = l.alleMin - l.dalleMin;
      l.dalleMin = d.cross.start; l.alleMin = l.dalleMin + dur;
      var prevTg = snap(tg); ripristina(src, d.orig);
      var lista = clone(tg.lezioni), idx = lista.filter(function (x) { return x.dalleMin < l.dalleMin; }).length;
      lista.splice(idx, 0, l);
      var out = spingi(lista, idx, { dal: Math.min(tg.finestraDal, l.dalleMin), al: tg.finestraAl });
      if (!out) { toast("Le lezioni vicine non ci stanno nella giornata.", true); disegna(); return; }
      src.lezioni.splice(d.i, 1); tg.lezioni = out; if (l.dalleMin < tg.finestraDal) tg.finestraDal = l.dalleMin;
      commit([{ g: src, prima: d.orig }, { g: tg, prima: prevTg }]); disegna(); return;
    }
    if (d.cross) { ripristina(d.g, d.orig); disegna(); return; }
    var cambiato = JSON.stringify(snap(d.g).lezioni) !== JSON.stringify(d.orig.lezioni);
    if (!cambiato) { disegna(); return; }
    commit([{ g: d.g, prima: d.orig }]);
    disegna();
  }

  document.addEventListener("touchmove", function (e) { if (PO.drag && PO.drag.attivo && e.cancelable) e.preventDefault(); }, { passive: false });

  // ---------- POPUP LEZIONE ----------
  function chiudiModal() { var m = $id("po-modal"); if (m) m.remove(); }
  function opzioniOre(sel, da, a) { var s = ""; for (var m = da; m <= a; m += STEP) s += '<option value="' + m + '"' + (m === sel ? " selected" : "") + ">" + hh(m) + "</option>"; return s; }
  function modal(html) { chiudiModal(); var m = document.createElement("div"); m.className = "po-modal"; m.id = "po-modal"; m.innerHTML = '<div class="po-box">' + html + "</div>"; m.addEventListener("pointerdown", function (e) { if (e.target === m) chiudiModal(); }); document.body.appendChild(m); return m; }

  function ultimiAbbinati(n) {                 // docente/aula più usati per questa UF nel piano caricato
    var c = {}, a = {};
    PO.giorni.forEach(function (g) { g.lezioni.forEach(function (l) { if (ufNum(l.modulo) === n) { if (l.docente) c[l.docente] = (c[l.docente] || 0) + 1; if (l.ambiente) a[l.ambiente] = (a[l.ambiente] || 0) + 1; } }); });
    function top(o) { var k = Object.keys(o).sort(function (x, y) { return o[y] - o[x]; }); return k[0] || ""; }
    return { docente: top(c), ambiente: top(a) };
  }

  function apriLezione(g, i, nuova) {
    var l = nuova || g.lezioni[i], isNew = !!nuova, ufs = PO.ufs[PO.ann] || [];
    var n0 = ufNum(l.modulo);
    var optUF = '<option value="">— scegli UF —</option>' + ufs.map(function (u) { return '<option value="' + E(u.nome) + '"' + (ufNum(u.nome) === n0 && n0 ? " selected" : "") + ">" + E(u.nome) + "</option>"; }).join("");
    var m = modal('<h3>' + (isNew ? "Nuova lezione" : "Lezione") + " · " + g.dataIT + "</h3>" +
      '<div class="form-group"><label>Unità formativa</label><select id="po-uf">' + optUF + "</select></div>" +
      '<div class="po-row"><div class="form-group"><label>Dalle</label><select id="po-da">' + opzioniOre(l.dalleMin, 6 * 60, CAP - STEP) + '</select></div><div class="form-group"><label>Alle</label><select id="po-a">' + opzioniOre(l.alleMin, 6 * 60 + STEP, CAP) + "</select></div></div>" +
      (function () {
        var lista = PO.docenti.slice(); if (l.docente && lista.indexOf(l.docente) < 0) lista.push(l.docente);
        return '<div class="form-group"><label>Docente</label><div style="display:flex;gap:.5rem"><select id="po-doc" style="flex:1"><option value="">— nessuno —</option>' +
          lista.map(function (x) { return '<option value="' + E(x) + '"' + (x === l.docente ? " selected" : "") + ">" + E(x) + "</option>"; }).join("") +
          '</select><button type="button" class="btn btn-outline" id="po-nd" title="Aggiungi un nuovo docente">➕</button></div>' +
          '<div id="po-ndbox" class="hide" style="margin-top:.6rem;padding:.7rem;border:1px solid var(--border,#334);border-radius:10px">' +
          '<div class="form-group"><label>Cognome e nome</label><input id="po-nd-n" placeholder="Es. Rossi Mario"></div>' +
          '<div class="form-group"><label>Email (per l\'accesso all\'app)</label><input id="po-nd-e" type="email" placeholder="nome@scuola.it"></div>' +
          '<div class="form-group"><label>Telefono</label><input id="po-nd-t" type="tel"></div>' +
          '<div class="form-group"><label>UF associata</label><select id="po-nd-uf">' + optUF.replace(' selected', "") + '</select></div>' +
          '<div class="form-group"><label>Anno</label><select id="po-nd-a"><option value="1"' + (PO.ann === "1" ? " selected" : "") + '>1° anno</option><option value="2"' + (PO.ann === "2" ? " selected" : "") + '>2° anno</option><option value="1-2">1° e 2° anno</option></select></div>' +
          '<div id="po-nd-err" class="alert alert-danger hide" style="margin-bottom:.5rem"></div>' +
          '<button type="button" class="btn btn-primary" style="width:100%" id="po-nd-ok">Salva docente</button></div></div>';
      })() +
      '<div class="form-group"><label>Aula / ambiente</label><input id="po-amb" list="po-al" value="' + E(l.ambiente) + '"><datalist id="po-al">' + PO.ambienti.map(function (x) { return '<option value="' + E(x) + '">'; }).join("") + "</datalist></div>" +
      '<div class="form-group"><label>Note</label><input id="po-note" value="' + E(l.note) + '"></div>' +
      '<label style="display:flex;gap:.5rem;align-items:center;text-transform:none;letter-spacing:0;font-size:.85rem;color:var(--text);margin-bottom:.9rem"><input type="checkbox" id="po-conf" style="width:auto"' + (l.confermato ? " checked" : "") + "> Lezione confermata</label>" +
      '<div id="po-err" class="alert alert-danger hide" style="margin-bottom:.6rem"></div>' +
      '<div style="display:flex;gap:.5rem"><button class="btn btn-primary" style="flex:1" id="po-ok">💾 Salva</button>' + (isNew ? "" : '<button class="btn btn-danger" id="po-del">🗑</button>') + '<button class="btn btn-outline" id="po-no">Annulla</button></div>');
    $id("po-nd").onclick = function () {
      var b = $id("po-ndbox"); b.classList.toggle("hide");
      if (!b.classList.contains("hide")) { $id("po-nd-uf").value = $id("po-uf").value; $id("po-nd-n").focus(); }
    };
    $id("po-nd-ok").onclick = async function () {
      var er = $id("po-nd-err"), btn = this;
      function ko(t) { er.textContent = t; er.classList.remove("hide"); }
      er.classList.add("hide");
      var nome = $id("po-nd-n").value.trim(), em = $id("po-nd-e").value.trim(), tel = $id("po-nd-t").value.trim(), uf = $id("po-nd-uf").value;
      if (!nome) return ko("Scrivi cognome e nome.");
      if (!em && !tel) return ko("Inserisci almeno email o telefono.");
      if (!uf) return ko("Scegli l'UF a cui associarlo.");
      btn.disabled = true; btn.textContent = "Salvataggio…";
      var r; try { r = await api("poAggiungiDocente", { nome: nome, email: em, telefono: tel, materia: uf, anni: $id("po-nd-a").value }); } catch (e) { r = { success: false, message: e.message }; }
      btn.disabled = false; btn.textContent = "Salva docente";
      if (!r || !r.success) return ko((r && r.message) || "Errore");
      var nm = r.nome || nome;
      if (PO.docenti.indexOf(nm) < 0) { PO.docenti.push(nm); PO.docenti.sort(); }
      var sel = $id("po-doc"); if (![].some.call(sel.options, function (o) { return o.value === nm; })) { var o = document.createElement("option"); o.value = nm; o.textContent = nm; sel.appendChild(o); }
      sel.value = nm; $id("po-ndbox").classList.add("hide"); toast("Docente aggiunto");
    };
    $id("po-uf").onchange = function () {
      var n = ufNum(this.value), a = ultimiAbbinati(n);
      if (!$id("po-doc").value && a.docente) $id("po-doc").value = a.docente;
      if (!$id("po-amb").value && a.ambiente) $id("po-amb").value = a.ambiente;
    };
    $id("po-no").onclick = chiudiModal;
    if ($id("po-del")) $id("po-del").onclick = function () {
      var prima = snap(g); g.lezioni.splice(i, 1); chiudiModal(); commit([{ g: g, prima: prima }]); disegna();
    };
    $id("po-ok").onclick = function () {
      var uf = $id("po-uf").value, da = +$id("po-da").value, a = +$id("po-a").value, err = $id("po-err");
      function ko(t) { err.textContent = t; err.classList.remove("hide"); }
      if (!uf) return ko("Scegli l'unità formativa."); if (a <= da) return ko("L'orario di fine deve essere dopo l'inizio.");
      var prima = snap(g);
      var nuovo = { dalleMin: da, alleMin: a, modulo: uf, docente: $id("po-doc").value.trim(), ambiente: $id("po-amb").value.trim(), note: $id("po-note").value.trim(), confermato: $id("po-conf").checked };
      var lista = g.lezioni.filter(function (x, k) { return isNew || k !== i; });
      var idx = lista.filter(function (x) { return x.dalleMin < da; }).length;
      lista.splice(idx, 0, nuovo);
      var out = spingi(lista, idx, { dal: Math.min(g.finestraDal, da), al: g.finestraAl });
      if (!out) return ko("Le lezioni vicine non ci stanno nella giornata.");
      g.lezioni = out; if (da < g.finestraDal) g.finestraDal = da;
      chiudiModal(); commit([{ g: g, prima: prima }]); disegna();
    };
  }

  function onClickBody(e) {
    if (PO.drag) return;
    var f = e.target.closest(".po-free"); if (!f || e.target.closest(".po-les")) return;
    var g = dayOf(f), rect = f.getBoundingClientRect();
    var rows = Math.floor((e.clientY - rect.top) / PX), da = +f.dataset.free + rows * STEP, fine = +f.dataset.end;
    var a = Math.min(da + 60, fine); if (a - da < STEP) { da = fine - STEP; a = fine; }
    apriLezione(g, -1, { dalleMin: da, alleMin: a, modulo: "", docente: "", ambiente: "", note: "", confermato: false });
  }

  // ---------- FINESTRA GIORNATA ----------
  function apriFinestra(g) {
    var m = modal("<h3>Orario della giornata · " + g.dataIT + "</h3>" +
      '<div class="po-row"><div class="form-group"><label>Inizio</label><select id="po-w1">' + opzioniOre(g.finestraDal, 6 * 60, 20 * 60) + '</select></div><div class="form-group"><label>Fine</label><select id="po-w2">' + opzioniOre(g.finestraAl, 12 * 60, CAP) + "</select></div></div>" +
      '<label style="display:flex;gap:.5rem;align-items:center;text-transform:none;letter-spacing:0;font-size:.85rem;color:var(--text);margin-bottom:.9rem"><input type="checkbox" id="po-wk" style="width:auto"> Applica a tutta la settimana (lun–ven)</label>' +
      '<div id="po-err" class="alert alert-danger hide" style="margin-bottom:.6rem"></div>' +
      '<div style="display:flex;gap:.5rem"><button class="btn btn-primary" style="flex:1" id="po-ok">💾 Salva</button><button class="btn btn-outline" id="po-rip">Predefinito 14:30–19:30</button><button class="btn btn-outline" id="po-no">Chiudi</button></div>');
    $id("po-no").onclick = chiudiModal;
    $id("po-rip").onclick = function () { $id("po-w1").value = DEF_DAL; $id("po-w2").value = DEF_AL; };
    $id("po-ok").onclick = function () {
      var a = +$id("po-w1").value, b = +$id("po-w2").value, err = $id("po-err");
      if (b <= a) { err.textContent = "La fine deve essere dopo l'inizio."; err.classList.remove("hide"); return; }
      var target = [g];
      if ($id("po-wk").checked) {
        var d0 = new Date(g.data + "T12:00:00"), lun = new Date(d0); lun.setDate(d0.getDate() - ((d0.getDay() + 6) % 7));
        target = PO.giorni.filter(function (x) { var d = new Date(x.data + "T12:00:00"); var diff = Math.round((d - lun) / 86400000); return diff >= 0 && diff <= 4; });
      }
      var mod = [];
      target.forEach(function (t) {
        var prima = snap(t);
        var minL = t.lezioni.length ? t.lezioni[0].dalleMin : a, maxL = t.lezioni.length ? t.lezioni[t.lezioni.length - 1].alleMin : b;
        t.finestraDal = Math.min(a, minL); t.finestraAl = Math.max(b, maxL);
        mod.push({ g: t, prima: prima });
      });
      chiudiModal(); commit(mod, true); disegna();
    };
  }

  // ---------- MONTE ORE (dal foglio dedicato) ----------
  async function apriMonteOrePO(ricalcola) {
    var mm = modal('<div style="text-align:center;padding:1.5rem"><div class="spinner"></div></div>');
    mm.firstChild.style.maxWidth = "620px";
    var r; try { r = await api("getMonteOre", { annualita: PO.ann, ricalcola: !!ricalcola }); } catch (e) { r = { success: false, message: e.message }; }
    if (!r.success) { mm.firstChild.innerHTML = '<div class="alert alert-danger">' + E(r.message) + '</div><button class="btn btn-outline" id="po-no" style="margin-top:.6rem">Chiudi</button>'; $id("po-no").onclick = chiudiModal; return; }
    var tot = r.righe.filter(function (x) { return x.uf === "TOT"; })[0];
    var righe = r.righe.filter(function (x) { return x.uf !== "TOT"; });
    var col = function (p) { return p >= 1 ? "var(--success)" : p >= .6 ? "var(--accent2)" : p >= .3 ? "var(--warning)" : "var(--danger)"; };
    var tr = righe.map(function (x) {
      var p = x.previste ? x.pianificate / x.previste : (x.pianificate ? 1 : 0), ecc = x.pianificate > x.previste && x.previste;
      return '<tr><td style="padding:.4rem .4rem;border-bottom:1px solid var(--border);font-weight:600;font-size:.8rem">' + E(x.uf) + '</td><td style="padding:.4rem;border-bottom:1px solid var(--border);font-size:.76rem;color:var(--muted)">' + E(String(x.nome).replace(/^UF\s*\d+\s*[-–]\s*/i, "")) + "</td>" +
        '<td style="text-align:center;border-bottom:1px solid var(--border);font-size:.8rem">' + (x.previste || "—") + '</td><td style="text-align:center;border-bottom:1px solid var(--border);font-weight:800;color:' + col(p) + '">' + x.pianificate + "</td>" +
        '<td style="text-align:center;border-bottom:1px solid var(--border);font-size:.8rem;color:var(--muted)">' + x.svolte + '</td><td style="border-bottom:1px solid var(--border);padding:.4rem"><div style="height:6px;background:rgba(255,255,255,.1);border-radius:3px;overflow:hidden"><div style="width:' + Math.min(100, Math.round(p * 100)) + "%;height:100%;background:" + col(p) + '"></div></div>' +
        '<div style="font-size:.65rem;color:' + (ecc ? "var(--danger)" : "var(--muted)") + '">' + (ecc ? "+" + Math.round((x.pianificate - x.previste) * 10) / 10 + "h oltre" : x.rimanenti + "h da pianificare") + "</div></td></tr>";
    }).join("");
    mm.firstChild.innerHTML = '<h3>📊 Monte ore · ' + PO.ann + '° anno</h3>' +
      (tot ? '<div style="display:flex;gap:1rem;flex-wrap:wrap;margin-bottom:.7rem;font-size:.82rem"><span>Previste <b>' + tot.previste + 'h</b></span><span>Pianificate <b style="color:' + col(tot.previste ? tot.pianificate / tot.previste : 0) + '">' + tot.pianificate + 'h</b></span><span>Svolte <b>' + tot.svolte + 'h</b></span><span>Da pianificare <b>' + tot.rimanenti + "h</b></span></div>" : "") +
      '<table style="width:100%;border-collapse:collapse"><thead><tr style="font-size:.66rem;color:var(--muted);text-transform:uppercase"><th style="text-align:left;padding:.3rem .4rem">UF</th><th style="text-align:left"></th><th>Prev.</th><th>Pian.</th><th>Svolte</th><th style="min-width:110px"></th></tr></thead><tbody>' + tr + "</tbody></table>" +
      '<div style="display:flex;gap:.5rem;align-items:center;margin-top:.8rem"><span style="font-size:.7rem;color:var(--muted)">Foglio "Monte ore" · aggiornato ' + E(r.aggiornato || "—") + '</span><button class="btn btn-outline btn-sm" id="po-ric" style="margin-left:auto">↻ Ricalcola</button><button class="btn btn-outline btn-sm" id="po-no">Chiudi</button></div>';
    $id("po-no").onclick = chiudiModal; $id("po-ric").onclick = function () { apriMonteOrePO(true); };
  }

  // ---------- RENDER PRINCIPALE ----------
  function render() {
    var pane = $id("go-pane-pianifica"); if (!pane) return;
    css();
    if (!$id("po-main")) {
      pane.innerHTML = '<div class="po-bar">' +
        '<div class="po-seg" id="po-anni"><button data-a="1">1° anno</button><button data-a="2">2° anno</button></div>' +
        '<div class="po-seg" id="po-vista"><button data-v="sett">Settimana</button><button data-v="mese">Mese</button></div>' +
        '<button class="btn btn-outline" id="po-oggi">Oggi</button>' +
        '<button class="btn btn-outline" id="po-undo" disabled>↩ Annulla</button>' +
        '<button class="btn btn-outline" id="po-mo">📊 Monte ore</button>' +
        '<button class="btn btn-outline" id="po-pdf">📄 PDF</button>' +
        '<button class="btn btn-outline" id="po-des">📝 Desiderata</button>' +
        '<label style="display:flex;gap:.3rem;align-items:center;text-transform:none;letter-spacing:0;font-size:.76rem;margin:0"><input type="checkbox" id="po-we" style="width:auto"> Sab/Dom</label>' +
        '<span class="po-stato" id="po-stato"></span></div><div class="po-nav"><button class="btn btn-outline btn-sm" id="po-prev">◀</button><span id="po-wlab" style="flex:1;text-align:center"></span><button class="btn btn-outline btn-sm" id="po-next">▶</button></div><div id="po-main"></div>' +
        '<div style="font-size:.72rem;color:var(--muted);margin-top:.4rem">Trascina una lezione per spostarla (anche su un altro giorno), tira il bordo alto/basso per cambiarne la durata (passi da 30 min; le lezioni vicine vengono spinte). Tocca un buco libero per aggiungere una lezione, ⚙️ per cambiare l\'orario di una giornata. Su telefono: tieni premuto per trascinare.</div>';
      var main = $id("po-main");
      main.addEventListener("pointerdown", onDown); main.addEventListener("pointermove", onMove, { passive: false });
      main.addEventListener("pointerup", onUp); main.addEventListener("pointercancel", onUp);
      main.addEventListener("click", function (e) {
        if (PO.vista === "mese") {
          var ch = e.target.closest(".pm-l");
          if (ch) { var gg = PO.giorni.filter(function (x) { return x.data === ch.dataset.d; })[0]; if (gg) apriLezione(gg, +ch.dataset.i); return; }
          var c = e.target.closest(".pm-c");
          if (c) { PO.vista = "sett"; PO.wk = lunedi(c.dataset.d); segnaVista(); carica(); }
          return;
        }
        if (e.target.closest("[data-fin]")) { var g = dayOf(e.target); if (g) apriFinestra(g); return; }
        onClickBody(e);
      });
      $id("po-anni").addEventListener("click", function (e) { var a = e.target.dataset.a; if (a && a !== PO.ann) { PO.ann = a; PO.giorni = []; segna(); carica(); } });
      $id("po-oggi").onclick = function () { PO.wk = lunedi(oggiISO()); PO.mese = meseDi(oggiISO()); carica(); };
      $id("po-prev").onclick = function () { if (PO.vista === "mese") spostaMese(-1); else PO.wk = spostaSett(PO.wk, -7); carica(); };
      $id("po-next").onclick = function () { if (PO.vista === "mese") spostaMese(1); else PO.wk = spostaSett(PO.wk, 7); carica(); };
      $id("po-vista").addEventListener("click", function (e) {
        var v = e.target.dataset.v; if (!v || v === PO.vista) return;
        if (v === "mese") PO.mese = meseDi(spostaSett(PO.wk || lunedi(oggiISO()), 3));
        else { var o = oggiISO(); PO.wk = meseDi(o) === PO.mese ? lunedi(o) : lunedi(PO.mese); }
        PO.vista = v; segnaVista(); carica();
      });
      $id("po-des").onclick = function () { if (window.apriDesiderata) window.apriDesiderata(PO.ann); }; $id("po-pdf").onclick = apriPDF; $id("po-undo").onclick = annulla; $id("po-mo").onclick = function () { apriMonteOrePO(false); };
      $id("po-we").onchange = function () { PO.weekend = this.checked; disegna(); };
      document.addEventListener("keydown", function (e) { if ((e.ctrlKey || e.metaKey) && e.key === "z" && $id("po-main") && !/INPUT|TEXTAREA|SELECT/.test((document.activeElement || {}).tagName || "")) { e.preventDefault(); annulla(); } });
      segna(); segnaVista();
    }
    carica();
  }
  function segna() { var b = document.querySelectorAll("#po-anni button"); for (var i = 0; i < b.length; i++) b[i].classList.toggle("on", b[i].dataset.a === PO.ann); }

  // ---------- EXPORT PDF (orario di un periodo / slot liberi) ----------
  function apriPDF() {
    var oggi = oggiISO(), fine = new Date(oggi + "T12:00:00"); fine.setDate(fine.getDate() + 6);
    var fISO = fine.getFullYear() + "-" + ("0" + (fine.getMonth() + 1)).slice(-2) + "-" + ("0" + fine.getDate()).slice(-2);
    modal("<h3>📄 Esporta PDF · " + PO.ann + "° anno</h3>" +
      '<div class="form-group"><label>Cosa esportare</label><select id="pf-tipo"><option value="orario">Orario delle lezioni</option><option value="liberi">Slot liberi</option></select></div>' +
      '<div class="po-row"><div class="form-group"><label>Dal</label><input type="date" id="pf-dal" value="' + oggi + '"></div><div class="form-group"><label>Al</label><input type="date" id="pf-al" value="' + fISO + '"></div></div>' +
      '<label style="display:flex;gap:.5rem;align-items:center;text-transform:none;letter-spacing:0;font-size:.85rem;color:var(--text);margin-bottom:.9rem"><input type="checkbox" id="pf-we" style="width:auto"' + (PO.weekend ? " checked" : "") + "> Includi sabato e domenica</label>" +
      '<div id="po-err" class="alert alert-danger hide" style="margin-bottom:.6rem"></div>' +
      '<div style="display:flex;gap:.5rem"><button class="btn btn-primary" style="flex:1" id="pf-ok">📄 Genera PDF</button><button class="btn btn-outline" id="po-no">Chiudi</button></div>');
    $id("po-no").onclick = chiudiModal;
    $id("pf-ok").onclick = async function () {
      var tipo = $id("pf-tipo").value, dal = $id("pf-dal").value, al = $id("pf-al").value, we = $id("pf-we").checked, err = $id("po-err");
      if (!dal || !al || al < dal) { err.textContent = "Controlla le date: la fine deve essere uguale o dopo l'inizio."; err.classList.remove("hide"); return; }
      this.disabled = true; this.textContent = "Preparo…";
      var w = window.open("", "_blank");
      var r; try { r = await api("getPianoOrario", { annualita: PO.ann, dal: dal, al: al }); } catch (e) { r = { success: false, message: e.message }; }
      if (!r.success) { if (w) w.close(); err.textContent = r.message || "Errore"; err.classList.remove("hide"); this.disabled = false; this.textContent = "📄 Genera PDF"; return; }
      var gs = r.giorni.filter(function (g) { if (g.data < dal || g.data > al) return false; var dw = new Date(g.data + "T12:00:00").getDay(); return we || (dw >= 1 && dw <= 5) || g.lezioni.length; });
      if (!w) { err.textContent = "Il browser ha bloccato la finestra: consenti i popup e riprova."; err.classList.remove("hide"); this.disabled = false; this.textContent = "📄 Genera PDF"; return; }
      costruisciPDF(w, tipo, gs, dal, al); chiudiModal();
    };
  }

  function costruisciPDF(w, tipo, gs, dal, al) {
    var it = function (s) { return s.split("-").reverse().join("/"); }, tot = 0, righe = "", vuoto = true;
    gs.forEach(function (g) {
      var d = new Date(g.data + "T12:00:00"), lab = ["Domenica", "Lunedì", "Martedì", "Mercoledì", "Giovedì", "Venerdì", "Sabato"][d.getDay()] + " " + it(g.data);
      var voci = [];
      if (tipo === "orario") {
        g.lezioni.forEach(function (l) {
          tot += l.alleMin - l.dalleMin;
          voci.push('<tr><td class="o">' + hh(l.dalleMin) + "–" + hh(l.alleMin) + "</td><td>" + E(l.modulo) + "</td><td>" + E(l.docente) + "</td><td>" + E(l.ambiente) + "</td><td>" + E(l.note) + '</td><td class="c">' + (l.confermato ? "✓" : "") + "</td></tr>");
        });
      } else {
        var cur = g.finestraDal;
        g.lezioni.forEach(function (l) { if (l.dalleMin > cur) voci.push([cur, l.dalleMin]); cur = Math.max(cur, l.alleMin); });
        if (cur < g.finestraAl) voci.push([cur, g.finestraAl]);
        voci = voci.map(function (v) { tot += v[1] - v[0]; return '<tr><td class="o">' + hh(v[0]) + "–" + hh(v[1]) + '</td><td colspan="4">Libero · ' + fmtH(v[1] - v[0]) + ' h</td><td class="c"></td></tr>'; });
      }
      if (!voci.length) return;
      vuoto = false;
      righe += '<tr class="g"><td colspan="6">' + lab + "</td></tr>" + voci.join("");
    });
    var titolo = (tipo === "orario" ? "Orario" : "Slot liberi") + " · " + PO.ann + "° anno";
    var html = '<!DOCTYPE html><html><head><meta charset="UTF-8"><title>' + titolo + " · " + it(dal) + " – " + it(al) + "</title><style>" +
      "body{font-family:Arial,sans-serif;font-size:10px;margin:12mm 10mm}.h{display:flex;align-items:center;gap:14px;border-bottom:2px solid #0a3d8f;padding-bottom:8px;margin-bottom:12px}.h img{height:46px}" +
      "h1{margin:0;font-size:14px;color:#0a3d8f}h2{margin:2px 0 0;font-size:10px;color:#555;font-weight:normal}table{width:100%;border-collapse:collapse}" +
      "th{background:#0a3d8f;color:#fff;padding:3px 5px;text-align:left;font-size:9px}td{padding:3px 5px;border:1px solid #dde}td.o{font-weight:700;color:#1a6fcd;white-space:nowrap;width:80px}td.c{text-align:center;width:20px}" +
      "tr.g td{background:#e8eef8;font-weight:700;color:#0a3d8f;border-color:#c0c8e0}tr{page-break-inside:avoid}@media print{@page{size:A4 landscape;margin:8mm}}</style></head><body>" +
      '<div class="h"><img src="https://raw.githubusercontent.com/slammix1559/ITS/main/logoITS.png" onerror="this.style.display=\'none\'"><div><h1>' + titolo + "</h1><h2>ITS Meccanica e Meccatronica Lombardia · " + it(dal) + " – " + it(al) + " · totale " + fmtH(tot) + " h</h2></div></div>" +
      (vuoto ? "<p>Nessun dato nel periodo scelto.</p>" : "<table><thead><tr><th>Orario</th><th>Unità formativa</th><th>Docente</th><th>Aula</th><th>Note</th><th>✓</th></tr></thead><tbody>" + righe + "</tbody></table>") +
      '<p style="margin-top:10px;font-size:8px;color:#999">Generato il ' + new Date().toLocaleDateString("it-IT") + " · ITSApp</p></body></html>";
    w.document.write(html); w.document.close(); setTimeout(function () { w.print(); }, 500);
  }

  // Sostituisce le funzioni della vecchia vista
  window.renderGOPianifica = render;
  window.apriMonteOre = function () { return apriMonteOrePO(false); };
})();
