# Try the Look — Carrousel 3D

Reproduction fidèle du carrousel de la vidéo (« Try the Look. ») : anneau 3D de mannequins
détourés, physique de ressort amortie critique, pins shoppable, panneau « In this look »,
mode mobile en scroll épinglé.

## Aperçu

- Serveur live : port **8123** (`python3 -m http.server 8123 --bind 0.0.0.0 --directory public`)
- `public/index.html` est **autonome** (images en data URIs) : ouvrable directement dans un navigateur.

## Structure

| Fichier | Rôle |
|---|---|
| `data/looks.json` | Source unique : looks, articles, prix, pins (`[x, y]` en fractions de la photo), crops |
| `data/metrics.json` | Mesures issues du canal alpha : pieds, empreinte au sol (généré par le détourage) |
| `build.mjs` | Générateur : un JSON → `public/index.html` + `public/catalog.json`. Totaux calculés une seule fois |
| `src/runway.js` | Élément custom `<runway-section>` : ressort `C = 2·√K` (amorti critique, aucun rebond), anneau 3D, autoplay, flèches, drag, pins, panier, scroll épinglé mobile |
| `src/styles.css` | Habillage crème, panneaux, pins, tooltips, sheet mobile |
| `tools/cutout.mjs` | Fond vert → WebP transparents (flood-fill + despill + autocrop) + vignettes produits réelles |
| `tools/verify.mjs` | Preuves en vrai navigateur (Puppeteer) : autoplay, clavier, drag, pins, panier, mobile, console propre |
| `assets/raw/` | Les 6 mannequins générés un par un (fond vert) |
| `public/assets/` | WebP détourés + vignettes |

## Commandes

```bash
node build.mjs                 # régénère index.html + catalog.json depuis data/looks.json
cd tools && node cutout.mjs    # re-détoure les 6 mannequins + vignettes + metrics
cd tools && node verify.mjs    # tests navigateur + captures dans ref/shots/
```

## Interactions

- **Desktop** : drag de l'anneau, clic sur un mannequin latéral, flèches ← →, autoplay 4,2 s
  (pause au survol/interaction), pins cliquables → tooltip « Add + », « Add all to cart ».
- **Mobile (≤ 820 px)** : section épinglée, le scroll fait tourner l'anneau, sheet produits en bas.
- `prefers-reduced-motion` : pas d'autoplay, ressort rapide, pas de pulsation.
