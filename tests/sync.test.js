const test = require("node:test");
const assert = require("node:assert");
const L = require("../logique.js");
global.self = global;
const S = require("../sync.js");
const { creerFaux } = require("./faux_firebase.js");

const CODE = "abcd-efgh-jkmn-pqrs";
function telephone(faux, horloge) {
  const tel = { donnees: L.donneesVides(), etat: {} };
  tel.sync = S.creer({
    config: { apiKey: "K", projectId: "P" },
    fetch: faux.fetch, maintenant: () => horloge.t,
    stockage: { lire: () => JSON.parse(JSON.stringify(tel.etat)), ecrire: (e) => (tel.etat = JSON.parse(JSON.stringify(e))) },
    lireDonnees: () => tel.donnees,
    ecrireDonnees: (d) => (tel.donnees = d),
  });
  tel.sync.definirCode(CODE);
  tel.modifier = (fn) => { fn(tel.donnees); tel.sync.noter(); };
  return tel;
}
const souvenir = (titre, extra) => L.nettoyerSouvenir({ titre, date: "2025-04-30", cat: "eveil", ...extra });
const VIGNETTE = "data:image/jpeg;base64," + "A".repeat(40000);

test("non configuré : aucune requête, aucun plantage", async () => {
  const faux = creerFaux();
  const s = S.creer({ config: { apiKey: "", projectId: "" }, fetch: faux.fetch, stockage: { lire: () => ({}), ecrire() {} }, lireDonnees: () => L.donneesVides(), ecrireDonnees() {} });
  assert.strictEqual(s.configure, false);
  assert.deepStrictEqual(await s.synchroniser(), { ok: false, raison: "non-configuree" });
  assert.strictEqual(faux.stats.signUp, 0);
});

test("un téléphone envoie, l'autre reçoit (souvenir avec vignette, liens, fiche enfant)", async () => {
  const faux = creerFaux(), h = { t: 1000 };
  const a = telephone(faux, h), b = telephone(faux, h);
  a.modifier((d) => {
    d.enfant = { prenom: "Ennio", naissance: "2025-03-18" };
    d.souvenirs.aaaa2222 = souvenir("Premier sourire", { vignette: VIGNETTE, anecdote: "À papa, un matin ☀️", liens: [{ url: "https://photos.app.goo.gl/x", type: "photo" }] });
  });
  assert.strictEqual((await a.sync.synchroniser()).ok, true);
  h.t += 5000;
  const r = await b.sync.synchroniser();
  assert.strictEqual(r.change, true);
  assert.deepStrictEqual(b.donnees, a.donnees);
});

test("la modification la plus récente gagne, souvenir par souvenir", async () => {
  const faux = creerFaux(), h = { t: 1000 };
  const a = telephone(faux, h), b = telephone(faux, h);
  a.modifier((d) => { d.souvenirs.aaaa2222 = souvenir("Un"); d.souvenirs.bbbb2222 = souvenir("Deux"); });
  await a.sync.synchroniser(); h.t += 1000; await b.sync.synchroniser();
  h.t += 1000; a.modifier((d) => (d.souvenirs.aaaa2222 = souvenir("Un (modifié par A)")));
  h.t += 1000; b.modifier((d) => (d.souvenirs.bbbb2222 = souvenir("Deux (modifié par B)")));
  h.t += 1000; await a.sync.synchroniser(); h.t += 1000; await b.sync.synchroniser(); h.t += 1000; await a.sync.synchroniser();
  assert.deepStrictEqual(a.donnees, b.donnees);
  assert.strictEqual(a.donnees.souvenirs.aaaa2222.titre, "Un (modifié par A)");
  assert.strictEqual(a.donnees.souvenirs.bbbb2222.titre, "Deux (modifié par B)");
});

test("une suppression se propage", async () => {
  const faux = creerFaux(), h = { t: 1000 };
  const a = telephone(faux, h), b = telephone(faux, h);
  a.modifier((d) => (d.souvenirs.aaaa2222 = souvenir("À supprimer")));
  await a.sync.synchroniser(); h.t += 1000; await b.sync.synchroniser();
  assert.ok(b.donnees.souvenirs.aaaa2222);
  h.t += 1000; b.modifier((d) => delete d.souvenirs.aaaa2222);
  await b.sync.synchroniser(); h.t += 1000; await a.sync.synchroniser();
  assert.deepStrictEqual(a.donnees.souvenirs, {});
});

test("autre code famille : rien n'est partagé", async () => {
  const faux = creerFaux(), h = { t: 1000 };
  const a = telephone(faux, h), c = telephone(faux, h);
  c.sync.definirCode("zzzz-zzzz-zzzz-zzzz");
  a.modifier((d) => (d.souvenirs.aaaa2222 = souvenir("Privé")));
  await a.sync.synchroniser(); await c.sync.synchroniser();
  assert.deepStrictEqual(c.donnees.souvenirs, {});
});

test("un élément distant malformé est ignoré sans casser les autres", async () => {
  const faux = creerFaux(), h = { t: 1000 };
  const a = telephone(faux, h), b = telephone(faux, h);
  a.modifier((d) => { d.souvenirs.aaaa2222 = souvenir("Bon"); });
  await a.sync.synchroniser();
  const [chemin, doc] = [...faux.docs].find(([, d]) => d.fields.cle.stringValue === "s:aaaa2222");
  faux.docs.set(chemin.replace(/[^/]+$/, "autre"), { fields: { cle: { stringValue: "s:../hack" }, maj: { integerValue: "9999" }, supprime: { booleanValue: false }, json: { stringValue: JSON.stringify({ titre: "x", date: "2025-01-01" }) } } });
  h.t += 1000;
  await b.sync.synchroniser();
  assert.deepStrictEqual(Object.keys(b.donnees.souvenirs), ["aaaa2222"]);
});
