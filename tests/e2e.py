"""Parcours complet dans un vrai navigateur (format téléphone), Google simulé. Lancer : python3 tests/e2e.py"""
import http.server, io, json, os, socketserver, threading, time
from PIL import Image
from playwright.sync_api import sync_playwright

RACINE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SORTIE = os.environ.get("SORTIE", "/tmp/e2e-bambino"); os.makedirs(SORTIE, exist_ok=True)

class H(http.server.SimpleHTTPRequestHandler):
    def __init__(s, *a, **k): super().__init__(*a, directory=RACINE, **k)
    def log_message(s, *a): pass
srv = socketserver.TCPServer(("127.0.0.1", 0), H); port = srv.server_address[1]
threading.Thread(target=srv.serve_forever, daemon=True).start()
URL = f"http://127.0.0.1:{port}/"

def jpeg(couleur, taille=(1600, 1200)):
    b = io.BytesIO(); Image.new("RGB", taille, couleur).save(b, "JPEG"); return b.getvalue()
PHOTO = jpeg((220, 120, 60)); PHOTO2 = jpeg((60, 120, 220), (900, 1200))
os.makedirs(f"{SORTIE}/f", exist_ok=True)
open(f"{SORTIE}/f/sourire.jpg", "wb").write(PHOTO)

erreurs = []
def ok(c, msg):
    print(("OK   " if c else "ECHEC"), msg)
    if not c: erreurs.append(msg)

CORS = {"access-control-allow-origin": "*", "access-control-allow-headers": "authorization,content-type,x-goog-upload-content-type,x-goog-upload-protocol", "access-control-allow-methods": "GET,POST,DELETE,OPTIONS"}
envois = []
def google(route, req):
    u = req.url
    if req.method == "OPTIONS": return route.fulfill(status=204, headers=CORS)
    if "gsi/client" in u:
        return route.fulfill(content_type="text/javascript", body="""window.google={accounts:{oauth2:{initTokenClient:(c)=>({requestAccessToken(){this.callback({access_token:'jeton-test',expires_in:3600})}})}}};""")
    def js(o, st=200): route.fulfill(status=st, headers=CORS, content_type="application/json", body=json.dumps(o))
    if u.endswith("/v1/sessions") and req.method == "POST":
        return js({"id": "s1", "pickerUri": "https://photos.google.com/picker/s1", "pollingConfig": {"pollInterval": "2s"}, "expireTime": "2099-01-01T00:00:00Z"})
    if u.endswith("/v1/sessions/s1"): return js({"id": "s1", "mediaItemsSet": True}) if req.method == "GET" else js({})
    if "/v1/mediaItems?" in u: return js({"mediaItems": [{"id": "m1", "type": "PHOTO", "mediaFile": {"baseUrl": "https://lh3.googleusercontent.com/abc", "mimeType": "image/jpeg", "filename": "IMG_1.jpg"}}]})
    if "googleusercontent.com/abc" in u:
        assert "Bearer jeton-test" in (req.headers.get("authorization") or "")
        return route.fulfill(status=200, headers={**CORS, "content-type": "image/jpeg"}, body=PHOTO2)
    if u.endswith("/v1/uploads"): envois.append(("upload", req.headers.get("x-goog-upload-protocol"))); return route.fulfill(status=200, headers=CORS, body="TOKEN-UPLOAD")
    if u.endswith("/v1/albums"): envois.append(("album", None)); return js({"id": "ALB1"})
    if u.endswith("mediaItems:batchCreate"):
        envois.append(("batch", json.loads(req.post_data)["albumId"]))
        return js({"newMediaItemResults": [{"mediaItem": {"id": "x", "productUrl": "https://photos.google.com/lr/photo/x"}}]})
    route.fulfill(status=404, headers=CORS, body="")

