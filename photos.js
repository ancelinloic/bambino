/* Bambino : lien avec Google Photos (Picker API + Library API, envoi seulement).
 * - Connexion : Google Identity Services (jeton d'accès d'une heure, redemandé au besoin, jamais stocké).
 * - Choix : Picker API (l'utilisateur choisit dans sa bibliothèque, l'appli ne voit que cette sélection).
 * - Envoi : Library API, scope « appendonly » : la copie est rangée dans un album créé par l'appli.
 * Tout appel réseau est volontairement isolé ici : si Google change ou bloque quelque chose, le reste de l'appli
 * (vignettes locales, frise, synchro Firebase, liens collés à la main) continue de fonctionner. */
(function (root) {
  const SCOPES = "https://www.googleapis.com/auth/photospicker.mediaitems.readonly https://www.googleapis.com/auth/photoslibrary.appendonly";
  const PICKER = "https://photospicker.googleapis.com/v1";
  const LIBRARY = "https://photoslibrary.googleapis.com/v1";
  const TITRE_ALBUM = "Bambino – premières fois";
  const CLE_ALBUM = "bambino.album.v1"; // un album par compte Google, donc par téléphone

  let jeton = null; // { valeur, exp }
  let clientId = "";
  let clientGis = null;
  let scriptCharge = null;

  const attendre = (ms) => new Promise((r) => setTimeout(r, ms));

  function configurer(id) { if (id !== clientId) { clientId = (id || "").trim(); clientGis = null; jeton = null; } }
  const pret = () => !!clientId;

  function chargerScript() {
    if (root.google && root.google.accounts && root.google.accounts.oauth2) return Promise.resolve();
    if (!scriptCharge) {
      scriptCharge = new Promise((ok, ko) => {
        const s = document.createElement("script");
        s.src = "https://accounts.google.com/gsi/client";
        s.async = true;
        s.onload = () => ok();
        s.onerror = () => { scriptCharge = null; ko(new Error("Connexion à Google impossible (pas de réseau ?).")); };
        document.head.append(s);
      });
    }
    return scriptCharge;
  }

  /** À appeler depuis un appui (la fenêtre de connexion Google exige un geste de l'utilisateur). */
  async function connecter() {
    if (!pret()) throw new Error("L'identifiant client Google n'est pas renseigné (Réglages).");
    if (jeton && jeton.exp > Date.now() + 60000) return jeton.valeur;
    await chargerScript();
    return new Promise((ok, ko) => {
      if (!clientGis) {
        clientGis = root.google.accounts.oauth2.initTokenClient({
          client_id: clientId, scope: SCOPES,
          callback: () => {}, error_callback: () => {},
        });
      }
      clientGis.callback = (r) => {
        if (r.error || !r.access_token) return ko(new Error(r.error_description || "Connexion Google refusée."));
        jeton = { valeur: r.access_token, exp: Date.now() + (Number(r.expires_in) || 3600) * 1000 };
        ok(jeton.valeur);
      };
      clientGis.error_callback = (e) => ko(new Error(e && e.type === "popup_closed" ? "Connexion annulée." : "Connexion Google impossible."));
      clientGis.requestAccessToken({ prompt: "" });
    });
  }

  async function api(url, opts, tk) {
    const r = await fetch(url, { ...opts, headers: { ...(opts && opts.headers), Authorization: "Bearer " + (tk || (jeton && jeton.valeur)) } });
    if (!r.ok) {
      let detail = "";
      try { detail = (await r.json()).error.message || ""; } catch (_) {}
      const e = new Error(`Google a répondu ${r.status}${detail ? " : " + detail : ""}`);
      e.statut = r.status;
      throw e;
    }
    return r;
  }

  // ---------- Picker ----------
  /** Crée une session de sélection : renvoie { id, lien, intervalle, expire }. Le lien s'ouvre dans Google Photos. */
  async function creerSession() {
    const r = await (await api(`${PICKER}/sessions`, { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" })).json();
    const sec = parseFloat(r.pollingConfig && r.pollingConfig.pollInterval) || 5;
    return { id: r.id, lien: r.pickerUri + "/autoclose", intervalle: Math.max(2, sec) * 1000, expire: Date.parse(r.expireTime) || Date.now() + 600000 };
  }
  /** Attend la fin de la sélection (ou l'abandon via annuler()). Renvoie la liste des médias choisis. */
  async function attendreSelection(session, annule) {
    while (Date.now() < session.expire) {
      if (annule && annule()) throw new Error("Sélection annulée.");
      const s = await (await api(`${PICKER}/sessions/${session.id}`)).json();
      if (s.mediaItemsSet) return listerChoix(session);
      await attendre(session.intervalle);
    }
    throw new Error("La sélection a expiré : recommence.");
  }
  async function listerChoix(session) {
    const res = [];
    let page = "";
    do {
      const r = await (await api(`${PICKER}/mediaItems?sessionId=${encodeURIComponent(session.id)}&pageSize=50${page ? "&pageToken=" + encodeURIComponent(page) : ""}`)).json();
      for (const m of r.mediaItems || []) {
        const f = m.mediaFile || {};
        res.push({ id: m.id, type: m.type === "VIDEO" ? "video" : "photo", mime: f.mimeType || "", nom: f.filename || "", baseUrl: f.baseUrl });
      }
      page = r.nextPageToken || "";
    } while (page && res.length < 50);
    return res;
  }
  async function fermerSession(session) {
    try { await api(`${PICKER}/sessions/${session.id}`, { method: "DELETE" }); } catch (_) {}
  }

  // ---------- téléchargement (soumis au CORS : peut échouer depuis un navigateur) ----------
  /** Miniature d'un média choisi, en blob. Sert aussi de test : si cet appel échoue, l'envoi échouera aussi. */
  async function miniature(m, taille) {
    const r = await api(`${m.baseUrl}=w${taille}-h${taille}`);
    return r.blob();
  }
  async function original(m) {
    const r = await api(`${m.baseUrl}=${m.type === "video" ? "dv" : "d"}`);
    return r.blob();
  }

  // ---------- envoi (Library API, appendonly) ----------
  async function albumId() {
    let id = "";
    try { id = localStorage.getItem(CLE_ALBUM) || ""; } catch (_) {}
    if (id) return id;
    const r = await (await api(`${LIBRARY}/albums`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ album: { title: TITRE_ALBUM } }) })).json();
    try { localStorage.setItem(CLE_ALBUM, r.id); } catch (_) {}
    return r.id;
  }
  /** Envoie un média dans l'album. Renvoie { url } (lien Google Photos du média, utilisable par qui a accès à l'album). */
  async function envoyer(blob, nom, mime, description) {
    const type = mime || blob.type || "application/octet-stream";
    const jetonEnvoi = await (await api(`${LIBRARY}/uploads`, { method: "POST", headers: { "Content-Type": "application/octet-stream", "X-Goog-Upload-Content-Type": type, "X-Goog-Upload-Protocol": "raw" }, body: blob })).text();
    const creer = async (id) => (await api(`${LIBRARY}/mediaItems:batchCreate`, { method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ albumId: id, newMediaItems: [{ description: (description || "").slice(0, 900), simpleMediaItem: { uploadToken: jetonEnvoi, fileName: nom || "bambino" } }] }) })).json();
    let r;
    try { r = await creer(await albumId()); }
    catch (e) {
      if (e.statut !== 400 && e.statut !== 404) throw e;
      try { localStorage.removeItem(CLE_ALBUM); } catch (_) {} // album supprimé entre-temps : on en recrée un
      r = await creer(await albumId());
    }
    const res = r.newMediaItemResults && r.newMediaItemResults[0];
    if (!res || !res.mediaItem) throw new Error((res && res.status && res.status.message) || "Google n'a pas enregistré le média.");
    return { url: res.mediaItem.productUrl };
  }

  const API = { configurer, pret, connecter, creerSession, attendreSelection, fermerSession, miniature, original, envoyer, TITRE_ALBUM };
  root.Photos = API;
})(typeof self !== "undefined" ? self : this);
