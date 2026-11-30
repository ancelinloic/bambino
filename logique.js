/* Bambino : logique pure (sans DOM), testable avec Node. */
(function (root) {
  // ---------- catégories et idées de « premières fois » ----------
  const CATEGORIES = {
    eveil: { nom: "Éveil", emoji: "😊", teinte: "#fde8c8" },
    repas: { nom: "Repas", emoji: "🥣", teinte: "#f9d9d9" },
    mouvement: { nom: "Mouvement", emoji: "🐾", teinte: "#d9ecd9" },
    langage: { nom: "Langage", emoji: "🗣️", teinte: "#dce6f7" },
    corps: { nom: "Corps", emoji: "🦷", teinte: "#eadcf5" },
    sorties: { nom: "Découvertes", emoji: "🌍", teinte: "#d6eef0" },
    famille: { nom: "Famille & fêtes", emoji: "🎉", teinte: "#fbe0ef" },
    autre: { nom: "Autre", emoji: "⭐", teinte: "#eeeeee" },
  };
  const SUGGESTIONS = [
    ["eveil", "premier-sourire", "Premier sourire"],
    ["eveil", "premier-fou-rire", "Premier fou rire"],
    ["eveil", "premiere-nuit-complete", "Première nuit complète"],
    ["eveil", "premier-regard-suivi", "Premier regard qui suit un visage"],
    ["eveil", "premier-doudou", "Premier doudou adopté"],
    ["eveil", "premiere-peur", "Première grosse peur"],
    ["repas", "premier-biberon", "Premier biberon ou première tétée en public"],
    ["repas", "premiere-puree", "Première purée"],
    ["repas", "premier-morceau", "Premier petit morceau"],
    ["repas", "premiere-cuillere-seul", "Première fois qu'il mange seul à la cuillère"],
    ["repas", "premier-verre", "Premier verre d'eau"],
    ["repas", "premiere-grimace-aliment", "Première grimace devant un aliment"],
    ["repas", "premier-gateau", "Premier gâteau"],
    ["mouvement", "premiere-tete-tenue", "Première fois qu'il tient sa tête"],
    ["mouvement", "premier-retournement", "Premier retournement"],
    ["mouvement", "premiere-position-assise", "Première fois assis tout seul"],
    ["mouvement", "premier-quatre-pattes", "Premiers quatre pattes"],
    ["mouvement", "premiere-station-debout", "Première fois debout"],
    ["mouvement", "premiers-pas", "Premiers pas"],
    ["mouvement", "premiere-course", "Première course"],
    ["mouvement", "premier-escalier", "Premier escalier tout seul"],
    ["mouvement", "premier-ballon", "Premier tir dans un ballon"],
    ["mouvement", "premiere-trottinette", "Première trottinette ou premier vélo"],
    ["langage", "premier-babillage", "Premier babillage"],
    ["langage", "premier-papa", "Premier « papa »"],
    ["langage", "premier-maman", "Premier « maman »"],
    ["langage", "premier-mot", "Premier vrai mot"],
    ["langage", "premier-non", "Premier « non »"],
    ["langage", "premiere-phrase", "Première phrase"],
    ["langage", "premier-mot-autre-langue", "Premier mot dans une autre langue"],
    ["langage", "premiere-chanson", "Première chanson chantée"],
    ["corps", "premiere-dent", "Première dent"],
    ["corps", "premier-bain", "Premier bain"],
    ["corps", "premiere-coupe-cheveux", "Première coupe de cheveux"],
    ["corps", "premiere-chaussure", "Premières chaussures"],
    ["corps", "premiere-nuit-sans-couche", "Première nuit sans couche"],
    ["sorties", "premiere-sortie", "Première sortie dehors"],
    ["sorties", "premiere-plage", "Première plage"],
    ["sorties", "premiere-baignade", "Première baignade"],
    ["sorties", "premiere-neige", "Première neige"],
    ["sorties", "premier-train", "Premier train"],
    ["sorties", "premier-avion", "Premier avion"],
    ["sorties", "premier-voyage", "Premier voyage à l'étranger"],
    ["sorties", "premier-animal", "Première rencontre avec un animal"],
    ["sorties", "premier-manege", "Premier manège"],
    ["sorties", "premier-spectacle", "Premier spectacle ou concert"],
    ["sorties", "premiere-musique", "Première fois devant un instrument de musique"],
    ["famille", "premiere-rencontre-grands-parents", "Première rencontre avec les grands-parents"],
    ["famille", "premier-noel", "Premier Noël"],
    ["famille", "premier-anniversaire", "Premier anniversaire"],
    ["famille", "premiere-nuit-chez-grands-parents", "Première nuit chez les grands-parents"],
    ["famille", "premiere-creche", "Première journée de crèche ou chez la nounou"],
    ["famille", "premier-copain", "Premier copain ou première copine"],
    ["famille", "premiere-rentree", "Première rentrée à l'école"],
  ].map(([cat, k, t]) => ({ cat, k, t }));

  // ---------- dates et âge ----------
  const MOIS = ["janvier", "février", "mars", "avril", "mai", "juin", "juillet", "août", "septembre", "octobre", "novembre", "décembre"];
  const pad = (n) => String(n).padStart(2, "0");
  function iso(d) { return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; }
  function dateValide(s) {
    if (typeof s !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
    const [a, m, j] = s.split("-").map(Number);
    const d = new Date(a, m - 1, j);
    return d.getFullYear() === a && d.getMonth() === m - 1 && d.getDate() === j;
  }
  const parse = (s) => { const [a, m, j] = s.split("-").map(Number); return new Date(a, m - 1, j); };
  /** Écart entier en mois et jours entre deux dates ISO (naissance <= date). */
  function ecart(naissance, date) {
    const n = parse(naissance), d = parse(date);
    let mois = (d.getFullYear() - n.getFullYear()) * 12 + d.getMonth() - n.getMonth();
    let ancre = new Date(n.getFullYear(), n.getMonth() + mois, n.getDate());
    if (ancre.getMonth() !== (((n.getMonth() + mois) % 12) + 12) % 12) ancre = new Date(n.getFullYear(), n.getMonth() + mois + 1, 0); // 31 -> fin de mois
    if (ancre > d) {
      mois -= 1;
      ancre = new Date(n.getFullYear(), n.getMonth() + mois, n.getDate());
      if (ancre.getMonth() !== (((n.getMonth() + mois) % 12) + 12) % 12) ancre = new Date(n.getFullYear(), n.getMonth() + mois + 1, 0);
    }
    const jours = Math.round((d - ancre) / 86400000);
    return { mois, jours };
  }
  /** « 2 mois et 5 jours », « 1 an et 8 mois », « Naissance », « Avant la naissance ». */
  function ageTexte(naissance, date) {
    if (!dateValide(naissance) || !dateValide(date)) return "";
    if (date < naissance) return "Avant la naissance";
    const { mois, jours } = ecart(naissance, date);
    if (mois === 0 && jours === 0) return "Le jour de la naissance";
    if (mois === 0) return `${jours} jour${jours > 1 ? "s" : ""}`;
    const parts = [];
    if (mois >= 12) {
      const a = Math.floor(mois / 12), m = mois % 12;
      parts.push(`${a} an${a > 1 ? "s" : ""}`);
      if (m) parts.push(`${m} mois`);
    } else {
      parts.push(`${mois} mois`);
      if (jours) parts.push(`${jours} jour${jours > 1 ? "s" : ""}`);
    }
    return parts.join(" et ");
  }
  /** Titre de regroupement de la frise : « Mois 3 », « 1 an », « 1 an et 2 mois »… */
  function etapeAge(naissance, date) {
    if (!dateValide(naissance) || !dateValide(date)) return "";
    if (date < naissance) return "Avant la naissance";
    const { mois } = ecart(naissance, date);
    if (mois < 12) return mois === 0 ? "Premier mois" : `${mois} mois`;
    const a = Math.floor(mois / 12), m = mois % 12;
    return m ? `${a} an${a > 1 ? "s" : ""} et ${m} mois` : `${a} an${a > 1 ? "s" : ""}`;
  }
  function dateLongue(s) {
    if (!dateValide(s)) return "";
    const [a, m, j] = s.split("-").map(Number);
    return `${j === 1 ? "1er" : j} ${MOIS[m - 1]} ${a}`;
  }

  // ---------- données ----------
  function donneesVides() { return { enfant: { prenom: "", naissance: "" }, souvenirs: {} }; }
  const texte = (v, max) => (typeof v === "string" ? v.trim().slice(0, max) : "");
  const urlOk = (u) => { try { const x = new URL(u); return x.protocol === "https:"; } catch (_) { return false; } };

  /** Nettoie un souvenir venu de l'extérieur (synchro, import). Renvoie null s'il est inutilisable. */
  function nettoyerSouvenir(s) {
    if (!s || typeof s !== "object") return null;
    const titre = texte(s.titre, 120);
    if (!titre || !dateValide(s.date)) return null;
    const vignette = typeof s.vignette === "string" && /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(s.vignette) && s.vignette.length < 300000 ? s.vignette : "";
    const liens = (Array.isArray(s.liens) ? s.liens : []).map((l) => {
      if (!l || typeof l !== "object" || !urlOk(l.url)) return null;
      return { url: l.url.slice(0, 600), type: l.type === "video" ? "video" : "photo" };
    }).filter(Boolean).slice(0, 12);
    return {
      titre, date: s.date, cat: CATEGORIES[s.cat] ? s.cat : "autre",
      ...(texte(s.anecdote, 4000) ? { anecdote: texte(s.anecdote, 4000) } : {}),
      ...(texte(s.sug, 80) ? { sug: texte(s.sug, 80) } : {}),
      ...(vignette ? { vignette } : {}),
      ...(liens.length ? { liens } : {}),
    };
  }
  function validerImport(brut) {
    const d = donneesVides();
    if (!brut || typeof brut !== "object") return d;
    const e = brut.enfant || {};
    d.enfant = { prenom: texte(e.prenom, 40), naissance: dateValide(e.naissance) ? e.naissance : "" };
    for (const [id, s] of Object.entries(brut.souvenirs || {})) {
      const n = nettoyerSouvenir(s);
      if (n && /^[a-z0-9]{4,24}$/.test(id)) d.souvenirs[id] = n;
    }
    return d;
  }
  function nouvelId() {
    const octets = new Uint8Array(8);
    (root.crypto || require("node:crypto").webcrypto).getRandomValues(octets);
    return [...octets].map((o) => "abcdefghjkmnpqrstuvwxyz23456789"[o % 31]).join("");
  }

  /** Souvenirs triés du plus ancien au plus récent (ou l'inverse), puis regroupés par étape d'âge. */
  function frise(d, recentsDabord) {
    const liste = Object.entries(d.souvenirs).map(([id, s]) => ({ id, ...s }));
    liste.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : a.titre.localeCompare(b.titre, "fr")));
    if (recentsDabord) liste.reverse();
    const groupes = [];
    for (const s of liste) {
      const etape = d.enfant.naissance ? etapeAge(d.enfant.naissance, s.date) : dateLongue(s.date).replace(/^\d+(er)? /, "");
      const g = groupes[groupes.length - 1];
      if (g && g.etape === etape) g.items.push(s); else groupes.push({ etape, items: [s] });
    }
    return groupes;
  }
  /** Idées déjà réalisées (au moins un souvenir porte leur clé). */
  function ideesFaites(d) {
    const faites = new Set();
    for (const s of Object.values(d.souvenirs)) if (s.sug) faites.add(s.sug);
    return faites;
  }

  const API = { CATEGORIES, SUGGESTIONS, MOIS, iso, dateValide, ecart, ageTexte, etapeAge, dateLongue, donneesVides, nettoyerSouvenir, validerImport, nouvelId, frise, ideesFaites };
  if (typeof module !== "undefined" && module.exports) module.exports = API; else root.Logique = API;
})(typeof self !== "undefined" ? self : this);
