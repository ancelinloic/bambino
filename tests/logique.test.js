const test = require("node:test");
const assert = require("node:assert");
const L = require("../logique.js");

const N = "2025-03-18"; // naissance d'Ennio

test("âge : jours, mois, années", () => {
  assert.strictEqual(L.ageTexte(N, "2025-03-18"), "Le jour de la naissance");
  assert.strictEqual(L.ageTexte(N, "2025-03-19"), "1 jour");
  assert.strictEqual(L.ageTexte(N, "2025-03-28"), "10 jours");
  assert.strictEqual(L.ageTexte(N, "2025-04-18"), "1 mois");
  assert.strictEqual(L.ageTexte(N, "2025-05-23"), "2 mois et 5 jours");
  assert.strictEqual(L.ageTexte(N, "2025-12-17"), "8 mois et 29 jours");
  assert.strictEqual(L.ageTexte(N, "2026-03-18"), "1 an");
  assert.strictEqual(L.ageTexte(N, "2026-11-30"), "1 an et 8 mois");
  assert.strictEqual(L.ageTexte(N, "2027-03-18"), "2 ans");
  assert.strictEqual(L.ageTexte(N, "2025-03-17"), "Avant la naissance");
});

test("âge : fin de mois (l'anniversaire mensuel tombe le dernier jour du mois si le jour n'existe pas)", () => {
  assert.strictEqual(L.ageTexte("2025-01-31", "2025-02-27"), "27 jours");
  assert.strictEqual(L.ageTexte("2025-01-31", "2025-02-28"), "1 mois");
  assert.strictEqual(L.ageTexte("2025-01-31", "2025-03-01"), "1 mois et 1 jour");
  assert.strictEqual(L.ageTexte("2024-02-29", "2025-02-28"), "1 an");
});

test("étapes de la frise", () => {
  assert.strictEqual(L.etapeAge(N, "2025-03-20"), "Premier mois");
  assert.strictEqual(L.etapeAge(N, "2025-06-30"), "3 mois");
  assert.strictEqual(L.etapeAge(N, "2026-03-20"), "1 an");
  assert.strictEqual(L.etapeAge(N, "2026-06-01"), "1 an et 2 mois");
  assert.strictEqual(L.etapeAge(N, "2027-04-01"), "2 ans");
});

test("dates", () => {
  assert.ok(L.dateValide("2025-03-18"));
  assert.ok(!L.dateValide("2025-02-30"));
  assert.ok(!L.dateValide("18/03/2025"));
  assert.strictEqual(L.dateLongue("2025-03-01"), "1er mars 2025");
  assert.strictEqual(L.dateLongue("2025-03-18"), "18 mars 2025");
  assert.strictEqual(L.iso(new Date(2026, 10, 3)), "2026-11-03");
});

test("nettoyage d'un souvenir : titre et date obligatoires, liens https seulement, vignette vérifiée", () => {
  assert.strictEqual(L.nettoyerSouvenir({ titre: "", date: "2025-04-01" }), null);
  assert.strictEqual(L.nettoyerSouvenir({ titre: "x", date: "pas une date" }), null);
  const s = L.nettoyerSouvenir({
    titre: "  Premier sourire ", date: "2025-04-30", cat: "inconnue", anecdote: " Il a souri à papa. ", sug: "premier-sourire",
    vignette: "data:image/jpeg;base64,/9j/AAAA", liens: [{ url: "https://photos.app.goo.gl/abc", type: "video" }, { url: "javascript:alert(1)" }, { url: "http://x.fr" }, null],
  });
  assert.deepStrictEqual(s, { titre: "Premier sourire", date: "2025-04-30", cat: "autre", anecdote: "Il a souri à papa.", sug: "premier-sourire",
    vignette: "data:image/jpeg;base64,/9j/AAAA", liens: [{ url: "https://photos.app.goo.gl/abc", type: "video" }] });
  assert.strictEqual(L.nettoyerSouvenir({ titre: "a", date: "2025-04-30", vignette: "javascript:alert(1)" }).vignette, undefined);
  assert.strictEqual(L.nettoyerSouvenir({ titre: "a", date: "2025-04-30", vignette: "data:text/html;base64,AAAA" }).vignette, undefined);
});

test("import : identifiants et fiche enfant contrôlés", () => {
  const d = L.validerImport({ enfant: { prenom: "Ennio", naissance: N }, souvenirs: {
    abcd2345: { titre: "Premiers pas", date: "2026-03-01", cat: "mouvement" },
    "../mal": { titre: "x", date: "2026-03-01" }, bon12345: { titre: "", date: "2026-03-01" } } });
  assert.deepStrictEqual(Object.keys(d.souvenirs), ["abcd2345"]);
  assert.strictEqual(d.enfant.prenom, "Ennio");
  assert.deepStrictEqual(L.validerImport(null), L.donneesVides());
});

test("frise : tri, regroupement par étape d'âge, idées faites", () => {
  const d = L.donneesVides();
  d.enfant = { prenom: "Ennio", naissance: N };
  const ajout = (id, titre, date, extra) => (d.souvenirs[id] = L.nettoyerSouvenir({ titre, date, ...extra }));
  ajout("aaaa2222", "Premier sourire", "2025-04-30", { sug: "premier-sourire" });
  ajout("bbbb2222", "Première dent", "2025-09-10", { sug: "premiere-dent" });
  ajout("cccc2222", "Premier bain en mer", "2025-04-02");
  const g = L.frise(d, false);
  assert.deepStrictEqual(g.map((x) => x.etape), ["Premier mois", "1 mois", "5 mois"]);
  assert.deepStrictEqual(L.frise(d, true).map((x) => x.etape), ["5 mois", "1 mois", "Premier mois"]);
  assert.deepStrictEqual([...L.ideesFaites(d)].sort(), ["premier-sourire", "premiere-dent"]);
});

test("catalogue d'idées : clés uniques, catégories connues", () => {
  const cles = L.SUGGESTIONS.map((x) => x.k);
  assert.strictEqual(new Set(cles).size, cles.length);
  for (const x of L.SUGGESTIONS) { assert.ok(L.CATEGORIES[x.cat], x.k); assert.match(x.k, /^[a-z0-9-]+$/); }
});

test("identifiants uniques et valides", () => {
  const ids = new Set(Array.from({ length: 200 }, () => L.nouvelId()));
  assert.strictEqual(ids.size, 200);
  for (const id of ids) assert.match(id, /^[a-z0-9]{8}$/);
});
