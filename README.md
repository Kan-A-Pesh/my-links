# my-links

Alternative self-hosted à Linktree / GetAllMyLinks : landing pages « link in bio » et liens directs sur vos
propres domaines, sans abonnement ni limite, avec une **protection anti-bot par lien**.

- **Landing pages** : profil, badge vérifié, fond couleur / dégradé / image / vidéo (flou réglable), couleurs,
  15 réseaux sociaux, boutons avec vignette, UTM et paramètres libres, écran 18+.
- **Liens directs** : redirection vers une URL.
- Par lien : domaine + slug, note interne, activation, groupes et glisser-déposer, **geo filter** (pays
  autorisés ou bloqués + URL de secours), mot de passe, métadonnées de partage.
- **Statistiques** : visites, clics et tentatives bloquées par jour, pays, referers, appareils, toggle « masquer
  les bots », vues par lien et par groupe.
- **Équipe** : rôles admin / éditeur, limitation des tentatives de connexion, 2FA TOTP avec codes de secours.
- **API REST** et **serveur MCP** (pour Claude) avec clés API révocables.
- Admin en français, thème clair / sombre / système.
- **Marque blanche** : aucun nom de produit sur les pages publiques ; le nom affiché dans l'admin et le MCP se
  règle dans **Réglages** (« Mes liens » par défaut). Il sert aussi aux nouvelles inscriptions 2FA : les entrées
  déjà ajoutées dans une application d'authentification gardent leur ancien nom.

## Protection anti-bot (liens « Protégé » / « Public »)

Chaque lien direct, chaque bouton et chaque icône sociale est **Protégé** (par défaut) ou **Public**.

|                | Public                           | Protégé                                               |
| -------------- | -------------------------------- | ----------------------------------------------------- |
| Lien direct    | redirection immédiate            | page « Redirection… », vérification, puis redirection |
| Bouton / icône | lien de redirection dans la page | **absent du HTML**, révélé après vérification         |

La vérification est **Cloudflare Turnstile** en mode invisible (`interaction-only`). Un humain ne voit rien, et
une case à cocher n'apparaît que si Cloudflare a un doute. Après la vérification côté serveur (`siteverify`, en
contrôlant aussi le hostname), le navigateur reçoit une URL opaque `/_c/<jeton signé>` valable 10 minutes. Il ne
reçoit jamais la destination réelle : c'est le serveur qui redirige et qui compte le clic.

La règle est la même pour tous les clients : robots d'Instagram ou de TikTok, Googlebot, scrapers, navigateurs
sans JavaScript. Un client qui échoue reçoit une page neutre « Vérification requise ». Il n'y a ni page leurre,
ni exception par User-Agent. Les métadonnées de partage (titre, description, image) sont celles que vous saisissez
et elles sont identiques pour tous. Les échecs de vérification, les jetons expirés et les robots connus qui
visitent un lien protégé alimentent le compteur **« tentatives bloquées »**.

Sans clés Turnstile en production, les éléments protégés restent **verrouillés** (échec fermé) et l'admin affiche
une alerte.

> Turnstile freine fortement les scrapers et les navigateurs automatisés, mais ce n'est pas une garantie absolue.

## Architecture

```
Internet ──► Caddy :80/:443 ──► app (Node 22 + Hono) :3000 ──► SQLite + uploads (/data)
                 │                  ├─ ADMIN_HOST : admin React, /api/v1, /mcp
                 │                  └─ autres domaines : pages publiques SSR
                 └──► pages du bot Discord (port interne)

GitHub Actions ──► image Docker sur GHCR ──► serveur (docker compose pull)
```

| Dossier           | Contenu                                                                                      |
| ----------------- | -------------------------------------------------------------------------------------------- |
| `apps/server`     | Hono, Drizzle + SQLite (migrations dans `drizzle/`), pages publiques, API, MCP, tests Vitest |
| `apps/admin`      | React 19 + Vite, Tailwind 4, TanStack Query, Recharts, dnd-kit                               |
| `packages/shared` | Schémas zod et types partagés                                                                |
| `deploy/`         | Caddyfile et sites additionnels                                                              |

## Mise en production

### 1. Préparer le serveur (une seule fois)

```bash
# Swap de 2 Go (1 Go de RAM)
sudo fallocate -l 2G /swapfile && sudo chmod 600 /swapfile && sudo mkswap /swapfile && sudo swapon /swapfile
echo '/swapfile none swap sw 0 0' | sudo tee -a /etc/fstab

# Docker
curl -fsSL https://get.docker.com | sudo sh
```

