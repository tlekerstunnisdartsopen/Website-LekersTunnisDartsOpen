export const FIREBASE = {
  apiKey: "AIzaSyDcgnQdT3TiqhCltdxV65Rfd5855hz_37E",
  authDomain: "ltdo-live.firebaseapp.com",
  projectId: "ltdo-live",
  appId: "1:692408878167:web:3bca6984da61faf16f8f12"
};

const SDK = 'https://www.gstatic.com/firebasejs/10.12.2/';
const DEMO_KEY = 'ltdo-demo-vrijdag';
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
  fb.ref = fb.fs.doc(fb.db, 'ltdo', 'vrijdag');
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
    cb(demoLees());
    return;
  }
  const { fs, ref } = await firebase();
  fs.onSnapshot(ref, s => cb(s.data() || {}), e => fout && fout(e));
}

export async function bewaarSchema(schema) {
  const data = { schema, uitslagen: {}, beslis: {}, bijgewerkt: Date.now() };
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
        s.wedstrijden.push({ nr: m.nr, ronde: m.ronde, tegen: t, won, legs: lv + '-' + lt, gem: av });
      }
    } else {
      a.wedstrijden.push({ nr: m.nr, ronde: m.ronde, tegen: m.p2, open: true });
      b.wedstrijden.push({ nr: m.nr, ronde: m.ronde, tegen: m.p1, open: true });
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
    if (r.length >= 4 && /^\d+$/.test(r[0]) && /^\d+$/.test(r[1])) [nr, ronde, p1, p2] = r;
    else if (r.length >= 3) [ronde, p1, p2] = r;
    else { fouten.push('Regel ' + (i + 1) + ' heeft te weinig kolommen'); return; }
    ronde = parseInt(ronde, 10);
    if (!ronde || !p1 || !p2) { fouten.push('Regel ' + (i + 1) + ' is niet compleet'); return; }
    if (p1 === p2) fouten.push('Regel ' + (i + 1) + ': ' + p1 + ' speelt tegen zichzelf');
    schema.push({ nr: nr ? parseInt(nr, 10) : schema.length + 1, ronde, p1, p2 });
  });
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
    [...tel].filter(([, n]) => n !== max).forEach(([p, n]) => fouten.push(p + ' heeft ' + n + ' wedstrijden in plaats van ' + max));
  }
  return { schema, spelers: tel.size, rondes: new Set(schema.map(m => m.ronde)).size, fouten };
}

export function testSchema(aantal = 64, rondes = 6) {
  const namen = Array.from({ length: aantal }, (_, i) => 'Speler ' + String(i + 1).padStart(2, '0')).sort(() => Math.random() - .5);
  const n = aantal % 2 ? aantal + 1 : aantal;
  const alle = [];
  for (let r = 0; r < n - 1; r++) {
    const paren = [];
    for (let i = 0; i < n / 2; i++) {
      const a = i === 0 ? n - 1 : (r + i) % (n - 1), b = (r + n - 1 - i) % (n - 1);
      if (namen[a] && namen[b]) paren.push([namen[a], namen[b]]);
    }
    alle.push(paren);
  }
  const gekozen = alle.sort(() => Math.random() - .5).slice(0, rondes);
  const schema = [];
  gekozen.forEach((paren, r) => paren.forEach(([a, b]) => schema.push({ nr: schema.length + 1, ronde: r + 1, p1: a, p2: b })));
  return schema;
}
