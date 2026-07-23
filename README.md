# Comparateur

Application web de comparaison de produits assistée par IA. L'utilisateur choisit un objet, l'IA extrait les critères pertinents depuis des comparatifs en ligne, l'utilisateur les pondère, puis obtient un tableau de produits réels noté et triable.

---

## ⚠️ Règle absolue : la clé API

**La clé API Anthropic ne doit JAMAIS apparaître dans le dossier `public/`.**

Elle vit uniquement dans les variables d'environnement Vercel, lues côté serveur par `api/claude.js`. Le navigateur ne la voit jamais.

Si tu la mets dans le frontend, elle sera trouvée et utilisée par des bots en quelques heures, à tes frais.

---

## Structure

```
comparateur/
├── api/
│   └── claude.js        ← Serverless function (garde la clé, limite les abus)
├── public/
│   └── index.html       ← L'application (React via CDN, aucun build)
├── vercel.json          ← Config Vercel + en-têtes de sécurité
├── package.json
├── .env.example         ← Modèle de variables (à copier, jamais à committer)
└── .gitignore
```

---

## Déploiement — pas à pas

### 1. Créer le dépôt GitHub

```bash
cd comparateur
git init
git add .
git commit -m "Version initiale du comparateur"
git branch -M main
git remote add origin https://github.com/TON-PSEUDO/comparateur.git
git push -u origin main
```

Vérifie avant de pousser que `.gitignore` contient bien `.env` et `.env.local`.

### 2. Récupérer une clé API

Va sur https://console.anthropic.com → API Keys → Create Key. Copie-la, tu ne la reverras plus.

Ajoute du crédit sur ton compte (Billing). Sans crédit, l'app renverra une erreur.

### 3. Déployer sur Vercel

1. Va sur https://vercel.com et connecte-toi avec GitHub
2. **Add New → Project**
3. Sélectionne ton dépôt `comparateur`
4. Framework Preset : **Other** (pas de build nécessaire)
5. Avant de cliquer Deploy, ouvre **Environment Variables** et ajoute :

| Nom | Valeur |
|---|---|
| `ANTHROPIC_API_KEY` | ta clé `sk-ant-...` |
| `LIMIT_PER_IP_PER_DAY` | `40` |
| `LIMIT_GLOBAL_PER_DAY` | `2000` |

6. **Deploy**

Ton app est en ligne sur `https://comparateur-xxx.vercel.app`.

Chaque `git push` redéploie automatiquement.

### 4. Développement local (optionnel)

```bash
npm i -g vercel
cp .env.example .env.local   # puis mets ta vraie clé dedans
vercel dev
```

---

## Maîtriser les coûts

Chaque comparaison complète déclenche **3 à 6 appels** à l'API, dont plusieurs avec recherche web (les plus coûteux). En accès public, sans garde-fous, la facture peut grimper vite.

**Protections déjà en place** dans `api/claude.js` :

- **Limite par IP** — `LIMIT_PER_IP_PER_DAY` (défaut 40 appels/jour/IP)
- **Plafond global** — `LIMIT_GLOBAL_PER_DAY` (défaut 2000 appels/jour, tous utilisateurs)
- **Validation** — refus des requêtes malformées ou trop longues
- **Clé jamais exposée** — le frontend n'appelle que `/api/claude`

**À faire en plus, côté Anthropic :** dans la console, configure une **limite de dépense mensuelle** (Billing → Usage limits). C'est ton vrai filet de sécurité : même si tout le reste échoue, tu ne peux pas dépasser ce montant.

**Commence bas.** Mets `LIMIT_GLOBAL_PER_DAY` à 200 les premiers jours, observe la consommation réelle dans la console Anthropic, puis ajuste.

---

## Limites connues

**Le rate limiting est en mémoire.** Vercel peut lancer plusieurs instances de la function, chacune avec son propre compteur — la limite réelle peut donc être plus permissive qu'annoncée. Pour un contrôle strict, passe à un stockage partagé :

1. Dans Vercel : **Storage → Create → KV** (Upstash Redis, offre gratuite disponible)
2. Remplace la `Map` de `api/claude.js` par des appels `kv.incr()` avec expiration

**Images de produits.** Beaucoup de marchands bloquent l'affichage de leurs images depuis un autre domaine. L'app affiche alors une pastille avec les initiales du produit, cliquable vers une recherche d'images. Pour de vraies vignettes partout, il faudrait un proxy d'images côté serveur.

**Liens produits.** L'IA reçoit la consigne de ne jamais inventer d'URL et de laisser le champ vide en cas de doute. Chaque produit dispose en plus d'un lien "Chercher" vers Google Shopping, qui fonctionne toujours.

**Précision des résultats.** Les prix et notes proviennent d'une recherche web automatisée. Ce sont des indications, pas des données marchandes en temps réel.

---

## Évolutions naturelles

- **Comptes utilisateurs** — l'historique et les favoris sont dans le `localStorage` du navigateur, donc liés à un appareil. La couche `store` en haut de `index.html` isole les 4 méthodes de stockage : remplace leur contenu par des appels à ton API pour passer à des comptes Google + base de données, sans toucher au reste.
- **Cache des recherches** — mémoriser les scans identiques quelques heures réduirait nettement les coûts.
- **Captcha** — Cloudflare Turnstile (gratuit) avant le premier scan, contre les bots.

---

## Mentions

Les résultats sont générés automatiquement et peuvent contenir des erreurs. À vérifier avant tout achat.
