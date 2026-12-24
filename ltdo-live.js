export const FIREBASE = {
  apiKey: "AIzaSyDcgnQdT3TiqhCltdxV65Rfd5855hz_37E",
  authDomain: "ltdo-live.firebaseapp.com",
  projectId: "ltdo-live",
  appId: "1:692408878167:web:3bca6984da61faf16f8f12"
};

const SDK = 'https://www.gstatic.com/firebasejs/10.12.2/';
const schoon = s => String(s || '').toLowerCase().replace(/[^a-z0-9-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40);
export const TOERNOOI = schoon(new URLSearchParams(location.search).get('t')) || 'vrijdag';
export const maakId = naam => schoon(naam) || 'toernooi';
const DEMO_KEY = 'ltdo-demo-' + TOERNOOI;
const DEMO_LIJST = 'ltdo-demo-_lijst';
export const isDemo = !FIREBASE.apiKey;

let fb = null;
async function firebase() {
  if (fb) return fb;
  const [app, fs, au] = await Promise.all([
    import(SDK + 'firebase-app.js'),
    import(SDK + 'firebase-firestore.js'),
    import(SDK + 'firebase-auth.js')
  ]);
  const a = app.initializeApp(FIREBASE);
  fb = { fs, au, db: fs.getFirestore(a), auth: au.getAuth(a) };
  fb.ref = fb.fs.doc(fb.db, 'ltdo', TOERNOOI);
  fb.lijst = fb.fs.doc(fb.db, 'ltdo', '_lijst');
  return fb;
}

const demoLees = () => { try { return JSON.parse(localStorage.getItem(DEMO_KEY)) || {}; } catch { return {}; } };
const demoKanaal = typeof BroadcastChannel !== 'undefined' ? new BroadcastChannel(DEMO_KEY) : null;
const demoLuisteraars = new Set();
function demoSchrijf(data) {
  localStorage.setItem(DEMO_KEY, JSON.stringify(data));
  demoLuisteraars.forEach(cb => cb(data));
  if (demoKanaal) demoKanaal.postMessage('update');
}

export async function luister(cb, fout) {
  if (isDemo) {
    demoLuisteraars.add(cb);
    if (demoKanaal) demoKanaal.onmessage = () => demoLuisteraars.forEach(f => f(demoLees()));
    addEventListener('storage', e => { if (e.key === DEMO_KEY) cb(demoLees()); });
    setTimeout(() => cb(demoLees()), 0);
    return;
  }
  const { fs, ref } = await firebase();
  fs.onSnapshot(ref, s => cb(s.data() || {}), e => fout && fout(e));
}

export async function luisterLijst(cb) {
  if (isDemo) { const l = () => { try { return JSON.parse(localStorage.getItem(DEMO_LIJST)) || {}; } catch { return {}; } }; cb(l()); addEventListener('storage', e => { if (e.key === DEMO_LIJST) cb(l()); }); return; }
  const { fs, lijst } = await firebase();
  fs.onSnapshot(lijst, s => cb((s.data() || {}).toernooien || {}), () => cb({}));
}
export async function maakToernooi(id, naam) {
  if (isDemo) { let l = {}; try { l = JSON.parse(localStorage.getItem(DEMO_LIJST)) || {}; } catch {} l[id] = { naam, gemaakt: Date.now() }; localStorage.setItem(DEMO_LIJST, JSON.stringify(l)); const k = 'ltdo-demo-' + id; if (!localStorage.getItem(k)) localStorage.setItem(k, JSON.stringify({ naam, schema: [], uitslagen: {}, beslis: {} })); return; }
  const { fs, db } = await firebase();
  await fs.setDoc(fs.doc(db, 'ltdo', '_lijst'), { toernooien: { [id]: { naam, gemaakt: Date.now() } } }, { merge: true });
  const ref = fs.doc(db, 'ltdo', id);
  if (!(await fs.getDoc(ref)).exists()) await fs.setDoc(ref, { naam, schema: [], uitslagen: {}, beslis: {}, bijgewerkt: Date.now() });
}
export async function bewaarNaam(naam) { await werkBij({ naam }); if (!isDemo) { const { fs, lijst } = await firebase(); await fs.setDoc(lijst, { toernooien: { [TOERNOOI]: { naam } } }, { merge: true }); } }

export async function bewaarSchema(schema, naam) {
  const data = { schema, uitslagen: {}, beslis: {}, bijgewerkt: Date.now() };
  if (naam) data.naam = naam;
  if (isDemo) return demoSchrijf(data);
  const { fs, ref } = await firebase();
  await fs.setDoc(ref, data);
}

export async function bewaarUitslag(nr, uitslag) {
  if (isDemo) {
    const d = demoLees();
    d.uitslagen = d.uitslagen || {};
    if (uitslag) d.uitslagen[nr] = uitslag; else delete d.uitslagen[nr];
    d.bijgewerkt = Date.now();
    return demoSchrijf(d);
  }
  const { fs, ref } = await firebase();
  await fs.updateDoc(ref, { ['uitslagen.' + nr]: uitslag || fs.deleteField(), bijgewerkt: Date.now() });
}

async function werkBij(velden) {
  if (isDemo) {
    const d = demoLees();
    for (const [k, v] of Object.entries(velden)) {
      const delen = k.split('.');
      let o = d;
      for (let i = 0; i < delen.length - 1; i++) o = o[delen[i]] = o[delen[i]] || {};
      if (v === null) delete o[delen.at(-1)]; else o[delen.at(-1)] = v;
    }
    d.bijgewerkt = Date.now();
    return demoSchrijf(d);
  }
  const { fs, ref } = await firebase();
  const u = { bijgewerkt: Date.now() };
  for (const [k, v] of Object.entries(velden)) u[k] = v === null ? fs.deleteField() : v;
  await fs.updateDoc(ref, u);
}

export const startKO = (seeds, grootte = 16, direct = 8, volgorde = null) => werkBij({ ko: { seeds, grootte, direct, gestart: Date.now(), ...(volgorde ? { volgorde } : {}) }, koUitslagen: null });
export const bewaarKOPlan = plan => werkBij({ koPlan: plan });
export const stopKO = () => werkBij({ ko: null, koUitslagen: null });
export const bewaarKOUitslag = (id, uitslag) => werkBij({ ['koUitslagen.' + id]: uitslag || null });
export const bewaarFormaat = formaat => werkBij({ formaat });

export async function bewaarBeslis(beslis) {
  if (isDemo) {
    const d = demoLees();
    d.beslis = beslis;
    d.bijgewerkt = Date.now();
    return demoSchrijf(d);
  }
  const { fs, ref } = await firebase();
  await fs.updateDoc(ref, { beslis, bijgewerkt: Date.now() });
}

export async function opInlog(cb) {
  if (isDemo) return cb({ email: 'demo' });
  const { au, auth } = await firebase();
  au.onAuthStateChanged(auth, cb);
}
export async function inloggen(email, wachtwoord) {
  const { au, auth } = await firebase();
  await au.signInWithEmailAndPassword(auth, email, wachtwoord);
}
export async function uitloggen() {
  if (isDemo) return;
  const { au, auth } = await firebase();
  await au.signOut(auth);
}

export const gem = (punten, pijlen) => pijlen ? punten / pijlen * 3 : 0;
export const fmt = n => n.toFixed(2).replace('.', ',');

export const getal = v => parseFloat(String(v ?? '').replace(',', '.'));

export function leesUitslag(r) {
  if (!r) return null;
  if (r.l1 != null) return { w: r.l1 > r.l2 ? 1 : 2, l1: r.l1, l2: r.l2, a1: r.a1, a2: r.a2, t: r.t };
  if (r.w && r.d1) {
    const p1 = r.w === 1 ? 501 : 501 - r.rest, p2 = r.w === 2 ? 501 : 501 - r.rest;
    return { w: r.w, l1: r.w === 1 ? 1 : 0, l2: r.w === 2 ? 1 : 0, a1: gem(p1, r.d1), a2: gem(p2, r.d2), t: r.t };
  }
  return null;
}

export function bereken(data) {
  const schema = data.schema || [], uit = data.uitslagen || {}, beslis = data.beslis || {};
  const S = new Map();
  const speler = naam => {
    if (!S.has(naam)) S.set(naam, { naam, g: 0, w: 0, v: 0, lv: 0, lt: 0, somGem: 0, wedstrijden: [] });
    return S.get(naam);
  };
  let gespeeld = 0;
  for (const m of schema) {
    const a = speler(m.p1), b = speler(m.p2), r = leesUitslag(uit[m.nr]);
    if (r) {
      gespeeld++;
      for (const [s, lv, lt, av, t, won] of [[a, r.l1, r.l2, r.a1, m.p2, r.w === 1], [b, r.l2, r.l1, r.a2, m.p1, r.w === 2]]) {
        s.g++; won ? s.w++ : s.v++;
        s.lv += lv; s.lt += lt; s.somGem += av;
        s.wedstrijden.push({ nr: m.nr, ronde: m.ronde, inhaal: !!m.inhaal, tegen: t, won, legs: lv + '-' + lt, gem: av });
      }
    } else {
      a.wedstrijden.push({ nr: m.nr, ronde: m.ronde, inhaal: !!m.inhaal, tegen: m.p2, open: true });
      b.wedstrijden.push({ nr: m.nr, ronde: m.ronde, inhaal: !!m.inhaal, tegen: m.p1, open: true });
    }
  }
  const lijst = [...S.values()].map(s => { const g = s.g ? s.somGem / s.g : 0; return { ...s, gem: g, gem2: Math.round(g * 100) }; });
  lijst.forEach(s => s.wedstrijden.sort((x, y) => x.ronde - y.ronde || x.nr - y.nr));
  const bv = s => beslis[s.naam] ?? 999;
  lijst.sort((x, y) => y.w - x.w || y.gem2 - x.gem2 || bv(x) - bv(y) || x.naam.localeCompare(y.naam, 'nl'));
  lijst.forEach((s, i) => {
    const p = lijst[i - 1];
    s.plek = p && p.w === s.w && p.gem2 === s.gem2 && bv(p) === bv(s) ? p.plek : i + 1;
  });
  lijst.forEach(s => { s.gelijk = lijst.some(o => o !== s && o.plek === s.plek); });
  return { spelers: lijst, gespeeld, totaal: schema.length, schema, uitslagen: uit, beslis };
}

export function gelijkeGroepen(stand) {
  const groepen = new Map();
  for (const s of stand.spelers) {
    if (!s.g) continue;
    const k = s.w + '|' + s.gem2;
    if (!groepen.has(k)) groepen.set(k, []);
    groepen.get(k).push(s);
  }
  return [...groepen.values()].filter(g => g.length > 1);
}

export function leesSchema(tekst) {
  const regels = tekst.split(/\r?\n/).map(r => r.trim()).filter(Boolean);
  const sep = r => r.includes('\t') ? '\t' : r.includes(';') ? ';' : ',';
  const rijen = regels.map(r => r.split(sep(r)).map(c => c.trim().replace(/^"|"$/g, '')));
  const data = rijen.length && rijen[0].some(c => /^\s*(nr|ronde)\s*$/i.test(c)) ? rijen.slice(1) : rijen;
  const schema = [], fouten = [];
  data.forEach((r, i) => {
    let nr, ronde, p1, p2;
    const rondeCel = c => /^\d+$/.test(c) || INHAAL.test(c);
    if (r.length >= 4 && /^\d+$/.test(r[0]) && rondeCel(r[1])) [nr, ronde, p1, p2] = r;
    else if (r.length >= 3) [ronde, p1, p2] = r;
    else { fouten.push('Regel ' + (i + 1) + ' heeft te weinig kolommen'); return; }
    const inhaal = INHAAL.test(ronde);
    ronde = inhaal ? 0 : parseInt(ronde, 10);
    if ((!ronde && !inhaal) || !p1 || !p2) { fouten.push('Regel ' + (i + 1) + ' is niet compleet'); return; }
    if (p1 === p2) fouten.push('Regel ' + (i + 1) + ': ' + p1 + ' speelt tegen zichzelf');
    schema.push({ nr: nr ? parseInt(nr, 10) : schema.length + 1, ronde, p1, p2, ...(inhaal ? { inhaal: true } : {}) });
  });
  const laatste = Math.max(0, ...schema.filter(m => !m.inhaal).map(m => m.ronde));
  schema.forEach(m => { if (m.inhaal) m.ronde = laatste + 1; });
  const nrs = new Set();
  schema.forEach(m => { if (nrs.has(m.nr)) fouten.push('Wedstrijdnummer ' + m.nr + ' komt dubbel voor'); nrs.add(m.nr); });
  const tel = new Map(), paren = new Set(), perRonde = new Map();
  schema.forEach(m => {
    [m.p1, m.p2].forEach(p => tel.set(p, (tel.get(p) || 0) + 1));
    const k = [m.p1, m.p2].sort().join(' en ');
    if (paren.has(k)) fouten.push(k + ' spelen twee keer tegen elkaar');
    paren.add(k);
    [m.p1, m.p2].forEach(p => {
      const rk = m.ronde + '|' + p;
      if (perRonde.has(rk)) fouten.push(p + ' staat in ronde ' + m.ronde + ' twee keer ingepland');
      perRonde.set(rk, 1);
    });
  });
  const aantallen = [...new Set(tel.values())];
  if (aantallen.length > 1) {
    const max = Math.max(...aantallen);
    const vrij = tel.size % 2 === 1;
    [...tel].filter(([, n]) => n !== max && !(vrij && n === max - 1)).forEach(([p, n]) => fouten.push(p + ' heeft ' + n + ' wedstrijden in plaats van ' + max));
  }
  return { schema, spelers: tel.size, rondes: new Set(schema.filter(m => !m.inhaal).map(m => m.ronde)).size, inhaal: schema.filter(m => m.inhaal).length, fouten };
}
const INHAAL = /^\s*inhaal/i;
export const rondeLabel = m => m.inhaal ? 'Inhaalronde' : 'Ronde ' + m.ronde;
export function rondeKort(m) { return m.inhaal ? 'Inhaal' : String(m.ronde);
}

export function loot(namen, rondes) {
  const lijst = [...new Set(namen.map(n => n.trim()).filter(Boolean))].sort(() => Math.random() - .5);
  if (lijst.length < 2) return [];
  if (lijst.length % 2) lijst.push(null);
  const n = lijst.length, alle = [];
  for (let r = 0; r < n - 1; r++) {
    const paren = [];
    for (let i = 0; i < n / 2; i++) {
      const a = i === 0 ? n - 1 : (r + i) % (n - 1), b = (r + n - 1 - i) % (n - 1);
      if (lijst[a] && lijst[b]) paren.push(Math.random() < .5 ? [lijst[a], lijst[b]] : [lijst[b], lijst[a]]);
    }
    alle.push(paren);
  }
  const gekozen = alle.sort(() => Math.random() - .5).slice(0, Math.min(rondes, n - 1));
  const schema = [];
  gekozen.forEach((paren, r) => paren.forEach(([a, b]) => schema.push({ nr: schema.length + 1, ronde: r + 1, p1: a, p2: b })));
  if (n !== lijst.filter(Boolean).length) {
    // oneven: de vrije spelers spelen in een inhaalronde tegen elkaar, zodat iedereen evenveel wedstrijden heeft
    const vrij = gekozen.map(paren => lijst.find(p => p && !paren.some(x => x.includes(p))));
    const gespeeld = new Set(schema.map(m => [m.p1, m.p2].sort().join('|')));
    const koppel = (rest) => {
      if (rest.length < 2) return [];
      const [a, ...ander] = rest;
      for (let i = 0; i < ander.length; i++) {
        if (gespeeld.has([a, ander[i]].sort().join('|'))) continue;
        const verder = koppel(ander.filter((_, j) => j !== i));
        if (verder) return [[a, ander[i]], ...verder];
      }
      return null;
    };
    const paren = koppel(vrij.length % 2 ? vrij.slice(0, -1) : vrij) || [];
    paren.forEach(([a, b]) => schema.push({ nr: schema.length + 1, ronde: gekozen.length + 1, p1: a, p2: b, inhaal: true }));
  }
  return schema;
}

export function testSchema(aantal = 64, rondes = 6) {
  return loot(Array.from({ length: aantal }, (_, i) => 'Speler ' + String(i + 1).padStart(2, '0')), rondes);
}

const RNAAM = n => n === 2 ? 'Finale' : n === 4 ? 'Halve finale' : n === 8 ? 'Kwartfinale' : 'Laatste ' + n;
export const STANDAARD_FORMAAT = { T: 2, R32: 2, R16: 2, R8: 2, R4: 3, R2: 3 };
export function koOpzet(grootte, direct) {
  const K = grootte, D = Math.max(0, Math.min(K, direct));
  return { K, D, totaal: 2 * K - D, tussen: K - D };
}
function seedVolgorde(K) {
  let o = [1];
  while (o.length < K) { const m = o.length * 2 + 1; o = o.flatMap(s => [s, m - s]); }
  return o;
}
// Geloot schema: de beste 4 (bij 4 spelers de beste 2) blijven uit elkaar, de rest komt op een willekeurige plek
export function lootVolgorde(K) {
  const o = seedVolgorde(K), vast = K >= 8 ? 4 : 2;
  const los = o.filter(s => s > vast).sort(() => Math.random() - .5);
  return o.map(s => s <= vast ? s : los.shift());
}

export function knockout(data) {
  const ko = data.ko, uit = data.koUitslagen || {};
  if (!ko || !ko.seeds) return null;
  const K = ko.grootte || 16, D = ko.direct ?? 8, sd = ko.seeds;
  const formaat = { ...STANDAARD_FORMAAT, ...(data.formaat || {}) };
  const W = {}, M = {};
  const plek = naam => { const i = sd.indexOf(naam); return i < 0 ? null : i + 1; };
  const maak = (id, ronde, a, b) => {
    const p1 = a.naam || null, p2 = b.naam || null;
    const r = p1 && p2 ? leesUitslag(uit[id]) : null;
    const m = { id, ronde, p1, p2, l1: a.label, l2: b.label, s1: p1 ? plek(p1) : null, s2: p2 ? plek(p2) : null, r, first: formaat[ronde] ?? 2 };
    m.winnaar = r ? (r.w === 1 ? p1 : p2) : null;
    m.verliezer = r ? (r.w === 1 ? p2 : p1) : null;
    W[id] = m.winnaar; M[id] = m;
    return m;
  };
  const s = n => ({ naam: sd[n - 1] || null, label: '#' + n });
  const rondes = [];
  if (D < K) {
    const T = [];
    for (let slot = D + 1; slot <= K; slot++) T.push(maak('T' + slot, 'T', s(slot), s(2 * K + 1 - slot)));
    rondes.push({ k: 'T', naam: 'Tussenronde', matches: T });
  }
  const slotNaar = slot => slot <= D ? s(slot) : { naam: W['T' + slot] || null, label: 'Winnaar ' + slot + '-' + (2 * K + 1 - slot) };
  const o = Array.isArray(ko.volgorde) && ko.volgorde.length === K ? ko.volgorde : seedVolgorde(K);
  let vorige = null;
  for (let n = K; n >= 2; n /= 2) {
    const k = 'R' + n, ms = [];
    for (let i = 0; i < n / 2; i++) {
      const a = vorige ? { naam: W[vorige[2 * i].id] || null, label: 'Winnaar ' + vorige[2 * i].id } : slotNaar(o[2 * i]);
      const b = vorige ? { naam: W[vorige[2 * i + 1].id] || null, label: 'Winnaar ' + vorige[2 * i + 1].id } : slotNaar(o[2 * i + 1]);
      ms.push(maak(n === 2 ? 'F' : k + '-' + (i + 1), k, a, b));
    }
    rondes.push({ k, naam: RNAAM(n), matches: ms });
    vorige = ms;
  }
  const alle = rondes.flatMap(r => r.matches);
  const naamVan = k => (rondes.find(r => r.k === k) || {}).naam || k;
  return { rondes, alle, seeds: sd, formaat, K, D, geloot: !!ko.volgorde, kampioen: W.F || null, gestart: ko.gestart, naamVan };
}

export function koVoorSpeler(ko, naam) {
  if (!ko) return [];
  return ko.alle.filter(m => m.p1 === naam || m.p2 === naam).map(m => {
    const thuis = m.p1 === naam, rn = ko.naamVan(m.ronde);
    if (!m.r) return { id: m.id, ronde: rn, tegen: thuis ? m.p2 : m.p1, open: true };
    return { id: m.id, ronde: rn, tegen: thuis ? m.p2 : m.p1, won: m.winnaar === naam, legs: thuis ? m.r.l1 + '-' + m.r.l2 : m.r.l2 + '-' + m.r.l1, gem: thuis ? m.r.a1 : m.r.a2 };
  });
}