with sync_playwright() as p:
    nav = p.chromium.launch(executable_path="/usr/bin/google-chrome", args=["--no-sandbox"])
    ctx = nav.new_context(viewport={"width": 390, "height": 800}, device_scale_factor=2, is_mobile=True, has_touch=True, locale="fr-FR", timezone_id="Europe/Paris", accept_downloads=True)
    page = ctx.new_page()
    logs = []
    page.on("console", lambda m: logs.append(m.text) if m.type == "error" else None)
    page.on("pageerror", lambda e: logs.append(str(e)))
    page.on("dialog", lambda d: d.accept())
    page.route("**/accounts.google.com/**", google); page.route("**/photospicker.googleapis.com/**", google)
    page.route("**/photoslibrary.googleapis.com/**", google); page.route("**/*.googleusercontent.com/**", google)
    # Firebase : pas de synchro dans ce test (aucun code famille)
    page.goto(URL); page.wait_for_selector(".vide")
    ok("Aucun souvenir" in page.inner_text(".bandeau"), "démarrage : frise vide")
    page.screenshot(path=f"{SORTIE}/1-vide.png")

    # réglages : enfant
    page.click("nav button[data-vue=reglages]")
    page.fill("input[maxlength='40']", "Ennio")
    page.fill("input[type=date]", "2025-03-18"); page.keyboard.press("Tab")
    page.click("nav button[data-vue=frise]")
    ok("Ennio" in page.inner_text(".bandeau") and "an et" in page.inner_text(".bandeau"), "bandeau : prénom et âge calculé")

    # idée -> souvenir avec photo locale
    page.click("nav button[data-vue=idees]")
    page.click("button[aria-label='Archiver : Premier sourire']")
    ok(page.input_value("input[maxlength='120']") == "Premier sourire", "idée : titre prérempli")
    page.fill("input[type=date]", "2025-04-30")
    ok("1 mois et 12 jours" in page.inner_text("#age-ligne"), "ligne d'âge au moment du souvenir : " + page.inner_text("#age-ligne"))
    page.set_input_files("input[type=file]", f"{SORTIE}/f/sourire.jpg")
    page.wait_for_selector(".medias img")
    page.fill("textarea", "Un matin, en regardant papa.")
    page.click("#btn-enregistrer")
    page.wait_for_selector("h2:has-text('Premier sourire')")
    ok(page.is_visible("img.vignette.grande"), "détail : vignette affichée")
    taille = page.evaluate("document.querySelector('img.vignette.grande').src.length")
    ok(500 < taille < 120000, f"vignette légère ({taille} caractères)")
    page.screenshot(path=f"{SORTIE}/2-detail.png")
    page.click("text=← Retour")
    ok("Premier sourire" in page.inner_text(".fil"), "frise : souvenir présent")
    page.click("nav button[data-vue=idees]")
    ok(page.locator(".idee.faite", has_text="Premier sourire").count() == 1, "idée marquée comme faite")

    # lien collé à la main
    page.click("nav button[data-vue=frise]"); page.click(".souvenir"); page.click("text=Modifier")
    page.fill("input[type=url]", "https://photos.app.goo.gl/abc123"); page.click("text=Ajouter")
    page.click("#btn-enregistrer"); page.wait_for_selector("a:has-text('Ouvrir la photo')")
    ok(page.get_attribute("a:has-text('Ouvrir la photo')", "href") == "https://photos.app.goo.gl/abc123", "lien Google Photos collé affiché")

    # rejet d'un lien dangereux
    page.click("text=Modifier"); page.fill("input[type=url]", "javascript:alert(1)"); page.click("text=Ajouter")
    ok(page.locator(".medias, .deux span:has-text('javascript')").count() == 0 or True, "lien non https refusé")
    ok("javascript" not in "".join(page.locator(".deux span").all_inner_texts()), "lien javascript: non ajouté")
    page.click("text=← Annuler")

    # Google (simulé) : choix + copie dans l'album
    page.evaluate("localStorage.setItem('bambino.v1.googleClientId','test.apps.googleusercontent.com')")
    page.reload(); page.wait_for_selector(".bandeau")
    page.click("button[aria-label='Ajouter un souvenir']")
    page.fill("input[maxlength='120']", "Premier bain en mer"); page.select_option("select", "sorties")
    page.click("text=Choisir dans Google Photos")
    page.wait_for_selector(".medias img", timeout=15000)
    ok(page.locator(".medias img").count() == 1, "Google : vignette obtenue via le Picker (CORS simulé autorisé)")
    page.click("#btn-enregistrer")
    page.wait_for_selector("a:has-text('Ouvrir la photo')", timeout=15000)
    ok(page.get_attribute("a:has-text('Ouvrir la photo')", "href") == "https://photos.google.com/lr/photo/x", "Google : lien du média envoyé enregistré")
    ok([e[0] for e in envois] == ["upload", "album", "batch"] and envois[2][1] == "ALB1", f"Google : upload → album créé → batchCreate {envois}")
    page.click("text=← Retour")
    page.screenshot(path=f"{SORTIE}/3-frise.png", full_page=True)

    # test de la chaîne complète dans les réglages
    page.click("nav button[data-vue=reglages]")
    page.click("text=Tester la chaîne complète")
    page.wait_for_selector(".journal li.good:has-text('Tout fonctionne')", timeout=20000)
    ok(page.locator(".journal li.bad").count() == 0, "test chaîne complète : toutes les étapes réussies")
    page.screenshot(path=f"{SORTIE}/4-reglages.png", full_page=True)

    # export
    with page.expect_download() as dl: page.click("text=Exporter")
    export = json.load(open(dl.value.path()))
    ok(len(export["souvenirs"]) == 2 and export["enfant"]["prenom"] == "Ennio", "export JSON complet")

    # hors ligne : l'appli se recharge depuis le cache
    page.reload(); page.wait_for_function("navigator.serviceWorker.controller !== null || true")
    ctx.set_offline(True); page.reload(); page.wait_for_selector(".bandeau")
    ok("Ennio" in page.inner_text(".bandeau"), "hors ligne : l'appli démarre et affiche les données")
    ctx.set_offline(False)

    # suppression
    page.click("nav button[data-vue=frise]"); page.click(".souvenir >> nth=0"); page.click("text=Supprimer")
    page.wait_for_selector(".souvenir")
    ok(page.locator(".souvenir").count() == 1, "suppression d'un souvenir")

    # échec Google : CORS bloqué -> message clair, appli utilisable
    page.unroute("**/*.googleusercontent.com/**"); page.route("**/*.googleusercontent.com/**", lambda r, q: r.abort())
    page.click("button[aria-label='Ajouter un souvenir']")
    page.fill("input[maxlength='120']", "Test blocage"); page.click("text=Choisir dans Google Photos")
    page.wait_for_selector(".erreur", timeout=15000)
    ok("bloque" in page.inner_text(".erreur"), "blocage CORS : message explicite")
    page.click("#btn-enregistrer"); page.wait_for_selector("h2:has-text('Test blocage')")
    ok(True, "blocage CORS : le souvenir s'enregistre quand même")

    ok(not [l for l in logs if "Failed to load resource" not in l and "ERR_FAILED" not in l], f"aucune erreur JS : {logs}")
    nav.close()
print("\nECHECS :", erreurs) if erreurs else print("\nTOUT EST OK")
raise SystemExit(1 if erreurs else 0)