Le **bot Discord** doit libérer le port 80 : faites-le écouter sur un port interne (par exemple `0.0.0.0:8080`),
puis copiez `deploy/sites/discord-bot.caddy.example` vers `deploy/sites/discord-bot.caddy` et réglez-y son
nom de domaine. Caddy servira ses pages en HTTPS.

### 2. DNS

- `admin.mondomaine.com` → enregistrement A vers l'IP du serveur.
- Chaque domaine de liens → enregistrement A vers l'IP du serveur, puis ajout dans l'admin (section Domaines).
  Le certificat HTTPS est créé à la première visite, uniquement pour les domaines déclarés.

### 3. Cloudflare Turnstile

Dans le dashboard Cloudflare : **Turnstile → Add widget**, mode **Invisible** (ou Managed). Ajoutez **chaque
domaine de liens** aux hostnames du widget (10 au maximum sur l'offre gratuite), puis notez la site key et la
secret key. Le compte Cloudflare n'a pas besoin de gérer vos DNS.

### 4. Lancer

```bash
mkdir my-links && cd my-links
# Récupérez docker-compose.yml et le dossier deploy/ de ce dépôt
cp .env.example .env   # puis complétez-le
docker compose pull && docker compose up -d
```

Le premier administrateur est créé au premier démarrage à partir de `ADMIN_EMAIL` et `ADMIN_PASSWORD`.
Changez ensuite le mot de passe et activez la 2FA dans **Profil**.

Si l'image GHCR est privée, connectez-vous d'abord avec `docker login ghcr.io`.

### Mettre à jour

```bash
docker compose pull && docker compose up -d
```

Les migrations de base de données s'appliquent au démarrage.

### Sauvegarde

Les données sont dans le volume `app_data` : la base `my-links.db` et le dossier `uploads/`.

```bash
docker compose exec app node -e "require('better-sqlite3')('/data/my-links.db').backup('/data/backup.db')"
docker compose cp app:/data/backup.db ./backup-$(date +%F).db
```

## Variables d'environnement

| Variable                                      | Rôle                                                                                                     |
| --------------------------------------------- | -------------------------------------------------------------------------------------------------------- |
| `ADMIN_HOST`                                  | Hostname de l'admin, de l'API et du MCP                                                                  |
| `ADMIN_ORIGIN`                                | Optionnel : origine(s) exacte(s) de l'admin, séparées par des virgules (par défaut `https://ADMIN_HOST`) |
| `APP_SECRET`                                  | 32 caractères aléatoires ou plus : signe les jetons de clic et les cookies (`openssl rand -hex 32`)      |
| `ADMIN_EMAIL`, `ADMIN_PASSWORD`, `ADMIN_NAME` | Premier administrateur, créé uniquement si la base est vide                                              |
| `TURNSTILE_SITE_KEY`, `TURNSTILE_SECRET_KEY`  | Clés Cloudflare Turnstile                                                                                |
| `ACME_EMAIL`                                  | E-mail Let's Encrypt (Caddy)                                                                             |
| `DATA_DIR`                                    | `/data` dans l'image                                                                                     |
| `GEOIP_DB`                                    | Base DB-IP embarquée dans l'image et rafraîchie à chaque build                                           |

## API et MCP

Créez une clé dans **API & MCP**, puis :

```bash
curl -H "Authorization: Bearer mlk_…" https://admin.mondomaine.com/api/v1/links
claude mcp add --transport http my-links https://admin.mondomaine.com/mcp --header "Authorization: Bearer mlk_…"
```

Une clé API a les droits d'un administrateur sur les liens, groupes, domaines, uploads et statistiques. La gestion
de l'équipe et des clés reste réservée aux administrateurs connectés.

## Développement

```bash
pnpm install
# Terminal 1 : API sur :3000 (clés Turnstile de test automatiques hors production)
cd apps/server && ADMIN_HOST=localhost ADMIN_EMAIL=dev@local.test ADMIN_PASSWORD=dev-password-123 pnpm dev
# Terminal 2 : admin sur http://localhost:5173
cd apps/admin && pnpm dev
```

Les pages publiques se testent sur un domaine déclaré qui pointe vers 127.0.0.1, par exemple
`http://links.localhost:3000/mon-slug` après avoir ajouté `links.localhost` dans Domaines.

```bash
pnpm lint && pnpm typecheck && pnpm test && pnpm build
```

Après une modification de `apps/server/src/db/schema.ts`, générez la migration avec
`pnpm --filter @my-links/server db:generate`.

## Licences des données

Géolocalisation IP : [DB-IP](https://db-ip.com) IP to Country Lite, sous licence CC BY 4.0. Icônes de marques :
[Simple Icons](https://simpleicons.org) (CC0).
