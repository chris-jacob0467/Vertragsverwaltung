// Vertragsordner – Programmcode (aus index.html ausgelagert, damit eine strenge Content Security Policy möglich ist)
// Schutz gegen Einbetten in fremde Seiten (GitHub Pages erlaubt keinen frame-ancestors-Header)
if (window.top !== window.self) {
  document.body.innerHTML = "<p style='font:16px sans-serif;padding:24px'>Diese App kann nur direkt geöffnet werden.</p>";
  throw new Error("framed");
}
(() => {
  "use strict";
  // ---------- Konstanten ----------
  const CATEGORIES = [
    "Versicherungen", "Strom & Energie", "Telefon & Internet", "TV & Streaming",
    "Domains & Cloud", "Beruf & Business", "Mobilität", "Sport", "Bank", "Sonstiges"
  ];
  const CAT_COLORS = ["--c1","--c2","--c3","--c4","--c5","--c6","--c7","--c8","--c10","--c9"];
  const SUBCATS = { "Bank": ["Kredit", "Bankguthaben"] };
  const INTERVAL_LABEL = { 1: "monatlich", 3: "vierteljährlich", 6: "halbjährlich", 12: "jährlich" };
  const PLACEHOLDERS = [
    ["absender_name", "Ihr Name"], ["absender_adresse", "Ihre Adresse"], ["absender_email", "Ihre E-Mail"],
    ["anbieter", "Anbieter"], ["anbieter_adresse", "Anschrift Anbieter"], ["vertrag", "Bezeichnung"],
    ["vertragsnummer", "Vertragsnr."], ["kundennummer", "Kundennr."], ["kuendigungsdatum", "Kündigen zum"],
    ["grund", "Grund"], ["datum", "Heutiges Datum"], ["ort", "Ihr Ort"]
  ];
  const BUILTIN_TEMPLATES = [
    { id: "builtin-ordentlich", builtin: true, name: "Ordentliche Kündigung", desc: "Fristgerecht zum nächstmöglichen Termin",
      body: `{{absender_name}}
{{absender_adresse}}

{{anbieter_adresse}}

{{ort}}, {{datum}}

Kündigung meines Vertrags „{{vertrag}}“
Vertragsnummer: {{vertragsnummer}}
Kundennummer: {{kundennummer}}

Sehr geehrte Damen und Herren,

hiermit kündige ich den oben genannten Vertrag fristgerecht zum {{kuendigungsdatum}}, hilfsweise zum nächstmöglichen Zeitpunkt.

Bitte bestätigen Sie mir den Eingang dieser Kündigung sowie das genaue Vertragsende schriftlich.

Einer Verwendung meiner Daten zu Werbezwecken sowie einer telefonischen Kontaktaufnahme zur Rückgewinnung widerspreche ich.

Mit freundlichen Grüßen

{{absender_name}}` },
    { id: "builtin-sonder", builtin: true, name: "Sonderkündigung", desc: "Außerordentlich, z. B. nach Preiserhöhung oder Leistungsänderung",
      body: `{{absender_name}}
{{absender_adresse}}

{{anbieter_adresse}}

{{ort}}, {{datum}}

Außerordentliche Kündigung – Vertrag „{{vertrag}}“
Vertragsnummer: {{vertragsnummer}}
Kundennummer: {{kundennummer}}

Sehr geehrte Damen und Herren,

hiermit mache ich von meinem Sonderkündigungsrecht Gebrauch und kündige den oben genannten Vertrag außerordentlich zum {{kuendigungsdatum}}.

Grund: {{grund}}

Hilfsweise kündige ich ordentlich zum nächstmöglichen Zeitpunkt.

Bitte bestätigen Sie mir die Kündigung und das Vertragsende schriftlich.

Mit freundlichen Grüßen

{{absender_name}}` },
    { id: "builtin-email", builtin: true, name: "Kurze Kündigung per E-Mail", desc: "Für Abos und Anbieter mit Kündigung per E-Mail oder Kündigungsbutton",
      body: `Betreff: Kündigung {{vertrag}} – Kundennummer {{kundennummer}}

Sehr geehrte Damen und Herren,

hiermit kündige ich meinen Vertrag „{{vertrag}}“ (Vertragsnummer {{vertragsnummer}}) zum {{kuendigungsdatum}}, hilfsweise zum nächstmöglichen Zeitpunkt.

Bitte senden Sie mir eine Kündigungsbestätigung an {{absender_email}}.

Mit freundlichen Grüßen
{{absender_name}}
{{absender_adresse}}` }
  ];

  // ---------- Zustand ----------
  const state = {
    contracts: [], templates: [], profile: {}, photos: [],
    view: "uebersicht", cat: null, q: "", sort: "deadline", showEnded: false,
    loaded: false, editing: null, editingTpl: null, letterFor: null, catOrder: [], panelOrder: [], dragging: false
  };
  let canWrite = true;
  const OLD_KEY = "vertragsordner.v1", BACKUP_KEY = "vertragsordner.lastBackup";
  try { state.lastBackup = localStorage.getItem(BACKUP_KEY) || ""; } catch {}
  function readOldLocal() {
    try {
      const d = JSON.parse(localStorage.getItem(OLD_KEY) || "null");
      if (d && Array.isArray(d.contracts) && d.contracts.length) return d;
    } catch {}
    return null;
  }
  // Unverschlüsselte Altbestände aus der ersten App-Version entfernen.
  // all=false: nur die früher angelegten Sicherheitskopien (.uebernommen/.verworfen); all=true: auch den unentschiedenen Altbestand.
  function clearOldLocal(all) {
    try {
      for (const k of Object.keys(localStorage)) {
        if (k === OLD_KEY ? all : k.startsWith(OLD_KEY + ".")) localStorage.removeItem(k);
      }
    } catch {}
  }
  clearOldLocal(false);

  // ---------- Cloud (Firebase, Frankfurt) & Ende-zu-Ende-Verschlüsselung ----------
  const FIREBASE_CONFIG = {
    apiKey: "AIzaSyDaVyJTtItJrAZl71R2QLn0wTeniq9OH5Y",
    authDomain: "vertragsverwaltung-c1152.firebaseapp.com",
    projectId: "vertragsverwaltung-c1152",
    storageBucket: "vertragsverwaltung-c1152.firebasestorage.app",
    messagingSenderId: "931238031282",
    appId: "1:931238031282:web:10efd29289adc5433efeab"
  };
  let fbAuth = null, fs = null, user = null, dataKey = null, unsubItems = null, pendingPw = null, snapSeq = 0;
  const docIds = new Map();
  const te = new TextEncoder(), td = new TextDecoder();
  const b64 = (buf) => { const u = new Uint8Array(buf); let x = ""; for (let i = 0; i < u.length; i += 0x8000) x += String.fromCharCode.apply(null, u.subarray(i, i + 0x8000)); return btoa(x); };
  const unb64 = (v) => Uint8Array.from(atob(v), c => c.charCodeAt(0));
  const rand = (n) => crypto.getRandomValues(new Uint8Array(n));
  const PW_ITER = 600000, RC_ITER = 200000;
  const CODE_ALPHA = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  function makeCode() { const r = rand(24); let c = ""; for (let i = 0; i < 24; i++) c += CODE_ALPHA[r[i] & 31]; return c.match(/.{4}/g).join("-"); }
  const normCode = (c) => String(c || "").toUpperCase().replace(/[^A-Z0-9]/g, "").replace(/O/g, "0").replace(/I/g, "1");
  async function kek(secret, salt, iter) {
    const base = await crypto.subtle.importKey("raw", te.encode(secret), "PBKDF2", false, ["deriveKey"]);
    return crypto.subtle.deriveKey({ name: "PBKDF2", salt, iterations: iter, hash: "SHA-256" }, base, { name: "AES-GCM", length: 256 }, false, ["wrapKey", "unwrapKey"]);
  }
  async function wrapWith(key, secret, iter) {
    const salt = rand(16), iv = rand(12);
    const k = await kek(secret, salt, iter);
    const w = await crypto.subtle.wrapKey("raw", key, k, { name: "AES-GCM", iv });
    return { salt: b64(salt), iv: b64(iv), wrapped: b64(w), iter };
  }
  async function unwrapWith(box, secret, extractable) {
    const k = await kek(secret, unb64(box.salt), box.iter);
    return crypto.subtle.unwrapKey("raw", unb64(box.wrapped), k, { name: "AES-GCM", iv: unb64(box.iv) }, { name: "AES-GCM", length: 256 }, extractable, ["encrypt", "decrypt"]);
  }
  async function lockedCopy(key) { const raw = await crypto.subtle.exportKey("raw", key); return crypto.subtle.importKey("raw", raw, { name: "AES-GCM" }, false, ["encrypt", "decrypt"]); }
  async function sealItem(obj) {
    const iv = rand(12);
    const ct = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, dataKey, te.encode(JSON.stringify(obj)));
    return { v: 1, iv: b64(iv), ct: b64(ct), at: firebase.firestore.FieldValue.serverTimestamp() };
  }
  async function openItem(d) {
    const pt = await crypto.subtle.decrypt({ name: "AES-GCM", iv: unb64(d.iv) }, dataKey, unb64(d.ct));
    return JSON.parse(td.decode(pt));
  }
  // Schlüssel lokal (nicht auslesbar) merken, damit nicht bei jedem Start das Passwort nötig ist
  function idb() { return new Promise((res, rej) => { const r = indexedDB.open("vertragsordner-keys", 1); r.onupgradeneeded = () => r.result.createObjectStore("k"); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); }); }
  async function keyGet(uid) { try { const d = await idb(); return await new Promise((res) => { const q = d.transaction("k").objectStore("k").get(uid); q.onsuccess = () => res(q.result || null); q.onerror = () => res(null); }); } catch { return null; } }
  async function keyPut(uid, key) { try { const d = await idb(); await new Promise((res) => { const t = d.transaction("k", "readwrite"); t.objectStore("k").put(key, uid); t.oncomplete = res; t.onerror = res; t.onabort = res; }); } catch {} }
  // Datenschlüssel nur auf ausdrücklich gemerkten Geräten dauerhaft ablegen
  let rememberDevice = false;
  async function storeKey(uid, key) { if (rememberDevice) await keyPut(uid, key); else await keyClear(); state.remembered = rememberDevice; }
  async function setRemember(on) {
    rememberDevice = on;
    try { await fbAuth.setPersistence(on ? firebase.auth.Auth.Persistence.LOCAL : firebase.auth.Auth.Persistence.SESSION); } catch (e) { console.error(e); }
  }
  async function keyClear() { try { const d = await idb(); await new Promise((res) => { const t = d.transaction("k", "readwrite"); t.objectStore("k").clear(); t.oncomplete = res; t.onerror = res; }); } catch {} }

  const userDoc = () => fs.collection("users").doc(user.uid);
  const itemsCol = () => userDoc().collection("items");
  const keysDoc = () => userDoc().collection("meta").doc("keys");
  const itemKey = (kind, id) => kind + ":" + id;
  function writeFailed(err) { console.error(err); toast(err && err.code === "permission-denied" ? "Keine Berechtigung zum Speichern. Ihr Konto ist eventuell nicht freigegeben. Bitte App neu öffnen." : "Speichern in der Cloud fehlgeschlagen."); }
  async function putItem(kind, id, data) {
    const k = itemKey(kind, id); let did = docIds.get(k);
    if (!did) { did = itemsCol().doc().id; docIds.set(k, did); }
    const sealed = await sealItem({ kind, id, data });
    itemsCol().doc(did).set(sealed).catch(writeFailed); // nicht warten: funktioniert auch offline
  }
  function delItem(kind, id) {
    const k = itemKey(kind, id), did = docIds.get(k);
    if (!did) return;
    docIds.delete(k);
    itemsCol().doc(did).delete().catch(writeFailed);
  }
  async function replaceAll(p) {
    const ops = [];
    for (const did of docIds.values()) ops.push({ del: did });
    docIds.clear();
    const add = async (kind, id, data) => { const did = itemsCol().doc().id; docIds.set(itemKey(kind, id), did); ops.push({ set: did, data: await sealItem({ kind, id, data }) }); };
    for (const c of p.contracts) { const { id, ...d } = c; await add("contract", id, d); }
    for (const t of p.templates) { const { id, ...d } = t; await add("template", id, d); }
    for (const ph of (p.photos || [])) { const { id, ...d } = ph; await add("photo", id, d); }
    if (p.profile && Object.keys(p.profile).length) await add("profile", "me", p.profile);
    if (p.catOrder && p.catOrder.length) await add("layout", "order", { catOrder: p.catOrder });
    for (let i = 0; i < ops.length; i += 400) {
      const b = fs.batch();
      for (const o of ops.slice(i, i + 400)) { if (o.del) b.delete(itemsCol().doc(o.del)); else b.set(itemsCol().doc(o.set), o.data); }
      b.commit().catch(writeFailed);
    }
  }
  function upsert(list, id, data) { const i = list.findIndex(x => x.id === id); if (i >= 0) list[i] = { ...data, id }; else list.push({ ...data, id }); }
  async function saveFile(name, text, type) {
    const blob = new Blob([text], { type });
    try {
      const file = new File([blob], name, { type });
      if (navigator.canShare && navigator.canShare({ files: [file] })) {
        try { await navigator.share({ files: [file], title: name }); return true; }
        catch (e) { if (e && e.name === "AbortError") return false; }
      }
    } catch (e) {}
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a"); a.href = url; a.download = name;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 5000);
    return true;
  }

  // ---------- Hilfsfunktionen ----------
  const $ = (s, r = document) => r.querySelector(s);
  const esc = (v) => String(v ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const eur = new Intl.NumberFormat("de-DE", { style: "currency", currency: "EUR" });
  const fmtDate = (d) => d ? d.toLocaleDateString("de-DE", { day: "2-digit", month: "2-digit", year: "numeric" }) : "–";
  const fmtMonth = (d) => d.toLocaleDateString("de-DE", { month: "short" }).replace(".", "");
  const today = () => { const t = new Date(); t.setHours(0, 0, 0, 0); return t; };
  const parseISO = (s) => { if (!s || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return null; const [y, m, d] = s.split("-").map(Number); return new Date(y, m - 1, d); };
  const toISO = (d) => d ? `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}` : "";
  const addDays = (d, n) => { const r = new Date(d); r.setDate(r.getDate() + n); return r; };
  const addMonths = (d, n) => { const day = d.getDate(); const r = new Date(d.getFullYear(), d.getMonth() + n, 1); const last = new Date(r.getFullYear(), r.getMonth() + 1, 0).getDate(); r.setDate(Math.min(day, last)); return r; };
  const daysBetween = (a, b) => Math.round((b - a) / 86400000);
  const catIndex = (c) => { const i = CATEGORIES.indexOf(c); if (i >= 0) return i; let h = 0; for (const ch of String(c || "")) h = (h * 31 + ch.charCodeAt(0)) >>> 0; return h % (CATEGORIES.length - 1); };
  const catColor = (c) => `var(${CAT_COLORS[catIndex(c || "Sonstiges")]})`;
  const sharePct = (c) => { const v = Number(c.share); return v > 0 && v < 100 ? v : 100; };
  const myCost = (c) => (Number(c.cost) || 0) * sharePct(c) / 100;
  const monthly = (c) => myCost(c) / (Number(c.interval) || 1); // nur der eigene Anteil

  function toast(msg) {
    const t = document.createElement("div"); t.className = "toast"; t.textContent = msg;
    document.body.appendChild(t); setTimeout(() => t.remove(), 2600);
  }

  // Nächstes Vertragsende und Kündigungsfrist berechnen
  function schedule(c) {
    const now = today();
    if (c.status === "gekuendigt" || c.status === "beendet") {
      return { end: parseISO(c.cancelledTo), deadline: null, state: c.status };
    }
    const start = parseISO(c.start);
    if (!start) return { end: null, deadline: null, state: "unbekannt" };
    const term = Math.max(0, Number(c.term) || 0);
    const renew = Math.max(0, Number(c.renew ?? 1));
    const nv = Math.max(0, Number(c.noticeVal) || 0);
    const unit = c.noticeUnit || "m";
    const minus = (d) => unit === "m" ? addMonths(addDays(d, 1), -nv) : addDays(addDays(d, 1), -(unit === "w" ? nv * 7 : nv));
    // Vertragsende = Tag vor Jahrestag; Frist: Kündigung muss bis zum Tag vor (Ende+1 – Frist) eingehen
    let periodStart = start, months = term || renew || 1;
    let end = addDays(addMonths(periodStart, months), -1);
    let deadline = addDays(minus(end), -1);
    let guard = 0;
    while (deadline < now && guard++ < 600) {
      if (renew === 0) return { end, deadline: null, state: end < now ? "abgelaufen" : "laeuftaus" };
      periodStart = addDays(end, 1);
      end = addDays(addMonths(periodStart, renew), -1);
      deadline = addDays(minus(end), -1);
    }
    if (renew === 0 && term > 0) return { end, deadline, state: "laeuftaus", inMinTerm: true };
    return { end, deadline, state: "aktiv", inMinTerm: addDays(addMonths(start, term), -1) >= end };
  }
  function urgency(s) {
    if (!s.deadline) return null;
    const d = daysBetween(today(), s.deadline);
    if (d <= 30) return { cls: "crit", label: d === 0 ? "heute" : `noch ${d} Tag${d === 1 ? "" : "e"}`, days: d };
    if (d <= 90) return { cls: "warn", label: `in ${d} Tagen`, days: d };
    return { cls: "ok", label: `in ${Math.round(d / 30)} Mon.`, days: d };
  }
  const isActive = (c) => !c.status || c.status === "aktiv";
  // Verträge mit Beginn in der Zukunft zählen erst ab Vertragsbeginn zu den Kosten
  const isFuture = (c) => { const d = parseISO(c.start); return !!d && d > today(); };
  const monthlyNow = (c) => isFuture(c) ? 0 : monthly(c);

  // ---------- Speicher ----------
  const store = {
    async saveContract(id, data) { upsert(state.contracts, id, data); render(); await putItem("contract", id, data); },
    async deleteContract(id) {
      state.contracts = state.contracts.filter(c => c.id !== id);
      for (const ph of state.photos.filter(x => x.contractId === id)) delItem("photo", ph.id);
      state.photos = state.photos.filter(x => x.contractId !== id);
      render(); delItem("contract", id);
    },
    async saveTemplate(id, data) { upsert(state.templates, id, data); render(); await putItem("template", id, data); },
    async deleteTemplate(id) { state.templates = state.templates.filter(t => t.id !== id); render(); delItem("template", id); },
    async saveProfile(data) { state.profile = data; render(); await putItem("profile", "me", data); },
    async savePhoto(p) { const { id, ...d } = p; upsert(state.photos, id, d); render(); await putItem("photo", id, d); },
    async deletePhoto(id) { state.photos = state.photos.filter(x => x.id !== id); render(); delItem("photo", id); },
    async saveLayout(data) {
      if ("catOrder" in data) state.catOrder = data.catOrder || [];
      if ("panelOrder" in data) state.panelOrder = data.panelOrder || [];
      render(); await putItem("layout", "order", { catOrder: state.catOrder, panelOrder: state.panelOrder });
    }
  };
  const newId = () => "v" + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
  function failMsg(e) {
    if (e && e.code === "storage") return "Speichern nicht möglich: Der Speicher des Geräts ist voll oder gesperrt (privates Surfen?).";
    return "Speichern fehlgeschlagen. Bitte erneut versuchen.";
  }

  // ---------- Rendering ----------
  function setNotice(text) { const n = $("#notice"); n.hidden = !text; n.textContent = text || ""; }

  // Eigene Reihenfolge der Kategorien anwenden
  function orderCats(keys, fallback) {
    const o = state.catOrder || [];
    return keys.slice().sort((a, b) => {
      const ia = o.indexOf(a), ib = o.indexOf(b);
      if (ia < 0 && ib < 0) return fallback(a, b);
      if (ia < 0) return 1; if (ib < 0) return -1;
      return ia - ib;
    });
  }

  function render() {
    if (state.dragging) return;
    document.querySelectorAll("nav.tabs a").forEach(a => a.setAttribute("aria-current", a.dataset.view === state.view ? "page" : "false"));
    const v = $("#view");
    if (!state.loaded) { v.innerHTML = `<p class="loading">Ihre Verträge werden geladen …</p>`; return; }
    if (state.view === "vertraege") v.innerHTML = viewContracts();
    else if (state.view === "vorlagen") v.innerHTML = viewTemplates();
    else if (state.view === "absender") v.innerHTML = viewProfile();
    else v.innerHTML = viewOverview();
    if (state.view === "absender") fillProfileForm();
    const s = $("#search"); if (s && state._focusSearch) { s.focus(); s.setSelectionRange(s.value.length, s.value.length); state._focusSearch = false; }
  }

  function viewOverview() {
    const active = state.contracts.filter(isActive);
    const all = state.contracts;
    if (!all.length) return (state.oldLocal ? `<div class="notice">Auf diesem Gerät sind noch <strong>${state.oldLocal.contracts.length} Verträge</strong> aus der vorherigen Version gespeichert. <button class="btn small primary" data-act="migrate">In die Cloud übernehmen</button> <button class="btn small" data-act="migrate-skip">Nicht übernehmen</button></div>` : "") + emptyState();
    const totalM = active.reduce((s, c) => s + monthlyNow(c), 0);
    const fut = active.filter(isFuture).sort((a, b) => String(a.start).localeCompare(String(b.start))), futM = fut.reduce((s, c) => s + monthly(c), 0);
    const withS = active.map(c => ({ c, s: schedule(c) })).map(x => ({ ...x, u: urgency(x.s) }));
    const upcoming = withS.filter(x => x.s.deadline).sort((a, b) => a.s.deadline - b.s.deadline);
    const urgent = upcoming.filter(x => x.u && x.u.days <= 30).length;
    const soon = upcoming.filter(x => x.u && x.u.days <= 90).length;
    const cancelled = all.filter(c => c.status === "gekuendigt").length;

    // Kategorien
    const cats = {};
    for (const c of active) { const k = c.category || "Sonstiges"; (cats[k] ||= { m: 0, n: 0, subs: {} }); cats[k].m += monthlyNow(c); cats[k].n++; if (isFuture(c)) cats[k].f = (cats[k].f || 0) + 1; if (c.sub) cats[k].subs[c.sub] = (cats[k].subs[c.sub] || 0) + 1; }
    for (const k of CATEGORIES) if (!cats[k] && k !== "Sonstiges") cats[k] = { m: 0, n: 0, subs: {} };
    const catRows = orderCats(Object.keys(cats), (a, b) => (cats[b].m - cats[a].m) || (cats[b].n - cats[a].n) || (CATEGORIES.indexOf(a) - CATEGORIES.indexOf(b))).map(k => [k, cats[k]]);
    const max = Math.max(1, ...catRows.map(r => r[1].m));

    const blocks = { cats: blockCats(catRows, max, totalM), deadlines: blockDeadlines(upcoming) };
    const examples = all.some(c => c.example);
    const lb = state.lastBackup ? new Date(state.lastBackup) : null;
    const needBackup = !lb || (Date.now() - lb.getTime()) > 30 * 86400000;
    return `
      ${state.oldLocal ? `<div class="notice">Auf diesem Gerät sind noch <strong>${state.oldLocal.contracts.length} Verträge</strong> aus der vorherigen Version gespeichert (ohne Cloud). <span style="display:inline-flex;gap:6px;flex-wrap:wrap;margin-top:6px"><button class="btn small primary" data-act="migrate">In die Cloud übernehmen</button><button class="btn small" data-act="migrate-skip">Nicht übernehmen</button></span></div>` : ""}
      ${needBackup && all.length ? `<div class="notice" style="background:var(--surface-2)">${lb ? "Ihre letzte Sicherungsdatei ist über 30 Tage alt." : "Sie haben noch keine Sicherungsdatei erstellt."} Sie hilft, falls Sie Passwort und Wiederherstellungscode verlieren. <a href="#absender">Jetzt sichern</a></div>` : ""}
      ${examples ? `<div class="notice" style="background:var(--surface-2)">Die Einträge mit dem Hinweis <strong>Beispiel</strong> sind Beispieldaten zum Ausprobieren. <button class="btn small" data-act="clear-examples" style="margin-left:6px">Beispiele löschen</button></div>` : ""}
      <div class="stats">
        <div class="stat"><div class="label">Fixkosten pro Monat${active.some(c => sharePct(c) < 100) ? " (Ihr Anteil)" : ""}</div><div class="value">${esc(eur.format(totalM))}</div><div class="hint">${active.length - fut.length} laufende${active.length - fut.length === 1 ? "r Vertrag" : " Verträge"}${fut.length ? `<br>+ ${esc(eur.format(futM))} ab ${esc(fmtDate(parseISO(fut[0].start)))}${fut.length > 1 ? ` (${fut.length} Verträge beginnen später)` : ""}` : ""}</div></div>
        <div class="stat"><div class="label">Pro Jahr</div><div class="value">${esc(eur.format(totalM * 12))}</div><div class="hint">alle Zahlungsweisen umgerechnet</div></div>
        <div class="stat"><div class="label">Fristen in 30 Tagen</div><div class="value" style="color:${urgent ? "var(--crit)" : "inherit"}">${urgent}</div><div class="hint">${soon} in den nächsten 90 Tagen</div></div>
        <div class="stat"><div class="label">Gekündigt</div><div class="value">${cancelled}</div><div class="hint">laufen noch bis Vertragsende</div></div>
      </div>
      <div class="blocks" id="blockSort">${orderBlocks().map(b => blocks[b]).join("")}</div>`;
    }
    const BLOCKS = ["cats", "deadlines"];
    function orderBlocks() { const o = (state.panelOrder || []).filter(b => BLOCKS.includes(b)); return [...o, ...BLOCKS.filter(b => !o.includes(b))]; }
    const bgrip = (b, name) => `<button type="button" class="grip bgrip" data-block="${b}" aria-label="Bereich ${esc(name)} verschieben (Pfeiltasten hoch/runter)" title="Bereich nach oben oder unten ziehen"><svg viewBox="0 0 12 18" aria-hidden="true"><circle cx="3" cy="3" r="1.6"/><circle cx="9" cy="3" r="1.6"/><circle cx="3" cy="9" r="1.6"/><circle cx="9" cy="9" r="1.6"/><circle cx="3" cy="15" r="1.6"/><circle cx="9" cy="15" r="1.6"/></svg></button>`;
    function blockDeadlines(upcoming) {
      return `
        <section class="panel block" data-block="deadlines">
          <div class="block-head">${bgrip("deadlines", "Kündigungsfristen")}<h3>Nächste Kündigungsfristen</h3></div>
          ${upcoming.length ? `<div class="deadlines">${upcoming.slice(0, 7).map(({ c, s, u }) => `
            <div class="dl">
              <div class="cal" aria-hidden="true"><div class="m">${esc(fmtMonth(s.deadline))}</div><div class="d">${s.deadline.getDate()}</div></div>
              <div style="min-width:0">
                <div class="title">${esc(c.name)}</div>
                <div class="info">Kündigung bis <span class="mono">${esc(fmtDate(s.deadline))}</span> · Ende <span class="mono">${esc(fmtDate(s.end))}</span></div>
              </div>
              <div style="display:grid;gap:6px;justify-items:end">
                <span class="pill ${u.cls}">${esc(u.label)}</span>
                <button class="btn small" data-act="letter" data-id="${esc(c.id)}">Kündigen</button>
              </div>
            </div>`).join("")}</div>` : `<p class="sub">Keine Fristen berechenbar. Tragen Sie Vertragsbeginn und Laufzeit ein.</p>`}
        </section>`;
    }
    function blockCats(catRows, max, totalM) {
      return `
        <section class="panel block" data-block="cats">
          <div class="panel-head block-head">${bgrip("cats", "Kosten nach Kategorie")}<h3>Kosten nach Kategorie <span class="sub" style="font-family:var(--font-body);font-weight:400">pro Monat</span></h3>${state.catOrder.length ? `<button class="btn small" data-act="reset-order">Reihenfolge zurücksetzen</button>` : ""}</div>
          <p class="drag-hint">Am Griff <svg viewBox="0 0 12 18" width="8" height="12" style="fill:currentColor;vertical-align:-1px" aria-hidden="true"><circle cx="3" cy="3" r="1.6"/><circle cx="9" cy="3" r="1.6"/><circle cx="3" cy="9" r="1.6"/><circle cx="9" cy="9" r="1.6"/><circle cx="3" cy="15" r="1.6"/><circle cx="9" cy="15" r="1.6"/></svg> ziehen, um die Reihenfolge zu ändern.</p>
          <div class="catbars sortable" id="catSort">${catRows.map(([k, r]) => `
            <div class="catrow" data-cat="${esc(k)}">
            <button type="button" class="grip" data-cat="${esc(k)}" aria-label="${esc(k)} verschieben (Pfeiltasten hoch/runter)" title="Ziehen zum Verschieben"><svg viewBox="0 0 12 18" aria-hidden="true"><circle cx="3" cy="3" r="1.6"/><circle cx="9" cy="3" r="1.6"/><circle cx="3" cy="9" r="1.6"/><circle cx="9" cy="9" r="1.6"/><circle cx="3" cy="15" r="1.6"/><circle cx="9" cy="15" r="1.6"/></svg></button>
            <button class="catbar" data-act="${r.n ? "goto-cat" : "new-in-cat"}" data-cat="${esc(k)}" title="${r.n ? "Verträge dieser Kategorie anzeigen" : "Ersten Vertrag in dieser Kategorie anlegen"}"${r.n ? "" : ' style="opacity:.75"'}>
              <span class="name"><span class="dot" style="background:${catColor(k)}"></span><span class="t">${esc(k)}</span></span>
              <span class="amt">${esc(eur.format(r.m))}</span>
              <span class="track"><span class="fill" style="display:block;width:${(r.m / max * 100).toFixed(1)}%;background:${catColor(k)}"></span></span>
              <span class="meta">${r.n ? `${r.n} Vertr${r.n === 1 ? "ag" : "äge"} · ${totalM ? Math.round(r.m / totalM * 100) : 0} % der Fixkosten${r.f ? ` · ${r.f} beginnt später` : ""}${Object.keys(r.subs).length ? " · " + Object.entries(r.subs).map(([n, x]) => `${x}× ${n}`).join(", ") : ""}` : "Noch keine Verträge · Klicken, um einen hinzuzufügen"}</span>
            </button></div>`).join("") || `<p class="sub">Noch keine aktiven Verträge.</p>`}</div>
        </section>`;
  }

  // Beispielverträge nur im Vorführkonto anbieten
  const DEMO_EMAIL = "consulting@jacob-chris.de";
  const isDemo = () => !!(user && String(user.email || "").toLowerCase() === DEMO_EMAIL);
  function emptyState() {
    return `<div class="empty"><strong>Ihr Vertragsordner ist noch leer</strong>
      Legen Sie Ihren ersten Vertrag an. Danach sehen Sie hier Fixkosten, Kategorien und die nächsten Kündigungsfristen.<br>Sie haben schon eine Sicherungsdatei? Unter <a href="#absender">Meine Daten</a> können Sie sie importieren.
      <div style="margin-top:14px;display:flex;gap:8px;flex-wrap:wrap;justify-content:center"><button class="btn primary" data-act="new-contract">Vertrag hinzufügen</button>${isDemo() ? `<button class="btn" data-act="load-examples">Beispielverträge laden</button>` : ""}</div></div>`;
  }

  function filteredContracts() {
    const q = state.q.trim().toLowerCase();
    let list = state.contracts.filter(c => state.showEnded || c.status !== "beendet");
    if (state.cat) list = list.filter(c => (c.category || "Sonstiges") === state.cat);
    if (q) list = list.filter(c => [c.name, c.provider, c.category, c.sub, c.shareWith, c.contractNo, c.customerNo, c.notes].some(v => String(v || "").toLowerCase().includes(q)));
    const withS = list.map(c => ({ c, s: schedule(c) }));
    const far = new Date(9999, 0, 1);
    if (state.sort === "deadline") withS.sort((a, b) => (a.s.deadline || far) - (b.s.deadline || far));
    else if (state.sort === "cost") withS.sort((a, b) => monthly(b.c) - monthly(a.c));
    else withS.sort((a, b) => String(a.c.name).localeCompare(String(b.c.name), "de"));
    return withS;
  }

  function viewContracts() {
    const counts = {};
    for (const c of state.contracts) if (state.showEnded || c.status !== "beendet") { const k = c.category || "Sonstiges"; counts[k] = (counts[k] || 0) + 1; }
    const catsShown = orderCats([...new Set([...CATEGORIES.filter(c => counts[c] || c !== "Sonstiges"), ...Object.keys(counts)])], (a, b) => 0);
    const list = filteredContracts();
    const sumM = list.filter(x => isActive(x.c)).reduce((s, x) => s + monthlyNow(x.c), 0);
    return `
      <div class="section-head">
        <div><h2>${state.cat ? esc(state.cat) : "Alle Verträge"}</h2><p class="sub">${list.length} angezeigt · ${esc(eur.format(sumM))} pro Monat aktiv${state.cat && state.contracts.some(c => (c.category || "Sonstiges") === state.cat) && state.renameCat !== state.cat ? ` · <button type="button" class="linkbtn" data-act="cat-rename">Kategorie umbenennen</button>` : ""}${state.contracts.length ? ` · <button type="button" class="linkbtn" data-act="share-open">Übersicht teilen</button>` : ""}</p>
          ${state.cat && state.renameCat === state.cat ? `<form id="formRename" class="rename-form">
            <label for="rn_name" class="sub">Neuer Name für „${esc(state.cat)}“ – oder eine vorhandene Kategorie, um die Verträge dorthin zu verschieben</label>
            <span style="display:flex;gap:6px;flex-wrap:wrap"><input id="rn_name" value="${esc(state.cat)}" autocomplete="off" required>
            <button class="btn small primary" type="submit">Umbenennen</button><button type="button" class="btn small" data-act="cat-rename-cancel">Abbrechen</button></span></form>` : ""}</div>
        <span style="display:flex;gap:8px;flex-wrap:wrap"><button class="btn" data-act="scan-new">Police scannen</button><button class="btn primary" data-act="new-contract" ${canWrite ? "" : "disabled"}>+ Vertrag hinzufügen</button></span>
      </div>
      <div class="toolbar">
        <input type="search" id="search" placeholder="Suchen nach Name, Anbieter, Nummer …" value="${esc(state.q)}" aria-label="Verträge durchsuchen">
        <select id="sort" aria-label="Sortierung">
          <option value="deadline" ${state.sort === "deadline" ? "selected" : ""}>Nach Kündigungsfrist</option>
          <option value="cost" ${state.sort === "cost" ? "selected" : ""}>Nach Kosten</option>
          <option value="name" ${state.sort === "name" ? "selected" : ""}>Nach Name</option>
        </select>
        <label style="display:flex;gap:6px;align-items:center;font-size:.88rem"><input type="checkbox" id="showEnded" ${state.showEnded ? "checked" : ""}> Beendete zeigen</label>
      </div>
      <div class="chips" role="group" aria-label="Nach Kategorie filtern">
        <button class="chip" data-act="cat" data-cat="" aria-pressed="${!state.cat}">Alle <span class="count">${Object.values(counts).reduce((a, b) => a + b, 0)}</span></button>
        ${catsShown.map(k => `<button class="chip" data-act="cat" data-cat="${esc(k)}" aria-pressed="${state.cat === k}"><span class="dot" style="background:${catColor(k)}"></span>${esc(k)} <span class="count">${counts[k] || 0}</span></button>`).join("")}
      </div>
      ${list.length ? `<div class="cards">${list.map(({ c, s }) => card(c, s)).join("")}</div>`
        : state.contracts.length ? `<div class="empty"><strong>Keine Treffer</strong>Ändern Sie Suche oder Kategorie.</div>` : emptyState()}`;
  }

  function card(c, s) {
    const u = urgency(s);
    let statusPill;
    if (c.status === "gekuendigt") statusPill = `<span class="pill neutral">gekündigt${s.end ? " zum " + esc(fmtDate(s.end)) : ""}</span>`;
    else if (c.status === "beendet") statusPill = `<span class="pill neutral">beendet</span>`;
    else if (s.state === "laeuftaus") statusPill = `<span class="pill neutral">endet automatisch</span>`;
    else if (s.state === "abgelaufen") statusPill = `<span class="pill neutral">abgelaufen</span>`;
    else if (u) statusPill = `<span class="pill ${u.cls}">Frist ${esc(u.label)}</span>`;
    else statusPill = `<span class="pill neutral">Frist unbekannt</span>`;
    const nv = Number(c.noticeVal) || 0, nu = c.noticeUnit || "m";
    const notice = nv ? `${nv} ${({ m: ["Monat", "Monate"], w: ["Woche", "Wochen"], d: ["Tag", "Tage"] })[nu][nv === 1 ? 0 : 1]}` : "–";
    return `<article class="card ${isActive(c) ? "" : "cancelled"}" style="--cat:${catColor(c.category)}">
      <div class="row1">
        <div><h3>${esc(c.name)}</h3><div class="prov">${esc(c.provider)} · ${esc(c.category || "Sonstiges")}${c.sub ? " · " + esc(c.sub) : ""}</div></div>
        <div class="price"><div class="big">${esc(eur.format(myCost(c)))}</div><div class="per">${esc(INTERVAL_LABEL[c.interval] || "monatlich")}</div>${isFuture(c) && isActive(c) ? `<div class="per">zählt erst ab Beginn</div>` : ""}${sharePct(c) < 100 ? `<div class="per">Ihr Anteil ${esc(String(sharePct(c)).replace(".", ","))} % von ${esc(eur.format(Number(c.cost) || 0))}</div>` : ""}</div>
      </div>
      <div class="tags">${isFuture(c) && isActive(c) ? `<span class="pill future">beginnt am ${esc(fmtDate(parseISO(c.start)))}</span>` : ""}${statusPill}${s.inMinTerm && isActive(c) ? `<span class="pill neutral">Mindestlaufzeit</span>` : ""}${c.example ? `<span class="pill example">Beispiel</span>` : ""}${(() => { const n = state.photos.filter(p => p.contractId === c.id).length; return n ? `<span class="pill neutral">📷 ${n}</span>` : ""; })()}</div>
      <dl class="kv">
        ${isActive(c) ? `<dt>Kündigen bis</dt><dd>${esc(fmtDate(s.deadline))}</dd><dt>Nächstes Ende</dt><dd>${esc(fmtDate(s.end))}</dd>` : `<dt>Vertragsende</dt><dd>${esc(fmtDate(s.end))}</dd>`}
        <dt>Kündigungsfrist</dt><dd>${esc(notice)}</dd>
        ${c.contractNo ? `<dt>Vertragsnr.</dt><dd>${esc(c.contractNo)}</dd>` : ""}
      </dl>
      <div class="actions">
        <button class="btn small" data-act="edit" data-id="${esc(c.id)}">Bearbeiten</button>
        <button class="btn small" data-act="move" data-id="${esc(c.id)}">Kategorie ändern</button>
        ${isActive(c) ? `<button class="btn small accent" data-act="letter" data-id="${esc(c.id)}">Kündigung erstellen</button>` : ""}
      </div>
    </article>`;
  }

  function allTemplates() { return [...BUILTIN_TEMPLATES, ...state.templates.slice().sort((a, b) => String(a.name).localeCompare(String(b.name), "de"))]; }

  function viewTemplates() {
    return `
      <div class="section-head">
        <div><h2>Kündigungsvorlagen</h2><p class="sub">Vorlagen mit Platzhaltern. Beim Erstellen werden Ihre Daten und die Vertragsdaten eingesetzt.</p></div>
        <button class="btn primary" data-act="new-template" ${canWrite ? "" : "disabled"}>+ Eigene Vorlage</button>
      </div>
      ${!state.profile.name ? `<div class="notice">Tragen Sie unter <a href="#absender">Meine Daten</a> Ihren Namen und Ihre Adresse ein, damit die Briefe vollständig sind.</div>` : ""}
      <div class="tpl-list">${allTemplates().map(t => `
        <div class="tpl">
          <div><h3>${esc(t.name)} ${t.builtin ? `<span class="pill neutral" style="vertical-align:2px">Standard</span>` : ""}</h3><p>${esc(t.desc || "")}</p></div>
          <div class="actions">
            ${t.builtin ? `<button class="btn small" data-act="copy-template" data-id="${esc(t.id)}" ${canWrite ? "" : "disabled"}>Als eigene Vorlage kopieren</button>`
                        : `<button class="btn small" data-act="edit-template" data-id="${esc(t.id)}">Bearbeiten</button>`}
            <button class="btn small accent" data-act="letter-tpl" data-id="${esc(t.id)}">Verwenden</button>
          </div>
        </div>`).join("")}</div>`;
  }

  function viewProfile() {
    return `
      <div class="section-head"><div><h2>Meine Daten</h2><p class="sub">Absenderangaben für Ihre Kündigungsschreiben.</p></div></div>
      <form class="panel" id="formProfile" style="max-width:640px">
        <div class="form-grid">
          <div class="field full"><label for="p_name">Vor- und Nachname</label><input id="p_name" name="name" autocomplete="name"></div>
          <div class="field full"><label for="p_street">Straße und Hausnummer</label><input id="p_street" name="street" autocomplete="address-line1"></div>
          <div class="field"><label for="p_zip">PLZ</label><input id="p_zip" name="zip" autocomplete="postal-code" inputmode="numeric"></div>
          <div class="field"><label for="p_city">Ort</label><input id="p_city" name="city" autocomplete="address-level2"></div>
          <div class="field full"><label for="p_email">E-Mail</label><input id="p_email" name="email" type="email" autocomplete="email"></div>
        </div>
        <div style="display:flex;justify-content:end;margin-top:14px"><button class="btn primary" type="submit" ${canWrite ? "" : "disabled"}>Speichern</button></div>
      </form>
      ${isDemo() || state.contracts.some(c => c.example) ? `<section class="panel" style="max-width:640px;margin-top:16px">
        <h3>Beispielverträge</h3>
        <p class="sub">15 erfundene Verträge zum Ausprobieren oder Vorführen. Sie sind mit „Beispiel“ markiert und lassen sich in der Übersicht mit einem Tipp wieder löschen. Ihre eigenen Verträge bleiben unverändert.</p>
        <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:12px">${state.contracts.some(c => c.example) ? `<button type="button" class="btn" data-act="clear-examples">Beispiele löschen</button>` : `<button type="button" class="btn" data-act="load-examples" ${canWrite ? "" : "disabled"}>Beispielverträge laden</button>`}</div>
      </section>` : ""}
      <section class="panel" style="max-width:640px;margin-top:16px">
        <h3>Übersicht teilen</h3>
        <p class="sub">Erstellen Sie eine PDF-Übersicht ausgewählter Verträge, zum Beispiel nur Ihrer Versicherungen, und schicken Sie sie selbst an Ihren Berater, Partner oder wen Sie möchten. Die PDF entsteht nur auf Ihrem Gerät.</p>
        <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:12px"><button type="button" class="btn" data-act="share-open" ${state.contracts.length ? "" : "disabled"}>Übersicht teilen</button></div>
      </section>
      <section class="panel" style="max-width:640px;margin-top:16px">
        <h3>Sicherung &amp; Übertragung</h3>
        <p class="sub">Ihre Verträge werden automatisch verschlüsselt in der Cloud gespeichert und auf allen Ihren Geräten abgeglichen. Eine zusätzliche Sicherungsdatei, zum Beispiel in iCloud Drive („In Dateien sichern“), schützt Sie, falls Sie Passwort und Wiederherstellungscode verlieren. Achtung: Die Sicherungsdatei selbst ist nicht verschlüsselt.</p>
        <p class="sub">Letzte Sicherung: <span class="mono">${state.lastBackup ? esc(fmtDate(new Date(state.lastBackup))) : "noch keine"}</span></p>
        <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:12px">
          <button type="button" class="btn primary" data-act="export">Sicherung erstellen</button>
          <label class="btn" for="importFile">Sicherung importieren</label>
          <input type="file" id="importFile" class="vh" accept=".json,application/json">
        </div>
        ${state.pendingImport ? `<div class="confirm" style="background:var(--warn-bg);margin-top:14px">
          <span>Die Datei enthält <strong>${state.pendingImport.contracts.length}</strong> Verträge und <strong>${state.pendingImport.templates.length}</strong> eigene Vorlagen.</span>
          <span style="display:flex;gap:6px;flex-wrap:wrap">
            <button type="button" class="btn small" data-act="import-cancel">Abbrechen</button>
            <button type="button" class="btn small" data-act="import-merge">Hinzufügen</button>
            <button type="button" class="btn small danger" data-act="import-replace">Alles ersetzen</button>
          </span></div>` : ""}
      </section>
      ${accountPanel()}`;
  }
  function accountPanel() {
    const m = state.acctMode;
    return `<section class="panel" style="max-width:640px;margin-top:16px">
      <h3>Konto &amp; Sicherheit</h3>
      <p class="sub">Angemeldet als <strong>${esc(user && user.email)}</strong> · <span class="lock-badge">Ende-zu-Ende-verschlüsselt</span></p>
      <p class="sub" style="margin-top:8px">Ihre Verträge werden auf Ihrem Gerät verschlüsselt, bevor sie in die Cloud (Google Firebase, Rechenzentrum Frankfurt) übertragen werden. Ohne Ihr Passwort oder Ihren Wiederherstellungscode kann niemand sie lesen, auch nicht der Betreiber der App oder Google.</p>
      ${m === "pw" ? `<form id="formPw" class="form-grid" style="margin-top:12px">
          <div class="field full"><label for="pw_old">Aktuelles Passwort</label><input id="pw_old" type="password" autocomplete="current-password" required></div>
          <div class="field"><label for="pw_new">Neues Passwort</label><input id="pw_new" type="password" autocomplete="new-password" minlength="10" required></div>
          <div class="field"><label for="pw_new2">Neues Passwort wiederholen</label><input id="pw_new2" type="password" autocomplete="new-password" minlength="10" required></div>
          <div class="field full" style="display:flex;gap:8px;flex-direction:row;justify-content:end"><button type="button" class="btn" data-act="acct-cancel">Abbrechen</button><button class="btn primary" type="submit">Passwort ändern</button></div>
        </form>`
      : m === "delete" ? `<form id="formDel" class="confirm" style="margin-top:12px;display:grid;gap:10px">
          <span><strong>Konto und alle Verträge endgültig löschen?</strong> Das lässt sich nicht rückgängig machen. Erstellen Sie vorher eine Sicherungsdatei, wenn Sie die Daten behalten möchten.</span>
          <div class="field"><label for="del_pw">Zur Bestätigung Ihr Passwort</label><input id="del_pw" type="password" autocomplete="current-password" required></div>
          <span style="display:flex;gap:6px;justify-content:end"><button type="button" class="btn small" data-act="acct-cancel">Abbrechen</button><button class="btn small danger" type="submit">Endgültig löschen</button></span>
        </form>`
      : `<div class="acct-row">
          <button type="button" class="btn" data-act="acct-pw">Passwort ändern</button>
          <button type="button" class="btn" data-act="logout">Abmelden</button>
          <button type="button" class="btn danger" data-act="acct-delete">Konto löschen</button>
          <button type="button" class="btn" data-act="privacy">Datenschutz &amp; Hinweise</button>
        </div>
        <p class="sub" style="margin-top:12px">${state.remembered ? `Dieses Gerät ist gemerkt: Die App öffnet sich ohne Passwort. <button type="button" class="linkbtn" data-act="forget-device">Gerät nicht mehr merken</button>` : `Dieses Gerät ist nicht gemerkt: Nach dem Schließen der App wird wieder das Passwort verlangt.`}</p>`}
    </section>`;
  }
  function fillProfileForm() {
    const p = state.profile || {};
    for (const k of ["name", "street", "zip", "city", "email"]) { const el = $("#p_" + k); if (el) el.value = p[k] || ""; }
  }

  // ---------- Vertrag-Dialog ----------
  const dlgC = $("#dlgContract"), formC = $("#formContract");
  function openContract(id, presetCat) {
    const c = id ? state.contracts.find(x => x.id === id) : null;
    state.editing = c ? c.id : null;
    $("#dlgContractTitle").textContent = c ? "Vertrag bearbeiten" : "Neuer Vertrag";
    const d = { share: 100, ...(c || { interval: 1, renew: 1, noticeUnit: "m", noticeVal: 1, status: "aktiv", category: presetCat || state.cat || "" }) };
    for (const el of formC.elements) if (el.name) el.value = d[el.name] ?? "";
    $("#f_interval").value = String(d.interval || 1); $("#f_renew").value = String(d.renew ?? 1);
    $("#f_noticeUnit").value = d.noticeUnit || "m"; $("#f_status").value = d.status || "aktiv";
    $("#btnDelete").hidden = !c; $("#delConfirm").hidden = true;
    formContractId = c ? c.id : newId(); formPhotos = state.photos.filter(p => p.contractId === formContractId).sort((a, b) => String(a.createdAt).localeCompare(String(b.createdAt))); renderFormPhotos();
    lastOcrText = ""; lastImage = null; scanStatus(""); $("#scanText").hidden = true; formC.querySelectorAll(".prefilled").forEach(el => el.classList.remove("prefilled"));
    toggleCancelled(); renderCatChips(); renderShare();
    $("#btnSaveContract").disabled = !canWrite;
    dlgC.showModal();
  }
  // ---------- Datenschutzhinweise ----------
  const OPERATOR = { name: "Christoph Jacob", email: "consulting@jacob-chris.de" };
  function privacyHtml() {
    const mail = `<a href="mailto:${esc(OPERATOR.email)}">${esc(OPERATOR.email)}</a>`;
    return `
      <p><strong>Vertragsordner</strong> ist eine private, nicht kommerzielle App. Sie ist kostenlos, enthält keine Werbung und kein Tracking und wird ohne Gewähr bereitgestellt.</p>
      <h3>Verantwortlich</h3>
      <p>${esc(OPERATOR.name)}<br>E-Mail: ${mail}</p>
      <h3>Welche Daten gespeichert werden</h3>
      <ul>
        <li><strong>Anmeldedaten:</strong> Ihre E-Mail-Adresse und Ihr Passwort (nur als nicht umkehrbarer Hash), dazu Zeitpunkt der Registrierung und der letzten Anmeldung.</li>
        <li><strong>Freigabe:</strong> Neue Konten werden vom Betreiber freigegeben. Dazu schicken Sie ihm eine Anfrage, und er trägt Ihre E-Mail-Adresse in eine Freigabeliste in Firebase ein. Die Anfrage schicken Sie mit Ihrem eigenen E-Mail-Programm. Die Liste ist für Nutzer der App nicht einsehbar.</li>
        <li><strong>Ihre Inhalte:</strong> Verträge, Vorlagen, Absenderdaten und Fotos. Sie werden <strong>auf Ihrem Gerät verschlüsselt</strong> (AES-256), bevor sie übertragen werden. Lesen kann sie nur, wer Ihr Passwort oder Ihren Wiederherstellungscode kennt – nicht der Betreiber, nicht Google und nicht GitHub. Der Betreiber sieht lediglich Ihre E-Mail-Adresse und die Anzahl Ihrer verschlüsselten Einträge.</li>
        <li><strong>Technische Daten:</strong> Beim Aufruf der App verarbeiten die Anbieter unten Ihre IP-Adresse und Zeitpunkt des Zugriffs, um die App auszuliefern und die Sicherheit zu gewährleisten.</li>
        <li><strong>Auf Ihrem Gerät:</strong> Die App-Dateien für den Offline-Betrieb. Nur wenn Sie „Auf diesem Gerät angemeldet bleiben“ wählen, zusätzlich Ihre Anmeldung und ein nicht auslesbarer Schlüssel, damit Sie nicht bei jedem Start Ihr Passwort eingeben müssen. Beim Abmelden oder mit „Gerät nicht mehr merken“ wird beides gelöscht. Es werden keine Cookies zu Werbe- oder Analysezwecken gesetzt.</li>
        <li><strong>Texterkennung (Scannen):</strong> Fotos und PDFs werden nur auf Ihrem Gerät ausgewertet und dafür nicht hochgeladen.</li>
      </ul>
      <h3>Wo die Daten liegen</h3>
      <ul>
        <li><strong>Google Firebase</strong> (Google Ireland Ltd. / Google LLC) als Auftragsverarbeiter: Ihre verschlüsselten Inhalte liegen im Rechenzentrum <strong>Frankfurt am Main</strong>. Die Anmeldung (Firebase Authentication) wird von Google weltweit betrieben, Anmeldedaten können daher auch in den USA verarbeitet werden. Google ist nach dem EU-US Data Privacy Framework zertifiziert.</li>
        <li><strong>GitHub Pages</strong> (GitHub Inc., USA) liefert die App-Dateien aus. GitHub ist ebenfalls nach dem EU-US Data Privacy Framework zertifiziert.</li>
      </ul>
      <p>Weitere Dienste werden nicht eingebunden; Schriften und Programmteile liegen in der App selbst.</p>
      <h3>Zweck und Rechtsgrundlage</h3>
      <p>Die Daten werden nur verarbeitet, um Ihnen die App bereitzustellen, die Sie selbst nutzen möchten (Art. 6 Abs. 1 lit. b DSGVO). Eine Weitergabe an Dritte oder eine Auswertung findet nicht statt.</p>
      <h3>Speicherdauer und Löschung</h3>
      <p>Ihre Daten bleiben gespeichert, bis Sie Ihr Konto löschen. Unter <em>Meine Daten → Konto löschen</em> werden Konto und alle Inhalte sofort und endgültig gelöscht.</p>
      <h3>Ihre Rechte</h3>
      <p>Sie haben das Recht auf Auskunft, Berichtigung, Löschung, Einschränkung der Verarbeitung, Datenübertragbarkeit (über <em>Sicherung erstellen</em>) und Widerspruch. Wenden Sie sich dazu an ${mail}. Außerdem können Sie sich bei einer Datenschutz-Aufsichtsbehörde beschweren.</p>
      <h3>Wichtige Hinweise</h3>
      <ul>
        <li>Bewahren Sie Ihren <strong>Wiederherstellungscode</strong> sicher auf. Ohne Passwort und Code kann niemand Ihre Daten wiederherstellen – auch der Betreiber nicht.</li>
        <li>Erstellen Sie gelegentlich eine Sicherungsdatei. Diese Datei ist <strong>nicht verschlüsselt</strong>; bewahren Sie sie sorgfältig auf.</li>
        <li>Berechnete Kündigungsfristen und die Briefvorlagen sind eine Hilfe, aber keine Rechtsberatung. Maßgeblich sind Ihre Vertragsunterlagen.</li>
        <li>Die App wird privat und unentgeltlich bereitgestellt. Eine Haftung für Datenverlust oder Fehler ist im gesetzlich zulässigen Rahmen ausgeschlossen; die Haftung für Vorsatz und grobe Fahrlässigkeit bleibt unberührt.</li>
      </ul>
      <p class="sub">Stand: Dezember 2026</p>`;
  }

  // Fenster „Kategorie ändern“ direkt von der Vertragskarte
  const dlgM = $("#dlgMove"); let moveId = null;
  function openMove(id) {
    const c = state.contracts.find(x => x.id === id); if (!c) return;
    moveId = id;
    const cur = c.category || "Sonstiges", curSub = c.sub || "";
    $("#moveSub").textContent = `„${c.name}“ verschieben nach:`;
    const opt = (cat, sub) => `<button type="button" class="move-opt${sub ? " sub" : ""}" data-mcat="${esc(cat)}" data-msub="${esc(sub || "")}" aria-current="${cat === cur && (sub || "") === curSub}">${sub ? "" : `<span class="dot" style="background:${catColor(cat)}"></span>`}${esc(sub || cat)}${cat === cur && (sub || "") === curSub ? `<span class="now">aktuell</span>` : ""}</button>`;
    $("#moveList").innerHTML = knownCats().map(k => opt(k) + (SUBCATS[k] || []).map(sb => opt(k, sb)).join("")).join("");
    $("#mv_new").value = "";
    dlgM.showModal();
  }
  async function doMove(cat, sub) {
    const c = state.contracts.find(x => x.id === moveId); if (!c) return;
    const { id, ...d } = c; d.category = cat; d.sub = (SUBCATS[cat] || []).includes(sub) ? sub : ""; d.updatedAt = new Date().toISOString();
    dlgM.close();
    if (d.category === (c.category || "Sonstiges") && d.sub === (c.sub || "")) return;
    try { await store.saveContract(id, d); toast(`„${c.name}“ → ${cat}${d.sub ? " · " + d.sub : ""}`); } catch (err) { toast(failMsg(err)); }
  }
  $("#moveList").addEventListener("click", (e) => { const b = e.target.closest("[data-mcat]"); if (b) doMove(b.dataset.mcat, b.dataset.msub); });
  $("#formMoveNew").addEventListener("submit", (e) => { e.preventDefault(); const v = $("#mv_new").value.trim(); if (v) doMove(matchCat(v) || v, ""); });

  // ---------- Übersicht teilen (PDF, nur auf dem Gerät erzeugt) ----------
  const RENEW_LABEL = { 0: "keine – endet automatisch", 1: "monatlich kündbar", 3: "um 3 Monate", 6: "um 6 Monate", 12: "um 12 Monate", 24: "um 24 Monate" };
  const UNIT_LABEL = { m: ["Monat", "Monate"], w: ["Woche", "Wochen"], d: ["Tag", "Tage"] };
  const dlgS = $("#dlgShare");
  function shareSelection() {
    const cats = [...document.querySelectorAll("#shareCats input:checked")].map(i => i.value);
    const onlyActive = $("#sh_active").checked;
    return state.contracts.filter(c => cats.includes(c.category || "Sonstiges") && (!onlyActive || isActive(c)));
  }
  function updateShareCount() {
    const n = shareSelection().length;
    $("#shareCount").textContent = n ? `${n} Vertr${n === 1 ? "ag" : "äge"} in der Übersicht.` : "Bitte mindestens eine Kategorie mit Verträgen wählen.";
    $("#shareGo").disabled = !n;
  }
  function openShare(preCat) {
    const counts = {}; for (const c of state.contracts) { const k = c.category || "Sonstiges"; counts[k] = (counts[k] || 0) + 1; }
    const cats = orderCats(Object.keys(counts), (a, b) => a.localeCompare(b, "de"));
    const pre = preCat && counts[preCat] ? preCat : (counts["Versicherungen"] ? "Versicherungen" : "");
    $("#shareCats").innerHTML = cats.map(k => `<label class="check"><input type="checkbox" value="${esc(k)}" ${!pre || k === pre ? "checked" : ""}><span><span class="dot" style="background:${catColor(k)}"></span>${esc(k)} <span class="sub">(${counts[k]})</span></span></label>`).join("");
    const name = state.profile && state.profile.name;
    $("#sh_nameWrap").hidden = !name; $("#sh_name").checked = !!name;
    $("#sh_nameLbl").textContent = name ? `Meinen Namen angeben (${name})` : "";
    updateShareCount();
    dlgS.showModal();
  }
  dlgS.addEventListener("change", updateShareCount);
  $("#shareGo").addEventListener("click", async () => {
    const list = shareSelection(); if (!list.length) return;
    const opts = { numbers: $("#sh_numbers").checked, notes: $("#sh_notes").checked, name: $("#sh_name").checked && state.profile && state.profile.name };
    let bytes;
    try { bytes = buildOverviewPdf(list, opts); } catch (err) { console.error(err); toast("Die PDF konnte nicht erstellt werden."); return; }
    const cats = [...new Set(list.map(c => c.category || "Sonstiges"))];
    const label = cats.length === 1 ? cats[0] : "Auswahl";
    const fname = `Vertragsuebersicht_${label.replace(/[^A-Za-z0-9ÄÖÜäöüß]+/g, "-")}_${new Date().toISOString().slice(0, 10)}.pdf`;
    dlgS.close();
    await saveFile(fname, bytes, "application/pdf");
  });

  // Kleiner PDF-Schreiber: A4, Helvetica, WinAnsi (deutsche Umlaute, €), automatischer Umbruch und Seitenwechsel.
  const HELV = [278,278,355,556,556,889,667,191,333,333,389,584,278,333,278,278,556,556,556,556,556,556,556,556,556,556,278,278,584,584,584,556,1015,667,667,722,722,667,611,778,722,278,500,667,556,833,722,778,667,778,722,667,611,722,667,944,667,667,611,278,278,278,469,556,333,556,556,500,556,556,278,556,556,222,222,500,222,833,556,556,556,556,333,500,278,556,500,722,500,500,500,334,260,334,584];
  const WIN = { "€": 0x80, "‚": 0x82, "„": 0x84, "…": 0x85, "‘": 0x91, "’": 0x92, "“": 0x93, "”": 0x94, "•": 0x95, "–": 0x96, "—": 0x97 };
  const WINW = { 0x80: 556, 0x82: 222, 0x84: 333, 0x85: 1000, 0x91: 222, 0x92: 222, 0x93: 333, 0x94: 333, 0x95: 350, 0x96: 556, 0x97: 1000 };
  function winCode(ch) { const c = ch.codePointAt(0); if (c >= 32 && c < 127) return c; if (WIN[ch]) return WIN[ch]; if (c >= 160 && c <= 255) return c; if (c === 9 || c === 0x202F || c === 0x2009) return 32; return 63; }
  function charW(code, bold) {
    let w = code >= 32 && code < 127 ? HELV[code - 32] : WINW[code] || (code === 0xDF ? 611 : code >= 0xC0 && code <= 0xDE ? 722 : 556);
    return bold ? w * 1.07 : w;
  }
  const textW = (str, size, bold) => [...str].reduce((s, ch) => s + charW(winCode(ch), bold), 0) * size / 1000;
  function wrapText(str, maxW, size, bold) {
    const out = [];
    for (const para of String(str).split(/\r?\n/)) {
      let line = "";
      for (let word of para.split(/ +/)) {
        while (textW(word, size, bold) > maxW) { // überlange Wörter hart umbrechen
          let i = word.length; while (i > 1 && textW(word.slice(0, i), size, bold) > maxW) i--;
          if (line) { out.push(line); line = ""; }
          out.push(word.slice(0, i)); word = word.slice(i);
        }
        const t = line ? line + " " + word : word;
        if (textW(t, size, bold) > maxW && line) { out.push(line); line = word; } else line = t;
      }
      out.push(line);
    }
    return out;
  }
  function pdfStr(str) { let o = "("; for (const ch of str) { const c = winCode(ch); o += c === 40 || c === 41 || c === 92 ? "\\" + String.fromCharCode(c) : String.fromCharCode(c); } return o + ")"; }
  function buildOverviewPdf(list, opts) {
    const W = 595.28, H = 841.89, L = 50, R = W - 50, TOP = H - 56, BOTTOM = 62, MAXW = R - L;
    const pages = []; let ops, y;
    const newPage = () => { ops = []; pages.push(ops); y = TOP; };
    const need = (h) => { if (y - h < BOTTOM) newPage(); };
    const text = (str, x, size, bold, gray) => ops.push(`BT ${gray != null ? gray + " g " : "0 g "}/${bold ? "F2" : "F1"} ${size} Tf ${x.toFixed(2)} ${y.toFixed(2)} Td ${pdfStr(str)} Tj ET`);
    const para = (str, size, bold, gray, indent = 0, lead = 1.35) => {
      for (const ln of wrapText(str, MAXW - indent, size, bold)) { need(size * lead); y -= size * lead; text(ln, L + indent, size, bold, gray); }
    };
    const rule = (gray = 0.82) => { ops.push(`${gray} G 0.6 w ${L} ${y.toFixed(2)} m ${R} ${y.toFixed(2)} l S`); };
    newPage();
    const now = new Date();
    const own = (c) => monthly(c);
    const act = list.filter(isActive);
    const sumM = act.reduce((s, c) => s + monthlyNow(c), 0);
    y += 4; para("Übersicht meiner Verträge", 20, true, 0.1);
    y -= 4; para(`${opts.name ? opts.name + " · " : ""}erstellt am ${fmtDate(now)}`, 10, false, 0.35);
    y -= 4; para(`${list.length} Vertr${list.length === 1 ? "ag" : "äge"} · laufende Kosten (eigener Anteil): ${eur.format(sumM)} pro Monat, ${eur.format(sumM * 12)} pro Jahr`, 10, false, 0.2);
    y -= 10; rule(0.6);
    const groups = {}; for (const c of list) { const k = c.category || "Sonstiges"; (groups[k] = groups[k] || []).push(c); }
    for (const cat of orderCats(Object.keys(groups), (a, b) => a.localeCompare(b, "de"))) {
      const cs = groups[cat].sort((a, b) => String(a.sub || "").localeCompare(String(b.sub || ""), "de") || String(a.name || "").localeCompare(String(b.name || ""), "de", { numeric: true }));
      const gM = cs.filter(isActive).reduce((s, c) => s + monthlyNow(c), 0);
      need(60); y -= 14;
      para(`${cat}  (${cs.length})`, 14, true, 0.1);
      y -= 2; para(`${eur.format(gM)} pro Monat`, 9.5, false, 0.4);
      for (const c of cs) {
        const s = schedule(c);
        need(70); y -= 10; rule(); y -= 2;
        para(`${c.name || "Ohne Namen"}${c.provider ? " – " + c.provider : ""}`, 11.5, true, 0.1);
        const lines = [];
        const st = c.status === "gekuendigt" ? "gekündigt" : c.status === "beendet" ? "beendet" : isFuture(c) ? `beginnt am ${fmtDate(parseISO(c.start))}` : "läuft";
        lines.push(`${c.sub ? c.sub + " · " : ""}Status: ${st}`);
        if (Number(c.cost)) {
          let b = `Beitrag: ${eur.format(Number(c.cost))} ${INTERVAL_LABEL[Number(c.interval) || 1] || ""}`;
          if (sharePct(c) < 100) b += ` · eigener Anteil ${String(sharePct(c)).replace(".", ",")} %: ${eur.format(myCost(c))}${c.shareWith ? ` (geteilt mit ${c.shareWith})` : ""}`;
          b += ` · entspricht ${eur.format(own(c))} pro Monat`;
          lines.push(b);
        }
        const t = [];
        if (c.start) t.push(`Beginn: ${fmtDate(parseISO(c.start))}`);
        if (Number(c.term)) t.push(`Mindestlaufzeit: ${c.term} Monate`);
        if (c.renew !== undefined && c.renew !== "" && RENEW_LABEL[Number(c.renew)]) t.push(`Verlängerung: ${RENEW_LABEL[Number(c.renew)]}`);
        if (Number(c.noticeVal)) { const u = UNIT_LABEL[c.noticeUnit || "m"] || UNIT_LABEL.m; t.push(`Kündigungsfrist: ${c.noticeVal} ${Number(c.noticeVal) === 1 ? u[0] : u[1]}`); }
        if (t.length) lines.push(t.join(" · "));
        if (isActive(c) && s.deadline) lines.push(`Kündigen bis: ${fmtDate(s.deadline)} · nächstes Vertragsende: ${fmtDate(s.end)}`);
        else if (!isActive(c) && c.cancelledTo) lines.push(`Vertragsende: ${fmtDate(parseISO(c.cancelledTo))}`);
        if (opts.numbers) { const n = []; if (c.contractNo) n.push(`Vertragsnummer: ${c.contractNo}`); if (c.customerNo) n.push(`Kundennummer: ${c.customerNo}`); if (n.length) lines.push(n.join(" · ")); }
        for (const ln of lines) { y -= 1; para(ln, 9.5, false, 0.25, 0, 1.4); }
        if (opts.notes && c.notes && String(c.notes).trim()) { y -= 1; para("Notizen: " + String(c.notes).trim(), 9.5, false, 0.35, 0, 1.4); }
      }
    }
    y -= 18; need(40); rule(0.6); y -= 4;
    para("Die Beträge berücksichtigen nur den eigenen Anteil. Kündigungstermine sind aus den eingetragenen Daten berechnet und ohne Gewähr. Bitte im Zweifel mit den Vertragsunterlagen abgleichen.", 8, false, 0.45);
    // Fußzeile mit Seitenzahl
    pages.forEach((o, i) => { o.push(`BT 0.55 g /F1 8 Tf ${L} 32 Td ${pdfStr("Erstellt mit Vertragsordner am " + fmtDate(now))} Tj ET`); const pg = `Seite ${i + 1} von ${pages.length}`; o.push(`BT 0.55 g /F1 8 Tf ${(R - textW(pg, 8, false)).toFixed(2)} 32 Td ${pdfStr(pg)} Tj ET`); });
    // PDF zusammensetzen (alle Zeichen sind ein Byte, daher gilt Zeichenlänge = Bytelänge)
    const objs = [];
    objs[1] = "<< /Type /Catalog /Pages 2 0 R >>";
    objs[3] = "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>";
    objs[4] = "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>";
    objs[5] = `<< /Producer ${pdfStr("Vertragsordner")} /Title ${pdfStr("Übersicht meiner Verträge")} >>`;
    const kids = [];
    pages.forEach((o, i) => {
      const pid = 6 + i * 2, cid = pid + 1, body = o.join("\n");
      kids.push(`${pid} 0 R`);
      objs[pid] = `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${W} ${H}] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ${cid} 0 R >>`;
      objs[cid] = `<< /Length ${body.length} >>\nstream\n${body}\nendstream`;
    });
    objs[2] = `<< /Type /Pages /Kids [${kids.join(" ")}] /Count ${pages.length} >>`;
    let out = "%PDF-1.4\n%\xE2\xE3\xCF\xD3\n"; const offs = [];
    for (let i = 1; i < objs.length; i++) { offs[i] = out.length; out += `${i} 0 obj\n${objs[i]}\nendobj\n`; }
    const xref = out.length;
    out += `xref\n0 ${objs.length}\n0000000000 65535 f \n` + offs.slice(1).map(o => String(o).padStart(10, "0") + " 00000 n \n").join("");
    out += `trailer\n<< /Size ${objs.length} /Root 1 0 R /Info 5 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
    const bytes = new Uint8Array(out.length); for (let i = 0; i < out.length; i++) bytes[i] = out.charCodeAt(i) & 255;
    return bytes;
  }

  // Kategorie: vorhandene zum Antippen, neue werden angekündigt
  const knownCats = () => orderCats([...new Set([...CATEGORIES, ...state.contracts.map(x => x.category).filter(Boolean)])], (a, b) => a.localeCompare(b, "de"));
  const matchCat = (v) => knownCats().find(k => k.toLowerCase() === v.trim().toLowerCase());
  function renderCatChips() {
    const v = $("#f_category").value.trim(), cats = knownCats(), hit = matchCat(v);
    $("#catChips").innerHTML = cats.map(k => `<button type="button" class="chip" data-catpick="${esc(k)}" aria-pressed="${k === hit}"><span class="dot" style="background:${catColor(k)}"></span>${esc(k)}</button>`).join("");
    const hint = $("#catHint");
    hint.hidden = !v || !!hit;
    hint.textContent = v && !hit ? `＋ Neue Kategorie „${v}“ wird beim Speichern angelegt.` : "";
    const subs = SUBCATS[hit] || [], cur = $("#f_sub").value;
    $("#subWrap").hidden = !subs.length;
    if (!subs.includes(cur)) $("#f_sub").value = "";
    $("#subChips").innerHTML = subs.map(n => `<button type="button" class="chip" data-subpick="${esc(n)}" aria-pressed="${n === $("#f_sub").value}">${esc(n)}</button>`).join("");
  }
  $("#subChips").addEventListener("click", (e) => {
    const b = e.target.closest("[data-subpick]"); if (!b) return;
    $("#f_sub").value = $("#f_sub").value === b.dataset.subpick ? "" : b.dataset.subpick; renderCatChips();
  });
  function renderShare() {
    const v = Number($("#f_share").value) || 100, cost = Number($("#f_cost").value) || 0;
    $("#shareChips").querySelectorAll("[data-share]").forEach(b => b.setAttribute("aria-pressed", String(Number(b.dataset.share) === v)));
    $("#shareInfo").textContent = v < 100 && cost ? `Sie zahlen ${eur.format(cost * v / 100)} von ${eur.format(cost)}. In Übersicht und Summen zählt nur Ihr Anteil.` : v < 100 ? "In Übersicht und Summen zählt nur Ihr Anteil." : "";
  }
  $("#shareChips").addEventListener("click", (e) => { const b = e.target.closest("[data-share]"); if (!b) return; $("#f_share").value = b.dataset.share; renderShare(); });
  $("#f_share").addEventListener("input", renderShare); $("#f_cost").addEventListener("input", renderShare);
  $("#f_category").addEventListener("input", renderCatChips);
  $("#catChips").addEventListener("click", (e) => {
    const b = e.target.closest("[data-catpick]"); if (!b) return;
    $("#f_category").value = b.dataset.catpick; $("#f_category").classList.remove("prefilled"); renderCatChips();
  });
  function toggleCancelled() { $("#cancelledField").hidden = $("#f_status").value === "aktiv"; }
  $("#f_status").addEventListener("change", toggleCancelled);
  formC.addEventListener("submit", async (e) => {
    e.preventDefault();
    const f = Object.fromEntries(new FormData(formC));
    const prev = state.editing ? state.contracts.find(x => x.id === state.editing) : null;
    const data = {
      name: f.name.trim(), provider: f.provider.trim(), category: matchCat(f.category || "") || (f.category || "").trim() || "Sonstiges",
      status: f.status, cost: f.cost === "" ? 0 : Number(f.cost), interval: Number(f.interval),
      start: f.start || "", term: f.term === "" ? 0 : Number(f.term), renew: Number(f.renew),
      noticeVal: f.noticeVal === "" ? 0 : Number(f.noticeVal), noticeUnit: f.noticeUnit,
      cancelledTo: f.status === "aktiv" ? "" : (f.cancelledTo || ""),
      contractNo: f.contractNo.trim(), customerNo: f.customerNo.trim(), providerAddress: f.providerAddress.trim(),
      providerEmail: f.providerEmail.trim(), notes: f.notes.trim(),
      sub: f.sub || "", share: Math.min(100, Math.max(1, Math.round(Number(f.share) || 100))), shareWith: (f.shareWith || "").trim(),
      updatedAt: new Date().toISOString()
    };
    if (prev && prev.example) data.example = true;
    const id = state.editing || formContractId;
    try {
      await store.saveContract(id, data);
      for (const ph of formPhotos.filter(x => x._new)) { const { _new, ...rest } = ph; await store.savePhoto({ ...rest, contractId: id }); }
      dlgC.close(); toast(prev ? "Vertrag gespeichert" : "Vertrag angelegt"); }
    catch (err) { toast(failMsg(err)); }
  });
  $("#btnDelete").addEventListener("click", () => { $("#delConfirm").hidden = false; });
  $("#delNo").addEventListener("click", () => { $("#delConfirm").hidden = true; });
  $("#delYes").addEventListener("click", async () => {
    try { await store.deleteContract(state.editing); dlgC.close(); toast("Vertrag gelöscht"); } catch (err) { toast(failMsg(err)); }
  });

  // ---------- Fotos zum Vertrag: aufnehmen, zuschneiden, verschlüsselt speichern ----------
  let formContractId = null, formPhotos = [], viewing = null;
  function renderFormPhotos() {
    const box = $("#photoList");
    box.innerHTML = formPhotos.map((p, i) => `<button type="button" class="thumb" data-photo="${i}" aria-label="${esc(p.caption || "Foto " + (i + 1))} ansehen"><img src="${esc(p.img)}" alt=""></button>`).join("");
    box.hidden = !formPhotos.length;
    $("#photoHint").textContent = state.editing ? "Foto aufnehmen oder auswählen, Ausschnitt festlegen, fertig. Fotos werden verschlüsselt gespeichert."
      : "Foto aufnehmen oder auswählen und Ausschnitt festlegen. Gespeichert wird es zusammen mit dem Vertrag.";
  }
  const dlgPh = $("#dlgPhoto"), ec = $("#editCanvas");
  let edImg = null, edRot = 0, edSrc = null, crop = null, edDrag = null;
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  function edSource() {
    const r = ((edRot % 4) + 4) % 4; if (!r) return edImg;
    const c = document.createElement("canvas");
    c.width = r % 2 ? edImg.height : edImg.width; c.height = r % 2 ? edImg.width : edImg.height;
    const g = c.getContext("2d"); g.translate(c.width / 2, c.height / 2); g.rotate(r * Math.PI / 2); g.drawImage(edImg, -edImg.width / 2, -edImg.height / 2);
    return c;
  }
  function edLayout() {
    edSrc = edSource();
    const S = 1000 / Math.max(edSrc.width, edSrc.height);
    ec.width = Math.round(edSrc.width * S); ec.height = Math.round(edSrc.height * S);
    ec.style.width = ec.style.height = "1px"; // erst schrumpfen, dann verfügbare Breite messen
    const availW = Math.max(200, $("#editWrap").clientWidth - 12), availH = Math.max(240, window.innerHeight * 0.52);
    const k = Math.min(availW / ec.width, availH / ec.height);
    ec.style.width = Math.round(ec.width * k) + "px"; ec.style.height = Math.round(ec.height * k) + "px";
    crop = { x: ec.width * 0.06, y: ec.height * 0.06, w: ec.width * 0.88, h: ec.height * 0.88 };
    edDraw();
  }
  function edDraw() {
    const g = ec.getContext("2d"), W = ec.width, H = ec.height, { x, y, w, h } = crop;
    g.clearRect(0, 0, W, H); g.drawImage(edSrc, 0, 0, W, H);
    g.fillStyle = "rgba(15,20,28,.55)";
    g.fillRect(0, 0, W, y); g.fillRect(0, y + h, W, H - y - h); g.fillRect(0, y, x, h); g.fillRect(x + w, y, W - x - w, h);
    g.strokeStyle = "rgba(255,255,255,.5)"; g.lineWidth = 1;
    for (let i = 1; i < 3; i++) { g.beginPath(); g.moveTo(x + w * i / 3, y); g.lineTo(x + w * i / 3, y + h); g.moveTo(x, y + h * i / 3); g.lineTo(x + w, y + h * i / 3); g.stroke(); }
    g.strokeStyle = "#fff"; g.lineWidth = 2; g.strokeRect(x, y, w, h);
    const L = Math.min(46, w / 3, h / 3), lw = 7 * ec.width / ec.getBoundingClientRect().width || 7;
    g.strokeStyle = "#e2a316"; g.lineWidth = Math.max(5, Math.min(14, lw)); g.lineCap = "square";
    for (const [cx, cy, dx, dy] of [[x, y, 1, 1], [x + w, y, -1, 1], [x, y + h, 1, -1], [x + w, y + h, -1, -1]]) {
      g.beginPath(); g.moveTo(cx, cy + dy * L); g.lineTo(cx, cy); g.lineTo(cx + dx * L, cy); g.stroke();
    }
  }
  const edPt = (e) => { const b = ec.getBoundingClientRect(); return { x: (e.clientX - b.left) * ec.width / b.width, y: (e.clientY - b.top) * ec.height / b.height, k: ec.width / b.width }; };
  function edHit(p) {
    const R = 30 * p.k, { x, y, w, h } = crop, r = x + w, b = y + h;
    const nx = (v) => Math.abs(p.x - v) < R, ny = (v) => Math.abs(p.y - v) < R;
    if (nx(x) && ny(y)) return "tl"; if (nx(r) && ny(y)) return "tr"; if (nx(x) && ny(b)) return "bl"; if (nx(r) && ny(b)) return "br";
    const inX = p.x > x && p.x < r, inY = p.y > y && p.y < b;
    if (ny(y) && inX) return "t"; if (ny(b) && inX) return "b"; if (nx(x) && inY) return "l"; if (nx(r) && inY) return "r";
    if (inX && inY) return "move";
    return "new";
  }
  ec.addEventListener("pointerdown", (e) => { e.preventDefault(); try { ec.setPointerCapture(e.pointerId); } catch {} const p = edPt(e); edDrag = { mode: edHit(p), p0: p, c0: { ...crop } }; });
  ec.addEventListener("pointermove", (e) => {
    if (!edDrag) return; e.preventDefault();
    const p = edPt(e), { mode, p0, c0 } = edDrag, W = ec.width, H = ec.height, MIN = 40;
    let l = c0.x, t = c0.y, r = c0.x + c0.w, b = c0.y + c0.h;
    if (mode === "move") { l = clamp(c0.x + p.x - p0.x, 0, W - c0.w); t = clamp(c0.y + p.y - p0.y, 0, H - c0.h); r = l + c0.w; b = t + c0.h; }
    else if (mode === "new") { l = clamp(Math.min(p0.x, p.x), 0, W); r = clamp(Math.max(p0.x, p.x), 0, W); t = clamp(Math.min(p0.y, p.y), 0, H); b = clamp(Math.max(p0.y, p.y), 0, H); if (r - l < MIN || b - t < MIN) return; }
    else {
      if (mode.includes("l")) l = clamp(p.x, 0, r - MIN); if (mode.includes("r")) r = clamp(p.x, l + MIN, W);
      if (mode.includes("t")) t = clamp(p.y, 0, b - MIN); if (mode.includes("b")) b = clamp(p.y, t + MIN, H);
    }
    crop = { x: l, y: t, w: r - l, h: b - t }; edDraw();
  });
  const edEnd = () => { edDrag = null; };
  ec.addEventListener("pointerup", edEnd); ec.addEventListener("pointercancel", edEnd);
  $("#photoRotate").addEventListener("click", () => { edRot++; edLayout(); });
  $("#photoFull").addEventListener("click", () => { crop = { x: 0, y: 0, w: ec.width, h: ec.height }; edDraw(); });
  const MAX_PHOTOS = 20;
  const photoCount = () => state.photos.length + formPhotos.filter(p => p._new).length;
  const photoLimitMsg = () => toast(`Es sind höchstens ${MAX_PHOTOS} Fotos möglich. Bitte zuerst ein Foto löschen.`);
  document.addEventListener("click", (e) => {
    if (e.target.closest('label[for="photoFile"]') && photoCount() >= MAX_PHOTOS) { e.preventDefault(); photoLimitMsg(); }
  }, true);
  $("#photoFile").addEventListener("change", async (e) => {
    const f = (e.target.files || [])[0]; e.target.value = "";
    if (!f) return;
    if (photoCount() >= MAX_PHOTOS) { photoLimitMsg(); return; }
    try { edImg = await imageToCanvas(f); } catch (err) { console.error(err); toast("Das Foto konnte nicht geöffnet werden."); return; }
    edRot = 0; $("#photoCaption").value = "";
    dlgPh.showModal(); requestAnimationFrame(edLayout);
  });
  function encodePhoto(src) {
    let maxSide = 1600, q = 0.8, out = null;
    for (let i = 0; i < 10; i++) {
      const sc = Math.min(1, maxSide / Math.max(src.width, src.height));
      const c = document.createElement("canvas"); c.width = Math.max(1, Math.round(src.width * sc)); c.height = Math.max(1, Math.round(src.height * sc));
      const g = c.getContext("2d"); g.fillStyle = "#fff"; g.fillRect(0, 0, c.width, c.height); g.imageSmoothingQuality = "high"; g.drawImage(src, 0, 0, c.width, c.height);
      out = { img: c.toDataURL("image/jpeg", q), w: c.width, h: c.height };
      if (out.img.length <= 450000) return out; // Firestore-Dokument bleibt sicher unter 1 MB
      if (q > 0.62) q -= 0.08; else maxSide = Math.round(maxSide * 0.8);
    }
    return out;
  }
  $("#photoSave").addEventListener("click", async () => {
    const k = edSrc.width / ec.width;
    const sw = Math.max(1, Math.round(crop.w * k)), sh = Math.max(1, Math.round(crop.h * k));
    const c = document.createElement("canvas"); c.width = sw; c.height = sh;
    c.getContext("2d").drawImage(edSrc, Math.round(crop.x * k), Math.round(crop.y * k), sw, sh, 0, 0, sw, sh);
    const enc = encodePhoto(c);
    const ph = { id: newId(), contractId: formContractId, img: enc.img, w: enc.w, h: enc.h, caption: $("#photoCaption").value.trim(), createdAt: new Date().toISOString() };
    dlgPh.close(); edImg = edSrc = null;
    if (state.editing) {
      try { await store.savePhoto(ph); formPhotos.push(ph); toast("Foto gespeichert"); } catch (err) { toast(failMsg(err)); }
    } else { formPhotos.push({ ...ph, _new: true }); toast("Foto hinzugefügt – wird mit dem Vertrag gespeichert"); }
    renderFormPhotos();
  });
  const dlgV = $("#dlgView");
  $("#photoList").addEventListener("click", (e) => {
    const b = e.target.closest("[data-photo]"); if (!b) return;
    viewing = formPhotos[Number(b.dataset.photo)]; if (!viewing) return;
    $("#viewTitle").textContent = viewing.caption || "Foto"; $("#viewImg").src = viewing.img; $("#viewConfirm").hidden = true;
    dlgV.showModal();
  });
  $("#viewDelete").addEventListener("click", () => { $("#viewConfirm").hidden = false; });
  $("#viewNo").addEventListener("click", () => { $("#viewConfirm").hidden = true; });
  $("#viewYes").addEventListener("click", async () => {
    if (!viewing) return;
    formPhotos = formPhotos.filter(p => p !== viewing);
    if (!viewing._new) { try { await store.deletePhoto(viewing.id); } catch (err) { toast(failMsg(err)); } }
    viewing = null; dlgV.close(); renderFormPhotos(); toast("Foto gelöscht");
  });
  $("#viewShare").addEventListener("click", async () => {
    if (!viewing) return;
    const blob = await (await fetch(viewing.img)).blob();
    const name = (viewing.caption || "Vertragsfoto").replace(/[^\wäöüÄÖÜß -]+/g, "").trim() || "Vertragsfoto";
    await saveFile(name + ".jpg", blob, "image/jpeg");
  });

  // ---------- Police scannen: Texterkennung auf dem Gerät ----------
  // Alle Programmteile liegen in der App selbst (keine Verbindung zu fremden Servern außer Firebase)
  const abs = (p) => new URL(p, location.href).href;
  const TESS_URL = abs("vendor/tesseract/tesseract.min.js");
  // PDF.js 6.5.438 (gepatcht, u. a. CVE-2024-4367); Versionsnummer im Pfad, damit Updates sicher ankommen
  const PDF_URL = abs("vendor/pdfjs-6.5.438/pdf.min.mjs");
  const PDF_WORKER = abs("vendor/pdfjs-6.5.438/pdf.worker.min.mjs");
  let pdfLib = null;
  let ocrWorker = null;
  const loadScript = (src) => new Promise((res, rej) => {
    if (document.querySelector(`script[data-src="${src}"]`)) return res();
    const el = document.createElement("script"); el.src = src; el.dataset.src = src;
    el.onload = res; el.onerror = () => { el.remove(); rej(new Error("load")); };
    document.head.appendChild(el);
  });
  function scanStatus(t) { const el = $("#scanStatus"); el.hidden = !t; el.textContent = t || ""; }
  async function getOcr() {
    if (ocrWorker) return ocrWorker;
    statusSink("Texterkennung wird geladen … (nur beim ersten Mal, einige MB)");
    await loadScript(TESS_URL);
    ocrWorker = await Tesseract.createWorker("deu", 1, {
      workerPath: abs("vendor/tesseract/worker.min.js"), corePath: abs("vendor/tesseract/core/"), langPath: abs("vendor/tesseract/lang"),
      logger: (m) => { if (m.status === "recognizing text") statusSink(`Text wird erkannt … ${Math.round((m.progress || 0) * 100)} %`); }
    });
    return ocrWorker;
  }
  async function imageToCanvas(file) {
    const url = URL.createObjectURL(file);
    try {
      const img = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = url; });
      const sc = Math.min(1, 3200 / Math.max(img.naturalWidth, img.naturalHeight));
      const c = document.createElement("canvas");
      c.width = Math.round(img.naturalWidth * sc); c.height = Math.round(img.naturalHeight * sc);
      c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
      return c;
    } finally { URL.revokeObjectURL(url); }
  }
  async function readPdf(file) {
    if (!pdfLib) { pdfLib = await import(PDF_URL); pdfLib.GlobalWorkerOptions.workerSrc = PDF_WORKER; }
    // Kein eval/new Function in PDF.js, keine Skripte, keine Fremdressourcen aus der PDF
    const doc = await pdfLib.getDocument({ data: await file.arrayBuffer(), isEvalSupported: false, enableScripting: false, disableFontFace: true, useSystemFonts: false, stopAtErrors: false }).promise;
    let text = ""; const canvases = [];
    for (let n = 1; n <= Math.min(doc.numPages, 4); n++) {
      const page = await doc.getPage(n);
      const tc = await page.getTextContent();
      const rows = [];
      for (const it of tc.items) {
        if (!it.str) continue;
        const y = it.transform[5], x = it.transform[4];
        let row = rows.find(r => Math.abs(r.y - y) < 3);
        if (!row) { row = { y, items: [] }; rows.push(row); }
        row.items.push({ x, w: it.width || 0, h: Math.abs(it.transform[3]) || 10, s: it.str });
      }
      rows.sort((a, b) => b.y - a.y);
      const pageText = rows.map(r => {
        const its = r.items.sort((a, b) => a.x - b.x); const parts = [[its[0].s]];
        for (let i = 1; i < its.length; i++) {
          const gap = its[i].x - (its[i - 1].x + its[i - 1].w);
          if (gap > its[i].h * 2.5) parts.push([]);
          parts[parts.length - 1].push(its[i].s);
        }
        return parts.map(p => p.join(" ").replace(/\s+/g, " ").trim()).filter(Boolean).join("\n");
      }).join("\n");
      if (pageText.replace(/\s/g, "").length > 60) text += pageText + "\n";
      else {
        const vp = page.getViewport({ scale: 2 });
        const c = document.createElement("canvas"); c.width = vp.width; c.height = vp.height;
        await page.render({ canvasContext: c.getContext("2d"), viewport: vp }).promise;
        canvases.push(c);
      }
    }
    return { text, canvases };
  }

  const INSURERS = ["Allianz Direct", "Allianz", "AXA", "HUK24", "HUK-COBURG", "HUK Coburg", "ERGO", "Generali", "R+V", "DEVK", "SIGNAL IDUNA", "Debeka", "Gothaer", "Zurich", "Württembergische", "WWK", "LVM", "VHV", "Barmenia", "Continentale", "Alte Leipziger", "Nürnberger", "HDI", "Provinzial", "SV SparkassenVersicherung", "Versicherungskammer Bayern", "Concordia", "VGH", "Helvetia", "Baloise", "Basler", "HanseMerkur", "Hanse Merkur", "ARAG", "ROLAND", "Mecklenburgische", "WGV", "CosmosDirekt", "Admiral Direkt", "Verti", "DA Direkt", "Getsafe", "wefox", "Friday", "Hiscox", "Janitos", "Ammerländer", "Haftpflichtkasse", "InterRisk", "die Bayerische", "Volkswohl Bund", "Swiss Life", "Stuttgarter", "Canada Life", "Hallesche", "DKV", "Itzehoer", "Öffentliche", "ADAC", "Feuersozietät", "Rhion", "uniVersa", "Dialog", "Neodigital", "Adcuri", "Konzept & Marketing", "Degenia", "Grundeigentümer-Versicherung", "GVO", "Domcura", "Bavaria Direkt", "Medien-Versicherung", "Waldenburger", "BGV", "Badische", "Dela", "Europa Versicherung", "Mannheimer", "Nürnberger", "Condor", "Neue Leben", "Targo", "Ideal", "Signal", "Huk"];
  const TYPES = [
    [/tierhalter|hundehalter|pferdehalter/i, "Tierhalterhaftpflicht"],
    [/haus-?\s*und\s*grundbesitzer/i, "Haus- und Grundbesitzerhaftpflicht"],
    [/privat[\s-]*haftpflicht|private\s+haftpflicht/i, "Privathaftpflichtversicherung"],
    [/hausrat/i, "Hausratversicherung"],
    [/wohngeb[äa]ude/i, "Wohngebäudeversicherung"],
    [/kfz|kraftfahr|autoversicherung|teilkasko|vollkasko|fahrzeugversicherung/i, "Kfz-Versicherung"],
    [/rechtsschutz/i, "Rechtsschutzversicherung"],
    [/berufsunf[äa]hig/i, "Berufsunfähigkeitsversicherung"],
    [/risiko-?\s*leben/i, "Risikolebensversicherung"],
    [/zahnzusatz|zahnversicherung/i, "Zahnzusatzversicherung"],
    [/krankenzusatz|zusatzversicherung/i, "Krankenzusatzversicherung"],
    [/pflegezusatz|pflegetagegeld|pflegeversicherung/i, "Pflegezusatzversicherung"],
    [/unfallversicherung|unfall-?versicherung/i, "Unfallversicherung"],
    [/reisekranken|reiseversicherung|reiser[üu]cktritt/i, "Reiseversicherung"],
    [/rentenversicherung|altersvorsorge/i, "Rentenversicherung"],
    [/lebensversicherung/i, "Lebensversicherung"],
    [/glasversicherung/i, "Glasversicherung"],
    [/handyversicherung|elektronikversicherung|ger[äa]teversicherung/i, "Geräteversicherung"],
    [/fahrradversicherung/i, "Fahrradversicherung"],
    [/haftpflicht/i, "Haftpflichtversicherung"]
  ];
  const WORDNUM = { ein: 1, eins: 1, einen: 1, einem: 1, einer: 1, zwei: 2, drei: 3, vier: 4, fünf: 5, fuenf: 5, sechs: 6, zwölf: 12, zwoelf: 12 };
  const toNum = (w) => { w = String(w).toLowerCase(); return /^\d+$/.test(w) ? Number(w) : (WORDNUM[w] || 0); };
  const AMOUNT = /(?:€|EUR|Euro)?\s*(\d{1,3}(?:[.\s]\d{3})*|\d+),(\d{2})(?!\d)\s*(?:€|EUR|Euro)?/i;
  const DATE = /(\d{1,2})\s?\.\s?(\d{1,2})\s?\.\s?(\d{4}|\d{2})(?!\d)/;
  const DATE_G = new RegExp(DATE.source, "g");
  function parseDate(m) { if (!m) return ""; let y = Number(m[3]); if (y < 100) y += 2000; const d = Number(m[1]), mo = Number(m[2]); if (d < 1 || d > 31 || mo < 1 || mo > 12 || y < 1990 || y > 2100) return ""; return `${y}-${String(mo).padStart(2, "0")}-${String(d).padStart(2, "0")}`; }
  function intervalIn(t) {
    t = t.toLowerCase();
    if (/viertelj[äa]hr|quartal/.test(t)) return 3;
    if (/halbj[äa]hr/.test(t)) return 6;
    if (/monatlich|je monat|pro monat|\bmtl\b|monatsbeitrag/.test(t)) return 1;
    if (/j[äa]hrlich|pro jahr|je jahr|jahresbeitrag|jahresprämie|p\.\s?a\./.test(t)) return 12;
    return 0;
  }
  function labeledValue(lines, labelRe) {
    for (let i = 0; i < lines.length; i++) {
      const m = lines[i].match(labelRe); if (!m) continue;
      const rest = lines[i].slice(m.index + m[0].length).replace(/^[\s:.#-]+/, "");
      const pick = (str) => { const v = (str.match(/^([A-Z0-9][A-Z0-9./-]*(?:\s[A-Z0-9./-]+){0,3})/i) || [])[1]; return v && /\d/.test(v) && v.replace(/\D/g, "").length >= 3 ? v.replace(/[\s.]+$/, "").slice(0, 40) : ""; };
      const v = pick(rest) || (i + 1 < lines.length ? pick(lines[i + 1].trim()) : "");
      if (v) return v;
    }
    return "";
  }
  function parsePolicy(text) {
    const lines = text.split(/\n/).map(l => l.replace(/\s+/g, " ").trim()).filter(Boolean);
    const all = lines.join("\n"), low = all.toLowerCase();
    const r = {};
    // Anbieter: was im Text zuerst vorkommt (meist der Briefkopf)
    let firstIdx = Infinity;
    for (const name of INSURERS) {
      const re = new RegExp("(^|[^a-zäöü])" + name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/\s|-/g, "[\\s-]?"), "i");
      const m = all.match(re);
      if (m && m.index < firstIdx) { firstIdx = m.index; r.provider = name === "Huk" ? "HUK-COBURG" : name; }
    }
    const gm = all.match(/^[^\n]{0,60}?versicherung\w*[^\n]{0,30}?(\bAG\b|a\.\s?G\.|\bSE\b|\bGmbH\b|\bVVaG\b)/im);
    if (gm && gm.index < firstIdx) r.provider = gm[0].trim().slice(0, 60);
    // Art der Versicherung
    for (const [re, label] of TYPES) if (re.test(all)) { r.name = label; break; }
    const isInsurance = !!r.name || /versicherung|versicherungsschein|police|prämie/i.test(all);
    if (isInsurance) r.category = "Versicherungen";
    if (!r.name && isInsurance) r.name = "Versicherung";
    // Nummern
    r.contractNo = labeledValue(lines, /(versicherungsschein|vers\.?-?schein|versicherungs|vertrags|police[nr]*|vs|vers)\s*-?\s*(nummer|nr\.?|no\.?)/i);
    r.customerNo = labeledValue(lines, /(kunden|mitglieds|kd\.?)\s*-?\s*(nummer|nr\.?)/i);
    // Beitrag
    let best = null;
    lines.forEach((l, i) => {
      if (!/beitrag|pr[äa]mie|zahlbetrag|zu zahlen|gesamt|betrag/i.test(l)) return;
      let m = l.match(AMOUNT), src = l;
      if (!m && lines[i + 1]) { m = lines[i + 1].match(AMOUNT); src = l + " " + lines[i + 1]; }
      if (!m) return;
      let score = 1;
      if (/gesamt|zu zahlen|zahlbetrag|insgesamt|endbeitrag/i.test(l)) score += 3;
      if (/beitrag|pr[äa]mie/i.test(l)) score += 2;
      if (intervalIn(src)) score += 1;
      if (/steuer|nachlass|rabatt|selbstbeteiligung|deckungssumme|versicherungssumme/i.test(l)) score -= 4;
      const val = Number(m[1].replace(/[.\s]/g, "") + "." + m[2]);
      if (val <= 0 || val > 20000) return;
      if (!best || score > best.score || (score === best.score && /gesamt/i.test(l))) best = { score, val, src };
    });
    if (best && best.score > 0) { r.cost = best.val; r.interval = intervalIn(best.src) || intervalIn(all) || 0; }
    else { const iv = intervalIn(all); if (iv) r.interval = iv; }
    // Daten
    lines.forEach((l, i) => {
      const dates = [...l.matchAll(DATE_G)].map(parseDate).filter(Boolean);
      if (/dauer|laufzeit|zeitraum|versicherungsperiode/i.test(l) && dates.length >= 2) { r.start ||= dates[0]; r.end ||= dates[1]; return; }
      const next = () => (lines[i + 1] ? parseDate(lines[i + 1].match(DATE)) : "");
      if (!r.start && /versicherungsbeginn|vertragsbeginn|\bbeginn\b|g[üu]ltig ab|beginnt am/i.test(l)) r.start = dates[0] || next();
      if (!r.end && /ablauf|vertragsende|versicherungsende|endet am|\bende\b/i.test(l)) r.end = dates[0] || next();
    });
    if (r.start && r.end) {
      const a = parseISO(r.start), b = parseISO(r.end);
      const months = Math.round((b - a) / 86400000 / 30.4375);
      if (months >= 1 && months <= 600) r.term = months;
    }
    if (!r.term) { const m = low.match(/(?:laufzeit|vertragsdauer|dauer)[^\n]{0,30}?(\d+|ein|eins|einem|zwei|drei|vier|fünf)\s*jahr/); if (m && toNum(m[1])) r.term = toNum(m[1]) * 12; }
    if (/verl[äa]ngert sich[^\n]{0,60}?(jeweils\s*)?um\s*(ein|1)\s*jahr|stillschweigend[^\n]{0,40}jahr/i.test(all)) r.renew = 12;
    else if (/verl[äa]ngert sich[^\n]{0,60}?monat/i.test(all)) r.renew = 1;
    else if (isInsurance) r.renew = 12;
    // Kündigungsfrist
    const nm = low.match(/k[üu]ndigungsfrist[^\n]{0,50}?(\d+|ein\w*|zwei|drei|vier|sechs)\s*(monat|woche|tag)/) ||
               low.match(/(\d+|ein\w*|zwei|drei|vier|sechs)\s*(monat|woche|tag)\w*\s*(?:vor|zum)\s*(?:dem\s*)?(?:ablauf|ende|schluss)/);
    if (nm && toNum(nm[1])) { r.noticeVal = toNum(nm[1]); r.noticeUnit = nm[2].startsWith("monat") ? "m" : nm[2].startsWith("woche") ? "w" : "d"; }
    return r;
  }
  function applyScan(r, text) {
    const editing = !!state.editing;
    const set = (id, v) => { const el = $(id); if (v === undefined || v === "" || v === 0 || el == null) return false; if (editing && el.value && el.value !== "0") return false; el.value = String(v); el.classList.add("prefilled"); return true; };
    const found = [], missing = [];
    const chk = (label, ok) => (ok ? found : missing).push(label);
    chk("Art", set("#f_name", r.name));
    chk("Anbieter", set("#f_provider", r.provider));
    if (r.category) { set("#f_category", r.category); renderCatChips(); }
    chk("Vertragsnummer", set("#f_contractNo", r.contractNo));
    if (r.customerNo) set("#f_customerNo", r.customerNo);
    chk("Beitrag", set("#f_cost", r.cost));
    chk("Zahlungsweise", set("#f_interval", r.interval));
    chk("Beginn", set("#f_start", r.start));
    chk("Laufzeit", set("#f_term", r.term));
    if (r.renew) set("#f_renew", r.renew);
    chk("Kündigungsfrist", set("#f_noticeVal", r.noticeVal));
    if (r.noticeUnit) set("#f_noticeUnit", r.noticeUnit);
    $("#scanTextPre").textContent = text.trim() || "(kein Text erkannt)";
    $("#scanText").hidden = false;
    if (!found.length) scanStatus("Leider wurden keine Angaben erkannt. Tipp: Foto gerade von oben, hell und ohne Schatten aufnehmen, oder die Angaben von Hand eintragen.");
    else scanStatus(`Erkannt: ${found.join(", ")}. ${missing.length ? "Nicht gefunden: " + missing.join(", ") + ". " : ""}Die gelb markierten Felder bitte prüfen, dann speichern.`);
  }
  let statusSink = (t) => scanStatus(t);
  // Erkannten Text zeilenweise aufbauen; weit auseinanderliegende Wörter (Spalten) als eigene Zeilen
  function ocrText(data) {
    const out = [];
    for (const line of (data.lines || [])) {
      const words = (line.words || []).filter(w => w.text && w.text.trim());
      if (!words.length) continue;
      const h = Math.max(8, (line.bbox.y1 - line.bbox.y0));
      let cur = [words[0].text];
      for (let i = 1; i < words.length; i++) {
        const gap = words[i].bbox.x0 - words[i - 1].bbox.x1;
        if (gap > h * 2.2) { out.push(cur.join(" ")); cur = []; }
        cur.push(words[i].text);
      }
      out.push(cur.join(" "));
    }
    return out.length ? out.join("\n") + "\n" : (data.text || "") + "\n";
  }
  async function ocrFiles(files) {
    let text = "";
    for (const f of files) {
      if (f.type === "application/pdf" || /\.pdf$/i.test(f.name)) {
        statusSink("PDF wird gelesen …");
        const res = await readPdf(f);
        text += res.text;
        for (const c of res.canvases) { const w = await getOcr(); text += ocrText((await w.recognize(c)).data); }
      } else {
        statusSink("Foto wird vorbereitet …");
        const c = await imageToCanvas(f); lastImage = c;
        const w = await getOcr();
        text += ocrText((await w.recognize(c)).data);
      }
    }
    lastOcrText = text;
    return text;
  }
  let lastOcrText = "", lastImage = null;
  async function runScan(files) {
    statusSink = scanStatus;
    let text;
    try { text = await ocrFiles(files); }
    catch (e) {
      console.error(e);
      scanStatus("Die Texterkennung konnte nicht geladen werden oder die Datei ist nicht lesbar. Bitte Internetverbindung prüfen und erneut versuchen.");
      return;
    }
    applyScan(parsePolicy(text), text);
  }
  $("#scanFile").addEventListener("change", (e) => {
    const files = [...(e.target.files || [])]; e.target.value = "";
    if (files.length) runScan(files);
  });
  window.__parsePolicy = parsePolicy;

  // ---------- Einzelne Felder aus Foto übernehmen ----------
  const PICK_FIELDS = {
    f_name: { label: "Bezeichnung", kind: "text" },
    f_provider: { label: "Anbieter", kind: "text" },
    f_contractNo: { label: "Vertragsnummer", kind: "id" },
    f_customerNo: { label: "Kundennummer", kind: "id" },
    f_cost: { label: "Betrag", kind: "amount" },
    f_start: { label: "Vertragsbeginn", kind: "date" },
    f_providerAddress: { label: "Anschrift des Anbieters", kind: "multi" },
    f_providerEmail: { label: "E-Mail für Kündigungen", kind: "email" },
    f_notes: { label: "Notizen", kind: "multi" }
  };
  const CAM_SVG = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 8h3l2-3h6l2 3h3v11H4z"/><circle cx="12" cy="13" r="3.5"/></svg>';
  for (const [id, cfg] of Object.entries(PICK_FIELDS)) {
    const lab = document.querySelector(`label[for="${id}"]`); if (!lab) continue;
    const row = document.createElement("div"); row.className = "label-row";
    lab.replaceWith(row); row.appendChild(lab);
    const btn = document.createElement("button");
    btn.type = "button"; btn.className = "scanbtn"; btn.dataset.pick = id;
    btn.setAttribute("aria-label", `${cfg.label} aus Foto übernehmen`);
    btn.innerHTML = CAM_SVG + "<span>Scan</span>";
    row.appendChild(btn);
  }
  const dlgP = $("#dlgPick");
  let pickTarget = null, pickSel = [];
  const kindOf = () => PICK_FIELDS[pickTarget].kind;
  function extractFor(kind, line) {
    if (kind === "amount") { const m = line.match(AMOUNT); return m ? String(Number(m[1].replace(/[.\s]/g, "") + "." + m[2])) : ""; }
    if (kind === "date") return parseDate(line.match(DATE));
    if (kind === "email") { const m = line.replace(/\s+@\s+/g, "@").match(/[\w.+-]+@[\w-]+(?:\.[\w-]+)+/); return m ? m[0] : ""; }
    if (kind === "id") {
      const after = line.includes(":") ? line.slice(line.lastIndexOf(":") + 1).trim() : "";
      if (after && /\d/.test(after)) return after.slice(0, 40);
      const toks = line.split(/\s+/).filter(t => /\d/.test(t) && t.replace(/\D/g, "").length >= 3);
      return toks.length ? toks.sort((a, b) => b.length - a.length)[0].replace(/[,;]$/, "") : "";
    }
    return line.trim();
  }
  const pickStatus = (t) => { const el = $("#pickStatus"); el.hidden = !t; el.textContent = t || ""; };
  function showMode(mode) { $("#cropView").hidden = mode !== "crop"; $("#lineView").hidden = mode !== "lines"; $("#cropResult").hidden = true; }

  // Foto anzeigen: antippen = vergrößern, ziehen = Rahmen
  const cv = $("#cropCanvas"); let view = null, rect = null, cdrag = null;
  const CW = 1200;
  function setView(v) {
    view = v; rect = null;
    cv.width = CW; cv.height = Math.round(CW * v.h / v.w);
    $("#cropRead").disabled = true;
    const zoomed = v.w < lastImage.width - 1;
    $("#cropReset").hidden = !zoomed;
    $("#cropHelp").innerHTML = zoomed
      ? "<strong>2. Ziehen Sie mit dem Finger einen Rahmen</strong> um die Angabe. Dann „Ausschnitt lesen“. Nochmals tippen vergrößert weiter."
      : "<strong>1. Tippen Sie auf die Stelle</strong>, an der die Angabe steht. Das Foto wird dort vergrößert.";
    drawCrop();
  }
  function drawCrop() {
    if (!lastImage || !view) return;
    const g = cv.getContext("2d");
    g.fillStyle = "#fff"; g.fillRect(0, 0, cv.width, cv.height);
    g.drawImage(lastImage, view.x, view.y, view.w, view.h, 0, 0, cv.width, cv.height);
    if (rect && rect.w > 2 && rect.h > 2) {
      g.fillStyle = "rgba(15,20,28,.45)";
      g.fillRect(0, 0, cv.width, rect.y); g.fillRect(0, rect.y + rect.h, cv.width, cv.height - rect.y - rect.h);
      g.fillRect(0, rect.y, rect.x, rect.h); g.fillRect(rect.x + rect.w, rect.y, cv.width - rect.x - rect.w, rect.h);
      g.strokeStyle = "#e2a316"; g.lineWidth = 4; g.strokeRect(rect.x, rect.y, rect.w, rect.h);
    }
  }
  function showCrop() { setView({ x: 0, y: 0, w: lastImage.width, h: lastImage.height }); showMode("crop"); }
  function zoomAt(px, py) {
    // px/py in Bildkoordinaten; Ausschnitt etwa 1/3 der Bildbreite, Querformat
    const w = Math.max(200, Math.min(view.w / 2.5, lastImage.width)), h = Math.min(lastImage.height, w * 0.75);
    const x = Math.max(0, Math.min(lastImage.width - w, px - w / 2)), y = Math.max(0, Math.min(lastImage.height - h, py - h / 2));
    setView({ x, y, w, h });
  }
  const toCanvas = (e) => { const b = cv.getBoundingClientRect(); return { x: (e.clientX - b.left) * cv.width / b.width, y: (e.clientY - b.top) * cv.height / b.height }; };
  cv.addEventListener("pointerdown", (e) => { e.preventDefault(); try { cv.setPointerCapture(e.pointerId); } catch {} cdrag = toCanvas(e); rect = { x: cdrag.x, y: cdrag.y, w: 0, h: 0 }; });
  cv.addEventListener("pointermove", (e) => {
    if (!cdrag) return; e.preventDefault(); const q = toCanvas(e);
    rect = { x: Math.max(0, Math.min(cdrag.x, q.x)), y: Math.max(0, Math.min(cdrag.y, q.y)), w: Math.abs(q.x - cdrag.x), h: Math.abs(q.y - cdrag.y) };
    drawCrop();
  });
  const endDragCrop = (e) => {
    if (!cdrag) return;
    const start = cdrag; cdrag = null;
    const moved = rect && (rect.w > 25 || rect.h > 25);
    if (!moved) { // Antippen: vergrößern
      rect = null;
      zoomAt(view.x + start.x * view.w / cv.width, view.y + start.y * view.h / cv.height);
      return;
    }
    $("#cropRead").disabled = false; drawCrop();
  };
  cv.addEventListener("pointerup", endDragCrop); cv.addEventListener("pointercancel", () => { cdrag = null; });
  $("#cropReset").addEventListener("click", showCrop);
  window.__cropView = () => view;

  // Ausschnitt aufbereiten: Graustufen + adaptive Schwelle (gegen Schatten, Papierstruktur)
  function binarize(c) {
    const g = c.getContext("2d"), W = c.width, H = c.height;
    const img = g.getImageData(0, 0, W, H), d = img.data, gray = new Float32Array(W * H);
    for (let i = 0, j = 0; i < d.length; i += 4, j++) gray[j] = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
    const I = new Float64Array((W + 1) * (H + 1));
    for (let y = 0; y < H; y++) { let row = 0; for (let x = 0; x < W; x++) { row += gray[y * W + x]; I[(y + 1) * (W + 1) + x + 1] = I[y * (W + 1) + x + 1] + row; } }
    const r = Math.max(12, Math.round(Math.min(W, H) / 10));
    for (let y = 0; y < H; y++) {
      const y0 = Math.max(0, y - r), y1 = Math.min(H, y + r + 1);
      for (let x = 0; x < W; x++) {
        const x0 = Math.max(0, x - r), x1 = Math.min(W, x + r + 1);
        const sum = I[y1 * (W + 1) + x1] - I[y0 * (W + 1) + x1] - I[y1 * (W + 1) + x0] + I[y0 * (W + 1) + x0];
        const mean = sum / ((x1 - x0) * (y1 - y0)), v = gray[y * W + x] < mean * 0.86 ? 0 : 255, k = (y * W + x) * 4;
        d[k] = d[k + 1] = d[k + 2] = v; d[k + 3] = 255;
      }
    }
    g.putImageData(img, 0, 0);
    return c;
  }
  // Nur sicher erkannte Wörter behalten; Barcodes, Logos und Rauschen fallen weg
  function cleanOcr(data) {
    const out = [];
    for (const line of (data.lines || [])) {
      const words = (line.words || []).filter(w => {
        const t = (w.text || "").trim(); if (!t) return false;
        const an = (t.match(/[0-9A-Za-zÄÖÜäöüß]/g) || []).length;
        return w.confidence >= 55 && an >= 1 && an / t.length >= 0.5;
      });
      if (!words.length) continue;
      const txt = words.map(w => w.text).join(" ").trim();
      const an = (txt.match(/[0-9A-Za-zÄÖÜäöüß]/g) || []).length;
      const conf = words.reduce((a, w) => a + w.confidence, 0) / words.length;
      if (an < 2 || conf < 65) continue;
      if (an <= 3 && !/\d/.test(txt) && words.length === 1 && conf < 85) continue; // einzelne Fetzen wie „li“, „nn“
      out.push({ txt, h: line.bbox.y1 - line.bbox.y0 });
    }
    // Deutlich kleinere Zeilen (z. B. Absenderzeile im Briefkopf) weglassen
    const hs = out.map(o => o.h).sort((a, b) => a - b), med = hs[Math.floor(hs.length / 2)] || 0;
    return out.filter(o => out.length < 3 || o.h >= med * 0.72).map(o => o.txt).join("\n");
  }
  async function readRegion() {
    if (!rect) return;
    const k = view.w / cv.width;
    const sx = view.x + rect.x * k, sy = view.y + rect.y * k, sw = rect.w * k, sh = rect.h * k;
    const pad = 6, scale = Math.max(0.5, Math.min(4, 1600 / sw));
    const c = document.createElement("canvas");
    c.width = Math.round((sw + pad * 2) * scale); c.height = Math.round((sh + pad * 2) * scale);
    const g = c.getContext("2d"); g.fillStyle = "#fff"; g.fillRect(0, 0, c.width, c.height);
    g.imageSmoothingQuality = "high";
    g.drawImage(lastImage, Math.max(0, sx - pad), Math.max(0, sy - pad), sw + pad * 2, sh + pad * 2, 0, 0, c.width, c.height);
    statusSink = pickStatus;
    try {
      const w = await getOcr();
      await w.setParameters({ tessedit_pageseg_mode: "6" });
      let text;
      try { text = cleanOcr((await w.recognize(binarize(c))).data); }
      finally { await w.setParameters({ tessedit_pageseg_mode: "3" }); }
      if (kindOf() === "multi") text = text.split("\n").slice(0, 8).join("\n");
      pickStatus("");
      showResult(text);
    } catch (err) { console.error(err); pickStatus("Der Ausschnitt konnte nicht gelesen werden: " + (err && err.message ? err.message : "unbekannter Fehler")); }
    finally { statusSink = scanStatus; }
  }
  function showResult(text) {
    const k = kindOf();
    let v = text;
    if (k !== "multi" && k !== "text") v = extractFor(k, text.replace(/\n/g, " ")) || text.replace(/\n/g, " ");
    else if (k === "text") v = text.replace(/\n/g, " ");
    if (k === "date" && /^\d{4}-\d{2}-\d{2}$/.test(v)) v = fmtDate(parseISO(v));
    if (k === "amount" && /^\d+(\.\d+)?$/.test(v)) v = Number(v).toFixed(2).replace(".", ",");
    $("#cropText").value = v || "";
    $("#cropResult").hidden = false;
    if (!text) pickStatus("Im Ausschnitt wurde kein Text erkannt. Ziehen Sie den Rahmen etwas größer oder nehmen Sie ein schärferes Foto.");
    $("#cropText").focus();
  }
  $("#cropRead").addEventListener("click", readRegion);
  $("#cropApply").addEventListener("click", () => {
    const k = kindOf(); let v = $("#cropText").value.trim();
    if (!v) return;
    if (k === "amount") { const m = v.match(/(\d+(?:[.\s]\d{3})*)(?:,(\d{1,2}))?/); v = m ? String(Number(m[1].replace(/[.\s]/g, "") + "." + (m[2] || "0"))) : ""; }
    if (k === "date") v = parseDate(v.match(DATE)) || (/^\d{4}-\d{2}-\d{2}$/.test(v) ? v : "");
    if (!v) { toast(k === "date" ? "Bitte ein Datum wie 01.03.2024 eingeben." : "Bitte einen Betrag wie 120,50 eingeben."); return; }
    fillField(v);
  });
  $("#cropWhole").addEventListener("click", async () => {
    if (!lastImage) return;
    statusSink = pickStatus;
    try { const w = await getOcr(); lastOcrText = ocrText((await w.recognize(lastImage)).data); pickStatus(""); showLines(); }
    catch (err) { console.error(err); pickStatus("Die Seite konnte nicht gelesen werden: " + (err && err.message ? err.message : "unbekannter Fehler")); }
    finally { statusSink = scanStatus; }
  });

  // Zeilenliste (für PDFs oder „Ganze Seite lesen“)
  function showLines() { showMode("lines"); $("#pickFilter").value = ""; renderPick(); }
  function renderPick() {
    const cfg = PICK_FIELDS[pickTarget]; const multi = cfg.kind === "multi";
    const q = $("#pickFilter").value.trim().toLowerCase();
    const lines = [...new Set(lastOcrText.split("\n").map(l => l.replace(/\s+/g, " ").trim()).filter(l => l.length > 1))];
    const shown = lines.filter(l => !q || l.toLowerCase().includes(q))
      .map(l => ({ l, v: multi ? l : extractFor(cfg.kind, l) })).filter(x => x.v);
    $("#pickHelp").textContent = multi ? "Tippen Sie die passenden Zeilen in der richtigen Reihenfolge an, dann auf „Übernehmen“." : "Tippen Sie die Zeile an, in der die Angabe steht. Grün: das wird übernommen.";
    $("#pickFoot").hidden = !multi;
    const list = $("#pickList"); list.innerHTML = "";
    if (!shown.length) list.innerHTML = `<p class="sub">Keine passende Zeile gefunden.</p>`;
    for (const { l, v } of shown) {
      const b = document.createElement("button"); b.type = "button"; b.className = "pick-line";
      const t = document.createElement("span"); t.textContent = l; b.appendChild(t);
      if (!multi && v !== l) { const h = document.createElement("span"); h.className = "hint"; h.textContent = "→ " + (cfg.kind === "date" ? fmtDate(parseISO(v)) : cfg.kind === "amount" ? eur.format(Number(v)) : v); b.appendChild(h); }
      if (multi) b.setAttribute("aria-pressed", String(pickSel.includes(l)));
      b.addEventListener("click", () => {
        if (multi) { pickSel = pickSel.includes(l) ? pickSel.filter(x => x !== l) : [...pickSel, l]; renderPick(); return; }
        fillField(v);
      });
      list.appendChild(b);
    }
  }
  function fillField(v) {
    const el = $("#" + pickTarget); if (!el) return;
    if (pickTarget === "f_notes" && el.value) el.value = el.value + "\n" + v; else el.value = v;
    el.classList.add("prefilled"); dlgP.close();
    toast(`${PICK_FIELDS[pickTarget].label} übernommen`);
  }
  function openPick(id) {
    pickTarget = id; pickSel = []; pickStatus(""); rect = null;
    $("#pickTitle").textContent = PICK_FIELDS[id].label + " aus Foto";
    if (lastImage) showCrop(); else if (lastOcrText) showLines(); else showMode("none");
    dlgP.showModal();
    if (!lastImage && !lastOcrText) { pickStatus("Fotografieren Sie die Seite mit der Angabe oder wählen Sie ein Foto bzw. PDF."); $("#fieldScanFile").click(); }
  }
  $("#formContract").addEventListener("click", (e) => { const b = e.target.closest("[data-pick]"); if (b) { e.preventDefault(); openPick(b.dataset.pick); } });
  $("#pickFilter").addEventListener("input", renderPick);
  $("#pickApply").addEventListener("click", () => { if (pickSel.length) fillField(pickSel.join("\n")); else toast("Bitte zuerst Zeilen antippen."); });
  $("#fieldScanFile").addEventListener("change", async (e) => {
    const f = (e.target.files || [])[0]; e.target.value = "";
    if (!f) return;
    statusSink = pickStatus;
    try {
      if (f.type === "application/pdf" || /\.pdf$/i.test(f.name)) { lastImage = null; await ocrFiles([f]); pickStatus(""); showLines(); }
      else { pickStatus("Foto wird geladen …"); lastImage = await imageToCanvas(f); pickStatus(""); showCrop(); }
    } catch (err) { console.error(err); pickStatus("Die Datei konnte nicht geöffnet werden: " + (err && err.message ? err.message : "unbekannter Fehler")); }
    finally { statusSink = scanStatus; }
  });

  // ---------- Vorlagen-Dialog ----------
  const dlgT = $("#dlgTemplate"), formT = $("#formTemplate");
  $("#phList").innerHTML = PLACEHOLDERS.map(([k, l]) => `<button type="button" data-ph="${k}" title="${esc(l)}">{{${k}}}</button>`).join("");
  $("#phList").addEventListener("click", (e) => {
    const b = e.target.closest("[data-ph]"); if (!b) return;
    const ta = $("#t_body"); const ins = `{{${b.dataset.ph}}}`;
    const s = ta.selectionStart ?? ta.value.length, en = ta.selectionEnd ?? s;
    ta.value = ta.value.slice(0, s) + ins + ta.value.slice(en); ta.focus(); ta.setSelectionRange(s + ins.length, s + ins.length);
  });
  function openTemplate(id, copyFrom) {
    const t = id ? state.templates.find(x => x.id === id) : null;
    const src = t || copyFrom || { name: "", desc: "", body: BUILTIN_TEMPLATES[0].body };
    state.editingTpl = t ? t.id : null;
    $("#dlgTemplateTitle").textContent = t ? "Vorlage bearbeiten" : "Neue Vorlage";
    $("#t_name").value = copyFrom ? src.name + " (eigene)" : src.name;
    $("#t_desc").value = src.desc || ""; $("#t_body").value = src.body || "";
    $("#btnTplDelete").hidden = !t; $("#tplDelConfirm").hidden = true;
    dlgT.showModal();
  }
  formT.addEventListener("submit", async (e) => {
    e.preventDefault();
    const data = { name: $("#t_name").value.trim(), desc: $("#t_desc").value.trim(), body: $("#t_body").value, updatedAt: new Date().toISOString() };
    const id = state.editingTpl || newId();
    try { await store.saveTemplate(id, data); dlgT.close(); toast("Vorlage gespeichert"); } catch (err) { toast(failMsg(err)); }
  });
  $("#btnTplDelete").addEventListener("click", () => { $("#tplDelConfirm").hidden = false; });
  $("#tplDelNo").addEventListener("click", () => { $("#tplDelConfirm").hidden = true; });
  $("#tplDelYes").addEventListener("click", async () => {
    try { await store.deleteTemplate(state.editingTpl); dlgT.close(); toast("Vorlage gelöscht"); } catch (err) { toast(failMsg(err)); }
  });

  // ---------- Kündigungs-Dialog ----------
  const dlgL = $("#dlgLetter");
  function openLetter(contractId, templateId) {
    const active = state.contracts.filter(isActive);
    const sel = $("#l_contract");
    sel.innerHTML = active.length ? active.map(c => `<option value="${esc(c.id)}">${esc(c.name)} – ${esc(c.provider)}</option>`).join("") : `<option value="">Kein aktiver Vertrag</option>`;
    if (contractId) sel.value = contractId;
    $("#l_template").innerHTML = allTemplates().map(t => `<option value="${esc(t.id)}">${esc(t.name)}</option>`).join("");
    if (templateId) $("#l_template").value = templateId;
    $("#l_reason").value = "";
    setLetterDate();
    updateLetter();
    dlgL.showModal();
  }
  function setLetterDate() {
    const c = state.contracts.find(x => x.id === $("#l_contract").value);
    const s = c ? schedule(c) : null;
    $("#l_date").value = s && s.end ? toISO(s.end) : "";
    $("#l_dateHelp").textContent = s && s.deadline ? `Muss spätestens am ${fmtDate(s.deadline)} beim Anbieter eingehen.` : "";
  }
  function buildLetter() {
    const c = state.contracts.find(x => x.id === $("#l_contract").value);
    const t = allTemplates().find(x => x.id === $("#l_template").value);
    if (!c || !t) return { text: "Bitte zuerst einen aktiven Vertrag anlegen.", missing: [] };
    const p = state.profile || {};
    const addr = [p.street, [p.zip, p.city].filter(Boolean).join(" ")].filter(Boolean).join("\n");
    const d = parseISO($("#l_date").value);
    const values = {
      absender_name: p.name, absender_adresse: addr, absender_email: p.email, ort: p.city,
      anbieter: c.provider, anbieter_adresse: c.providerAddress || c.provider, vertrag: c.name,
      vertragsnummer: c.contractNo, kundennummer: c.customerNo,
      kuendigungsdatum: d ? fmtDate(d) : "nächstmöglichen Zeitpunkt",
      grund: $("#l_reason").value.trim(), datum: fmtDate(today())
    };
    const labels = Object.fromEntries(PLACEHOLDERS);
    const missing = new Set();
    const text = t.body.replace(/\{\{\s*([a-z_]+)\s*\}\}/g, (m, k) => {
      if (!(k in values)) return m;
      const v = values[k];
      if (!v) { missing.add(labels[k] || k); return `[${labels[k] || k}]`; }
      return v;
    });
    return { text, missing: [...missing] };
  }
  function updateLetter() {
    const { text, missing } = buildLetter();
    $("#l_preview").textContent = text;
    const m = $("#l_missing");
    m.hidden = !missing.length;
    m.textContent = missing.length ? `Noch nicht ausgefüllt: ${missing.join(", ")}. Ergänzen Sie diese in „Meine Daten“ oder beim Vertrag.` : "";
  }
  $("#l_contract").addEventListener("change", () => { setLetterDate(); updateLetter(); });
  ["#l_template", "#l_date", "#l_reason"].forEach(s => $(s).addEventListener("input", updateLetter));
  $("#l_copy").addEventListener("click", () => {
    const text = $("#l_preview").textContent;
    const fallback = () => { const r = document.createRange(); r.selectNodeContents($("#l_preview")); const sel = getSelection(); sel.removeAllRanges(); sel.addRange(r); toast("Text markiert – mit Strg/Cmd + C kopieren"); };
    try { navigator.clipboard.writeText(text).then(() => toast("Text kopiert"), fallback); } catch { fallback(); }
  });
  $("#l_download").addEventListener("click", async () => {
    const c = state.contracts.find(x => x.id === $("#l_contract").value);
    const name = "Kuendigung_" + String(c ? c.provider : "Vertrag").replace(/[^\wäöüÄÖÜß-]+/g, "_") + ".txt";
    try { await saveFile(name, $("#l_preview").textContent, "text/plain"); } catch (e) { toast("Datei konnte nicht gespeichert werden"); }
  });
  $("#l_mark").addEventListener("click", async () => {
    const c = state.contracts.find(x => x.id === $("#l_contract").value); if (!c) return;
    const { id, ...rest } = c;
    try {
      await store.saveContract(id, { ...rest, status: "gekuendigt", cancelledTo: $("#l_date").value || toISO(schedule(c).end), cancelledOn: toISO(today()), updatedAt: new Date().toISOString() });
      dlgL.close(); toast(`„${c.name}“ als gekündigt markiert`);
    } catch (err) { toast(failMsg(err)); }
  });

  // ---------- Ereignisse ----------
  document.querySelectorAll("dialog").forEach(d => d.addEventListener("click", (e) => {
    if (e.target.closest("[data-close]")) d.close();
    else if (e.target === d && !d.hasAttribute("data-no-backdrop")) d.close();
  }));
  document.addEventListener("click", async (e) => {
    const b = e.target.closest("[data-act]"); if (!b) return;
    const act = b.dataset.act, id = b.dataset.id;
    if (act === "new-contract") openContract(null);
    else if (act === "scan-new") { openContract(null, "Versicherungen"); $("#scanFile").click(); }
    else if (act === "edit") openContract(id);
    else if (act === "letter") openLetter(id, null);
    else if (act === "letter-tpl") openLetter(null, id);
    else if (act === "new-template") openTemplate(null);
    else if (act === "edit-template") openTemplate(id);
    else if (act === "copy-template") openTemplate(null, BUILTIN_TEMPLATES.find(t => t.id === id));
    else if (act === "cat") { state.cat = b.dataset.cat || null; render(); }
    else if (act === "new-in-cat") openContract(null, b.dataset.cat);
    else if (act === "export") {
      const data = { app: "vertragsordner", version: 1, exportedAt: new Date().toISOString(), contracts: state.contracts, templates: state.templates, profile: state.profile, catOrder: state.catOrder, photos: state.photos };
      const ok = await saveFile(`Vertragsordner-Sicherung_${toISO(today())}.json`, JSON.stringify(data, null, 2), "application/json");
      if (ok) { state.lastBackup = new Date().toISOString(); try { localStorage.setItem(BACKUP_KEY, state.lastBackup); } catch {} render(); toast("Sicherung erstellt"); }
    }
    else if (act === "import-cancel") { state.pendingImport = null; render(); }
    else if (act === "import-merge" || act === "import-replace") {
      const p = state.pendingImport; if (!p) return;
      state.pendingImport = null;
      await doImport(p, act === "import-replace");
    }
    else if (act === "migrate" && state.oldLocal) {
      const o = state.oldLocal;
      state.oldLocal = null;
      await doImport({ contracts: o.contracts, templates: Array.isArray(o.templates) ? o.templates : [], profile: o.profile || {}, catOrder: Array.isArray(o.catOrder) ? o.catOrder.map(String) : [] }, false);
      clearOldLocal(true); // erst nach der verschlüsselten Übernahme den Klartext entfernen
    }
    else if (act === "migrate-skip") {
      state.oldLocal = null;
      clearOldLocal(true);
      render();
    }
    else if (act === "acct-pw") { state.acctMode = "pw"; render(); }
    else if (act === "acct-delete") { state.acctMode = "delete"; render(); }
    else if (act === "acct-cancel") { state.acctMode = null; render(); }
    else if (act === "logout") { await logout(); }
    else if (act === "move") openMove(id);
    else if (act === "forget-device") { await setRemember(false); await keyClear(); state.remembered = false; render(); toast("Dieses Gerät wird nicht mehr gemerkt"); }
    else if (act === "privacy") { $("#privBody").innerHTML = privacyHtml(); $("#dlgPrivacy").showModal(); }
    else if (act === "load-examples") {
      if (!isDemo()) return;
      if (state.contracts.some(c => c.example)) { toast("Die Beispielverträge sind schon geladen."); return; }
      try {
        const r = await fetch("beispielvertraege.json", { cache: "no-cache" }); if (!r.ok) throw new Error(r.status);
        const d = await r.json();
        await doImport({ contracts: d.contracts, templates: [], photos: [], profile: {}, catOrder: [] }, false);
      } catch (err) { console.error(err); toast("Die Beispielverträge konnten nicht geladen werden. Bitte Internetverbindung prüfen."); }
    }
    else if (act === "share-open") { openShare(state.view === "vertraege" ? state.cat : ""); }
    else if (act === "cat-rename") { state.renameCat = state.cat; render(); const i = $("#rn_name"); if (i) { i.focus(); i.select(); } }
    else if (act === "cat-rename-cancel") { state.renameCat = null; render(); }
    else if (act === "reset-order") { try { await store.saveLayout({ catOrder: [] }); toast("Standard-Reihenfolge wiederhergestellt"); } catch (err) { toast(failMsg(err)); } }
    else if (act === "goto-cat") { state.cat = b.dataset.cat; location.hash = "vertraege"; }
    else if (act === "clear-examples") {
      const ex = state.contracts.filter(c => c.example);
      try { for (const c of ex) await store.deleteContract(c.id); toast("Beispiele gelöscht"); } catch (err) { toast(failMsg(err)); }
    }
  });
  document.addEventListener("input", (e) => {
    if (e.target.id === "search") { state.q = e.target.value; state._focusSearch = true; render(); }
  });
  document.addEventListener("change", (e) => {
    if (e.target.id === "importFile") {
      const f = e.target.files && e.target.files[0]; e.target.value = "";
      if (!f) return;
      const r = new FileReader();
      r.onload = () => {
        try {
          const d = JSON.parse(String(r.result));
          if (!d || !Array.isArray(d.contracts)) throw new Error("format");
          const clean = (x) => x && typeof x === "object" && typeof x.id === "string" && x.id;
          state.pendingImport = {
            contracts: d.contracts.filter(clean).map(c => ({ ...c, id: String(c.id) })),
            templates: Array.isArray(d.templates) ? d.templates.filter(clean) : [],
            profile: d.profile && typeof d.profile === "object" ? d.profile : {},
            catOrder: Array.isArray(d.catOrder) ? d.catOrder.map(String) : [],
            photos: Array.isArray(d.photos) ? d.photos.filter(x => clean(x) && typeof x.img === "string" && x.img.startsWith("data:image/")) : []
          };
          render();
        } catch { toast("Diese Datei ist keine Vertragsordner-Sicherung."); }
      };
      r.onerror = () => toast("Die Datei konnte nicht gelesen werden.");
      r.readAsText(f);
      return;
    }
    if (e.target.id === "sort") { state.sort = e.target.value; render(); }
    if (e.target.id === "showEnded") { state.showEnded = e.target.checked; render(); }
  });
  document.addEventListener("submit", async (e) => {
    if (e.target.id === "formPw") { e.preventDefault(); await changePassword(); return; }
    if (e.target.id === "formDel") { e.preventDefault(); await deleteAccount(); return; }
    if (e.target.id === "formRename") {
      e.preventDefault();
      const old = state.renameCat, raw = $("#rn_name").value.trim();
      if (!old || !raw) return;
      const neu = matchCat(raw) || raw;
      state.renameCat = null;
      if (neu === old) { render(); return; }
      try {
        const list = state.contracts.filter(c => (c.category || "Sonstiges") === old);
        for (const c of list) {
          const { id, ...d } = c; d.category = neu;
          if (!(SUBCATS[neu] || []).includes(d.sub)) d.sub = "";
          await store.saveContract(id, d);
        }
        if (state.catOrder.includes(old)) {
          const o = state.catOrder.includes(neu) ? state.catOrder.filter(k => k !== old) : state.catOrder.map(k => k === old ? neu : k);
          await store.saveLayout({ catOrder: o });
        }
        state.cat = neu; render();
        toast(`${list.length} Vertr${list.length === 1 ? "ag" : "äge"} nach „${neu}“ verschoben`);
      } catch (err) { toast(failMsg(err)); }
      return;
    }
    if (e.target.id !== "formProfile") return;
    e.preventDefault();
    const data = Object.fromEntries([...new FormData(e.target)].map(([k, v]) => [k, String(v).trim()]));
    try { await store.saveProfile(data); toast("Ihre Daten wurden gespeichert"); } catch (err) { toast(failMsg(err)); }
  });

  // ---------- Kategorien per Drag & Drop sortieren ----------
  let drag = null;
  const currentOrder = () => [...document.querySelectorAll("#catSort .catrow")].map(r => r.dataset.cat);
  const currentBlocks = () => [...document.querySelectorAll("#blockSort > .block")].map(r => r.dataset.block);
  async function saveOrder(order) {
    state.catOrder = order;
    try { await store.saveLayout({ catOrder: order }); } catch (err) { toast(failMsg(err)); }
  }
  async function saveBlocks(order) {
    state.panelOrder = order;
    try { await store.saveLayout({ panelOrder: order }); } catch (err) { toast(failMsg(err)); }
  }
  document.addEventListener("pointerdown", (e) => {
    const g = e.target.closest("#catSort .grip, #blockSort .bgrip"); if (!g || (e.pointerType === "mouse" && e.button !== 0)) return;
    e.preventDefault();
    const isBlock = g.classList.contains("bgrip");
    const row = g.closest(isBlock ? ".block" : ".catrow");
    drag = { row, list: row.parentElement, id: e.pointerId, isBlock, sel: isBlock ? ":scope > .block" : ".catrow", start: (isBlock ? currentBlocks() : currentOrder()).join("|") };
    row.classList.add("dragging"); document.body.classList.add("is-dragging");
    state.dragging = true; drag.lastY = e.clientY;
    requestAnimationFrame(autoScroll);
  });
  function placeDrag() {
    const rows = [...drag.list.querySelectorAll(drag.sel)].filter(r => r !== drag.row);
    let before = null;
    for (const r of rows) { const b = r.getBoundingClientRect(), th = drag.isBlock ? Math.min(b.height / 2, 90) : b.height / 2; if (drag.lastY < b.top + th) { before = r; break; } }
    if (drag.row.nextElementSibling !== before || (before === null && drag.list.lastElementChild !== drag.row)) drag.list.insertBefore(drag.row, before);
  }
  // Beim Ziehen an den Bildschirmrand scrollt die Seite mit
  function autoScroll() {
    if (!drag) return;
    const y = drag.lastY, edge = 80, H = window.innerHeight;
    let dy = 0;
    if (y < edge) dy = -Math.ceil((edge - y) / 3); else if (y > H - edge) dy = Math.ceil((y - (H - edge)) / 3);
    if (dy) { window.scrollBy(0, dy); placeDrag(); }
    requestAnimationFrame(autoScroll);
  }
  document.addEventListener("pointermove", (e) => {
    if (!drag || e.pointerId !== drag.id) return;
    e.preventDefault();
    drag.lastY = e.clientY; placeDrag();
  }, { passive: false });
  function endDrag(e) {
    if (!drag || (e && e.pointerId !== drag.id)) return;
    drag.row.classList.remove("dragging"); document.body.classList.remove("is-dragging");
    const isBlock = drag.isBlock, order = isBlock ? currentBlocks() : currentOrder(), changed = order.join("|") !== drag.start;
    drag = null; state.dragging = false;
    if (changed) (isBlock ? saveBlocks(order) : saveOrder(order)).then(render); else render();
  }
  document.addEventListener("pointerup", endDrag);
  document.addEventListener("pointercancel", endDrag);
  document.addEventListener("keydown", (e) => {
    const bg = e.target.closest && e.target.closest("#blockSort .bgrip");
    if (bg && (e.key === "ArrowUp" || e.key === "ArrowDown")) {
      e.preventDefault();
      const order = currentBlocks(), i = order.indexOf(bg.dataset.block), j = i + (e.key === "ArrowUp" ? -1 : 1);
      if (j < 0 || j >= order.length) return;
      [order[i], order[j]] = [order[j], order[i]];
      const b = bg.dataset.block;
      saveBlocks(order).then(() => { render(); const n = document.querySelector(`#blockSort .bgrip[data-block="${b}"]`); if (n) n.focus(); });
      return;
    }
    const g = e.target.closest && e.target.closest("#catSort .grip");
    if (!g || (e.key !== "ArrowUp" && e.key !== "ArrowDown")) return;
    e.preventDefault();
    const order = currentOrder(), i = order.indexOf(g.dataset.cat), j = i + (e.key === "ArrowUp" ? -1 : 1);
    if (j < 0 || j >= order.length) return;
    [order[i], order[j]] = [order[j], order[i]];
    const cat = g.dataset.cat;
    saveOrder(order).then(() => { render(); const ng = [...document.querySelectorAll("#catSort .grip")].find(x => x.dataset.cat === cat); if (ng) ng.focus(); });
  });

  const VIEWS = ["uebersicht", "vertraege", "vorlagen", "absender"];
  function route() { const h = location.hash.slice(1); state.view = VIEWS.includes(h) ? h : "uebersicht"; render(); }
  window.addEventListener("hashchange", route);

  async function doImport(p, replace) {
    try {
      if (replace) {
        state.contracts = p.contracts; state.templates = p.templates; state.profile = p.profile; state.catOrder = p.catOrder; state.photos = p.photos || [];
        await replaceAll(p);
      } else {
        for (const c of p.contracts) { const { id, ...d } = c; upsert(state.contracts, id, d); await putItem("contract", id, d); }
        for (const t of p.templates) { const { id, ...d } = t; upsert(state.templates, id, d); await putItem("template", id, d); }
        for (const ph of (p.photos || [])) { const { id, ...d } = ph; upsert(state.photos, id, d); await putItem("photo", id, d); }
        if ((!state.profile || !state.profile.name) && p.profile && Object.keys(p.profile).length) { state.profile = p.profile; await putItem("profile", "me", p.profile); }
        if (!state.catOrder.length && p.catOrder.length) { state.catOrder = p.catOrder; await putItem("layout", "order", { catOrder: p.catOrder, panelOrder: state.panelOrder }); }
      }
      toast(`${p.contracts.length} Verträge importiert`); location.hash = "uebersicht"; render();
    } catch (err) { writeFailed(err); }
  }

  // ---------- Anmeldung & Entsperren ----------
  const authEl = $("#auth"), appEl = $("#app");
  const AUTH_ERR = {
    "auth/invalid-credential": "E-Mail-Adresse oder Passwort ist falsch.",
    "auth/wrong-password": "E-Mail-Adresse oder Passwort ist falsch.",
    "auth/user-not-found": "E-Mail-Adresse oder Passwort ist falsch.",
    "auth/invalid-email": "Diese E-Mail-Adresse ist ungültig.",
    "auth/email-already-in-use": "Für diese E-Mail-Adresse gibt es schon ein Konto. Bitte anmelden.",
    "auth/weak-password": "Das Passwort ist zu schwach.",
    "auth/too-many-requests": "Zu viele Versuche. Bitte warten Sie einige Minuten.",
    "auth/network-request-failed": "Keine Internetverbindung.",
    "auth/requires-recent-login": "Bitte melden Sie sich erneut an und versuchen Sie es dann noch einmal."
  };
  const authMsg = (e) => (e && AUTH_ERR[e.code]) || "Das hat nicht geklappt. Bitte erneut versuchen.";
  const KONTO2 = new URLSearchParams(location.search).get("konto") === "2";
  if (KONTO2) {
    const ml = document.querySelector('link[rel="manifest"]'); if (ml) ml.href = "manifest-2.webmanifest";
    const mt = document.querySelector('meta[name="apple-mobile-web-app-title"]'); if (mt) mt.content = "Verträge 2";
    document.title = "Vertragsordner (2. Konto)";
    const sub = document.querySelector("header .brand p"); if (sub) sub.textContent = "Zweites Konto";
  }
  const brandHtml = `<div class="brand"><div class="brand-mark" aria-hidden="true"></div><div><h1>Vertragsordner</h1><p>${KONTO2 ? "Zweites Konto" : "Verträge, Kosten, Kündigungsfristen"}</p></div></div>`;

  function showApp() { authEl.hidden = true; appEl.hidden = false; }
  function showAuth(mode, opts = {}) {
    appEl.hidden = true; authEl.hidden = false;
    const err = opts.error ? `<div class="err" role="alert">${esc(opts.error)}</div>` : "";
    const info = opts.info ? `<div class="info">${esc(opts.info)}</div>` : "";
    let h = "";
    if (mode === "login") h = `
      <h2>Anmelden</h2>${err}${info}
      <form id="fLogin" style="display:grid;gap:12px">
        <div class="field"><label for="a_email">E-Mail-Adresse</label><input id="a_email" type="email" autocomplete="username" required value="${esc(opts.email || "")}"></div>
        <div class="field"><label for="a_pw">Passwort</label><input id="a_pw" type="password" autocomplete="current-password" required></div>
        <label class="check"><input type="checkbox" id="a_remember"><span>Auf diesem Gerät angemeldet bleiben<br><span class="sub" style="font-size:.8rem">Nur auf eigenen Geräten wählen. Sonst wird nach dem Schließen wieder das Passwort verlangt.</span></span></label>
        <button class="btn primary" type="submit">Anmelden</button>
      </form>
      <div class="auth-links"><button class="linkbtn" data-auth="register">Neues Konto erstellen</button><button class="linkbtn" data-auth="forgot">Passwort vergessen?</button></div>`;
    else if (mode === "register") h = `
      <h2>Konto erstellen</h2>${err}
      <p>Ihre Verträge werden mit Ihrem Passwort verschlüsselt und auf allen Ihren Geräten abgeglichen. Wählen Sie ein Passwort mit mindestens 10 Zeichen.</p>
      <form id="fRegister" style="display:grid;gap:12px">
        <div class="field"><label for="r_email">E-Mail-Adresse</label><input id="r_email" type="email" autocomplete="username" required value="${esc(opts.email || "")}"></div>
        <div class="field"><label for="r_pw">Passwort</label><input id="r_pw" type="password" autocomplete="new-password" minlength="10" required></div>
        <div class="field"><label for="r_pw2">Passwort wiederholen</label><input id="r_pw2" type="password" autocomplete="new-password" minlength="10" required></div>
        <label class="check"><input type="checkbox" id="r_remember"><span>Auf diesem Gerät angemeldet bleiben<br><span class="sub" style="font-size:.8rem">Nur auf eigenen Geräten wählen. Sonst wird nach dem Schließen wieder das Passwort verlangt.</span></span></label>
        <div class="info"><strong>Hinweis:</strong> Nach der Registrierung muss Ihr Konto von ${esc(OPERATOR.name)} freigegeben werden. Sie schicken dazu mit einem Tipp eine Anfrage per E-Mail. Das geht meist innerhalb eines Tages.</div>
        <p class="sub" style="margin:0;font-size:.85rem">Mit dem Erstellen des Kontos bestätigen Sie, die <button type="button" class="linkbtn" data-act="privacy">Datenschutzhinweise</button> gelesen zu haben.</p>
        <button class="btn primary" type="submit">Konto erstellen</button>
      </form>
      <div class="auth-links"><button class="linkbtn" data-auth="login">Ich habe schon ein Konto</button></div>`;
    else if (mode === "forgot") h = `
      <h2>Passwort vergessen</h2>${err}${info}
      <p>Sie bekommen eine E-Mail zum Zurücksetzen. Danach brauchen Sie einmalig Ihren <strong>Wiederherstellungscode</strong>, um Ihre verschlüsselten Verträge wieder zu öffnen.</p>
      <form id="fForgot" style="display:grid;gap:12px">
        <div class="field"><label for="f_email">E-Mail-Adresse</label><input id="f_email" type="email" autocomplete="username" required value="${esc(opts.email || "")}"></div>
        <button class="btn primary" type="submit">E-Mail senden</button>
      </form>
      <div class="auth-links"><button class="linkbtn" data-auth="login">Zurück zur Anmeldung</button></div>`;
    else if (mode === "unlock") h = `
      <h2>Entsperren</h2>${err}
      <p>Angemeldet als <strong>${esc(user && user.email)}</strong>. Geben Sie Ihr Passwort ein, um Ihre Verträge auf diesem Gerät zu entschlüsseln.</p>
      <form id="fUnlock" style="display:grid;gap:12px">
        <input type="email" autocomplete="username" value="${esc(user && user.email)}" hidden>
        <div class="field"><label for="u_pw">Passwort</label><input id="u_pw" type="password" autocomplete="current-password" required></div>
        <label class="check"><input type="checkbox" id="u_remember"><span>Auf diesem Gerät angemeldet bleiben<br><span class="sub" style="font-size:.8rem">Nur auf eigenen Geräten wählen. Sonst wird nach dem Schließen wieder das Passwort verlangt.</span></span></label>
        <button class="btn primary" type="submit">Entsperren</button>
      </form>
      <div class="auth-links"><button class="linkbtn" data-auth="logout">Abmelden</button></div>`;
    else if (mode === "recover") h = `
      <h2>Wiederherstellungscode eingeben</h2>${err}
      <p>Ihr Passwort wurde geändert oder zurückgesetzt. Ihre Verträge sind noch mit dem alten Schlüssel gesperrt. Geben Sie Ihren Wiederherstellungscode ein, den Sie beim Erstellen des Kontos erhalten haben.</p>
      <form id="fRecover" style="display:grid;gap:12px">
        <input type="email" autocomplete="username" value="${esc(user && user.email)}" hidden>
        <div class="field"><label for="rc_code">Wiederherstellungscode</label><input id="rc_code" autocomplete="off" autocapitalize="characters" spellcheck="false" placeholder="XXXX-XXXX-XXXX-XXXX-XXXX-XXXX" required class="mono"></div>
        ${pendingPw ? "" : `<div class="field"><label for="rc_pw">Ihr aktuelles Passwort</label><input id="rc_pw" type="password" autocomplete="current-password" required></div>`}
        <button class="btn primary" type="submit">Verträge entsperren</button>
      </form>
      <div class="auth-links"><button class="linkbtn" data-auth="logout">Abmelden</button></div>`;
    else if (mode === "showcode") h = `
      <h2>Ihr Wiederherstellungscode</h2>
      <p>Bewahren Sie diesen Code sicher auf, zum Beispiel ausgedruckt, in Ihrem Passwort-Manager oder als Datei in iCloud Drive. Sie brauchen ihn, wenn Sie Ihr Passwort vergessen. <strong>Ohne Passwort und ohne diesen Code sind Ihre Verträge unwiderruflich verloren</strong>, denn niemand sonst kann sie entschlüsseln.</p>
      <div class="code" id="theCode">${esc(opts.code)}</div>
      <div style="display:flex;gap:8px;flex-wrap:wrap"><button class="btn" data-auth="copycode" style="flex:1">Code kopieren</button><button class="btn" data-auth="savecode" style="flex:1">Als Datei sichern</button></div>
      <label class="check"><input type="checkbox" id="codeOk"> Ich habe den Wiederherstellungscode sicher aufbewahrt.</label>
      <button class="btn primary" data-auth="codedone" id="codeDone" disabled>Weiter zur App</button>`;
    else if (mode === "wait") {
      const asked = waitAsked();
      const body = `Hallo ${OPERATOR.name.split(" ")[0]},\n\nbitte gib mein Konto für den Vertragsordner frei:\n${user ? user.email : ""}\n\nDanke!`;
      const mail = `mailto:${OPERATOR.email}?subject=${encodeURIComponent("Freigabe Vertragsordner")}&body=${encodeURIComponent(body)}`;
      h = `
      <h2>Fast geschafft!</h2>${err}${info}
      <p>Angemeldet als <strong>${esc(user && user.email)}</strong>. Ihr Konto muss noch von ${esc(OPERATOR.name)} freigegeben werden. Das sind zwei kurze Schritte:</p>
      <ol class="steps">
        <li class="${asked ? "done" : ""}"><span class="num">${asked ? "✓" : "1"}</span><div><strong>Freigabe anfragen</strong>
          <p>${asked ? `Angefragt am ${esc(fmtDate(new Date(asked)))}. Sie können die Anfrage bei Bedarf noch einmal senden.` : "Es öffnet sich eine fertige E-Mail. Sie müssen nur noch auf Senden tippen."}</p>
          <div style="display:flex;gap:8px;flex-wrap:wrap"><a class="btn${asked ? "" : " primary"}" href="${esc(mail)}" data-auth="askmail">✉️ Freigabe anfragen</a><button type="button" class="btn" data-auth="askcopy">Text kopieren</button></div>
          <p style="font-size:.8rem">Öffnet sich kein E-Mail-Programm, zum Beispiel weil Sie Ihre Mails im Browser lesen? Dann tippen Sie auf <strong>„Text kopieren“</strong> und schicken den Text in Ihrem E-Mail-Postfach an <strong>${esc(OPERATOR.email)}</strong>.</p></div></li>
        <li><span class="num">2</span><div><strong>Loslegen</strong>
          <p>Sobald Sie freigegeben sind, tippen Sie hier:</p>
          <button type="button" class="btn${asked ? " primary" : ""}" data-auth="recheck">Erneut prüfen</button></div></li>
      </ol>
      <p style="font-size:.82rem">Haben Sie schon Verträge gespeichert? Die bleiben erhalten und sind nach der Freigabe wieder da.</p>
      <div class="auth-links"><button class="linkbtn" data-auth="logout">Abmelden</button></div>`;
    }
    else if (mode === "busy") h = `<h2>${esc(opts.title || "Einen Moment …")}</h2><p>${esc(opts.text || "")}</p>`;
    authEl.innerHTML = `<div class="auth-card">${brandHtml}${h}<p class="auth-foot"><button type="button" class="linkbtn" data-act="privacy">Datenschutz &amp; Hinweise</button></p></div>`;
    authEl.dataset.code = opts.code || "";
    const first = authEl.querySelector("input:not([hidden]):not([type=checkbox])"); if (first && mode !== "showcode") first.focus();
  }

  async function setupKeys(pw) {
    const key = await crypto.subtle.generateKey({ name: "AES-GCM", length: 256 }, true, ["encrypt", "decrypt"]);
    const code = makeCode();
    const pwBox = await wrapWith(key, pw, PW_ITER), rcBox = await wrapWith(key, normCode(code), RC_ITER);
    await keysDoc().set({ v: 1, pw: pwBox, rc: rcBox, created: firebase.firestore.FieldValue.serverTimestamp() });
    dataKey = await lockedCopy(key);
    await storeKey(user.uid, dataKey);
    showAuth("showcode", { code });
  }
  async function unlockWith(pw) {
    showAuth("busy", { title: "Entschlüsseln …", text: "Ihre Verträge werden auf diesem Gerät entschlüsselt." });
    let snap;
    try { snap = await keysDoc().get(); }
    catch (e) { console.error(e); showAuth("unlock", { error: "Keine Verbindung zur Cloud. Bitte prüfen Sie Ihre Internetverbindung." }); return; }
    if (!snap.exists) { await setupKeys(pw); return; }
    try {
      dataKey = await unwrapWith(snap.data().pw, pw, false);
      await storeKey(user.uid, dataKey);
      pendingPw = null; unlocked();
    } catch { pendingPw = pw; showAuth("recover"); }
  }
  async function reauth(pw) {
    const cred = firebase.auth.EmailAuthProvider.credential(user.email, pw);
    await user.reauthenticateWithCredential(cred);
  }
  function unlocked() {
    showApp();
    state.oldLocal = readOldLocal();
    state.loaded = false; render();
    if (unsubItems) unsubItems();
    const timer = setTimeout(() => { if (!state.loaded) { state.loaded = true; setNotice("Die Cloud ist gerade nicht erreichbar. Änderungen werden gespeichert und später abgeglichen."); render(); } }, 10000);
    unsubItems = itemsCol().onSnapshot(async (snap) => {
      const seq = ++snapSeq;
      const out = { contracts: [], templates: [], profile: {}, catOrder: [], panelOrder: [], photos: [] }, ids = new Map(); let bad = 0;
      await Promise.all(snap.docs.map(async (d) => {
        try {
          const o = await openItem(d.data());
          ids.set(itemKey(o.kind, o.id), d.id);
          if (o.kind === "contract") out.contracts.push({ ...o.data, id: o.id });
          else if (o.kind === "template") out.templates.push({ ...o.data, id: o.id });
          else if (o.kind === "photo") out.photos.push({ ...o.data, id: o.id });
          else if (o.kind === "profile") out.profile = o.data || {};
          else if (o.kind === "layout") { out.catOrder = (o.data && Array.isArray(o.data.catOrder)) ? o.data.catOrder.map(String) : []; out.panelOrder = (o.data && Array.isArray(o.data.panelOrder)) ? o.data.panelOrder.map(String) : []; }
        } catch { bad++; }
      }));
      if (seq !== snapSeq) return;
      clearTimeout(timer);
      docIds.clear(); ids.forEach((v, k) => docIds.set(k, v));
      Object.assign(state, out); state.loaded = true;
      setNotice(bad ? `${bad} Einträge konnten nicht entschlüsselt werden.` : "");
      render();
    }, (err) => { console.error(err); clearTimeout(timer); state.loaded = true; setNotice("Die Verbindung zur Cloud wurde unterbrochen. Bitte die App neu öffnen."); render(); });
  }
  async function logout() {
    try { if (unsubItems) unsubItems(); } catch {}
    clearOldLocal(true);
    await keyClear();
    try { await fbAuth.signOut(); } catch {}
    try { await fs.terminate(); await fs.clearPersistence(); } catch {}
    location.hash = ""; location.reload();
  }
  async function changePassword() {
    const o = $("#pw_old").value, n = $("#pw_new").value, n2 = $("#pw_new2").value;
    if (n !== n2) { toast("Die neuen Passwörter stimmen nicht überein."); return; }
    if (n.length < 10) { toast("Das neue Passwort braucht mindestens 10 Zeichen."); return; }
    try {
      await reauth(o);
      const box = (await keysDoc().get()).data();
      const key = await unwrapWith(box.pw, o, true);
      const newBox = await wrapWith(key, n, PW_ITER);
      await user.updatePassword(n);
      await keysDoc().update({ pw: newBox });
      state.acctMode = null; render(); toast("Passwort geändert");
    } catch (e) { console.error(e); toast(e && e.code ? authMsg(e) : "Das aktuelle Passwort passt nicht."); }
  }
  async function deleteAccount() {
    const pw = $("#del_pw").value;
    try {
      await reauth(pw);
      if (unsubItems) unsubItems();
      const all = await itemsCol().get();
      for (let i = 0; i < all.docs.length; i += 400) { const b = fs.batch(); all.docs.slice(i, i + 400).forEach(d => b.delete(d.ref)); await b.commit(); }
      await keysDoc().delete();
      await user.delete();
      await keyClear();
      try { await fs.terminate(); await fs.clearPersistence(); } catch {}
      location.hash = ""; location.reload();
    } catch (e) { console.error(e); toast(authMsg(e)); }
  }

  authEl.addEventListener("click", async (e) => {
    const b = e.target.closest("[data-auth]"); if (!b) return;
    const a = b.dataset.auth;
    if (a === "login" || a === "register" || a === "forgot") showAuth(a);
    else if (a === "logout") await logout();
    else if (a === "askmail") { try { localStorage.setItem("vertragsordner.angefragt." + user.uid, String(Date.now())); } catch {} setTimeout(() => { if (authEl.querySelector(".steps")) showAuth("wait"); }, 800); }
    else if (a === "askcopy") {
      const txt = `An: ${OPERATOR.email}\nBetreff: Freigabe Vertragsordner\n\nHallo ${OPERATOR.name.split(" ")[0]},\n\nbitte gib mein Konto für den Vertragsordner frei:\n${user ? user.email : ""}\n\nDanke!`;
      let done = false;
      try { await navigator.clipboard.writeText(txt); done = true; } catch {}
      try { localStorage.setItem("vertragsordner.angefragt." + user.uid, String(Date.now())); } catch {}
      showAuth("wait", { info: done ? `Text kopiert. Öffnen Sie jetzt Ihr E-Mail-Postfach, schreiben Sie eine neue Mail an ${OPERATOR.email} und fügen Sie den Text ein (Strg + V bzw. lange tippen → Einsetzen).` : `Bitte schreiben Sie eine E-Mail an ${OPERATOR.email} mit Ihrer E-Mail-Adresse und der Bitte um Freigabe.` });
    }
    else if (a === "recheck") {
      b.disabled = true;
      const acc = await checkAccess();
      if (acc === "ok") { toast("Freigegeben – willkommen!"); await afterAccess(user); }
      else if (acc === "offline") showAuth("wait", { error: "Keine Verbindung. Bitte prüfen Sie Ihre Internetverbindung." });
      else showAuth("wait", { error: `Noch nicht freigegeben. Bitte warten Sie, bis ${OPERATOR.name} Sie freigeschaltet hat.` });
    }
    else if (a === "copycode") {
      const code = authEl.dataset.code;
      try { await navigator.clipboard.writeText(code); toast("Code kopiert"); }
      catch { const r = document.createRange(); r.selectNodeContents($("#theCode")); const sel = getSelection(); sel.removeAllRanges(); sel.addRange(r); toast("Code markiert – bitte kopieren"); }
    }
    else if (a === "savecode") {
      await saveFile("Vertragsordner-Wiederherstellungscode.txt", `Vertragsordner – Wiederherstellungscode\nKonto: ${user ? user.email : ""}\nErstellt: ${fmtDate(today())}\n\n${authEl.dataset.code}\n\nDiesen Code brauchen Sie, wenn Sie Ihr Passwort vergessen haben. Sicher aufbewahren und niemandem geben.\n`, "text/plain");
    }
    else if (a === "codedone") { authEl.dataset.code = ""; unlocked(); }
  });
  authEl.addEventListener("change", (e) => { if (e.target.id === "codeOk") $("#codeDone").disabled = !e.target.checked; });
  authEl.addEventListener("submit", async (e) => {
    e.preventDefault();
    const f = e.target.id;
    const btn = e.target.querySelector("button[type=submit]"); if (btn) btn.disabled = true;
    try {
      if (f === "fLogin") {
        const email = $("#a_email").value.trim(), pw = $("#a_pw").value;
        pendingPw = pw; await setRemember($("#a_remember").checked);
        try { await fbAuth.signInWithEmailAndPassword(email, pw); }
        catch (err) { pendingPw = null; showAuth("login", { error: authMsg(err), email }); }
      } else if (f === "fRegister") {
        const email = $("#r_email").value.trim(), pw = $("#r_pw").value, pw2 = $("#r_pw2").value;
        if (pw !== pw2) { showAuth("register", { error: "Die Passwörter stimmen nicht überein.", email }); return; }
        if (pw.length < 10) { showAuth("register", { error: "Bitte mindestens 10 Zeichen verwenden.", email }); return; }
        pendingPw = pw; await setRemember($("#r_remember").checked);
        try { await fbAuth.createUserWithEmailAndPassword(email, pw); }
        catch (err) { pendingPw = null; showAuth("register", { error: authMsg(err), email }); }
      } else if (f === "fForgot") {
        const email = $("#f_email").value.trim();
        try { await fbAuth.sendPasswordResetEmail(email); showAuth("login", { info: "Falls es ein Konto mit dieser Adresse gibt, ist eine E-Mail unterwegs. Prüfen Sie auch den Spam-Ordner.", email }); }
        catch (err) { showAuth("forgot", { error: authMsg(err), email }); }
      } else if (f === "fUnlock") {
        const pw = $("#u_pw").value; await setRemember($("#u_remember").checked);
        try { await reauth(pw); } catch (err) { showAuth("unlock", { error: authMsg(err) }); return; }
        await unlockWith(pw);
      } else if (f === "fRecover") {
        const code = normCode($("#rc_code").value);
        let pw = pendingPw;
        if (!pw) { pw = $("#rc_pw").value; try { await reauth(pw); } catch (err) { showAuth("recover", { error: authMsg(err) }); return; } }
        showAuth("busy", { title: "Entsperren …" });
        try {
          const box = (await keysDoc().get()).data();
          const key = await unwrapWith(box.rc, code, true);
          await keysDoc().update({ pw: await wrapWith(key, pw, PW_ITER) });
          dataKey = await lockedCopy(key); await storeKey(user.uid, dataKey);
          pendingPw = null; toast("Entsperrt. Ihr neues Passwort gilt jetzt auch für die Verschlüsselung."); unlocked();
        } catch (err) { console.error(err); showAuth("recover", { error: "Der Wiederherstellungscode ist nicht richtig." }); }
      }
    } finally { if (btn && document.contains(btn)) btn.disabled = false; }
  });

  // ---------- Start ----------
  function start() {
    route();
    if ("serviceWorker" in navigator && location.protocol === "https:") navigator.serviceWorker.register("sw.js", { updateViaCache: "none" }).then((r) => r.update()).catch(() => {});
    if (!window.firebase || !window.crypto || !crypto.subtle) {
      showAuth("busy", { title: "Keine Verbindung", text: "Die App konnte nicht geladen werden. Bitte prüfen Sie Ihre Internetverbindung und öffnen Sie die App erneut." });
      return;
    }
    // Zweites Konto (?konto=2): eigene Anmeldung und eigener Zwischenspeicher, getrennt vom ersten App-Symbol
    const fbApp = KONTO2 ? firebase.initializeApp(FIREBASE_CONFIG, "konto-2") : firebase.initializeApp(FIREBASE_CONFIG);
    fbAuth = fbApp.auth();
    fbAuth.languageCode = "de";
    fs = fbApp.firestore();
    try { fs.settings({ experimentalAutoDetectLongPolling: true, merge: true }); } catch {}
    fs.enablePersistence({ synchronizeTabs: true }).catch(() => {});
    showAuth("busy", { title: "Wird geladen …" });
    fbAuth.onAuthStateChanged(async (u) => {
      user = u;
      if (!u) { dataKey = null; if (unsubItems) { unsubItems(); unsubItems = null; } showAuth("login"); return; }
      if (await checkAccess() === "denied") { await showWait(); return; }
      await afterAccess(u);
    });
  }
  // ---------- Freigabe ----------
  // Ob jemand freigegeben ist, entscheiden allein die Firestore-Regeln auf dem Server.
  async function checkAccess() {
    try { await keysDoc().get({ source: "server" }); return "ok"; }
    catch (e) { return e && e.code === "permission-denied" ? "denied" : "offline"; }
  }
  function waitAsked() { try { return Number(localStorage.getItem("vertragsordner.angefragt." + user.uid)) || 0; } catch { return 0; } }
  async function showWait() { showAuth("wait"); }
  async function afterAccess(u) {
    {
      const k = await keyGet(u.uid);
      if (k) { dataKey = k; rememberDevice = true; state.remembered = true; pendingPw = null; unlocked(); return; }
      if (pendingPw) await unlockWith(pendingPw); else showAuth("unlock");
    }
  }
  start();
})();
