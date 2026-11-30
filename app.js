/* Bambino : interface. Données en local (localStorage), synchronisées si un code famille est saisi. */
(function () {
  const L = window.Logique;
  const CLE = "bambino.v1";
  const CLE_SYNC = CLE + ".sync";
  const CLE_GOOGLE = CLE + ".googleClientId";
  const CLE_COPIE = CLE + ".copierGoogle";

  // ---------- stockage ----------
  let donnees = charger();
  function charger() {
    try {
      const brut = localStorage.getItem(CLE);
      if (brut) return L.validerImport(JSON.parse(brut));
    } catch (e) {
      try { localStorage.setItem(CLE + ".illisible", localStorage.getItem(CLE) || ""); } catch (_) {}
    }
    return L.donneesVides();
  }
  function ecrireLocal() {
    try { localStorage.setItem(CLE, JSON.stringify(donnees)); }
    catch (e) { toast("Impossible d'enregistrer : stockage plein ou bloqué."); }
  }
  function sauver() { ecrireLocal(); sync.noter(); planifierSync(); }

  // ---------- synchronisation ----------
  const sync = Sync.creer({
    config: window.BAMBINO_FIREBASE,
    stockage: {
      lire() { try { return JSON.parse(localStorage.getItem(CLE_SYNC)) || {}; } catch (_) { return {}; } },
      ecrire(e) { try { localStorage.setItem(CLE_SYNC, JSON.stringify(e)); } catch (_) {} },
    },
    lireDonnees: () => donnees,
    ecrireDonnees: (d, change) => { donnees = d; if (change) { ecrireLocal(); rafraichirApresSync(); } },
  });
  function rafraichirApresSync() {
    const a = document.activeElement;
    if ((a && /^(INPUT|SELECT|TEXTAREA)$/.test(a.tagName)) || etat.vue === "edition") return;
    rendre();
  }
  let minuteur = null;
  function planifierSync() { clearTimeout(minuteur); minuteur = setTimeout(lancerSync, 1500); }
  async function lancerSync(manuel) {
    const r = await sync.synchroniser();
    if (manuel === true) {
      if (r.ok) toast(r.change ? "Synchronisé : des modifications sont arrivées." : "Synchronisé.");
      else toast(r.erreur || "Synchronisation impossible.");
    }
    if (etat.vue === "reglages") rafraichirApresSync();
    return r;
  }

  // ---------- état ----------
  const etat = { vue: "frise", detail: null, edition: null, ordre: "recents", filtreIdees: "", test: null };
  Photos.configurer(lireGoogle());
  function lireGoogle() { try { return localStorage.getItem(CLE_GOOGLE) || ""; } catch (_) { return ""; } }

  // ---------- utilitaires DOM ----------
  function h(tag, attrs, ...enfants) {
    const el = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs || {})) {
      if (v === null || v === undefined || v === false) continue;
      if (k === "class") el.className = v;
      else if (k.startsWith("on")) el.addEventListener(k.slice(2), v);
      else if (k === "value") el.value = v;
      else el.setAttribute(k, v === true ? "" : v);
    }
    for (const e of enfants.flat()) if (e !== null && e !== undefined && e !== false) el.append(e.nodeType ? e : document.createTextNode(e));
    return el;
  }
  let tToast = null;
  function toast(msg) {
    const t = document.getElementById("toast");
    t.textContent = msg; t.hidden = false;
    clearTimeout(tToast); tToast = setTimeout(() => (t.hidden = true), 4500);
  }
  const prenom = () => donnees.enfant.prenom || "votre enfant";
  const aujourdhui = () => L.iso(new Date());

  function vignette(s, grande) {
    const cat = L.CATEGORIES[s.cat] || L.CATEGORIES.autre;
    const cl = "vignette" + (grande ? " grande" : "");
    if (s.vignette) return h("img", { class: cl, src: s.vignette, alt: "" });
    return h("span", { class: cl, "aria-hidden": "true", style: `background:${cat.teinte}` }, cat.emoji);
  }

  // ---------- vignettes locales (photo ou vidéo choisie sur le téléphone) ----------
  const TAILLE_VIGNETTE = 320;
  function versDataUrl(source, w, hh) {
    const k = Math.min(1, TAILLE_VIGNETTE / Math.max(w, hh));
    const c = h("canvas", { width: Math.max(1, Math.round(w * k)), height: Math.max(1, Math.round(hh * k)) });
    c.getContext("2d").drawImage(source, 0, 0, c.width, c.height);
    return c.toDataURL("image/jpeg", 0.72);
  }
  function vignetteDepuisBlob(blob, video) {
    return new Promise((ok, ko) => {
      const url = URL.createObjectURL(blob);
      const fin = (fn, v) => { URL.revokeObjectURL(url); fn(v); };
      if (!video) {
        const img = new Image();
        img.onload = () => { try { fin(ok, versDataUrl(img, img.naturalWidth, img.naturalHeight)); } catch (e) { fin(ko, e); } };
        img.onerror = () => fin(ko, new Error("image illisible"));
        img.src = url;
      } else {
        const v = h("video", { muted: true, playsinline: true, preload: "metadata" });
        v.muted = true;
        const delai = setTimeout(() => fin(ko, new Error("vidéo illisible")), 15000);
        v.onloadedmetadata = () => { v.currentTime = Math.min(1, (v.duration || 2) / 2); };
        v.onseeked = () => { clearTimeout(delai); try { fin(ok, versDataUrl(v, v.videoWidth, v.videoHeight)); } catch (e) { fin(ko, e); } };
        v.onerror = () => { clearTimeout(delai); fin(ko, new Error("vidéo illisible")); };
        v.src = url;
      }
    });
  }
  const estVideo = (f) => /^video\//.test(f.type || "") || /\.(mp4|mov|m4v|webm|3gp)$/i.test(f.name || "");

  // ---------- navigation ----------
  function aller(vue) { etat.vue = vue; etat.detail = null; etat.edition = null; rendre(); document.getElementById("vue").focus({ preventScroll: true }); }
  function rendre() {
    const main = document.getElementById("vue");
    const vue = etat.vue === "edition" ? vueEdition() : etat.detail ? vueDetail() : { frise: vueFrise, idees: vueIdees, reglages: vueReglages }[etat.vue]();
    main.replaceChildren(vue);
    const actif = etat.vue === "edition" || etat.detail ? (etat.retour || "frise") : etat.vue;
    document.querySelectorAll("nav button").forEach((b) => { if (b.dataset.vue === actif) b.setAttribute("aria-current", "page"); else b.removeAttribute("aria-current"); });
  }

  // ---------- frise ----------
  function vueFrise() {
    const n = Object.keys(donnees.souvenirs).length;
    const e = donnees.enfant;
    const racine = h("div", { class: "vue" });
    racine.append(h("div", { class: "bandeau" },
      h("strong", {}, e.prenom || "Mon enfant"),
      h("span", {}, e.naissance ? `${L.ageTexte(e.naissance, aujourdhui())} · né(e) le ${L.dateLongue(e.naissance)}` : "Renseignez la date de naissance dans les réglages."),
      h("span", { class: "aide" }, n ? `${n} première${n > 1 ? "s" : ""} fois archivée${n > 1 ? "s" : ""}` : "Aucun souvenir pour l'instant")));
    if (!n) {
      racine.append(h("p", { class: "vide" }, "Archivez la première fois de votre choix, ou piochez dans les idées.",
        h("button", { class: "bouton", onclick: () => nouveau() }, "Ajouter un souvenir"),
        h("button", { class: "bouton secondaire", onclick: () => aller("idees") }, "Voir les idées")));
      return racine;
    }
    racine.append(h("div", { class: "actions" }, h("button", { class: "lien", onclick: () => { etat.ordre = etat.ordre === "recents" ? "anciens" : "recents"; rendre(); } },
      etat.ordre === "recents" ? "Du plus récent au plus ancien ↓" : "Du plus ancien au plus récent ↑")));
    for (const g of L.frise(donnees, etat.ordre === "recents")) {
      racine.append(h("h2", { class: "etape" }, g.etape));
      racine.append(h("div", { class: "fil" }, g.items.map((s) =>
        h("button", { class: "souvenir", onclick: () => { etat.detail = s.id; etat.retour = "frise"; rendre(); } },
          vignette(s),
          h("span", { class: "texte" },
            h("strong", {}, s.titre),
            h("small", {}, L.dateLongue(s.date) + (e.naissance ? " · " + L.ageTexte(e.naissance, s.date) : "")),
            h("span", { class: "pastille" }, (L.CATEGORIES[s.cat] || L.CATEGORIES.autre).emoji + " " + (L.CATEGORIES[s.cat] || L.CATEGORIES.autre).nom))))));
    }
    racine.append(h("button", { class: "bouton flottant", "aria-label": "Ajouter un souvenir", onclick: () => nouveau() }, "＋ Souvenir"));
    return racine;
  }

  function vueDetail() {
    const s = donnees.souvenirs[etat.detail];
    if (!s) { etat.detail = null; return vueFrise(); }
    const e = donnees.enfant;
    const cat = L.CATEGORIES[s.cat] || L.CATEGORIES.autre;
    return h("div", { class: "vue" },
      h("button", { class: "lien retour", onclick: () => { etat.detail = null; rendre(); } }, "← Retour"),
      vignette(s, true),
      h("h2", {}, s.titre),
      h("p", { class: "aide" }, L.dateLongue(s.date) + (e.naissance ? " · " + L.ageTexte(e.naissance, s.date) : "")),
      h("span", { class: "pastille" }, cat.emoji + " " + cat.nom),
      s.anecdote ? h("p", { style: "white-space:pre-wrap" }, s.anecdote) : null,
      ...(s.liens || []).map((l, i) => h("a", { class: "bouton secondaire", href: l.url, target: "_blank", rel: "noopener noreferrer" },
        (l.type === "video" ? "🎬 Ouvrir la vidéo" : "🖼️ Ouvrir la photo") + ((s.liens || []).length > 1 ? " " + (i + 1) : "") + " dans Google Photos")),
      h("div", { class: "actions" },
        h("button", { class: "bouton danger petit", onclick: () => {
          if (!confirm(`Supprimer « ${s.titre} » ? Elle disparaîtra aussi de l'autre téléphone.`)) return;
          delete donnees.souvenirs[etat.detail]; sauver(); etat.detail = null; rendre();
        } }, "Supprimer"),
        h("button", { class: "bouton", onclick: () => modifier(etat.detail) }, "Modifier")));
  }

  // ---------- idées ----------
  function vueIdees() {
    const faites = L.ideesFaites(donnees);
    const racine = h("div", { class: "vue" });
    racine.append(h("p", { class: "aide" }, "Des idées de premières fois à guetter. Touchez « + » pour en archiver une ; ✓ indique celles que vous avez déjà."));
    const filtre = h("div", { class: "filtre", role: "group", "aria-label": "Filtrer par catégorie" },
      h("button", { "aria-pressed": String(etat.filtreIdees === ""), onclick: () => { etat.filtreIdees = ""; rendre(); } }, "Toutes"),
      ...Object.entries(L.CATEGORIES).filter(([k]) => k !== "autre").map(([k, c]) =>
        h("button", { "aria-pressed": String(etat.filtreIdees === k), onclick: () => { etat.filtreIdees = k; rendre(); } }, c.emoji + " " + c.nom)));
    racine.append(filtre);
    const liste = L.SUGGESTIONS.filter((x) => !etat.filtreIdees || x.cat === etat.filtreIdees);
    const restantes = liste.filter((x) => !faites.has(x.k)), faitesListe = liste.filter((x) => faites.has(x.k));
    racine.append(h("div", { class: "liste", style: "display:flex;flex-direction:column;gap:8px" }, [...restantes, ...faitesListe].map((x) => {
      const fait = faites.has(x.k);
      return h("div", { class: "idee" + (fait ? " faite" : "") },
        h("span", {}, (L.CATEGORIES[x.cat].emoji) + " " + x.t),
        fait ? h("span", { class: "ok", "aria-label": "Déjà archivée" }, "✓")
          : h("button", { class: "bouton petit", "aria-label": `Archiver : ${x.t}`, onclick: () => nouveau({ titre: x.t, cat: x.cat, sug: x.k }) }, "＋"));
    })));
    return racine;
  }

  // ---------- édition d'un souvenir ----------
  function nouveau(pre) {
    etat.edition = { id: null, titre: "", cat: "eveil", date: aujourdhui(), anecdote: "", sug: "", vignette: "", liens: [], medias: [], copier: lireCopie(), google: null, ...pre };
    etat.retour = etat.vue === "idees" ? "idees" : "frise";
    etat.vue = "edition"; etat.detail = null; rendre();
  }
  function modifier(id) {
    const s = donnees.souvenirs[id];
    etat.edition = { id, titre: s.titre, cat: s.cat, date: s.date, anecdote: s.anecdote || "", sug: s.sug || "", vignette: s.vignette || "", liens: (s.liens || []).map((l) => ({ ...l })), medias: [], copier: lireCopie(), google: null };
    etat.retour = "frise"; etat.vue = "edition"; etat.detail = null; rendre();
  }
  const lireCopie = () => { try { return localStorage.getItem(CLE_COPIE) !== "0"; } catch (_) { return true; } };

  function vueEdition() {
    const b = etat.edition;
    const err = h("p", { class: "erreur", role: "alert", hidden: true });
    let zoneMedias = sectionMedias();
    function majMedias() { const n = sectionMedias(); zoneMedias.replaceWith(n); zoneMedias = n; }
    b.majMedias = majMedias;

    const champ = (label, el) => h("label", {}, label, el);
    const form = h("form", { class: "formulaire", novalidate: true, onsubmit: async (ev) => {
      ev.preventDefault();
      if (!b.titre.trim()) { err.textContent = "Donnez un titre à ce souvenir."; err.hidden = false; return; }
      if (!L.dateValide(b.date)) { err.textContent = "La date n'est pas valide."; err.hidden = false; return; }
      await enregistrer(b, err);
    } },
      h("button", { type: "button", class: "lien retour", onclick: () => { etat.edition = null; etat.vue = etat.retour || "frise"; rendre(); } }, "← Annuler"),
      h("h2", {}, b.id ? "Modifier le souvenir" : "Nouvelle première fois"),
      champ("Titre", h("input", { type: "text", value: b.titre, maxlength: "120", placeholder: "ex. Premier sourire", oninput: (e) => (b.titre = e.target.value), autocomplete: "off" })),
      h("div", { class: "deux" },
        champ("Date", h("input", { type: "date", value: b.date, max: aujourdhui(), oninput: (e) => (b.date = e.target.value) })),
        champ("Catégorie", h("select", { onchange: (e) => (b.cat = e.target.value) }, ...Object.entries(L.CATEGORIES).map(([k, c]) =>
          h("option", { value: k, ...(k === b.cat ? { selected: true } : {}) }, c.emoji + " " + c.nom))))),
      h("p", { class: "aide", id: "age-ligne" }, ageLigne(b)),
      zoneMedias,
      champ("Anecdote (facultatif)", h("textarea", { maxlength: "4000", placeholder: "Ce qui s'est passé, ce qu'il ou elle a dit…", oninput: (e) => (b.anecdote = e.target.value) }, b.anecdote)),
      err,
      h("div", { class: "actions" }, h("button", { type: "submit", class: "bouton", id: "btn-enregistrer" }, "Enregistrer")));
    form.addEventListener("input", () => { const p = form.querySelector("#age-ligne"); if (p) p.textContent = ageLigne(b); });
    return h("div", { class: "vue" }, form);
  }
  const ageLigne = (b) => (donnees.enfant.naissance && L.dateValide(b.date) ? `${prenom()} avait ${L.ageTexte(donnees.enfant.naissance, b.date).toLowerCase()}.` : "");

  function sectionMedias() {
    const b = etat.edition;
    const google = Photos.pret();
    const fichier = h("input", { type: "file", accept: "image/*,video/*", multiple: true, hidden: true, onchange: async (e) => {
      for (const f of e.target.files) {
        const video = estVideo(f);
        const m = { kind: "local", blob: f, nom: f.name, type: video ? "video" : "photo", mime: f.type, apercu: "" };
        try { m.apercu = await vignetteDepuisBlob(f, video); } catch (_) { toast(`Pas d'aperçu pour ${f.name || "ce fichier"} : il sera quand même ${google && b.copier ? "envoyé" : "ignoré"}.`); }
        b.medias.push(m);
        if (!b.vignette && m.apercu) b.vignette = m.apercu;
      }
      e.target.value = ""; b.majMedias();
    } });
    const vignettes = [];
    if (b.vignette && !b.medias.some((m) => m.apercu === b.vignette)) vignettes.push(h("div", { class: "m" }, h("img", { src: b.vignette, alt: "Vignette actuelle" }),
      h("button", { type: "button", "aria-label": "Retirer la vignette", onclick: () => { b.vignette = ""; b.majMedias(); } }, "×")));
    for (const [i, m] of b.medias.entries()) vignettes.push(h("div", { class: "m", title: m.nom },
      m.apercu ? h("img", { src: m.apercu, alt: "" }) : (m.type === "video" ? "🎬" : "🖼️"),
      h("button", { type: "button", "aria-label": "Retirer ce média", onclick: () => { b.medias.splice(i, 1); b.majMedias(); } }, "×")));

    const liensExistants = b.liens.map((l, i) => h("div", { class: "deux", style: "grid-template-columns:1fr auto;align-items:center" },
      h("span", { class: "aide", style: "overflow:hidden;text-overflow:ellipsis;white-space:nowrap" }, (l.type === "video" ? "🎬 " : "🖼️ ") + l.url),
      h("button", { type: "button", class: "bouton secondaire petit", "aria-label": "Retirer ce lien", onclick: () => { b.liens.splice(i, 1); b.majMedias(); } }, "×")));
    const saisieLien = h("input", { type: "url", placeholder: "https://photos.app.goo.gl/…", "aria-label": "Lien Google Photos" });

    const g = b.google;
    const blocGoogle = !google ? h("p", { class: "aide" }, "Pour envoyer les originaux dans Google Photos, renseignez l'identifiant client Google dans les réglages.") : h("div", { style: "display:flex;flex-direction:column;gap:8px" },
      h("button", { type: "button", class: "bouton secondaire", disabled: g && (g.etat === "connexion" || g.etat === "attente") ? true : null, onclick: () => choisirGoogle() }, "Choisir dans Google Photos"),
      g && g.etat === "connexion" ? h("p", { class: "aide" }, "Connexion à Google…") : null,
      g && g.etat === "attente" ? h("div", { style: "display:flex;flex-direction:column;gap:8px" },
        h("a", { class: "bouton", href: g.lien, target: "_blank", rel: "noopener" }, "Ouvrir Google Photos"),
        h("p", { class: "aide" }, "Choisissez vos photos ou vidéos, puis revenez ici : la sélection arrive toute seule."),
        h("button", { type: "button", class: "lien", onclick: () => { g.annule = true; b.google = null; b.majMedias(); } }, "Annuler la sélection")) : null,
      g && g.etat === "erreur" ? h("p", { class: "erreur", role: "alert" }, g.message) : null,
      h("label", { class: "case" }, h("input", { type: "checkbox", ...(b.copier ? { checked: true } : {}), onchange: (e) => { b.copier = e.target.checked; try { localStorage.setItem(CLE_COPIE, b.copier ? "1" : "0"); } catch (_) {} } }),
        "Copier les originaux dans l'album Google Photos « " + Photos.TITRE_ALBUM + " »"));

    return h("div", { class: "bloc" },
      h("h3", {}, "Photos et vidéos"),
      h("p", { class: "aide" }, "La vignette est enregistrée dans l'appli (visible sur les deux téléphones, même hors ligne). L'original reste dans Google Photos."),
      vignettes.length ? h("div", { class: "medias" }, ...vignettes) : null,
      fichier,
      h("button", { type: "button", class: "bouton secondaire", onclick: () => fichier.click() }, "Choisir sur ce téléphone"),
      blocGoogle,
      h("h3", {}, "Liens Google Photos"),
      ...liensExistants,
      h("div", { class: "deux", style: "grid-template-columns:1fr auto;align-items:center" }, saisieLien,
        h("button", { type: "button", class: "bouton secondaire petit", onclick: () => {
          const v = saisieLien.value.trim();
          try { if (new URL(v).protocol !== "https:") throw 0; } catch (_) { toast("Collez un lien complet commençant par https://"); return; }
          b.liens.push({ url: v, type: "photo" }); b.majMedias();
        } }, "Ajouter")));
  }

  async function choisirGoogle() {
    const b = etat.edition;
    const etatG = { etat: "connexion" };
    b.google = etatG; b.majMedias();
    try {
      await Photos.connecter();
      const session = await Photos.creerSession();
      etatG.etat = "attente"; etatG.lien = session.lien; b.majMedias();
      const items = await Photos.attendreSelection(session, () => etatG.annule || etat.edition !== b);
      Photos.fermerSession(session);
      if (etat.edition !== b) return;
      let bloque = false;
      for (const it of items) {
        const m = { kind: "google", item: it, nom: it.nom, type: it.type, mime: it.mime, apercu: "" };
        try { m.apercu = await vignetteDepuisBlob(await Photos.miniature(it, 400), false); }
        catch (e) { bloque = true; }
        b.medias.push(m);
        if (!b.vignette && m.apercu) b.vignette = m.apercu;
      }
      b.google = bloque ? { etat: "erreur", message: "Google Photos a répondu, mais le navigateur bloque le téléchargement des médias choisis. Utilisez « Choisir sur ce téléphone » pour la vignette, puis collez le lien." } : null;
      if (bloque) b.medias = b.medias.filter((m) => m.apercu);
      b.majMedias();
    } catch (e) {
      if (etat.edition !== b || etatG.annule) return;
      b.google = { etat: "erreur", message: e.message || "Échec de la connexion à Google Photos." };
      b.majMedias();
    }
  }

  async function enregistrer(b, err) {
    const bouton = document.getElementById("btn-enregistrer");
    bouton.disabled = true;
    const liens = b.liens.map((l) => ({ ...l }));
    const avertissements = [];
    if (b.copier && Photos.pret() && b.medias.length) {
      try {
        await Photos.connecter();
        let i = 0;
        for (const m of b.medias) {
          i++; bouton.textContent = `Envoi ${i}/${b.medias.length}…`;
          try {
            const blob = m.kind === "google" ? await Photos.original(m.item) : m.blob;
            const r = await Photos.envoyer(blob, m.nom, m.mime, `${b.titre} (${L.dateLongue(b.date)})`);
            liens.push({ url: r.url, type: m.type });
          } catch (e) {
            avertissements.push(`${m.nom || "un média"} : ${e.message || "envoi impossible"}`);
          }
        }
      } catch (e) { avertissements.push(e.message || "connexion à Google impossible"); }
    }
    const id = b.id || L.nouvelId();
    const s = L.nettoyerSouvenir({ titre: b.titre, date: b.date, cat: b.cat, anecdote: b.anecdote, sug: b.sug, vignette: b.vignette, liens });
    if (!s) { err.textContent = "Souvenir invalide."; err.hidden = false; bouton.disabled = false; bouton.textContent = "Enregistrer"; return; }
    donnees.souvenirs[id] = s;
    sauver();
    etat.edition = null; etat.vue = "frise"; etat.detail = id; rendre();
    if (avertissements.length) toast("Souvenir enregistré, mais l'envoi à Google Photos a échoué : " + avertissements[0] + " Vous pouvez coller un lien en modifiant le souvenir.");
    else toast("Souvenir enregistré.");
  }

  // ---------- réglages ----------
  function vueReglages() {
    const e = donnees.enfant;
    const racine = h("div", { class: "vue" });
    const maj = () => { donnees.enfant = { prenom: e.prenom.trim().slice(0, 40), naissance: L.dateValide(e.naissance) ? e.naissance : "" }; sauver(); };
    racine.append(h("div", { class: "bloc" }, h("h3", {}, "L'enfant"),
      h("div", { class: "formulaire" },
        h("label", {}, "Prénom", h("input", { type: "text", value: e.prenom, maxlength: "40", autocomplete: "off", onchange: (ev) => { e.prenom = ev.target.value; maj(); } })),
        h("label", {}, "Date de naissance", h("input", { type: "date", value: e.naissance, max: aujourdhui(), onchange: (ev) => { e.naissance = ev.target.value; maj(); rendre(); } })))));

    // synchro
    const st = sync.etat();
    const blocSync = h("div", { class: "bloc" }, h("h3", {}, "Synchronisation famille"));
    if (!st.configure) blocSync.append(h("p", { class: "aide" }, "La synchronisation n'est pas configurée dans cette version de l'appli."));
    else if (!Sync.codeValide(st.code)) {
      const saisie = h("input", { type: "text", placeholder: "xxxx-xxxx-xxxx-xxxx-xxxx", autocomplete: "off", autocapitalize: "off", "aria-label": "Code famille" });
      blocSync.append(
        h("p", { class: "aide" }, "Le code famille relie vos téléphones : créez-le sur le premier, puis saisissez-le sur le second. Utilisez un code différent de celui de Graillebien."),
        h("button", { class: "bouton", onclick: () => { sync.definirCode(Sync.genererCode()); lancerSync(true); } }, "Créer un code famille"),
        h("label", { class: "formulaire" }, h("span", { class: "aide" }, "Ou saisir un code existant"), saisie),
        h("button", { class: "bouton secondaire", onclick: () => {
          if (!Sync.codeValide(saisie.value)) { toast("Code invalide (20 caractères)."); return; }
          sync.definirCode(saisie.value); lancerSync(true);
        } }, "Rejoindre avec ce code"));
    } else {
      const code = Sync.normaliserCode(st.code).match(/.{1,4}/g).join("-");
      blocSync.append(
        h("p", { class: "aide" }, "Code famille à saisir sur l'autre téléphone :"),
        h("div", { class: "code" }, code),
        h("p", { class: "aide" }, st.erreur ? "⚠️ " + st.erreur : st.derniere ? "Dernière synchro : " + new Date(st.derniere).toLocaleString("fr-FR") : "Pas encore synchronisé."),
        h("div", { class: "actions" },
          h("button", { class: "bouton secondaire petit", onclick: () => { if (confirm("Arrêter la synchronisation sur ce téléphone ? Les souvenirs restent ici.")) { sync.desactiver(); rendre(); } } }, "Désactiver"),
          h("button", { class: "bouton petit", onclick: () => lancerSync(true) }, "Synchroniser maintenant")));
    }
    racine.append(blocSync);

    // Google Photos
    const champId = h("input", { type: "text", value: lireGoogle(), placeholder: "123456789-xxxxxxxx.apps.googleusercontent.com", autocomplete: "off", autocapitalize: "off", "aria-label": "Identifiant client Google" });
    racine.append(h("div", { class: "bloc" }, h("h3", {}, "Google Photos"),
      h("p", { class: "aide" }, "Identifiant client OAuth (type « Application Web ») de votre projet Google Cloud. Ce n'est pas un secret. Il reste sur ce téléphone."),
      champId,
      h("div", { class: "actions" },
        h("button", { class: "bouton secondaire petit", onclick: () => {
          try { localStorage.setItem(CLE_GOOGLE, champId.value.trim()); } catch (_) {}
          Photos.configurer(champId.value); toast(champId.value.trim() ? "Identifiant enregistré." : "Identifiant effacé."); rendre();
        } }, "Enregistrer"),
        Photos.pret() ? h("button", { class: "bouton petit", onclick: () => testerGoogle() }, "Tester la chaîne complète") : null),
      etat.test ? h("ol", { class: "journal", "aria-live": "polite" }, ...etat.test.map((l) => h("li", { class: l.ok === true ? "good" : l.ok === false ? "bad" : "" }, l.texte))) : null,
      etat.test && etat.test.lien ? h("a", { class: "bouton", href: etat.test.lien, target: "_blank", rel: "noopener" }, "Ouvrir Google Photos") : null));

    // sauvegarde
    const fichier = h("input", { type: "file", accept: "application/json,.json", hidden: true, onchange: async (ev) => {
      const f = ev.target.files[0]; if (!f) return;
      try {
        const importe = L.validerImport(JSON.parse(await f.text()));
        const n = Object.keys(importe.souvenirs).length;
        if (!confirm(`Importer ${n} souvenir(s) ? Ils s'ajoutent à ceux déjà présents.`)) return;
        Object.assign(donnees.souvenirs, importe.souvenirs);
        if (!donnees.enfant.prenom && !donnees.enfant.naissance) donnees.enfant = importe.enfant;
        sauver(); rendre(); toast("Sauvegarde importée.");
      } catch (_) { toast("Fichier illisible."); }
      ev.target.value = "";
    } });
    racine.append(h("div", { class: "bloc" }, h("h3", {}, "Sauvegarde"),
      h("p", { class: "aide" }, "Exporte les souvenirs (textes, dates, vignettes, liens) dans un fichier. Les originaux restent dans Google Photos."),
      h("div", { class: "actions" },
        fichier,
        h("button", { class: "bouton secondaire petit", onclick: () => fichier.click() }, "Importer"),
        h("button", { class: "bouton petit", onclick: () => {
          const a = h("a", { href: URL.createObjectURL(new Blob([JSON.stringify(donnees)], { type: "application/json" })), download: `bambino-${aujourdhui()}.json` });
          document.body.append(a); a.click(); a.remove();
        } }, "Exporter"))));
    return racine;
  }

  /** Test de bout en bout, étape par étape, pour savoir exactement où cela bloque. */
  async function testerGoogle() {
    const journal = [];
    etat.test = journal;
    const note = (texte, ok) => { journal.push({ texte, ok }); if (etat.vue === "reglages") rendre(); };
    const derniere = (texte, ok) => { journal[journal.length - 1] = { texte, ok }; if (etat.vue === "reglages") rendre(); };
    try {
      note("Connexion à Google…");
      await Photos.connecter(); derniere("Connexion à Google réussie.", true);
      note("Création de la session de sélection…");
      const session = await Photos.creerSession(); derniere("Session de sélection créée.", true);
      journal.lien = session.lien;
      note("Ouvrez Google Photos (bouton ci-dessous), choisissez UNE petite photo, puis revenez ici…");
      const items = await Photos.attendreSelection(session, () => false);
      delete journal.lien; derniere(`Sélection reçue : ${items.length} média(s).`, true);
      Photos.fermerSession(session);
      const m = items[0];
      note("Téléchargement de la miniature…");
      try { await Photos.miniature(m, 200); derniere("Miniature téléchargée : le navigateur autorise la lecture.", true); }
      catch (e) { derniere("Miniature bloquée : " + (e.message || e) + " (probablement le CORS du navigateur).", false); return; }
      note("Téléchargement de l'original…");
      let blob;
      try { blob = await Photos.original(m); derniere(`Original téléchargé (${Math.round(blob.size / 1024)} Ko).`, true); }
      catch (e) { derniere("Original bloqué : " + (e.message || e), false); return; }
      note("Envoi dans l'album (une copie de test sera ajoutée)…");
      try { const r = await Photos.envoyer(blob, m.nom || "test-bambino", m.mime, "Test Bambino"); derniere("Envoi réussi, lien obtenu : " + r.url, true); }
      catch (e) { derniere("Envoi refusé : " + (e.message || e), false); return; }
      note("Tout fonctionne : l'envoi automatique est utilisable. Vous pouvez supprimer la copie de test dans l'album.", true);
    } catch (e) { delete journal.lien; note("Arrêt : " + (e.message || e), false); }
  }

  // ---------- démarrage ----------
  document.querySelectorAll("nav button").forEach((b) => b.addEventListener("click", () => aller(b.dataset.vue)));
  rendre();
  lancerSync();
  setInterval(() => { if (!document.hidden) lancerSync(); }, 30000);
  document.addEventListener("visibilitychange", () => { if (!document.hidden) lancerSync(); });
  if ("serviceWorker" in navigator) navigator.serviceWorker.register("sw.js").catch(() => {});
})();
