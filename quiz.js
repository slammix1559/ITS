/* quiz.js - Quiz live per l'Aula virtuale (ITSApp). Caricato da aula.html dopo lo script principale. */
(function () {
  "use strict";
  var QZ = window.QZ = {};
  var TIPI = { scelta: "Scelta singola", multipla: "Scelta multipla", vf: "Vero / Falso", completa: "Completamento", aperta: "Risposta aperta" };
  var URL_XLSX = "https://cdnjs.cloudflare.com/ajax/libs/xlsx/0.18.5/xlsx.full.min.js";
  var URL_MAMMOTH = "https://cdnjs.cloudflare.com/ajax/libs/mammoth/1.6.0/mammoth.browser.min.js";
  var URL_DOCX = "https://cdn.jsdelivr.net/npm/docx@8.5.0/build/index.umd.js";
  var _libs = {};
  function lib(url) {
    if (_libs[url]) return _libs[url];
    _libs[url] = new Promise(function (res, rej) {
      var s = document.createElement("script"); s.src = url; s.onload = res;
      s.onerror = function () { delete _libs[url]; rej(new Error("Impossibile caricare uno strumento di importazione. Controlla la connessione.")); };
      document.head.appendChild(s);
    });
    return _libs[url];
  }
  var Eh = function (s) { return esc(s); };

  /* ───────────── PARSER (Word / Excel) ───────────── */
  function numPt(s) { var n = parseFloat(String(s).replace(",", ".")); return isNaN(n) || n <= 0 ? 1 : n; }
  function normTipo(t) {
    t = String(t || "").toLowerCase().trim();
    if (!t) return "";
    if (/^(v\s*\/?\s*f|vero|vf)/.test(t)) return "vf";
    if (/multipl/.test(t)) return "multipla";
    if (/complet/.test(t)) return "completa";
    if (/apert|libera|testo/.test(t)) return "aperta";
    if (/scelta|singol|chiusa/.test(t)) return "scelta";
    return "";
  }
  function costruisci(r, warn) {
    var tipo = normTipo(r.tipo), opts = r.opts.filter(function (o) { return o.t; }), ans = String(r.ans || "").trim();
    var q = { tipo: "scelta", testo: String(r.testo || "").trim(), punti: numPt(r.punti) };
    var etichetta = "Domanda " + r.n;
    if (!q.testo) { warn(etichetta + ": testo mancante."); return null; }
    if (opts.length) {
      if (ans) {
        var toks = ans.split(/[\s,;\/+&]+/).filter(function (t) { return t && (ans.length === 1 || (t.toLowerCase() !== "e" && t.toLowerCase() !== "ed")); });
        if (toks.length && toks.every(function (t) { return /^[A-Ja-j]$/.test(t); })) {
          opts.forEach(function (o) { o.ok = false; });
          toks.forEach(function (t) { var i = t.toUpperCase().charCodeAt(0) - 65; if (opts[i]) opts[i].ok = true; });
        } else {
          var tn = ans.toLowerCase();
          opts.forEach(function (o) { if (o.t.toLowerCase() === tn) o.ok = true; });
        }
      }
      var isVF = opts.length === 2 && /^vero$/i.test(opts[0].t) && /^falso$/i.test(opts[1].t);
      if (tipo === "vf" || isVF) {
        q.tipo = "vf"; var v = !!opts[0].ok;
        if (!opts[0].ok && !opts[1].ok) warn(etichetta + ": indica se è Vero o Falso.");
        q.opzioni = [{ t: "Vero", ok: v }, { t: "Falso", ok: !v }];
      } else {
        var nok = opts.filter(function (o) { return o.ok; }).length;
        q.tipo = (tipo === "multipla" || nok > 1) ? "multipla" : "scelta";
        q.opzioni = opts.map(function (o) { return { t: o.t, ok: !!o.ok }; });
        if (!nok) warn(etichetta + ": manca la risposta corretta (nell'editor puoi indicarla).");
        if (opts.length < 2) warn(etichetta + ": servono almeno 2 risposte.");
      }
    } else if (tipo === "vf" || /^(vero|falso|v|f)$/i.test(ans)) {
      q.tipo = "vf"; var vv = /^(vero|v)$/i.test(ans);
      if (!ans) warn(etichetta + ": indica se è Vero o Falso.");
      q.opzioni = [{ t: "Vero", ok: vv }, { t: "Falso", ok: !vv }];
    } else if (tipo === "aperta" || !ans) {
      q.tipo = "aperta";
    } else {
      q.tipo = "completa";
      q.risposte = ans.split(/\s*[|;]\s*/).filter(Boolean);
    }
    return q;
  }
  var RE_PT = /\[\s*(\d+(?:[.,]\d+)?)\s*(?:pt|punti|punto|p)\.?\s*\]|\(\s*(\d+(?:[.,]\d+)?)\s*(?:pt|punti|punto)\.?\s*\)/i;
  function qzParseText(txt) {
    var out = [], warn = [], w = function (m) { warn.push(m); };
    var lines = String(txt || "").replace(/\u00a0/g, " ").split(/\r?\n/).map(function (l) { return l.trim(); });
    var inizio = -1;
    lines.forEach(function (l, i) { if (inizio < 0 && /^=+\s*domande\s*=+$/i.test(l)) inizio = i; });
    if (inizio >= 0) lines = lines.slice(inizio + 1);
    var cur = null, n = 0;
    function chiudi() { if (cur) { var q = costruisci(cur, w); if (q) out.push(q); } cur = null; }
    lines.forEach(function (l) {
      if (!l) return;
      var m;
      if ((m = l.match(/^(\d{1,3})\s*[.)\-:]\s*(.+)$/))) {
        chiudi(); n++;
        cur = { n: n, tipo: "", testo: m[2], punti: 1, opts: [], ans: "" };
        var mp = cur.testo.match(RE_PT);
        if (mp) { cur.punti = mp[1] || mp[2]; cur.testo = cur.testo.replace(RE_PT, "").trim(); }
        return;
      }
      if (!cur) { return; }
      if ((m = l.match(/^(?:rispost[ae]|soluzion[ei]|corrett[ae])(?:\s+corrett[ae])?\s*[:=]\s*(.*)$/i))) { cur.ans = m[1]; return; }
      if ((m = l.match(/^(?:punti|punteggio)\s*[:=]\s*(\d+(?:[.,]\d+)?)/i))) { cur.punti = m[1]; return; }
      if ((m = l.match(/^tipo\s*[:=]\s*(.+)$/i))) { cur.tipo = m[1]; return; }
      if ((m = l.match(/^(\*?)\s*([A-Ja-j])\s*[.)]\s*(.*)$/)) && !cur.ans) {
        var t = m[3].trim(), ok = m[1] === "*";
        if (/^\*/.test(t)) { ok = true; t = t.replace(/^\*\s*/, ""); }
        if (/\*$/.test(t)) { ok = true; t = t.replace(/\s*\*$/, ""); }
        cur.opts.push({ t: t, ok: ok });
        return;
      }
      if (!cur.opts.length && !cur.ans) { cur.testo += "\n" + l; var mp2 = cur.testo.match(RE_PT); if (mp2) { cur.punti = mp2[1] || mp2[2]; cur.testo = cur.testo.replace(RE_PT, "").trim(); } return; }
      w("Riga non riconosciuta (dopo la domanda " + cur.n + "): " + l.substring(0, 60));
    });
    chiudi();
    return { domande: out, avvisi: warn };
  }
  function qzParseRows(rows) {
    var out = [], warn = [], w = function (m) { warn.push(m); };
    var h = -1;
    for (var i = 0; i < Math.min(rows.length, 15); i++) {
      if (rows[i].some(function (c) { return /^\s*(domanda|testo)/i.test(String(c)); })) { h = i; break; }
    }
    var col = { tipo: 0, domanda: 1, punti: 2, opz: [3, 4, 5, 6, 7, 8, 9, 10], corr: 11 };
    if (h >= 0) {
      col = { tipo: -1, domanda: -1, punti: -1, opz: [], corr: -1 };
      rows[h].forEach(function (c, j) {
        var s = String(c).trim().toLowerCase(), m;
        if (/^tipo/.test(s)) col.tipo = j;
        else if (/^(domanda|testo)/.test(s)) col.domanda = j;
        else if (/^punt/.test(s)) col.punti = j;
        else if (/corrett|soluzion/.test(s)) col.corr = j;
        else if ((m = s.match(/^(?:opzione|risposta|scelta)?\s*([a-j])$/))) col.opz[m[1].charCodeAt(0) - 97] = j;
      });
      if (col.domanda < 0) { w("Colonna \"Domanda\" non trovata."); return { domande: [], avvisi: warn }; }
    }
    var n = 0;
    rows.slice(h + 1).forEach(function (r) {
      var testo = String(r[col.domanda] === undefined ? "" : r[col.domanda]).trim();
      if (!testo) return;
      n++;
      var opts = [];
      for (var k = 0; k < col.opz.length; k++) {
        var j = col.opz[k]; if (j === undefined || j < 0) continue;
        var t = String(r[j] === undefined ? "" : r[j]).trim();
        if (t) opts[k] = { t: t, ok: false };
      }
      var o2 = [], idx = {};
      opts.forEach(function (o, k) { if (o) { idx[k] = o2.length; o2.push(o); } });
      var ans = String(col.corr >= 0 && r[col.corr] !== undefined ? r[col.corr] : "").trim();
      var tipo = col.tipo >= 0 ? r[col.tipo] : "";
      var pt = col.punti >= 0 ? r[col.punti] : 1;
      if (o2.length && ans && opts.length > o2.length) {
        // lettere riferite alle colonne originali: mappa sugli indici compattati
        var toks = ans.split(/[\s,;\/+&]+/).filter(function (t) { return t && (ans.length === 1 || (t.toLowerCase() !== "e" && t.toLowerCase() !== "ed")); });
        if (toks.length && toks.every(function (t) { return /^[A-Ja-j]$/.test(t); })) {
          toks.forEach(function (t) { var i2 = idx[t.toUpperCase().charCodeAt(0) - 65]; if (i2 !== undefined) o2[i2].ok = true; });
          ans = "";
        }
      }
      var q = costruisci({ n: n, tipo: tipo, testo: testo, punti: pt === "" ? 1 : pt, opts: o2, ans: ans }, w);
      if (q) out.push(q);
    });
    return { domande: out, avvisi: warn };
  }
  QZ.parseText = qzParseText; QZ.parseRows = qzParseRows;

  /* ───────────── MODELLI ───────────── */
  QZ.modelloExcel = async function () {
    try {
      await lib(URL_XLSX);
      var ist = [
        ["COME COMPILARE IL FILE"],
        [""],
        ["Compila il foglio \"Domande\": una riga per ogni domanda. Puoi cancellare le righe di esempio."],
        ["Tipo: scelta (una sola risposta giusta), multipla (più risposte giuste), vf (vero/falso), completa (risposta scritta breve), aperta (correzione a mano)."],
        ["Se lasci vuoto il tipo, lo capisce da solo: con le risposte A, B, C... è a scelta; senza risposte e con una soluzione è a completamento; senza soluzione è aperta."],
        ["Punti: il valore della domanda (se vuoto vale 1)."],
        ["A..F: il testo delle risposte. Le domande possono essere in qualsiasi ordine e le risposte pure: durante il test l'ordine viene mescolato per ogni studente."],
        ["Corrette: la/le lettere giuste (es. B oppure A,C). Per vero/falso scrivi Vero o Falso. Per il completamento scrivi le risposte accettate separate da | (es. 3,5|3.5)."],
        ["Le domande aperte non hanno una soluzione: le correggi tu e assegni i punti."]
      ];
      var dom = [
        ["Tipo", "Domanda", "Punti", "A", "B", "C", "D", "E", "F", "Corrette"],
        ["scelta", "Quale grandezza si misura in Ampere?", 2, "Tensione", "Corrente", "Resistenza", "Potenza", "", "", "B"],
        ["multipla", "Quali di questi sono materiali ferromagnetici?", 3, "Ferro", "Rame", "Nichel", "Alluminio", "", "", "A,C"],
        ["vf", "Un motore asincrono trifase ruota alla velocità di sincronismo.", 1, "", "", "", "", "", "", "Falso"],
        ["completa", "Quanto vale la tensione di fase di una rete trifase 400 V (arrotondata, in V)?", 2, "", "", "", "", "", "", "230|231"],
        ["aperta", "Descrivi il principio di funzionamento del trasformatore.", 5, "", "", "", "", "", "", ""]
      ];
      var wb = XLSX.utils.book_new();
      var w1 = XLSX.utils.aoa_to_sheet(dom); w1["!cols"] = [{ wch: 10 }, { wch: 60 }, { wch: 7 }, { wch: 22 }, { wch: 22 }, { wch: 22 }, { wch: 22 }, { wch: 18 }, { wch: 18 }, { wch: 14 }];
      var w2 = XLSX.utils.aoa_to_sheet(ist); w2["!cols"] = [{ wch: 140 }];
      XLSX.utils.book_append_sheet(wb, w1, "Domande"); XLSX.utils.book_append_sheet(wb, w2, "Istruzioni");
      XLSX.writeFile(wb, "Modello_quiz.xlsx");
    } catch (e) { toast(e.message, "err"); }
  };
  QZ.modelloWord = async function () {
    try {
      await lib(URL_DOCX);
      var D = window.docx, P = function (t, o) { o = o || {}; return new D.Paragraph({ spacing: { after: o.after === undefined ? 80 : o.after }, children: [new D.TextRun({ text: t, bold: !!o.b, size: o.size || 22, color: o.color })] }); };
      var righe = [
        P("MODELLO QUIZ", { b: true, size: 32, after: 160 }),
        P("Come compilare il file", { b: true, size: 26 }),
        P("1. Scrivi ogni domanda su una riga che inizia con il numero e un punto (1. 2. 3. ...). Scrivi i numeri a mano: non usare l'elenco numerato automatico di Word."),
        P("2. Sotto la domanda scrivi le risposte, una per riga, con la lettera (A) B) C) ...). Metti un asterisco * davanti alla risposta giusta. Con più asterischi la domanda diventa a risposta multipla."),
        P("3. Punti: scrivili in fondo alla domanda tra parentesi quadre, per esempio [3 pt]. Se non li scrivi la domanda vale 1 punto."),
        P("4. Vero/falso: scrivi la riga Risposta: Vero (oppure Falso) sotto la domanda."),
        P("5. Completamento: scrivi la riga Risposta: seguita dalle risposte accettate, separate da | (esempio: Risposta: 230|231)."),
        P("6. Domanda aperta: non scrivere nessuna risposta, la correggi tu."),
        P("7. L'ordine di domande e risposte non conta: durante il test vengono mescolate per ogni studente."),
        P("8. Le righe sopra la scritta DOMANDE vengono ignorate: puoi lasciarle o cancellarle.", { after: 200 }),
        P("=== DOMANDE ===", { b: true, size: 26, after: 160 }),
        P("1. Quale grandezza si misura in Ampere? [2 pt]"),
        P("A) Tensione"), P("*B) Corrente"), P("C) Resistenza"), P("D) Potenza", { after: 160 }),
        P("2. Quali di questi sono materiali ferromagnetici? [3 pt]"),
        P("*A) Ferro"), P("B) Rame"), P("*C) Nichel"), P("D) Alluminio", { after: 160 }),
        P("3. Un motore asincrono trifase ruota alla velocità di sincronismo. [1 pt]"),
        P("Risposta: Falso", { after: 160 }),
        P("4. Quanto vale la tensione di fase di una rete trifase 400 V (in V, arrotondata)? [2 pt]"),
        P("Risposta: 230|231", { after: 160 }),
        P("5. Descrivi il principio di funzionamento del trasformatore. [5 pt]")
      ];
      var doc = new D.Document({ sections: [{ children: righe }] });
      var blob = await D.Packer.toBlob(doc);
      var a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = "Modello_quiz.docx";
      document.body.appendChild(a); a.click(); setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 2000);
    } catch (e) { toast(e.message, "err"); }
  };
  async function leggiFile(file) {
    var nome = String(file.name || "").toLowerCase();
    var buf = await file.arrayBuffer();
    if (/\.docx$/.test(nome)) {
      await lib(URL_MAMMOTH);
      var r = await window.mammoth.extractRawText({ arrayBuffer: buf });
      return qzParseText(r.value);
    }
    if (/\.(xlsx|xls|csv)$/.test(nome)) {
      await lib(URL_XLSX);
      var wb = window.XLSX.read(buf, { type: "array" });
      var nm = wb.SheetNames.filter(function (n) { return /domand/i.test(n); })[0] || wb.SheetNames[0];
      var rows = window.XLSX.utils.sheet_to_json(wb.Sheets[nm], { header: 1, defval: "" });
      return qzParseRows(rows);
    }
    throw new Error("Formato non supportato: usa un file Word (.docx) o Excel (.xlsx).");
  }

  /* ───────────── RIQUADRO NELL'AULA (scheda Compiti) ───────────── */
  var _box = null;
  function statoBadgeSess(s) {
    if (s === "ATTESA") return '<span class="badge badge-yellow">In attesa</span>';
    if (s === "APERTA") return '<span class="badge badge-blue">In corso</span>';
    return '<span class="badge badge-gray">Chiuso</span>';
  }
  async function caricaBox(silenzioso) {
    var el = $("qz-box"); if (!el) return;
    var aulaId = el.getAttribute("data-aula");
    try {
      var r = await api("qzGetQuiz", { aulaId: aulaId });
      if (!$("qz-box")) return;
      _box = r; disegnaBox(aulaId);
    } catch (e) { if (!silenzioso) el.innerHTML = '<div class="text-muted" style="font-size:.8rem">Quiz non disponibili: ' + Eh(e.message) + "</div>"; }
  }
  function disegnaBox(aulaId) {
    var el = $("qz-box"); if (!el || !_box) return;
    var r = _box, h = "";
    if (r.gestisce) {
      h += '<div class="qz-box"><div class="qz-bh"><div class="section-title" style="margin:0">&#129513; Quiz live</div><button class="btn btn-primary btn-sm" onclick="location.hash=\'#quiz-edit=new:' + Eh(aulaId) + '\'">&#10133; Nuovo quiz</button></div>';
      if (!r.quiz.length) h += '<div class="text-muted" style="font-size:.85rem;padding:.4rem 0">Nessun quiz. Creane uno o importalo da Word/Excel.</div>';
      r.quiz.forEach(function (q) {
        var att = r.sessioni.filter(function (s) { return s.quizId === q.id && s.stato !== "CHIUSA"; })[0];
        h += '<div class="qz-item"><div style="flex:1;min-width:0"><div class="qz-t">' + Eh(q.titolo) + '</div><div class="qz-m">' + q.nDomande + " domande · " + (Math.round(q.punti * 100) / 100) + " punti" + (q.impostazioni.durataMin ? " · " + q.impostazioni.durataMin + " min" : "") + '</div></div>' +
          (att ? '<button class="btn btn-success btn-sm" onclick="location.hash=\'#quiz-live=' + Eh(att.id) + '\'">Vai alla sessione</button>' :
            '<button class="btn btn-success btn-sm" onclick="QZ.avvia(\'' + Eh(q.id) + '\')">&#9654; Avvia live</button>') +
          '<button class="btn btn-outline btn-sm" onclick="location.hash=\'#quiz-edit=' + Eh(q.id) + '\'">Modifica</button>' +
          '<button class="btn btn-outline btn-sm" title="Elimina" onclick="QZ.elimina(\'' + Eh(q.id) + '\')">&#128465;</button></div>';
      });
      var chiuse = r.sessioni.filter(function (s) { return s.stato === "CHIUSA"; }).slice(0, 8);
      if (chiuse.length) {
        h += '<div class="qz-sub">Sessioni concluse</div>';
        chiuse.forEach(function (s) { h += '<div class="qz-item sm"><div style="flex:1;min-width:0"><div class="qz-t">' + Eh(s.titolo) + '</div><div class="qz-m">' + fmtDT(s.creata) + " · " + s.partecipanti + ' partecipanti</div></div><button class="btn btn-outline btn-sm" onclick="location.hash=\'#quiz-live=' + Eh(s.id) + '\'">Risultati e voti</button></div>'; });
      }
      h += "</div>";
    } else if (r.sessioni && r.sessioni.length) {
      h += '<div class="qz-box"><div class="qz-bh"><div class="section-title" style="margin:0">&#129513; Quiz</div></div>';
      r.sessioni.forEach(function (s) {
        var fin = s.miaStato === "CONSEGNATO" || s.miaStato === "AUTO";
        h += '<div class="qz-item"><div style="flex:1;min-width:0"><div class="qz-t">' + Eh(s.titolo) + '</div><div class="qz-m">' + (fin ? "Consegnato" + (s.punti !== undefined ? " · " + s.punti + "/" + s.max + " punti" : "") : s.stato === "ATTESA" ? "Il docente sta per iniziare" : "Test in corso") + '</div></div>' +
          (fin ? '<span class="badge badge-green">Consegnato</span>' :
            s.miaStato === "ATTESA" || s.miaStato === "IN_CORSO" ? '<button class="btn btn-primary btn-sm" onclick="QZ.riprendi(\'' + Eh(s.id) + '\',' + (s.blocco ? 1 : 0) + ')">Riprendi</button>' :
              '<button class="btn btn-primary btn-sm" onclick="QZ.entra(\'' + Eh(s.id) + '\',' + (s.blocco ? 1 : 0) + ')">Entra con il PIN</button>') + "</div>";
      });
      h += "</div>";
    }
    el.innerHTML = h;
  }
  QZ.avvia = async function (quizId) {
    try { var r = await api("qzAvvia", { quizId: quizId }); location.hash = "#quiz-live=" + r.id; } catch (e) { toast(e.message, "err"); }
  };
  QZ.elimina = async function (id) {
    if (!confirm("Eliminare il quiz? I risultati delle sessioni già svolte restano.")) return;
    try { await api("qzEliminaQuiz", { id: id }); toast("Quiz eliminato.", "ok"); caricaBox(); } catch (e) { toast(e.message, "err"); }
  };
  function schermoIntero() {
    var el = document.documentElement, f = el.requestFullscreen || el.webkitRequestFullscreen;
    if (!f) return Promise.resolve(false);
    try {
      var p = f.call(el, { navigationUI: "hide" });
      return Promise.resolve(p).then(function () { try { if (navigator.keyboard && navigator.keyboard.lock) navigator.keyboard.lock(["Escape"]); } catch (e) {} return true; }, function () { return false; });
    } catch (e) { return Promise.resolve(false); }
  }
  QZ.entra = function (id, blocco) {
    apriModal('<div style="text-align:center"><div style="font-size:1.1rem;font-weight:700;margin-bottom:.4rem">Inserisci il PIN</div><div class="text-muted" style="font-size:.85rem;margin-bottom:.8rem">Te lo dà il docente in aula.</div>' +
      '<input type="text" id="qz-pin" inputmode="numeric" maxlength="4" style="text-align:center;font-size:1.8rem;letter-spacing:.4rem;max-width:200px" autocomplete="off">' +
      (blocco ? '<div class="av-hint" style="margin-top:.8rem">Il test si svolge a schermo intero. Se esci dalla schermata, cambi app o riduci la finestra, l\'uscita viene registrata e dopo poche uscite il test si consegna da solo.</div>' : "") +
      '<div style="display:flex;gap:.5rem;justify-content:center;margin-top:1rem"><button class="btn btn-outline" onclick="chiudiModal()">Annulla</button><button class="btn btn-primary" id="qz-pin-ok">Entra</button></div><div id="qz-pin-err" class="alert alert-danger hide" style="margin-top:.7rem"></div></div>');
    setTimeout(function () { var i = $("qz-pin"); if (i) i.focus(); }, 50);
    $("qz-pin-ok").onclick = async function () {
      var pin = $("qz-pin").value.trim(); HD("qz-pin-err");
      if (!/^\d{4}$/.test(pin)) { $("qz-pin-err").textContent = "Il PIN ha 4 cifre."; SH("qz-pin-err"); return; }
      if (blocco) await schermoIntero();
      try { await api("qzEntra", { sessioneId: id, pin: pin }); chiudiModal(); location.hash = "#quiz-play=" + id; }
      catch (e) { $("qz-pin-err").textContent = e.message; SH("qz-pin-err"); }
    };
  };
  QZ.riprendi = async function (id, blocco) { if (blocco) await schermoIntero(); location.hash = "#quiz-play=" + id; };

  /* ───────────── EDITOR ───────────── */
  var E_ = null; // stato editor
  function nuovaDomanda(tipo) {
    var q = { tipo: tipo || "scelta", testo: "", punti: 1 };
    if (q.tipo === "scelta" || q.tipo === "multipla") q.opzioni = [{ t: "", ok: true }, { t: "", ok: false }, { t: "", ok: false }, { t: "", ok: false }];
    if (q.tipo === "vf") q.opzioni = [{ t: "Vero", ok: true }, { t: "Falso", ok: false }];
    if (q.tipo === "completa") q.risposteTxt = "";
    return q;
  }
  async function vediEditor(arg) {
    caricamento();
    try {
      var main = document.querySelector("#view-app .main"); if (main) main.classList.add("wide");
      if (arg.indexOf("new:") === 0) {
        E_ = { id: "", aulaId: arg.slice(4), titolo: "", descr: "", domande: [nuovaDomanda()], imp: { mescolaDomande: true, mescolaRisposte: true, durataMin: 0, blocco: true, maxUscite: 2, soglia: 60, mostraPunteggio: false } };
      } else {
        var r = await api("qzGetQuizDett", { id: arg });
        var q = r.quiz;
        E_ = { id: q.id, aulaId: q.aulaId, titolo: q.titolo, descr: q.descrizione || "", imp: q.impostazioni, domande: q.domande.map(function (d) {
          var x = { id: d.id, tipo: d.tipo, testo: d.testo, punti: d.punti };
          if (d.opzioni) x.opzioni = d.opzioni.map(function (o) { return { t: o.t, ok: !!o.ok }; });
          if (d.tipo === "completa") x.risposteTxt = (d.risposte || []).join(" | ");
          return x;
        }) };
      }
      disegnaEditor();
    } catch (e) { errore(e); }
  }
  function opzHtml(q, i) {
    var h = "";
    if (q.tipo === "scelta" || q.tipo === "multipla") {
      var multi = q.tipo === "multipla";
      (q.opzioni || []).forEach(function (o, j) {
        h += '<div class="qz-op"><input type="' + (multi ? "checkbox" : "radio") + '" name="qo' + i + '" ' + (o.ok ? "checked" : "") + ' onchange="QZ.edOk(' + i + "," + j + ',this.checked)" title="Risposta corretta">' +
          '<input type="text" class="qz-ot" value="' + Eh(o.t) + '" placeholder="Risposta ' + String.fromCharCode(65 + j) + '" oninput="QZ.edOpt(' + i + "," + j + ',this.value)">' +
          '<button class="btn btn-icon btn-outline" onclick="QZ.edDelOpt(' + i + "," + j + ')" title="Togli">&#10005;</button></div>';
      });
      h += '<button class="av-link-btn" onclick="QZ.edAddOpt(' + i + ')">&#10133; Aggiungi risposta</button><div class="av-hint">Spunta la risposta giusta' + (multi ? " (anche più di una)" : "") + ".</div>";
    } else if (q.tipo === "vf") {
      h += '<select onchange="QZ.edVF(' + i + ',this.value)"><option value="1"' + (q.opzioni[0].ok ? " selected" : "") + '>La frase è VERA</option><option value="0"' + (!q.opzioni[0].ok ? " selected" : "") + ">La frase è FALSA</option></select>";
    } else if (q.tipo === "completa") {
      h += '<input type="text" value="' + Eh(q.risposteTxt || "") + '" placeholder="Risposte accettate, separate da |  (es. 230|231)" oninput="QZ.edRis(' + i + ',this.value)"><div class="av-hint">Maiuscole, accenti e punteggiatura finale non contano. Per i numeri 3,5 e 3.5 sono uguali.</div>';
    } else {
      h += '<div class="av-hint">Lo studente scrive un testo libero. Lo correggi tu dopo il test, assegnando i punti.</div>';
    }
    return h;
  }
  function domHtml(q, i) {
    var n = E_.domande.length;
    return '<div class="card qz-q" id="qq-' + i + '"><div class="qz-qh"><span class="badge badge-blue">' + (i + 1) + "</span>" +
      '<select onchange="QZ.edTipo(' + i + ',this.value)">' + Object.keys(TIPI).map(function (k) { return '<option value="' + k + '"' + (q.tipo === k ? " selected" : "") + ">" + TIPI[k] + "</option>"; }).join("") + "</select>" +
      '<label class="qz-pt">Punti <input type="number" min="0.25" step="0.25" value="' + q.punti + '" oninput="QZ.edPt(' + i + ',this.value)"></label><span style="flex:1"></span>' +
      '<button class="btn btn-icon btn-outline" ' + (i === 0 ? "disabled" : "") + ' onclick="QZ.edMuovi(' + i + ',-1)" title="Su">&#8593;</button>' +
      '<button class="btn btn-icon btn-outline" ' + (i === n - 1 ? "disabled" : "") + ' onclick="QZ.edMuovi(' + i + ',1)" title="Giù">&#8595;</button>' +
      '<button class="btn btn-icon btn-outline" onclick="QZ.edDup(' + i + ')" title="Duplica">&#10697;</button>' +
      '<button class="btn btn-icon btn-outline" onclick="QZ.edDel(' + i + ')" title="Elimina">&#128465;</button></div>' +
      '<textarea rows="2" placeholder="Testo della domanda" oninput="QZ.edTesto(' + i + ',this.value)">' + Eh(q.testo) + "</textarea>" +
      '<div class="qz-body">' + opzHtml(q, i) + "</div></div>";
  }
  function totPunti() { return Math.round(E_.domande.reduce(function (s, q) { return s + (parseFloat(q.punti) || 0); }, 0) * 100) / 100; }
  function aggiornaTot() { var t = $("qz-tot"); if (t) t.textContent = E_.domande.length + " domande · " + totPunti() + " punti"; }
  function disegnaLista() { var l = $("qz-lista"); if (l) l.innerHTML = E_.domande.map(domHtml).join(""); aggiornaTot(); }
  function disegnaEditor() {
    var im = E_.imp;
    $("app").innerHTML =
      '<div class="ed-bar"><button class="btn btn-icon btn-outline" onclick="QZ.edEsci()" title="Chiudi">&#10005;</button><div class="av-ico" style="width:36px;height:36px;font-size:1rem">&#129513;</div><h3 style="flex:1">' + (E_.id ? "Modifica quiz" : "Nuovo quiz") + '</h3><button class="btn btn-primary" id="qz-salva" onclick="QZ.edSalva()">Salva</button></div>' +
      '<div class="ed-grid"><div>' +
      '<div class="card" style="margin-bottom:1rem"><div class="form-group"><label>Titolo*</label><input type="text" id="qz-titolo" maxlength="150" value="' + Eh(E_.titolo) + '" oninput="E_titolo(this.value)"></div>' +
      '<div class="form-group" style="margin:0"><label>Descrizione (facoltativa)</label><textarea id="qz-descr" rows="2" oninput="E_descr(this.value)">' + Eh(E_.descr) + "</textarea></div></div>" +
      '<div class="card qz-imp" style="margin-bottom:1rem"><div style="display:flex;gap:.5rem;flex-wrap:wrap;align-items:center"><div class="section-title" style="margin:0;flex:1">Importa le domande</div>' +
      '<button class="btn btn-outline btn-sm" onclick="$(\'qz-file\').click()">&#128193; Da Word / Excel</button><button class="btn btn-outline btn-sm" onclick="QZ.modelloWord()">&#11015; Modello Word</button><button class="btn btn-outline btn-sm" onclick="QZ.modelloExcel()">&#11015; Modello Excel</button></div>' +
      '<input type="file" id="qz-file" class="hide" accept=".docx,.xlsx,.xls,.csv" onchange="QZ.importa(this)"><div class="av-hint">Scarica un modello per vedere come scrivere il file. Le domande importate si aggiungono a quelle già presenti, e poi le puoi modificare qui.</div><div id="qz-imp-msg"></div></div>' +
      '<div id="qz-lista"></div>' +
      '<div style="display:flex;gap:.5rem;flex-wrap:wrap;margin:.5rem 0 1rem"><button class="btn btn-outline" onclick="QZ.edAgg()">&#10133; Aggiungi domanda</button><span class="text-muted" id="qz-tot" style="align-self:center;font-size:.85rem"></span></div>' +
      '</div><div class="card ed-side"><div class="section-title">Impostazioni del test</div>' +
      '<div class="form-group"><label class="qz-chk"><input type="checkbox" ' + (im.mescolaDomande ? "checked" : "") + ' onchange="E_imp(\'mescolaDomande\',this.checked)"> Mescola le domande (diverse per ogni studente)</label></div>' +
      '<div class="form-group"><label class="qz-chk"><input type="checkbox" ' + (im.mescolaRisposte ? "checked" : "") + ' onchange="E_imp(\'mescolaRisposte\',this.checked)"> Mescola le risposte</label></div>' +
      '<div class="form-group"><label>Durata massima (minuti, 0 = nessun limite)</label><input type="number" min="0" max="600" value="' + im.durataMin + '" oninput="E_imp(\'durataMin\',this.value)"></div>' +
      '<div class="form-group"><label class="qz-chk"><input type="checkbox" ' + (im.blocco ? "checked" : "") + ' onchange="E_imp(\'blocco\',this.checked)"> Blocca lo schermo (schermo intero, uscite controllate)</label></div>' +
      '<div class="form-group"><label class="qz-chk"><input type="checkbox" ' + (im.soloAvanti ? "checked" : "") + ' onchange="E_imp(\'soloAvanti\',this.checked)"> Solo avanti: dopo aver risposto non si può tornare indietro</label></div>' +
      '<div class="form-group"><label>Uscite consentite prima della consegna automatica</label><input type="number" min="0" max="20" value="' + im.maxUscite + '" oninput="E_imp(\'maxUscite\',this.value)"><div class="av-hint">0 = alla prima uscita il test si consegna da solo.</div></div>' +
      '<div class="form-group"><label>Soglia di sufficienza (%) = voto 18</label><input type="number" min="30" max="95" value="' + im.soglia + '" oninput="E_imp(\'soglia\',this.value)"><div class="av-hint">100% = 30. Sotto la soglia il voto scende in proporzione.</div></div>' +
      '<div class="form-group" style="margin:0"><label class="qz-chk"><input type="checkbox" ' + (im.mostraPunteggio ? "checked" : "") + ' onchange="E_imp(\'mostraPunteggio\',this.checked)"> Mostra agli studenti il punteggio a test chiuso</label></div>' +
      '</div></div><div id="qz-err" class="alert alert-danger hide" style="margin-top:.75rem"></div>';
    window.E_titolo = function (v) { E_.titolo = v; }; window.E_descr = function (v) { E_.descr = v; };
    window.E_imp = function (k, v) { E_.imp[k] = v; };
    disegnaLista();
  }
  function ricorda(fn) { var y = window.scrollY; fn(); disegnaLista(); window.scrollTo(0, y); }
  QZ.edTipo = function (i, t) {
    var q = E_.domande[i], vecchio = q.tipo; if (vecchio === t) return;
    var scelte = { scelta: 1, multipla: 1 };
    ricorda(function () {
      q.tipo = t;
      if (scelte[t]) {
        if (!scelte[vecchio]) q.opzioni = [{ t: "", ok: true }, { t: "", ok: false }, { t: "", ok: false }, { t: "", ok: false }];
        else if (t === "scelta") { var f = false; q.opzioni.forEach(function (o) { if (o.ok && f) o.ok = false; if (o.ok) f = true; }); }
      } else if (t === "vf") q.opzioni = [{ t: "Vero", ok: true }, { t: "Falso", ok: false }];
      else { delete q.opzioni; }
      if (t === "completa" && q.risposteTxt === undefined) q.risposteTxt = "";
    });
  };
  QZ.edPt = function (i, v) { E_.domande[i].punti = v; aggiornaTot(); };
  QZ.edTesto = function (i, v) { E_.domande[i].testo = v; };
  QZ.edOpt = function (i, j, v) { E_.domande[i].opzioni[j].t = v; };
  QZ.edOk = function (i, j, on) {
    var q = E_.domande[i];
    if (q.tipo === "scelta") q.opzioni.forEach(function (o, k) { o.ok = (k === j); }); else q.opzioni[j].ok = on;
  };
  QZ.edAddOpt = function (i) { var q = E_.domande[i]; if (q.opzioni.length >= 10) return toast("Massimo 10 risposte.", "err"); ricorda(function () { q.opzioni.push({ t: "", ok: false }); }); };
  QZ.edDelOpt = function (i, j) { var q = E_.domande[i]; if (q.opzioni.length <= 2) return toast("Servono almeno 2 risposte.", "err"); ricorda(function () { q.opzioni.splice(j, 1); }); };
  QZ.edVF = function (i, v) { var q = E_.domande[i]; q.opzioni = [{ t: "Vero", ok: v === "1" }, { t: "Falso", ok: v !== "1" }]; };
  QZ.edRis = function (i, v) { E_.domande[i].risposteTxt = v; };
  QZ.edMuovi = function (i, d) { var a = E_.domande, k = i + d; if (k < 0 || k >= a.length) return; ricorda(function () { var t = a[i]; a[i] = a[k]; a[k] = t; }); };
  QZ.edDup = function (i) { ricorda(function () { var c = JSON.parse(JSON.stringify(E_.domande[i])); delete c.id; E_.domande.splice(i + 1, 0, c); }); };
  QZ.edDel = function (i) { if (E_.domande.length === 1) return toast("Deve restare almeno una domanda.", "err"); ricorda(function () { E_.domande.splice(i, 1); }); };
  QZ.edAgg = function () { ricorda(function () { E_.domande.push(nuovaDomanda()); }); setTimeout(function () { var l = $("qq-" + (E_.domande.length - 1)); if (l) l.scrollIntoView({ behavior: "smooth", block: "center" }); }, 30); };
  QZ.edEsci = function () {
    if (E_ && !confirm("Chiudere senza salvare le modifiche?")) return;
    _tab = "compiti"; location.hash = "#aula=" + (E_ ? E_.aulaId : "");
  };
  QZ.importa = async function (inp) {
    var f = inp.files && inp.files[0]; inp.value = ""; if (!f) return;
    var msg = $("qz-imp-msg"); msg.innerHTML = '<div class="text-muted" style="font-size:.85rem;margin-top:.5rem">Lettura di ' + Eh(f.name) + "…</div>";
    try {
      var r = await leggiFile(f);
      if (!r.domande.length) { msg.innerHTML = '<div class="alert alert-danger" style="margin-top:.6rem">Nessuna domanda trovata. Controlla il file con il modello (numeri a mano 1. 2. 3. e risposte A) B) C) per Word; intestazioni delle colonne per Excel).' + (r.avvisi.length ? "<br>" + r.avvisi.slice(0, 5).map(Eh).join("<br>") : "") + "</div>"; return; }
      var soloVuota = E_.domande.length === 1 && !E_.domande[0].testo.trim();
      if (soloVuota) E_.domande = [];
      r.domande.forEach(function (d) { if (d.tipo === "completa") d.risposteTxt = (d.risposte || []).join(" | "); E_.domande.push(d); });
      disegnaLista();
      msg.innerHTML = '<div class="alert alert-success" style="margin-top:.6rem">Importate ' + r.domande.length + " domande." + (r.avvisi.length ? '<div style="margin-top:.4rem;font-size:.8rem">Da controllare:<br>' + r.avvisi.slice(0, 8).map(Eh).join("<br>") + (r.avvisi.length > 8 ? "<br>…" : "") + "</div>" : "") + "</div>";
    } catch (e) { msg.innerHTML = '<div class="alert alert-danger" style="margin-top:.6rem">' + Eh(e.message) + "</div>"; }
  };
  QZ.edSalva = async function () {
    HD("qz-err");
    var err = function (m) { $("qz-err").textContent = m; SH("qz-err"); window.scrollTo(0, document.body.scrollHeight); };
    if (!E_.titolo.trim()) return err("Inserisci il titolo del quiz.");
    var imp = E_.imp;
    var domande = E_.domande.map(function (q) {
      var o = { tipo: q.tipo, testo: q.testo, punti: q.punti };
      if (q.id) o.id = q.id;
      if (q.opzioni) o.opzioni = q.opzioni;
      if (q.tipo === "completa") o.risposte = String(q.risposteTxt || "").split("|").map(function (s) { return s.trim(); }).filter(Boolean);
      return o;
    });
    var b = $("qz-salva"); b.disabled = true; var aid = E_.aulaId;
    try {
      await api("qzSalvaQuiz", { id: E_.id, aulaId: E_.aulaId, titolo: E_.titolo, descrizione: E_.descr, domande: domande, impostazioni: imp });
      toast("Quiz salvato.", "ok"); E_ = null; _tab = "compiti";
      location.hash = "#aula=" + aid;
    } catch (e) { b.disabled = false; err(e.message); }
  };

  /* ───────────── LIVE DOCENTE ───────────── */
  var L = null, _lt = null;
  function fermaL() { if (_lt) { clearInterval(_lt); _lt = null; } }
  function badgeStud(s) {
    if (s.stato === "ASSENTE") return '<span class="badge badge-gray">Non entrato</span>';
    if (s.stato === "ATTESA") return '<span class="badge badge-yellow">In sala</span>';
    if (s.stato === "IN_CORSO") return '<span class="badge badge-blue">' + (s.online ? "&#9679; " : "&#9888; ") + "In corso</span>";
    if (s.stato === "AUTO") return '<span class="badge badge-pink">Consegnato (auto)</span>';
    return '<span class="badge badge-green">Consegnato</span>';
  }
  async function vediLive(id) {
    fermaL();
    var main = document.querySelector("#view-app .main"); if (main) main.classList.add("wide");
    if (!L || L.id !== id) { caricamento(); L = { id: id, sel: {} }; }
    await aggiornaLive(true);
    _lt = setInterval(function () {
      if (location.hash.indexOf("quiz-live=" + id) < 0) { fermaL(); return; }
      if (L && L.dati && L.dati.sessione.stato === "CHIUSA") { fermaL(); return; }
      aggiornaLive(false);
    }, 4000);
  }
  async function aggiornaLive(primo) {
    try {
      var r = await api("qzMonitor", { sessioneId: L.id });
      L.dati = r; disegnaLive();
    } catch (e) { if (primo) errore(e); }
  }
  function disegnaLive() {
    var d = L.dati, s = d.sessione, st = d.studenti, chiusa = s.stato === "CHIUSA";
    var c = { ASSENTE: 0, ATTESA: 0, IN_CORSO: 0, FIN: 0 };
    st.forEach(function (x) { if (x.stato === "CONSEGNATO" || x.stato === "AUTO") c.FIN++; else c[x.stato]++; });
    var h = '<button class="av-back" onclick="_tab=\'compiti\';location.hash=\'#aula=' + Eh(s.aulaId) + '\'">&#8592; ' + Eh(s.aula) + "</button>" +
      '<div class="card" style="margin-bottom:1rem"><div style="display:flex;gap:1rem;flex-wrap:wrap;align-items:center"><div style="flex:1;min-width:220px"><div style="font-family:var(--font-head);font-weight:800;font-size:1.2rem">' + Eh(s.titolo) + '</div><div class="text-muted" style="font-size:.82rem">' + s.nDomande + " domande · " + (Math.round(s.maxPunti * 100) / 100) + " punti" + (s.impostazioni.durataMin ? " · " + s.impostazioni.durataMin + " min" : "") + (s.impostazioni.blocco ? " · schermo bloccato" : "") + '</div><div style="margin-top:.4rem">' + (s.stato === "ATTESA" ? '<span class="badge badge-yellow">In attesa di avvio</span>' : s.stato === "APERTA" ? '<span class="badge badge-blue">Test in corso</span>' : '<span class="badge badge-gray">Chiuso</span>') + "</div></div>" +
      (chiusa ? "" : '<div style="text-align:center"><div class="text-muted" style="font-size:.7rem;text-transform:uppercase;letter-spacing:.1em">PIN</div><div class="qz-pin">' + Eh(s.pin) + "</div></div>") +
      '<div style="display:flex;gap:.5rem;flex-wrap:wrap">' +
      (s.stato === "ATTESA" ? '<button class="btn btn-success" onclick="QZ.apri()">&#9654; Avvia il test</button><button class="btn btn-outline" onclick="QZ.chiudi(true)">Annulla</button>' : "") +
      (s.stato === "APERTA" ? '<button class="btn btn-danger" onclick="QZ.chiudi(false)">&#9209; Chiudi e raccogli</button>' : "") +
      "</div></div>" +
      '<div class="qz-cnt"><div><b>' + c.ASSENTE + "</b>non entrati</div><div><b>" + c.ATTESA + "</b>in sala</div><div><b>" + c.IN_CORSO + "</b>in corso</div><div><b>" + c.FIN + "</b>consegnati</div></div></div>";
    h += '<div class="card" style="padding:.4rem .6rem;overflow-x:auto"><table class="qz-tab"><thead><tr>' + (chiusa ? '<th style="width:28px"></th>' : "") + "<th>Studente</th><th>Stato</th><th>Risposte</th><th>Uscite</th>" + (chiusa ? "<th>Punti</th><th>Voto /30</th><th></th>" : "<th></th>") + "</tr></thead><tbody>";
    st.forEach(function (x) {
      var fin = x.stato === "CONSEGNATO" || x.stato === "AUTO";
      var em = Eh(x.email);
      h += "<tr>" + (chiusa ? '<td>' + (fin ? '<input type="checkbox" ' + (L.sel[x.email] ? "checked" : "") + ' onchange="QZ.selez(\'' + em + '\',this.checked)">' : "") + "</td>" : "") +
        "<td><b>" + Eh(x.nome) + "</b></td><td>" + badgeStud(x) + (x.idVoto ? ' <span class="badge badge-green" title="Voto già nel registro">&#127891;</span>' : "") + "</td>" +
        "<td>" + (x.stato === "ASSENTE" || x.stato === "ATTESA" ? "–" : x.nRisposte + "/" + s.nDomande) + "</td>" +
        '<td style="color:' + (x.uscite > 0 ? "var(--danger)" : "inherit") + ';font-weight:' + (x.uscite > 0 ? 700 : 400) + '">' + (x.stato === "ASSENTE" ? "–" : x.uscite || 0) + "</td>";
      if (chiusa) {
        if (fin) h += "<td>" + fmtV(x.punti) + "/" + fmtV(x.max) + (x.daCorreggere ? ' <span class="badge badge-pink">' + x.daCorreggere + " da correggere</span>" : "") + '</td><td><input type="number" class="qz-voto" min="0" max="30" step="0.5" value="' + x.voto + '" onchange="QZ.setVoto(\'' + em + '\',this.value)"><div class="qz-m">auto ' + x.votoAuto + "</div></td><td>" + '<button class="btn btn-outline btn-sm" onclick="QZ.correggi(\'' + em + "')\">Dettaglio</button></td>";
        else h += "<td>–</td><td>–</td><td></td>";
      } else {
        h += "<td>" + (fin && s.stato === "APERTA" ? '<button class="btn btn-outline btn-sm" onclick="QZ.riammetti(\'' + em + "')\">Riammetti</button>" : "") + "</td>";
      }
      h += "</tr>";
    });
    h += "</tbody></table></div>";
    if (chiusa) {
      h += '<div style="display:flex;gap:.5rem;flex-wrap:wrap;margin-top:1rem"><button class="btn btn-primary" onclick="QZ.inviaReg()">&#127891; Invia al registro i voti selezionati</button><button class="btn btn-outline" onclick="QZ.selTutti()">Seleziona tutti i consegnati</button><button class="btn btn-outline" onclick="QZ.esporta()">&#128229; Esporta in Excel</button></div><div class="av-hint">I voti non vanno al registro da soli: controllali, correggi se serve, poi inviali. Le domande aperte vanno corrette prima dell\'invio.</div>';
    }
    $("app").innerHTML = h;
  }
  QZ.selez = function (em, on) { if (on) L.sel[em] = true; else delete L.sel[em]; };
  QZ.selTutti = function () { L.dati.studenti.forEach(function (x) { if (x.stato === "CONSEGNATO" || x.stato === "AUTO") L.sel[x.email] = true; }); disegnaLive(); };
  QZ.apri = async function () {
    var n = L.dati.studenti.filter(function (x) { return x.stato === "ATTESA"; }).length;
    if (!confirm("Avviare il test ora? " + n + " student" + (n === 1 ? "e è" : "i sono") + " in sala. Chi entra dopo parte comunque da quel momento.")) return;
    try { await api("qzApri", { sessioneId: L.id }); toast("Test avviato.", "ok"); aggiornaLive(false); } catch (e) { toast(e.message, "err"); }
  };
  QZ.chiudi = async function (annulla) {
    if (!confirm(annulla ? "Annullare il quiz? Nessuno potrà più entrare." : "Chiudere il test? Chi non ha ancora consegnato viene consegnato adesso.")) return;
    try { await api("qzChiudi", { sessioneId: L.id }); toast(annulla ? "Quiz annullato." : "Test chiuso.", "ok"); await aggiornaLive(false); } catch (e) { toast(e.message, "err"); }
  };
  QZ.riammetti = async function (em) {
    if (!confirm("Far riprendere il test a questo studente? Le uscite tornano a zero.")) return;
    try { await api("qzRiammetti", { sessioneId: L.id, email: em }); toast("Studente riammesso.", "ok"); aggiornaLive(false); } catch (e) { toast(e.message, "err"); }
  };
  QZ.setVoto = async function (em, v) {
    try {
      var r = await api("qzSetVoto", { sessioneId: L.id, email: em, voto: v });
      var x = L.dati.studenti.filter(function (z) { return z.email === em; })[0]; if (x) Object.assign(x, r.riga);
      toast("Voto aggiornato: " + r.riga.voto, "ok"); disegnaLive();
    } catch (e) { toast(e.message, "err"); aggiornaLive(false); }
  };
  QZ.correggi = async function (em) {
    apriModal('<div style="text-align:center;padding:2rem"><div class="spinner"></div></div>');
    try {
      var r = await api("qzTentativoDett", { sessioneId: L.id, email: em });
      var h = '<div style="max-height:75vh;overflow:auto"><div style="font-weight:800;font-size:1.05rem;margin-bottom:.3rem">' + Eh(r.nome) + '</div><div class="text-muted" style="font-size:.8rem;margin-bottom:.8rem">Uscite dalla schermata: <b style="color:' + (r.uscite ? "var(--danger)" : "inherit") + '">' + r.uscite + "</b></div>";
      r.domande.forEach(function (q, i) {
        var ris = r.risposte[q.id], d = r.det[q.id] || { p: 0, max: q.punti };
        var rispTxt = "", corr = "";
        if (q.tipo === "scelta" || q.tipo === "vf") { rispTxt = (ris !== undefined && ris !== "" && q.opzioni[ris]) ? q.opzioni[ris].t : "(nessuna)"; corr = q.opzioni.filter(function (o) { return o.ok; }).map(function (o) { return o.t; }).join(", "); }
        else if (q.tipo === "multipla") { rispTxt = (Array.isArray(ris) && ris.length) ? ris.map(function (k) { return q.opzioni[k] ? q.opzioni[k].t : ""; }).join(", ") : "(nessuna)"; corr = q.opzioni.filter(function (o) { return o.ok; }).map(function (o) { return o.t; }).join(", "); }
        else if (q.tipo === "completa") { rispTxt = ris ? String(ris) : "(vuota)"; corr = (q.risposte || []).join(" | "); }
        else rispTxt = ris ? String(ris) : "(vuota)";
        h += '<div class="qz-rev"><div class="qz-m">Domanda ' + (i + 1) + " · " + TIPI[q.tipo] + '</div><div style="font-weight:600;margin:.15rem 0">' + Eh(q.testo) + '</div><div style="font-size:.85rem;white-space:pre-wrap"><span class="text-muted">Risposta:</span> ' + Eh(rispTxt) + "</div>" + (corr ? '<div style="font-size:.8rem" class="text-muted">Corretta: ' + Eh(corr) + "</div>" : "") +
          '<div style="margin-top:.3rem;font-size:.85rem">Punti <input type="number" class="qz-voto" data-q="' + Eh(q.id) + '" min="0" max="' + q.punti + '" step="0.25" value="' + d.p + '" ' + (d.st === "DA_CORREGGERE" ? 'style="border-color:var(--gold)"' : "") + '> / ' + q.punti + (d.st === "DA_CORREGGERE" ? ' <span class="badge badge-pink">da correggere</span>' : "") + "</div></div>";
      });
      h += '</div><div style="display:flex;gap:.5rem;justify-content:flex-end;margin-top:.8rem"><button class="btn btn-outline" onclick="chiudiModal()">Chiudi</button><button class="btn btn-primary" id="qz-corr-ok">Salva i punti</button></div>';
      apriModal(h);
      $("qz-corr-ok").onclick = async function () {
        var man = {}; document.querySelectorAll("#modal-box input[data-q]").forEach(function (i) { man[i.getAttribute("data-q")] = i.value; });
        try { var rr = await api("qzCorreggi", { sessioneId: L.id, email: em, man: man }); chiudiModal(); toast("Punti salvati. Voto " + rr.riga.voto, "ok"); await aggiornaLive(false); } catch (e) { toast(e.message, "err"); }
      };
    } catch (e) { chiudiModal(); toast(e.message, "err"); }
  };
  QZ.inviaReg = function () {
    var sel = L.dati.studenti.filter(function (x) { return L.sel[x.email]; });
    if (!sel.length) return toast("Seleziona almeno uno studente.", "err");
    var bloccati = sel.filter(function (x) { return x.daCorreggere > 0; });
    var ok = sel.filter(function (x) { return !(x.daCorreggere > 0); });
    var h = '<div style="max-height:70vh;overflow:auto"><div style="font-weight:800;font-size:1.05rem;margin-bottom:.4rem">Invia al registro</div><div class="text-muted" style="font-size:.85rem;margin-bottom:.6rem">' + ok.length + " voti per «" + Eh(L.dati.sessione.titolo) + "». Gli studenti riceveranno una notifica. I voti già inviati vengono aggiornati, non duplicati.</div>";
    if (bloccati.length) h += '<div class="alert alert-danger" style="margin-bottom:.6rem">Non verranno inviati (domande aperte da correggere): ' + bloccati.map(function (x) { return Eh(x.nome); }).join(", ") + ".</div>";
    h += '<table class="qz-tab"><tbody>' + ok.map(function (x) { return "<tr><td>" + Eh(x.nome) + '</td><td style="text-align:right"><b>' + x.voto + "</b>/30" + (x.idVoto ? ' <span class="badge badge-gray">aggiorna</span>' : "") + "</td></tr>"; }).join("") + "</tbody></table></div>" +
      '<div style="display:flex;gap:.5rem;justify-content:flex-end;margin-top:.8rem"><button class="btn btn-outline" onclick="chiudiModal()">Annulla</button><button class="btn btn-primary" id="qz-reg-ok"' + (ok.length ? "" : " disabled") + ">Invia " + ok.length + " voti</button></div>";
    apriModal(h);
    $("qz-reg-ok").onclick = async function () {
      this.disabled = true;
      try {
        var r = await api("qzInviaRegistro", { sessioneId: L.id, emails: ok.map(function (x) { return x.email; }) });
        chiudiModal(); toast(r.inviati + " voti inviati" + (r.aggiornati ? ", " + r.aggiornati + " aggiornati" : "") + " in " + r.materia + (r.saltati.length ? " · " + r.saltati.length + " non inviati" : "") + ".", r.saltati.length ? "err" : "ok");
        L.sel = {}; await aggiornaLive(false);
      } catch (e) { toast(e.message, "err"); this.disabled = false; }
    };
  };
  QZ.esporta = async function () {
    try {
      await lib(URL_XLSX);
      var s = L.dati.sessione;
      var rows = [["Studente", "Email", "Stato", "Uscite", "Punti", "Punti max", "Voto /30"]];
      L.dati.studenti.forEach(function (x) { var fin = x.stato === "CONSEGNATO" || x.stato === "AUTO"; rows.push([x.nome, x.email, x.stato === "ASSENTE" ? "Non entrato" : fin ? "Consegnato" : x.stato, x.uscite || 0, fin ? x.punti : "", fin ? x.max : "", fin ? x.voto : ""]); });
      var wb = XLSX.utils.book_new(), ws = XLSX.utils.aoa_to_sheet(rows); ws["!cols"] = [{ wch: 30 }, { wch: 34 }, { wch: 14 }, { wch: 8 }, { wch: 8 }, { wch: 10 }, { wch: 9 }];
      XLSX.utils.book_append_sheet(wb, ws, "Risultati");
      XLSX.writeFile(wb, ("Quiz " + s.titolo).replace(/[^A-Za-z0-9 ._-]/g, "") + ".xlsx");
    } catch (e) { toast(e.message, "err"); }
  };

  /* ───────────── TEST DELLO STUDENTE ───────────── */
  var Pl = null;
  function nascondiNav(on) { ["navbar", "bottom-nav"].forEach(function (id) { var e = $(id); if (e) e.classList.toggle("hide", on); }); }
  function stopPlay(resetFs) {
    if (!Pl) return;
    ["poll", "beat", "watch", "tick"].forEach(function (k) { if (Pl[k]) { clearInterval(Pl[k]); Pl[k] = null; } });
    Pl.attivo = false;
    document.removeEventListener("contextmenu", blocca, true); document.removeEventListener("copy", blocca, true);
    document.removeEventListener("cut", blocca, true); document.removeEventListener("paste", blocca, true);
    document.removeEventListener("keydown", tasti, true);
    document.removeEventListener("visibilitychange", controlla); window.removeEventListener("blur", controlla); window.removeEventListener("focus", controlla);
    document.removeEventListener("fullscreenchange", controlla); document.removeEventListener("webkitfullscreenchange", controlla); window.removeEventListener("resize", controlla);
    window.onbeforeunload = null;
    var ov = $("qp-ov"); if (ov) ov.remove();
    if (resetFs) { try { if (document.fullscreenElement) document.exitFullscreen(); else if (document.webkitFullscreenElement) document.webkitExitFullscreen(); } catch (e) {} try { navigator.keyboard && navigator.keyboard.unlock && navigator.keyboard.unlock(); } catch (e2) {} }
    document.body.classList.remove("qp-lock");
  }
  function blocca(e) { if (Pl && Pl.attivo) { e.preventDefault(); e.stopPropagation(); } }
  function tasti(e) {
    if (!Pl || !Pl.attivo) return;
    var k = String(e.key || "").toLowerCase();
    var vietato = e.key === "F12" || e.key === "PrintScreen" || ((e.ctrlKey || e.metaKey) && ["c", "v", "x", "p", "s", "u", "a", "f"].indexOf(k) >= 0) || (e.ctrlKey && e.shiftKey && ["i", "j", "c"].indexOf(k) >= 0);
    if (vietato) { e.preventDefault(); e.stopPropagation(); }
  }
  async function vediPlay(id) {
    if (Pl && Pl.id === id && Pl.attivo) return;
    stopPlay(false);
    Pl = { id: id, ris: {}, ev: [], idx: 0, uscite: 0, vio: false, attivo: false, domande: null, off: 0, blocco: false, fsOk: false };
    var main = document.querySelector("#view-app .main"); if (main) main.classList.remove("wide");
    caricamento(); nascondiNav(true);
    await statoPlay();
    if (Pl && !Pl.poll && !Pl.fine) Pl.poll = setInterval(statoPlay, 4000);
  }
  async function statoPlay() {
    if (!Pl || Pl.attivo && Pl.domande) return;
    var me = Pl;
    try {
      var r = await api("qzStato", { sessioneId: me.id });
      if (Pl !== me) return;
      me.off = r.serverNow - Date.now(); me.titolo = r.titolo; me.imp = r.impostazioni; me.blocco = !!r.impostazioni.blocco;
      me.fsOk = me.blocco && !!(document.documentElement.requestFullscreen || document.documentElement.webkitRequestFullscreen);
      if (r.stato === "CONSEGNATO" || r.stato === "AUTO") return fineTest(r);
      if (r.stato === "IN_CORSO" && r.domande) return iniziaTest(r);
      salaAttesa(r);
    } catch (e) { if (Pl === me && !me.attivo) $("app").innerHTML = '<div class="alert alert-danger" style="margin:1rem">' + Eh(e.message) + '</div><button class="btn btn-outline" onclick="QZ.esciPlay()">Torna all\'aula</button>'; }
  }
  QZ.esciPlay = function () { var a = _aulaCorrente && _aulaCorrente.aula ? _aulaCorrente.aula.id : ""; stopPlay(true); Pl = null; nascondiNav(false); _tab = "compiti"; location.hash = a ? "#aula=" + a : "#aule"; };
  function salaAttesa(r) {
    var fs = Pl.fsOk && !(document.fullscreenElement || document.webkitFullscreenElement);
    $("app").innerHTML = '<div class="card" style="max-width:520px;margin:2rem auto;text-align:center"><div style="font-size:2.4rem">&#9203;</div><div style="font-family:var(--font-head);font-weight:800;font-size:1.25rem;margin:.4rem 0">' + Eh(Pl.titolo) + '</div><div class="text-muted">Sei in sala. Attendi che il docente avvii il test: partirà da solo.</div>' +
      (Pl.imp.durataMin ? '<div style="margin-top:.6rem"><span class="badge badge-blue">Durata: ' + Pl.imp.durataMin + " minuti</span></div>" : "") +
      (Pl.blocco ? '<div class="av-hint" style="margin-top:.8rem">Il test è a schermo intero e controllato. Non cambiare app né scheda e non ridurre la finestra: ogni uscita viene registrata e dopo ' + Pl.imp.maxUscite + " uscit" + (Pl.imp.maxUscite === 1 ? "a" : "e") + " consentit" + (Pl.imp.maxUscite === 1 ? "a" : "e") + " il test si consegna da solo.</div>" : "") +
      (fs ? '<button class="btn btn-primary" style="margin-top:.8rem" onclick="QZ.fs(this)">Attiva lo schermo intero</button>' : "") +
      '<div style="margin-top:1rem"><button class="btn btn-outline btn-sm" onclick="QZ.esciPlay()">Esci dalla sala</button></div></div>';
  }
  QZ.fs = function (b) { schermoIntero().then(function () { if (b) b.remove(); }); };
  function fmtT(ms) { ms = Math.max(0, ms); var s = Math.floor(ms / 1000), m = Math.floor(s / 60); s = s % 60; var h = Math.floor(m / 60); m = m % 60; return (h ? h + ":" + p2(m) : m) + ":" + p2(s); }
  function iniziaTest(r) {
    if (Pl.poll) { clearInterval(Pl.poll); Pl.poll = null; }
    Pl.domande = r.domande; Pl.ris = r.risposte || {}; Pl.scad = r.scadenza; Pl.attivo = true; Pl.idx = 0;
    if (Pl.imp && Pl.imp.soloAvanti) { var fi = Pl.domande.findIndex(function (d) { var v = Pl.ris[d.id]; return Array.isArray(v) ? !v.length : String(v === undefined || v === null ? "" : v).trim() === ""; }); Pl.idx = fi < 0 ? Pl.domande.length - 1 : fi; }
    Pl.uscite = r.uscite || 0; Pl.vio = false; Pl.primo = true;
    document.body.classList.add("qp-lock");
    document.addEventListener("contextmenu", blocca, true); document.addEventListener("copy", blocca, true); document.addEventListener("cut", blocca, true); document.addEventListener("paste", blocca, true);
    document.addEventListener("keydown", tasti, true);
    document.addEventListener("visibilitychange", controlla); window.addEventListener("blur", controlla); window.addEventListener("focus", controlla);
    document.addEventListener("fullscreenchange", controlla); document.addEventListener("webkitfullscreenchange", controlla); window.addEventListener("resize", controlla);
    window.onbeforeunload = function () { return "Il test è in corso."; };
    disegnaTest();
    Pl.tick = setInterval(tickTimer, 500);
    Pl.beat = setInterval(function () { salvaPlay(); }, 12000);
    Pl.watch = setInterval(controlla, 500);
    setTimeout(controlla, 300);
  }
  function tickTimer() {
    if (!Pl || !Pl.attivo) return;
    var t = $("qp-timer"); if (!t || !Pl.scad) return;
    var resto = Pl.scad - (Date.now() + Pl.off);
    t.textContent = fmtT(resto); t.classList.toggle("warn", resto < 120000);
    if (resto <= 0 && !Pl.invio) { Pl.invio = true; consegnaPlay(true); }
  }
  function integro() {
    var fs = !Pl.fsOk || !!(document.fullscreenElement || document.webkitFullscreenElement);
    if (!fs) return "schermo";
    if (document.visibilityState !== "visible") return "nascosto";
    if (document.hasFocus && !document.hasFocus()) return "uscita";
    if (!Pl.fsOk && window.screen && window.innerWidth < screen.width * 0.85 && screen.width > 700) return "ridotto";
    return "";
  }
  function controlla() {
    if (!Pl || !Pl.attivo || Pl.fine) return;
    var k = integro();
    if (k && !Pl.vio) {
      Pl.vio = true;
      if (Pl.primo) { mostraOv("inizio"); }
      else { Pl.uscite++; Pl.ev.push({ k: k }); mostraOv(k); salvaPlay(); }
    } else if (!k && Pl.vio) {
      Pl.vio = false; Pl.primo = false; nascondiOv();
    } else if (!k) { Pl.primo = false; }
  }
  function mostraOv(k) {
    if (!Pl.blocco) return;
    var ov = $("qp-ov"), html;
    if (k === "inizio") {
      html = '<div class="qp-ov-box" style="border-color:var(--accent2)"><div style="font-size:2.2rem">&#128274;</div><div style="font-family:var(--font-head);font-weight:800;font-size:1.2rem;margin:.3rem 0">Il test è pronto</div><div class="text-muted" style="margin-bottom:1rem">Si svolge a schermo intero. Non cambiare app né scheda e non ridurre la finestra: ogni uscita viene registrata.</div><button class="btn btn-primary" onclick="QZ.rientra()">Inizia il test</button></div>';
    } else {
      var msg = Pl.uscite > Pl.imp.maxUscite ? "Hai superato le uscite consentite: il test viene consegnato." : "Uscite registrate: " + Pl.uscite + " · consentite: " + Pl.imp.maxUscite + ". Oltre il limite il test si consegna da solo.";
      html = '<div class="qp-ov-box"><div style="font-size:2.2rem">&#9888;&#65039;</div><div style="font-family:var(--font-head);font-weight:800;font-size:1.2rem;margin:.3rem 0">Test sospeso</div><div style="margin-bottom:.4rem">Sei uscito dalla schermata del test (' + ({ schermo: "schermo intero chiuso", nascosto: "app o scheda cambiata", uscita: "finestra non attiva", ridotto: "finestra ridotta" }[k] || "uscita") + ').</div><div class="text-muted" style="margin-bottom:1rem">' + msg + '</div><button class="btn btn-primary" onclick="QZ.rientra()">Torna al test</button></div>';
    }
    if (!ov) { ov = document.createElement("div"); ov.id = "qp-ov"; document.body.appendChild(ov); }
    if (ov.getAttribute("data-k") !== k) { ov.innerHTML = html; ov.setAttribute("data-k", k); }
  }
  function nascondiOv() { var ov = $("qp-ov"); if (ov) ov.remove(); }
  QZ.rientra = function () { schermoIntero().then(function () { setTimeout(controlla, 200); }); };
  function disegnaTest() {
    var q = Pl.domande[Pl.idx], N = Pl.domande.length, ris = Pl.ris[q.id];
    var fatte = Pl.domande.filter(function (d) { var v = Pl.ris[d.id]; return Array.isArray(v) ? v.length : String(v === undefined || v === null ? "" : v).trim() !== ""; }).length;
    var chips = Pl.domande.map(function (d, i) { var v = Pl.ris[d.id], on = Array.isArray(v) ? v.length : String(v === undefined || v === null ? "" : v).trim() !== ""; return '<button class="qp-chip' + (i === Pl.idx ? " cur" : "") + (on ? " on" : "") + '" onclick="QZ.vai(' + i + ')">' + (i + 1) + "</button>"; }).join("");
    var body = "";
    if (q.tipo === "scelta" || q.tipo === "vf") {
      body = q.opzioni.map(function (o) { return '<label class="qp-op' + (String(ris) === String(o.i) ? " sel" : "") + '"><input type="radio" name="qp" ' + (String(ris) === String(o.i) ? "checked" : "") + ' onchange="QZ.rispondi(\'' + q.id + "'," + o.i + ')"><span>' + Eh(o.t) + "</span></label>"; }).join("");
    } else if (q.tipo === "multipla") {
      var sel = Array.isArray(ris) ? ris : [];
      body = '<div class="text-muted" style="font-size:.8rem;margin-bottom:.4rem">Puoi scegliere più risposte.</div>' + q.opzioni.map(function (o) { var on = sel.indexOf(o.i) >= 0; return '<label class="qp-op' + (on ? " sel" : "") + '"><input type="checkbox" ' + (on ? "checked" : "") + ' onchange="QZ.rispMulti(\'' + q.id + "'," + o.i + ',this.checked)"><span>' + Eh(o.t) + "</span></label>"; }).join("");
    } else if (q.tipo === "completa") {
      body = '<input type="text" class="qp-in" autocomplete="off" autocapitalize="off" spellcheck="false" value="' + Eh(ris || "") + '" placeholder="Scrivi la risposta" oninput="QZ.rispTesto(\'' + q.id + "',this.value)\">";
    } else {
      body = '<textarea class="qp-in" rows="8" spellcheck="false" placeholder="Scrivi la risposta" oninput="QZ.rispTesto(\'' + q.id + "',this.value)\">" + Eh(ris || "") + "</textarea>";
    }
    $("app").innerHTML = '<div class="qp-wrap"><div class="qp-top"><div class="qp-tit">' + Eh(Pl.titolo) + '</div>' + (Pl.scad ? '<div class="qp-timer" id="qp-timer">--:--</div>' : "") + '</div>' +
      '<div class="qp-chips">' + chips + '</div><div class="card qp-card"><div class="qz-m" style="margin-bottom:.3rem">Domanda ' + (Pl.idx + 1) + " di " + N + " · " + (Math.round(q.punti * 100) / 100) + " punt" + (q.punti === 1 ? "o" : "i") + '</div><div class="qp-testo">' + Eh(q.testo) + '</div><div style="margin-top:.9rem">' + body + "</div></div>" +
      '<div class="qp-nav"><button class="btn btn-outline" ' + (Pl.idx === 0 || (Pl.imp && Pl.imp.soloAvanti) ? "disabled" : "") + ' onclick="QZ.vai(' + (Pl.idx - 1) + ')">&#8592; Indietro</button><span class="text-muted" style="font-size:.8rem">' + fatte + "/" + N + " risposte</span>" +
      (Pl.idx < N - 1 ? '<button class="btn btn-primary" onclick="QZ.vai(' + (Pl.idx + 1) + ')">Avanti &#8594;</button>' : '<button class="btn btn-success" onclick="QZ.consegna()">Consegna il test</button>') + "</div></div>";
    tickTimer();
  }
  QZ.vai = function (i) {
    if (i < 0 || i >= Pl.domande.length) return;
    if (Pl.imp && Pl.imp.soloAvanti) {
      if (i !== Pl.idx + 1) return;
      var cur = Pl.ris[Pl.domande[Pl.idx].id];
      var vuota = Array.isArray(cur) ? !cur.length : String(cur === undefined || cur === null ? "" : cur).trim() === "";
      if (!confirm(vuota ? "Non hai risposto a questa domanda. Se vai avanti non potrai tornare indietro. Continuare?" : "Se vai avanti non potrai più tornare a questa domanda. Continuare?")) return;
      salvaPlay();
    }
    Pl.idx = i; disegnaTest();
  };
  function cambiato() { clearTimeout(Pl.deb); Pl.deb = setTimeout(function () { salvaPlay(); }, 1500); }
  QZ.rispondi = function (qid, i) { Pl.ris[qid] = String(i); cambiato(); disegnaTest(); };
  QZ.rispMulti = function (qid, i, on) { var a = Array.isArray(Pl.ris[qid]) ? Pl.ris[qid].slice() : []; var k = a.indexOf(i); if (on && k < 0) a.push(i); if (!on && k >= 0) a.splice(k, 1); Pl.ris[qid] = a; cambiato(); disegnaTest(); };
  QZ.rispTesto = function (qid, v) { Pl.ris[qid] = v; cambiato(); var c = document.querySelectorAll(".qp-chip")[Pl.idx]; if (c) c.classList.toggle("on", v.trim() !== ""); };
  async function salvaPlay() {
    if (!Pl || !Pl.attivo || Pl.fine) return;
    if (Pl.saving) { Pl.again = true; return; }
    Pl.saving = true; var me = Pl, ev = me.ev.splice(0);
    try {
      var r = await api("qzSalva", { sessioneId: me.id, risposte: me.ris, eventi: ev });
      if (Pl === me && (r.stato === "AUTO" || r.stato === "CONSEGNATO")) { me.saving = false; return fineDopoServer(); }
    } catch (e) { if (Pl === me) me.ev = ev.concat(me.ev); }
    if (Pl === me) { me.saving = false; if (me.again) { me.again = false; salvaPlay(); } }
  }
  async function fineDopoServer() { var me = Pl; try { var r = await api("qzStato", { sessioneId: me.id }); fineTest(r); } catch (e) { fineTest({ stato: "AUTO", impostazioni: me.imp }); } }
  QZ.consegna = function () {
    var N = Pl.domande.length;
    var vuote = Pl.domande.filter(function (d) { var v = Pl.ris[d.id]; return Array.isArray(v) ? !v.length : String(v === undefined || v === null ? "" : v).trim() === ""; }).length;
    if (!confirm(vuote ? "Hai lasciato " + vuote + " domand" + (vuote === 1 ? "a" : "e") + " senza risposta. Consegnare comunque?" : "Consegnare il test? Dopo non potrai più modificare le risposte.")) return;
    consegnaPlay(false);
  };
  async function consegnaPlay(auto) {
    var me = Pl; if (!me || me.fine) return;
    me.fine = true; clearTimeout(me.deb);
    $("app").innerHTML = '<div style="text-align:center;padding:3rem"><div class="spinner"></div><div class="text-muted" style="margin-top:.6rem">Consegna in corso…</div></div>';
    var ok = false;
    for (var k = 0; k < 4 && !ok; k++) {
      try { await api("qzSalva", { sessioneId: me.id, risposte: me.ris, eventi: me.ev.splice(0) }); await api("qzConsegna", { sessioneId: me.id, risposte: me.ris }); ok = true; }
      catch (e) { await new Promise(function (r) { setTimeout(r, 1500); }); }
    }
    if (!ok) { me.fine = false; me.invio = false; disegnaTest(); toast("Consegna non riuscita: controlla la connessione e riprova.", "err"); return; }
    fineDopoServer();
  }
  function fineTest(r) {
    if (!Pl) return;
    Pl.fine = true; stopPlay(true); nascondiNav(false);
    var imp = r.impostazioni || Pl.imp || {};
    $("app").innerHTML = '<div class="card" style="max-width:520px;margin:2rem auto;text-align:center"><div style="font-size:2.6rem">' + (r.stato === "AUTO" ? "&#9201;&#65039;" : "&#9989;") + '</div><div style="font-family:var(--font-head);font-weight:800;font-size:1.25rem;margin:.4rem 0">Test consegnato</div>' +
      '<div class="text-muted">' + (r.stato === "AUTO" ? "Il test è stato consegnato automaticamente (tempo scaduto, chiusura del docente o troppe uscite dalla schermata)." : "Le tue risposte sono state registrate.") + "</div>" +
      (r.punti !== undefined && imp.mostraPunteggio ? '<div style="margin:1rem 0"><span class="badge badge-green" style="font-size:1rem;padding:.4rem .9rem">' + fmtV(r.punti) + " / " + fmtV(r.max) + " punti</span>" + (r.daCorreggere ? '<div class="text-muted" style="font-size:.8rem;margin-top:.4rem">Alcune risposte aperte devono ancora essere corrette.</div>' : "") + "</div>" : '<div class="text-muted" style="margin-top:.6rem;font-size:.85rem">Il docente comunicherà l\'esito.</div>') +
      '<button class="btn btn-primary" style="margin-top:1rem" onclick="QZ.esciPlay()">Torna all\'aula</button></div>';
  }

  /* ───────────── INSTRADAMENTO E STILE ───────────── */
  QZ.cleanup = function () { fermaL(); };
  QZ.route = function (h) {
    var i = h.indexOf("="), k = h.slice(0, i), v = h.slice(i + 1);
    if (k !== "quiz-play" && Pl && Pl.attivo && !Pl.fine) { location.hash = "#quiz-play=" + Pl.id; return; }
    if (k !== "quiz-live") fermaL();
    if (k !== "quiz-play" && Pl) { stopPlay(true); Pl = null; nascondiNav(false); }
    window.scrollTo(0, 0);
    if (k === "quiz-edit") vediEditor(v); else if (k === "quiz-live") vediLive(v); else if (k === "quiz-play") vediPlay(v);
  };
  var RE_Q = /^quiz-(edit|live|play)=/;
  var vediAuleOrig = window.vediAule;
  window.vediAule = function () {
    var h = decodeURIComponent(location.hash.slice(1));
    if (RE_Q.test(h)) { QZ.route(h); return; }
    if (Pl && Pl.attivo && !Pl.fine) { location.hash = "#quiz-play=" + Pl.id; return; }
    fermaL(); if (Pl) { stopPlay(true); Pl = null; nascondiNav(false); }
    return vediAuleOrig.apply(this, arguments);
  };
  var vediAulaOrig = window.vediAula, htmlCompitiOrig = window.htmlCompiti, disegnaAulaOrig = window.disegnaAula;
  window.htmlCompiti = function (r) { return '<div id="qz-box" data-aula="' + Eh(r.aula.id) + '"></div>' + htmlCompitiOrig(r); };
  window.disegnaAula = function () { disegnaAulaOrig(); if (_tab === "compiti") caricaBox(); };
  setInterval(function () { if ($("qz-box") && document.visibilityState === "visible" && !document.querySelector("#modal:not(.hide)")) caricaBox(true); }, 10000);
  ["vediAula", "vediCompito", "vediTodo", "vediEditor"].forEach(function (n) {
    var o = window[n]; if (typeof o !== "function") return;
    window[n] = function () { if (Pl && Pl.attivo && !Pl.fine) { location.hash = "#quiz-play=" + Pl.id; return; } if (n !== "vediAula") { fermaL(); } return o.apply(this, arguments); };
  });

  var st = document.createElement("style");
  st.textContent = ".qz-box{margin-bottom:1.2rem}.qz-bh{display:flex;align-items:center;justify-content:space-between;gap:.6rem;margin-bottom:.6rem}" +
    ".qz-item{display:flex;align-items:center;gap:.5rem;flex-wrap:wrap;background:var(--surface);border:1px solid var(--border);border-radius:12px;padding:.7rem .85rem;margin-bottom:.5rem;position:relative;z-index:1}.qz-item.sm{padding:.5rem .75rem}" +
    ".qz-t{font-weight:700;font-size:.95rem;overflow:hidden;text-overflow:ellipsis}.qz-m{font-size:.75rem;color:var(--muted)}.qz-sub{font-size:.75rem;text-transform:uppercase;letter-spacing:.08em;color:var(--muted);margin:.9rem 0 .4rem}" +
    ".qz-q{margin-bottom:.8rem}.qz-q textarea{width:100%;margin:.5rem 0}.qz-qh{display:flex;align-items:center;gap:.4rem;flex-wrap:wrap}.qz-qh select{width:auto}.qz-pt{font-size:.8rem;color:var(--muted);display:flex;align-items:center;gap:.3rem}.qz-pt input{width:64px}" +
    ".qz-op{display:flex;align-items:center;gap:.5rem;margin-bottom:.4rem}.qz-ot{flex:1}.qz-chk{display:flex;gap:.5rem;align-items:flex-start;font-size:.85rem;cursor:pointer}.qz-chk input{margin-top:.2rem}" +
    ".qz-pin{font-family:var(--font-head);font-weight:800;font-size:2.4rem;letter-spacing:.35rem;color:var(--gold)}.qz-cnt{display:flex;gap:.5rem;margin-top:1rem;flex-wrap:wrap}.qz-cnt>div{flex:1;min-width:90px;background:var(--surface2);border-radius:10px;padding:.5rem;text-align:center;font-size:.72rem;color:var(--muted)}.qz-cnt b{display:block;font-size:1.4rem;color:var(--text)}" +
    ".qz-tab{width:100%;border-collapse:collapse;font-size:.85rem}.qz-tab th{text-align:left;font-size:.7rem;text-transform:uppercase;letter-spacing:.06em;color:var(--muted);padding:.5rem .4rem}.qz-tab td{padding:.5rem .4rem;border-top:1px solid var(--border);vertical-align:middle}" +
    ".qz-voto{width:76px;text-align:center}.qz-rev{border-top:1px solid var(--border);padding:.7rem 0}" +
    "body.qp-lock{-webkit-user-select:none;user-select:none;-webkit-touch-callout:none}body.qp-lock input[type=text],body.qp-lock textarea{-webkit-user-select:text;user-select:text}" +
    ".qp-wrap{max-width:760px;margin:0 auto;padding:.5rem 0 2rem}.qp-top{display:flex;align-items:center;justify-content:space-between;gap:.6rem;margin-bottom:.7rem}.qp-tit{font-family:var(--font-head);font-weight:800;font-size:1.05rem}" +
    ".qp-timer{font-family:var(--font-head);font-weight:800;font-size:1.3rem;background:var(--surface2);border-radius:10px;padding:.25rem .7rem}.qp-timer.warn{color:var(--danger)}" +
    ".qp-chips{display:flex;flex-wrap:wrap;gap:.3rem;margin-bottom:.8rem}.qp-chip{width:34px;height:34px;border-radius:8px;border:1px solid var(--border);background:var(--surface);color:var(--muted);cursor:pointer;font-weight:700}.qp-chip.on{background:rgba(16,185,129,.18);color:#34d399;border-color:rgba(16,185,129,.4)}.qp-chip.cur{border-color:var(--accent2);color:#fff;background:var(--accent)}" +
    ".qp-testo{font-size:1.05rem;line-height:1.5;white-space:pre-wrap}.qp-op{display:flex;gap:.6rem;align-items:flex-start;border:1px solid var(--border);border-radius:12px;padding:.8rem .9rem;margin-bottom:.5rem;cursor:pointer;background:var(--surface2)}.qp-op.sel{border-color:var(--accent2);background:rgba(59,130,246,.16)}.qp-op input{margin-top:.2rem}" +
    ".qp-in{width:100%}.qp-nav{display:flex;align-items:center;justify-content:space-between;gap:.6rem;margin-top:1rem}" +
    "#qp-ov{position:fixed;inset:0;z-index:99999;background:#050a14;display:flex;align-items:center;justify-content:center;padding:1.5rem}.qp-ov-box{max-width:420px;text-align:center;background:var(--surface);border:1px solid var(--danger);border-radius:16px;padding:1.6rem}";
  document.head.appendChild(st);
  var h0 = decodeURIComponent(location.hash.slice(1));
  if (RE_Q.test(h0)) QZ.route(h0);
})();
