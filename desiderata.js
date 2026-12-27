/* desiderata.js — richieste orarie strutturate dei docenti (ITSApp)
   Docente: form "Desiderata orario" con più fasce/vincoli per UF. Coordinatore: pannello in Pianifica. */
(function () {
  "use strict";
  if (typeof document === "undefined") return;
  var GG = [["LUN", "Lun"], ["MAR", "Mar"], ["MER", "Mer"], ["GIO", "Gio"], ["VEN", "Ven"]], STEP = 30;
  var hh = function (m) { return ("0" + Math.floor(m / 60)).slice(-2) + ":" + ("0" + (m % 60)).slice(-2); };
  var $d = function (i) { return document.getElementById(i); };
  var E = function (s) { return String(s == null ? "" : s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;"); };
  var ufCache = {};

  function css() {
    if ($d("ds-css")) return;
    var s = document.createElement("style"); s.id = "ds-css";
    s.textContent = ".ds-modal{position:fixed;inset:0;z-index:9100;background:rgba(0,0,0,.72);display:flex;align-items:center;justify-content:center;padding:1rem}" +
      ".ds-box{background:var(--surface);border:1px solid var(--border);border-radius:16px;width:100%;max-width:560px;max-height:92vh;overflow-y:auto;padding:1.1rem}" +
      ".ds-box h3{font-size:1rem;margin-bottom:.8rem}.ds-fascia{border:1px solid var(--border);border-radius:12px;padding:.65rem;margin-bottom:.6rem;background:var(--surface2)}" +
      ".ds-gg{display:flex;gap:.3rem;flex-wrap:wrap;margin-bottom:.5rem}.ds-gg button{border:1px solid var(--border);background:transparent;color:var(--muted);border-radius:999px;padding:.3rem .7rem;font-size:.78rem;cursor:pointer}" +
      ".ds-gg button.on{background:var(--accent);border-color:var(--accent);color:#fff}.ds-r{display:grid;grid-template-columns:1fr 1fr;gap:.5rem}.ds-r3{display:grid;grid-template-columns:1fr 1fr 1fr;gap:.5rem}" +
      ".ds-card{background:var(--surface);border:1px solid var(--border);border-radius:12px;padding:.7rem .85rem;margin-bottom:.6rem}.ds-card small{color:var(--muted)}" +
      ".ds-tag{display:inline-block;background:rgba(59,130,246,.15);color:#93c5fd;border-radius:6px;padding:1px 7px;font-size:.7rem;margin:2px 3px 2px 0}.ds-tag.alt{background:rgba(245,158,11,.15);color:#fbbf24}";
    document.head.appendChild(s);
  }
  function modal(html, wide) {
    css(); var o = $d("ds-modal"); if (o) o.remove();
    o = document.createElement("div"); o.className = "ds-modal"; o.id = "ds-modal";
    o.innerHTML = '<div class="ds-box"' + (wide ? ' style="max-width:720px"' : "") + ">" + html + "</div>";
    o.addEventListener("pointerdown", function (e) { if (e.target === o) o.remove(); });
    document.body.appendChild(o); return o;
  }
  var chiudi = function () { var o = $d("ds-modal"); if (o) o.remove(); };
  function opt(sel, da, a, vuoto) {
    var s = vuoto ? '<option value="">' + vuoto + "</option>" : "";
    for (var m = da; m <= a; m += STEP) s += '<option value="' + m + '"' + (m === sel ? " selected" : "") + ">" + hh(m) + "</option>";
    return s;
  }
  function optDur(sel, vuoto) {
    var s = '<option value="">' + vuoto + "</option>";
    for (var m = 60; m <= 480; m += STEP) s += '<option value="' + m + '"' + (m === sel ? " selected" : "") + ">" + (m / 60).toString().replace(".", ",") + " h</option>";
    return s;
  }
  function riep(d) {
    var r = [];
    (d.fasce || []).forEach(function (f) { r.push((f.tipo === "alt" ? "Se non si può: " : "") + f.giorni.map(function (g) { return g.toLowerCase(); }).join("-") + ": " + (f.dalMin != null ? "dalle " + hh(f.dalMin) + " alle " + hh(f.alMin) : "tutto il giorno")); });
    return r;
  }

  // ---------- DOCENTE ----------
  function fasciaHTML(f) {
    f = f || { giorni: [], dalMin: 870, alMin: 1170, tipo: "pref" };
    return '<div class="ds-fascia"><div class="ds-gg">' + GG.map(function (g) { return '<button type="button" data-g="' + g[0] + '" class="' + (f.giorni.indexOf(g[0]) >= 0 ? "on" : "") + '">' + g[1] + "</button>"; }).join("") + "</div>" +
      '<div class="ds-r3"><div><label>Dalle</label><select class="ds-da">' + opt(f.dalMin, 6 * 60, 22 * 60, "Tutto il giorno") + '</select></div><div><label>Alle</label><select class="ds-a">' + opt(f.alMin, 6 * 60 + STEP, 23 * 60, "—") + '</select></div>' +
      '<div><label>Tipo</label><select class="ds-t"><option value="pref"' + (f.tipo !== "alt" ? " selected" : "") + '>Preferita</option><option value="alt"' + (f.tipo === "alt" ? " selected" : "") + '>Se non si può</option></select></div></div>' +
      '<button type="button" class="btn btn-outline btn-sm ds-x" style="margin-top:.5rem">Rimuovi fascia</button></div>';
  }

  async function apriForm(ex) {
    var d = ex ? ex.dati : { fasce: [], lezSett: {}, durata: {}, ultima: 0, stessiGiorni: false, note: "" };
    var ann = ex ? ex.annualita : "1";
    var m = modal('<h3>' + (ex ? "Modifica desiderata" : "Nuova desiderata") + "</h3>" +
      '<div class="ds-r"><div class="form-group"><label>Anno</label><select id="ds-ann"><option value="1"' + (ann === "1" ? " selected" : "") + '>1° anno</option><option value="2"' + (ann === "2" ? " selected" : "") + '>2° anno</option></select></div>' +
      '<div class="form-group"><label>Unità formativa</label><select id="ds-uf"><option>Carico…</option></select></div></div>' +
      '<label>Quando puoi (puoi aggiungere più fasce)</label><div id="ds-fasce"></div>' +
      '<button type="button" class="btn btn-outline btn-sm" id="ds-add" style="margin-bottom:.9rem">➕ Aggiungi fascia</button>' +
      '<div class="ds-r"><div class="form-group"><label>Lezioni a settimana (min)</label><input type="number" min="0" max="5" id="ds-lmin" value="' + (d.lezSett.min || "") + '"></div><div class="form-group"><label>Lezioni a settimana (max)</label><input type="number" min="0" max="5" id="ds-lmax" value="' + (d.lezSett.max || "") + '"></div></div>' +
      '<div class="ds-r"><div class="form-group"><label>Durata lezione da</label><select id="ds-dmin">' + optDur(d.durata.min, "—") + '</select></div><div class="form-group"><label>fino a</label><select id="ds-dmax">' + optDur(d.durata.max, "—") + "</select></div></div>" +
      '<div class="form-group"><label>L\'ultima lezione deve durare</label><select id="ds-ult">' + optDur(d.ultima, "Nessun vincolo") + "</select></div>" +
      '<label style="display:flex;gap:.5rem;align-items:center;text-transform:none;letter-spacing:0;font-size:.85rem;color:var(--text);margin-bottom:.8rem"><input type="checkbox" id="ds-sg" style="width:auto"' + (d.stessiGiorni ? " checked" : "") + "> Preferibilmente sempre negli stessi giorni</label>" +
      '<div class="form-group"><label>Note (testo libero)</label><textarea id="ds-note" rows="3" style="width:100%">' + E(d.note) + "</textarea></div>" +
      '<div id="ds-err" class="alert alert-danger hide" style="margin-bottom:.6rem"></div>' +
      '<div style="display:flex;gap:.5rem"><button class="btn btn-primary" style="flex:1" id="ds-ok">💾 Salva</button><button class="btn btn-outline" id="ds-no">Annulla</button></div>');
    var box = m.firstChild, fasce = $d("ds-fasce");
    (d.fasce.length ? d.fasce : [null]).forEach(function (f) { fasce.insertAdjacentHTML("beforeend", fasciaHTML(f)); });
    $d("ds-add").onclick = function () { fasce.insertAdjacentHTML("beforeend", fasciaHTML(null)); };
    fasce.addEventListener("click", function (e) {
      var b = e.target.closest("[data-g]"); if (b) b.classList.toggle("on");
      if (e.target.classList.contains("ds-x")) e.target.closest(".ds-fascia").remove();
    });
    $d("ds-no").onclick = chiudi;
    async function caricaUF() {
      var a = $d("ds-ann").value;
      if (!ufCache[a]) { try { var r = await api("getUF", { annualita: a }); ufCache[a] = (r.uf || []).map(function (u) { return u.nome; }); } catch (e) { ufCache[a] = []; } }
      var cur = ex && ex.annualita === a ? ex.uf : "";
      $d("ds-uf").innerHTML = '<option value="">— scegli UF —</option>' + ufCache[a].map(function (n) { return '<option value="' + E(n) + '"' + (cur && n.slice(0, 4) === String(cur).slice(0, 4) ? " selected" : "") + ">" + E(n) + "</option>"; }).join("");
    }
    $d("ds-ann").onchange = caricaUF; await caricaUF();
    $d("ds-ok").onclick = async function () {
      var err = $d("ds-err"), fs = [];
      [].forEach.call(fasce.querySelectorAll(".ds-fascia"), function (el) {
        var gg = [].map.call(el.querySelectorAll("[data-g].on"), function (b) { return b.dataset.g; });
        if (!gg.length) return;
        var da = el.querySelector(".ds-da").value, a = el.querySelector(".ds-a").value;
        fs.push({ giorni: gg, dalMin: da === "" ? null : +da, alMin: da === "" || a === "" ? null : +a, tipo: el.querySelector(".ds-t").value });
      });
      var uf = $d("ds-uf").value;
      if (!uf) { err.textContent = "Scegli l'unità formativa."; err.classList.remove("hide"); return; }
      var btn = this; btn.disabled = true;
      var r = await api("salvaDesiderata", { annualita: $d("ds-ann").value, uf: uf, fasce: fs, lezSett: { min: +$d("ds-lmin").value || 0, max: +$d("ds-lmax").value || 0 },
        durata: { min: +$d("ds-dmin").value || 0, max: +$d("ds-dmax").value || 0 }, ultima: +$d("ds-ult").value || 0, stessiGiorni: $d("ds-sg").checked, note: $d("ds-note").value });
      btn.disabled = false;
      if (!r.success) { err.textContent = r.message || "Errore"; err.classList.remove("hide"); return; }
      chiudi(); caricaMie();
    };
  }

  async function caricaMie() {
    var c = $d("ds-mie"); if (!c) return;
    c.innerHTML = '<div style="text-align:center;padding:.8rem"><div class="spinner"></div></div>';
    var r = await api("getDesiderata", {});
    if (!r.success) { c.innerHTML = '<div class="alert alert-danger">' + E(r.message || "Errore") + "</div>"; return; }
    window._dsMie = r.desiderata;
    c.innerHTML = r.desiderata.length ? r.desiderata.map(function (x, i) {
      return '<div class="ds-card"><div style="display:flex;gap:.5rem;align-items:flex-start"><div style="flex:1"><b style="font-size:.85rem">' + E(x.uf) + '</b> <small>· ' + x.annualita + '° anno</small><div style="font-size:.78rem;margin-top:.25rem">' + E(x.riepilogo) + '</div></div>' +
        '<button class="btn btn-outline btn-sm" data-e="' + i + '">✎</button><button class="btn btn-outline btn-sm" data-d="' + x.id + '">✕</button></div></div>';
    }).join("") : '<div class="text-muted" style="font-size:.82rem;padding:.4rem 0">Nessuna desiderata inserita.</div>';
  }

  function montaDocente() {
    var pane = $d("pane-disponibilita-docente"); if (!pane || $d("ds-box-doc")) return;
    css();
    var w = document.createElement("div"); w.id = "ds-box-doc"; w.style.marginBottom = "1.4rem";
    w.innerHTML = '<div class="section-title">📝 Desiderata orario</div><div style="font-size:.78rem;color:var(--muted);margin-bottom:.6rem">Una richiesta per ogni unità formativa: più fasce orarie, lezioni a settimana, durata e note.</div>' +
      '<button class="btn btn-primary btn-sm" id="ds-nuova" style="margin-bottom:.7rem">➕ Nuova desiderata</button><div id="ds-mie"></div>';
    var h = pane.querySelector(".page-header"); if (h) h.insertAdjacentElement("afterend", w); else pane.prepend(w);
    $d("ds-nuova").onclick = function () { apriForm(null); };
    w.addEventListener("click", async function (e) {
      var b = e.target.closest("[data-e]"), x = e.target.closest("[data-d]");
      if (b) apriForm(window._dsMie[+b.dataset.e]);
      if (x && confirm("Eliminare questa desiderata?")) { await api("eliminaDesiderata", { id: x.dataset.d }); caricaMie(); }
    });
    caricaMie();
  }

  var orig = window.renderDisponibilitaDocente;
  if (typeof orig === "function") window.renderDisponibilitaDocente = async function () { var r = await orig.apply(this, arguments); montaDocente(); return r; };

  // ---------- COORDINATORE (usato da Pianifica) ----------
  async function pannello(ann) {
    var m = modal('<div style="text-align:center;padding:1.5rem"><div class="spinner"></div></div>', true), box = m.firstChild;
    var r = await api("getDesiderata", { annualita: ann });
    if (!r.success) { box.innerHTML = '<div class="alert alert-danger">' + E(r.message || "Errore") + '</div><button class="btn btn-outline" id="ds-no">Chiudi</button>'; $d("ds-no").onclick = chiudi; return; }
    var per = {}; r.desiderata.forEach(function (x) { (per[x.uf] = per[x.uf] || []).push(x); });
    var ufs = Object.keys(per).sort();
    var testo = ufs.map(function (u) { return per[u].map(function (x) { return x.nome + " " + u + ":\n" + x.riepilogo.split(" · ").join("\n"); }).join("\n\n"); }).join("\n\n");
    box.innerHTML = "<h3>📝 Desiderata docenti · " + ann + '° anno</h3>' +
      (ufs.length ? ufs.map(function (u) {
        return per[u].map(function (x) {
          var d = x.dati || {};
          var tag = riep(d).map(function (t) { return '<span class="ds-tag' + (t.indexOf("Se non") === 0 ? " alt" : "") + '">' + E(t) + "</span>"; }).join("");
          var l = d.lezSett || {}, du = d.durata || {}, ex = [];
          if (l.min || l.max) ex.push((l.min && l.max && l.min !== l.max ? l.min + "–" + l.max : (l.max || l.min)) + " lez./sett.");
          if (du.min || du.max) ex.push("da " + ((du.min || du.max) / 60) + (du.max && du.max !== du.min ? "–" + du.max / 60 : "") + " h");
          if (d.ultima) ex.push("ultima da " + d.ultima / 60 + " h");
          if (d.stessiGiorni) ex.push("stessi giorni");
          return '<div class="ds-card"><div style="display:flex;gap:.5rem"><div style="flex:1"><b style="font-size:.85rem">' + E(x.nome) + '</b> <small>' + E(u) + "</small></div><small>" + E(x.aggiornato) + '</small><button class="btn btn-outline btn-sm" data-d="' + x.id + '">✕</button></div>' +
            '<div style="margin-top:.35rem">' + tag + ex.map(function (t) { return '<span class="ds-tag">' + E(t) + "</span>"; }).join("") + "</div>" + (d.note ? '<div style="font-size:.78rem;color:var(--muted);margin-top:.25rem">' + E(d.note) + "</div>" : "") + "</div>";
        }).join("");
      }).join("") : '<div class="text-muted" style="padding:1rem;text-align:center">Nessuna desiderata per questo anno.</div>') +
      '<div style="display:flex;gap:.5rem;margin-top:.6rem"><button class="btn btn-outline btn-sm" id="ds-cp">📋 Copia come testo</button><button class="btn btn-outline btn-sm" id="ds-no" style="margin-left:auto">Chiudi</button></div>';
    $d("ds-no").onclick = chiudi;
    $d("ds-cp").onclick = function () { (navigator.clipboard ? navigator.clipboard.writeText(testo) : Promise.reject()).then(function () { this.textContent = "✓ Copiato"; }.bind(this)).catch(function () { }); };
    box.addEventListener("click", async function (e) {
      var x = e.target.closest("[data-d]"); if (x && confirm("Eliminare questa desiderata?")) { await api("eliminaDesiderata", { id: x.dataset.d }); pannello(ann); }
    });
  }
  window.apriDesiderata = pannello;
})();
