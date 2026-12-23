# Gestion du patrimoine

Application web de gestion d'un parc de biens (équipements, mobilier, véhicules, immobilier) : inventaire,
suivi de l'état, validation de l'enregistrement, affectation aux services et agents, sortie du patrimoine, pièces jointes et bons en PDF,
localisation sur une carte, et historique de chaque modification.

- **API** : NestJS + TypeORM + PostgreSQL
- **Interface** : Angular
- **Exécution** : Docker (base, API et interface) sur un réseau local, ou en ligne sur Vercel avec une base Neon

## Sommaire

1. [Fonctionnalités](#1-fonctionnalités)
2. [Architecture](#2-architecture)
3. [Démarrage avec Docker](#3-démarrage-avec-docker)
4. [Développement local](#4-développement-local)
5. [Configuration](#5-configuration)
   (dont [mise en ligne sur Vercel](#mise-en-ligne-sur-vercel))
6. [Base de données](#6-base-de-données)
7. [Rôles et droits](#7-rôles-et-droits)
8. [Règles de gestion](#8-règles-de-gestion)
9. [Routes de l'API](#9-routes-de-lapi)
10. [Choix techniques](#10-choix-techniques)
11. [Dépannage](#11-dépannage)
12. [Vocabulaire](#12-vocabulaire)
13. [Limites actuelles et suite prévue](#13-limites-actuelles-et-suite-prévue)

---

## 1. Fonctionnalités

**Biens**

- Liste paginée à gauche, détail à droite : un clic sur un bien affiche sa fiche, sans changer de page.
- Recherche par désignation ou code, filtres par catégorie et par état.
- Un bien = une ligne commune + des détails selon sa famille :
  - _équipement_ : marque, modèle, numéro de série ;
  - _immobilier_ : nature (bâtiment ou terrain), superficie, adresse, référence cadastrale.
- Liste triable (plus récents, plus anciens, valeur croissante ou décroissante, désignation) avec la **valeur totale** des biens affichés, et **export CSV** avec les mêmes filtres (rôles de contrôle et de gestion).
- Les états proposés dépendent de la famille : un bien immobilier est « En service » ou « Inoccupé » (pas de « En stock » ni « En maintenance »).
- La **localisation interne** (site, bâtiment, local) concerne les équipements et le mobilier ; elle est facultative pour un bien immobilier, dont l'emplacement se règle sur la carte.
- Gestion par lot (quantité) pour les équipements et le mobilier.
- Code d'inventaire généré automatiquement par la base : `PAT-AAAA-NNNNN` (ex. `PAT-2026-00012`).

**Fiche d'un bien**

- Onglet **Informations** : les champs sont groupés par sections (Identification, Acquisition, Équipement ou Immobilier, Observations).
- Onglet **Affectations** : situation du bien et actions d'affectation (voir ci-dessous).
- Onglet **Sortie** : demande de sortie du bien (voir ci-dessous).
- Onglet **Documents** : pièces jointes et bons générés (voir ci-dessous).
- Onglet **Carte** : emplacement du bien (voir ci-dessous).
- Onglet **Historique** : frise chronologique de toutes les actions (création, modification, validation, affectation, transfert, restitution), avec les valeurs avant → après. Réservé aux rôles de contrôle et de gestion.
- Bouton **Modifier** : les mêmes champs deviennent modifiables, avec **Enregistrer** et **Annuler**.
- Bouton **Nouveau** : formulaire vide. Annuler réaffiche la première ligne de la liste.
- Bouton **Valider l'enregistrement** pour les rôles autorisés : tant qu'il n'est pas validé, le bien ne peut être ni affecté ni proposé à la sortie.

**Affectations** (onglet « Affectations » d'un bien)

- **Affecter** un bien à un service, et éventuellement à un agent de ce service ; le **transférer** vers un autre service ou agent ; le **restituer**. Chaque action s'ouvre dans une **fenêtre** (formulaire à champs).
- Un **bien immobilier** est affecté à un service uniquement : le champ « Agent » n'est pas proposé (et l'API le refuse).
- Un motif peut être saisi à chaque opération. Chaque mouvement est inscrit dans l'historique du bien.
- Chaque affectation génère un **bon d'affectation** et chaque transfert un **bon de transfert**, en PDF, rattachés au bien (onglet Documents).
- Bien hors lot : un seul affectataire à la fois ; pour le changer, on utilise le transfert.
- Bien géré par lot : on affecte, transfère ou restitue une **quantité** (partielle ou totale). L'onglet affiche le total, les unités affectées et les unités disponibles.
  En cas d'opération partielle, le reliquat reste affecté au service d'origine.
- Réservé à l'Administrateur et au Gestionnaire (les autres rôles voient l'onglet en lecture seule). Le bien doit avoir son enregistrement validé et ne pas être dans un état final.

**Sorties** (onglet « Sortie » d'un bien, et page « Sorties » du menu)

- Une **demande de sortie** (fenêtre de saisie) n'est possible que pour un bien dont l'**enregistrement est validé**. Elle précise le motif (réforme, cession, perte / vol, destruction), la valeur résiduelle et un commentaire.
- Bien géré par lot : on peut faire sortir **une partie du lot** ou le lot entier. Hors lot, le bien sort en entier.
- Un bien (ou une unité) encore **affecté** ne peut pas sortir : il faut d'abord le restituer. Les unités d'une demande en attente sont **réservées** : elles ne peuvent plus être affectées.
- Une demande passe par les statuts **en attente**, puis **validée**, **refusée** (motif obligatoire) ou **annulée**.
- À la validation : si toutes les unités restantes sortent, le bien passe dans l'état final du motif (Cédé, Réformé ou Perdu ; la destruction donne Réformé) ; pour une sortie partielle, la quantité du lot diminue.
- Demander : Administrateur, Gestionnaire et Chef de service. Annuler (avec confirmation) : Administrateur et Gestionnaire. Valider ou refuser : Responsable et Administrateur, personne d'autre, chacun dans une fenêtre de confirmation (le refus exige un motif).
  La page « Sorties » liste les demandes (par défaut celles en attente) avec recherche et filtre par statut ; elle est cachée aux Consultants.

**Documents** (onglet « Documents » d'un bien)

- Ajout d'un ou plusieurs fichiers **PDF** (10 Mo maximum chacun) : facture, reçu, photo en PDF, etc.
- Visualisation dans une fenêtre (icône en forme d'œil) ; suppression avec confirmation.
- Les bons d'affectation et de transfert sont créés automatiquement (type `bon_affectation` ou `bon_transfert`), dans la même transaction que l'opération : pas d'affectation sans bon.
- Ajouter et supprimer : Administrateur et Gestionnaire. Consulter : rôles de contrôle et de gestion (Administrateur, Gestionnaire, Responsable, Auditeur / Comptable).
- Les fichiers sont stockés dans la base (colonne `bytea`) : une seule sauvegarde suffit.

**Carte** (onglet « Carte » d'un bien, et page « Carte » du menu)

- Carte Leaflet avec les fonds OpenStreetMap, sans clé d'API.
- Placer un bien : recherche d'un lieu par son nom (Nominatim, lancée par un clic sur le bouton), clic sur la carte, saisie des coordonnées ou bouton **Ma position** (géolocalisation du navigateur, HTTPS requis hors `localhost`).
  Annuler une recherche remet la carte et le marqueur dans leur état d'origine.
- Sur un ordinateur sans GPS, la position vient de l'adresse IP et peut être très approximative : préférer un clic sur la carte.
- La page **Carte** affiche tous les biens localisés ; un clic sur un marqueur ouvre la fiche.
- Placer, déplacer ou retirer : Administrateur et Gestionnaire. Consulter : tous.

**Navigation**

- Barre du haut : bouton du menu, emblème et nom de l'application. Menu latéral : Accueil, Historique, Sorties, Carte, Paramètres, Déconnexion (en rouge, en bas du panneau) ; les entrées non autorisées pour le rôle n'apparaissent pas.
- **Historique global** (`/history`) : tous les événements de tous les biens dans un seul tableau, avec recherche
  (bien, code, utilisateur, détails), filtre par type d'action, tri par colonne et pagination.
  Les événements des **comptes utilisateurs** (création, changement de rôle, désactivation…) n'y sont visibles que par l'administrateur.

**Paramètres (administrateur uniquement)**

- **Utilisateurs** : liste, création (nom, e-mail, mot de passe, rôle), changement de rôle, correction du nom et de l'**adresse e-mail** (seul l'administrateur peut le faire),
  **désactivation / réactivation** d'un compte et réinitialisation du mot de passe, depuis un menu « … » par ligne. La date de dernière connexion est affichée.
  Un administrateur ne peut pas modifier son propre rôle ni désactiver son propre compte. Un compte désactivé ne peut plus se connecter (« Ce compte est désactivé. Contactez un administrateur. »).
  Chaque changement est inscrit dans un journal des comptes, en ajout seul.
- **Référentiels** : ajout, renommage et suppression des catégories, des états et des localisations, dans une fenêtre, avec des listes triées par ordre alphabétique.
  Un élément utilisé par des biens ne peut pas être supprimé (le message indique le nombre de biens concernés) ; les états du système (En stock, En service, En maintenance, Inoccupé, Cédé, Réformé, Perdu) ne se modifient pas.
  Les **localisations** forment un plan à trois niveaux, **site › bâtiment › local** : on ajoute un local depuis son bâtiment (« + Local »), un bâtiment depuis son site, et le type se déduit de l'endroit où l'on clique.
  La modification d'un élément permet de le renommer ou de le **déplacer** dans un autre bâtiment ou site ; un local se supprime depuis sa fenêtre de modification.
- **Organisation** : directions, services et agents, avec ajout, modification et suppression **dans des fenêtres** (y compris le déplacement d'un agent vers un autre service).
  Deux colonnes : à gauche une carte par direction avec ses services et la recherche, à droite le service choisi et ses agents.
  La suppression est refusée, avec un message, si l'élément est encore utilisé.

**Connexion**

- On se connecte avec son **nom ou son adresse e-mail** et son mot de passe.

**Mot de passe oublié** (page de connexion)

- Le lien « Mot de passe oublié ? » ouvre `/forgot-password` : on saisit son e-mail et l'API répond toujours de la même façon, que le compte existe ou non.
- Si le compte existe, un e-mail contient un lien `/reset-password?token=…` valable **30 minutes** et utilisable **une seule fois** ; au plus un e-mail par minute et par compte.
- La page du lien demande le nouveau mot de passe et sa confirmation, chacun avec un bouton œil pour l'afficher ou le masquer.
- Le jeton n'est jamais stocké en clair : seule son empreinte SHA-256 est en base. L'e-mail part par SMTP (voir [Configuration](#5-configuration)).

**Confort d'utilisation**

- Notifications (toasts) après chaque action : connexion, déconnexion, ajout, modification, validation.
- Les formulaires d'action (affectation, transfert, restitution, demande de sortie, décisions sur les sorties, paramètres) s'ouvrent dans des **fenêtres modales** ; les erreurs de l'API s'affichent dans la fenêtre.
- Listes de biens, fiches et historiques déjà consultés s'affichent aussitôt depuis une **mémoire locale**, puis se rafraîchissent ; elle est vidée à la déconnexion et au changement de compte.
- Confirmation avant la déconnexion.
- Mot de passe affichable (bouton œil) à la connexion, à la création d'un utilisateur et à la réinitialisation.
- L'écran tient dans la fenêtre : le nombre de biens par page s'adapte à la hauteur disponible.
- Affichage empilé (liste au-dessus du détail) sur les écrans de moins de 1000 px.

---

## 2. Architecture

```
Navigateur ──► nginx (interface Angular + proxy /api) ──► API NestJS ──► PostgreSQL
              port 8081                                    interne          127.0.0.1:5433
```

En ligne, l'interface et l'API sont deux services Vercel déclarés dans `vercel.json` (`/api` est redirigé vers l'API) et la base est hébergée par Neon.

Avec Docker, un seul port est exposé au réseau : **8081**. L'interface appelle `/api` (même adresse que la page),
nginx relaie vers l'API : il n'y a donc pas de CORS à gérer et l'application fonctionne depuis n'importe quel appareil.

```
gestion-patrimoine/
├── api/                          API NestJS
│   ├── src/
│   │   ├── main.ts · app.module.ts
│   │   ├── organization/         directions, services, agents (entities/, dto/)
│   │   ├── assignments/          affectations, transferts, restitutions (entities/, dto/)
│   │   ├── exits/                demandes de sortie et leur validation (entities/, dto/)
│   │   ├── documents/            pièces jointes, génération des bons PDF (pdf-fonts.ts : police Liberation Sans intégrée, voucher.ts)
│   │   ├── geo/                  position des biens et carte générale
│   │   ├── references/           gestion des catégories, états et localisations (admin ; hiérarchie site › bâtiment › local)
│   │   ├── auth/                 connexion, JWT, mot de passe oublié
│   │   │   ├── decorators/       @Public, @Roles, @CurrentUser
│   │   │   ├── guards/           garde JWT (globale) et garde des rôles
│   │   │   ├── password-reset.service.ts · mail.service.ts   réinitialisation et envoi d'e-mails
│   │   │   └── dto/ · types/     corps du login, contenu du jeton
│   │   ├── users/                utilisateurs et rôles (entities/, enums/)
│   │   ├── lookups/              catégories, états, localisations (entities/, enums/)
│   │   ├── assets/               biens
│   │   │   ├── assets.controller · assets.service · assets.module
│   │   │   ├── asset.rules.ts    règles de gestion (fonctions pures)
│   │   │   └── dto/ · entities/ · enums/
│   │   ├── common/               code transversal (transformer des NUMERIC, tri)
│   │   └── database/             migrations, script SQL v2, seed
│   └── dockerfile
├── web/                          Interface Angular
│   ├── src/
│   │   ├── styles.css            ne contient que des @import
│   │   ├── styles/               base, layout, components/, features/
│   │   └── app/
│   │       ├── core/             ce que toute l'application utilise
│   │       │   ├── auth/         service, intercepteur, garde de route, rôles
│   │       │   ├── http/         URL de l'API, messages d'erreur
│   │       │   └── toast/        notifications
│   │       ├── shared/           éléments génériques sans logique métier (pagination)
│   │       └── features/
│   │           ├── history/      historique global (recherche, filtre, tri)
│   │           ├── exits/        page Sorties (liste, validation, refus)
│   │           ├── settings/     paramètres : onglets utilisateurs, organisation et référentiels
│   │           ├── map/          carte générale (map-page/) et position d'un bien (asset-position/)
│   │           ├── password/     mot de passe oublié et nouveau mot de passe
│   │           ├── documents/    onglet Documents d'un bien
│   │           ├── login/
│   │           └── assets/       service, models/, utils/, constantes,
│   │                             asset-list/ et asset-panel/ (liste + panneau de détail),
│   │                             asset-assignments/ et asset-exits/ (onglets Affectations et Sortie)
│   ├── nginx.conf · proxy.conf.json
│   └── dockerfile
├── docs/carnet_de_bord.md        décisions techniques et leurs raisons
├── docker-compose.yml
└── README.md
```

### Organisation du code

**API : un dossier par fonctionnalité.** Chaque dossier (`auth`, `users`, `lookups`, `assets`, etc.) regroupe son module,
son contrôleur, son service et, selon le besoin, `dto/` (ce que le client a le droit d'envoyer), `entities/` (les tables) et `enums/`.

| Où ?              | Quoi                                                                                              |
| ----------------- | ------------------------------------------------------------------------------------------------- |
| `*.controller.ts` | Déclare les routes et appelle le service. Aucune règle métier.                                    |
| `*.service.ts`    | Logique métier et accès à la base (transactions comprises).                                       |
| `*.rules.ts`      | Règles de gestion pures (pas d'accès à la base) : faciles à lire et à tester.                     |
| `auth/`           | Tout ce qui concerne l'identité : jeton, gardes, décorateurs `@Public`, `@Roles`, `@CurrentUser`. |
| `common/`         | Seulement ce qui n'appartient à aucune fonctionnalité.                                            |
| `database/`       | Migration, script SQL, seed : utilisés aussi par Docker, ne pas déplacer.                         |

Ajouter une fonctionnalité (par exemple les sorties) : créer un dossier `src/<nom>/` sur le modèle de `exits/`,
puis l'ajouter aux `imports` de `app.module.ts`.

**Web : `core`, `shared`, `features`.**

| Dossier          | Contenu                                                                    | Peut importer            |
| ---------------- | -------------------------------------------------------------------------- | ------------------------ |
| `core/`          | Services utilisés partout (connexion, appels HTTP, notifications)          | rien du reste de l'appli |
| `shared/`        | Types ou composants génériques réutilisables                               | rien du reste de l'appli |
| `features/<nom>` | Tout ce qui ne sert qu'à une fonctionnalité : service, modèles, composants | `core/` et `shared/`     |

Un composant a son propre dossier, avec son `.ts` et son `.html` côte à côte (`asset-list/`, `asset-panel/`).
Les styles globaux sont découpés dans `src/styles/` (`components/` pour les éléments réutilisables, `features/` pour un écran) et
assemblés par `styles.css`.

---

## 3. Démarrage avec Docker

C'est la méthode recommandée pour **utiliser** l'application.

**Prérequis** : Docker (avec le plugin Compose) et Git.

```bash
git clone https://github.com/Miorena/gestion-patrimoine.git
cd gestion-patrimoine

# 1. Clé de signature des sessions : fichier .env à la racine (jamais commité)
echo "JWT_SECRET=$(openssl rand -hex 32)" > .env

# 2. Volume qui conserve les données (une seule fois par machine)
docker volume create patrimoine-pg18

# 3. Construire et démarrer
docker compose up -d --build
docker compose ps          # les 3 services doivent être « Up », la base « healthy »

# 4. Créer le premier utilisateur (seulement si la base est vide)
docker compose exec -e SEED_EMAIL=admin@exemple.com -e SEED_PASSWORD=MotDePasse123 api node dist/database/seed.js
```

Les tables sont créées automatiquement au démarrage de l'API (la migration est ignorée si elle est déjà appliquée).
Ouvrir ensuite **http://localhost:8081**.

### Utiliser l'application depuis un autre appareil

1. Relever l'adresse de la machine : `hostname -I` (Linux) ou `ipconfig` (Windows).
2. Sur l'autre appareil, connecté au même réseau, ouvrir `http://ADRESSE:8081`.
3. Si la page ne s'ouvre pas, autoriser le port dans le pare-feu (`sudo ufw allow 8081/tcp` sous Linux).

La base de données n'écoute que sur la machine locale (`127.0.0.1:5433`) : elle n'est pas accessible depuis le réseau.
Il n'y a pas de HTTPS : cette configuration est prévue pour un réseau local de confiance.

### Commandes courantes

| Commande                       | Effet                                                        |
| ------------------------------ | ------------------------------------------------------------ |
| `docker compose up -d`         | Démarre l'application                                        |
| `docker compose stop`          | L'arrête (les conteneurs sont conservés)                     |
| `docker compose down`          | Supprime les conteneurs (les données restent dans le volume) |
| `docker compose up -d --build` | Reconstruit les images après une modification du code        |
| `docker compose logs -f api`   | Suit les messages de l'API                                   |

### Autres rôles

Pour créer un autre compte, ajouter `-e SEED_ROLE=Gestionnaire` (ou `Responsable`, `Consultant`, `Chef de service`, `Auditeur / Comptable`) à la commande du seed,
avec un autre `SEED_EMAIL`. Le nom affiché peut être donné avec `-e SEED_NAME="Prénom Nom"`.

---

## 4. Développement local

Pour coder avec rechargement automatique, seule la base tourne dans Docker. Prérequis : **Node 22 ou plus récent**.

```bash
# Base de données seule
docker compose up -d db

# API : http://localhost:3000/api
cd api
npm install
cp .env.example .env       # puis régler DATABASE_URL (voir ci-dessous)
npm run migration:run      # crée les tables
SEED_EMAIL=admin@exemple.com SEED_PASSWORD=MotDePasse123 npm run seed   # premier utilisateur
npm run start:dev

# Interface : http://localhost:4200 (dans un autre terminal)
cd web
npm install
npm start
```

Avec la base du `docker-compose.yml`, `api/.env` contient :

```
DATABASE_URL=postgresql://patrimoine:patrimoine@localhost:5433/patrimoine
```

En développement, l'interface appelle `/api` et le serveur Angular relaie vers l'API grâce à `web/proxy.conf.json`.

Sous PowerShell, les variables du seed se définissent ainsi : `$env:SEED_EMAIL="..."; $env:SEED_PASSWORD="..."; npm run seed`.

Les deux modes ne se gênent pas : en Docker, l'API n'est pas publiée sur le port 3000.

---

## 5. Configuration

**Docker** : le fichier `.env` à la racine contient `JWT_SECRET`. Le reste est dans `docker-compose.yml`.

**Développement** : le fichier `api/.env` (jamais commité, modèle dans `api/.env.example`) :

| Variable                 | Rôle                                                                                                      | Exemple                                                        |
| ------------------------ | --------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------- |
| `DATABASE_URL`           | Connexion PostgreSQL                                                                                      | `postgresql://patrimoine:patrimoine@localhost:5433/patrimoine` |
| `JWT_SECRET`             | Clé de signature des jetons : longue chaîne aléatoire (32 caractères minimum conseillés)                  | `openssl rand -hex 32`                                         |
| `JWT_EXPIRES_IN_SECONDS` | Durée d'une session                                                                                       | `28800` (8 heures)                                             |
| `FRONTEND_URL`           | Adresse **publique** de l'application, sans `/` final : le lien de l'e-mail de réinitialisation en est construit (et origine CORS si l'interface est servie ailleurs que par l'API) | `http://localhost:4200` ou `https://patrimoine-web-iota.vercel.app` |
| `SMTP_HOST`, `SMTP_PORT` | Serveur d'envoi des e-mails. Sans `SMTP_HOST`, aucun e-mail n'est envoyé : le lien est écrit dans les logs de l'API | `smtp.gmail.com`, `587`                                        |
| `SMTP_USER`, `SMTP_PASSWORD` | Compte d'envoi ; avec Gmail, un **mot de passe d'application** (validation en deux étapes requise) | `adresse@gmail.com`                                            |
| `MAIL_FROM`              | Expéditeur affiché                                                                                        | `"Gestion du patrimoine <adresse@gmail.com>"`                  |
| `PORT`                   | Port de l'API                                                                                             | `3000`                                                         |

Pour une base hébergée sur Neon, l'URL se termine par `?sslmode=require` et doit être celle de la **connexion directe**
(pas le pooler). Les fichiers `.env` ne sont jamais envoyés sur GitHub : si un mot de passe (base, SMTP) a été exposé, le révoquer et en générer un nouveau.

### Mise en ligne sur Vercel

1. Créer une base Neon et copier l'URL de connexion directe.
2. Importer le dépôt dans Vercel : `vercel.json` déclare deux services, `api` et `web`, et redirige `/api` vers l'API.
3. Renseigner les variables d'environnement de l'API : `DATABASE_URL`, `JWT_SECRET`, `FRONTEND_URL`, `SMTP_*`, `MAIL_FROM`.
4. Déployer.

Points d'attention :

- **Une variable modifiée ne s'applique qu'aux nouveaux déploiements** : après toute modification (par exemple `FRONTEND_URL`), lancer un *Redeploy*.
- Un build qui échoue laisse l'ancienne version en ligne : vérifier l'état du dernier déploiement avant de conclure qu'un correctif « ne marche pas ».
- Les PDF utilisent la police **Liberation Sans**, intégrée au code (`pdf-fonts.ts`) : les polices standard de pdfkit ne sont pas disponibles dans la fonction Vercel.
- Une requête est limitée à environ **4,5 Mo** sur Vercel : les gros PDF (jusqu'à 10 Mo) ne passent qu'en Docker ou avec un stockage d'objets externe.
- Après un déploiement, un onglet resté ouvert peut afficher « Failed to load module script » : recharger avec `Ctrl + Maj + R`.

---

## 6. Base de données

PostgreSQL 18 (même version que Neon). Le schéma est créé par la migration `InitSchema`, qui exécute `api/src/database/schema_v2.sql`.

| Table                                                    | Contenu                                                                                          |
| -------------------------------------------------------- | ------------------------------------------------------------------------------------------------ |
| `bien`                                                   | Les biens (code, désignation, valeur, date et mode d'acquisition, état, catégorie, localisation) |
| `bien_equipement`, `bien_immobilier`                     | Détails selon la famille du bien                                                                 |
| `categorie`, `etat`, `localisation`                      | Listes de référence                                                                              |
| `historique`                                             | Journal des actions sur les biens                                                                |
| `historique_utilisateur`                                 | Journal des actions sur les comptes (création, rôle, nom, e-mail, mot de passe, activation)      |
| `utilisateur`, `role`                                    | Comptes et rôles                                                                                 |
| `compteur_code`                                          | Compteur par année qui produit les codes `PAT-AAAA-NNNNN`                                        |
| `direction`, `service`, `agent`                          | Organisation, gérée dans Paramètres                                                              |
| `affectation`                                            | Mouvements d'un bien : affectation, transfert, retour (avec quantité pour les lots)              |
| `sortie`                                                 | Demandes de sortie : motif, quantité, statut, demandeur, décision                                |
| `document`                                               | Pièces jointes et bons PDF (contenu en `bytea`, type `piece`, `bon_affectation` ou `bon_transfert`) |
| `position_bien`                                          | Latitude et longitude d'un bien (au plus une position par bien)                                  |
| `reinitialisation_mdp`                                   | Jetons de réinitialisation : empreinte SHA-256, expiration, date d'utilisation                   |

Migrations suivantes, exécutées dans l'ordre :

| Migration           | Contenu                                                                                                              |
| ------------------- | -------------------------------------------------------------------------------------------------------------------- |
| `InitSchema`        | Schéma complet (`schema_v2.sql`)                                                                                     |
| `AddRoles`          | Rôles Consultant, Chef de service et Auditeur / Comptable                                                            |
| `ReworkExits`       | Recrée `sortie` (plusieurs sorties par bien, quantité, statuts, demandeur et décideur)                               |
| `AddDocuments`      | Table `document`                                                                                                     |
| `AddAssetPositions` | Table `position_bien`                                                                                                |
| `AddPasswordResets` | Table `reinitialisation_mdp`                                                                                         |
| `UniqueUserName`    | Nom d'utilisateur unique sans tenir compte de la casse (il sert aussi d'identifiant de connexion)                    |
| `StatesByFamily`    | Un état peut être réservé à une famille (immobilier : En service, Inoccupé)                                          |
| `AddUserHistory`    | Table `historique_utilisateur` (journal des comptes, en ajout seul)                                                  |
| `MockupsEvolutions` | Localisation facultative pour un bien ; comptes actif / désactivé et dernière connexion                              |
| `MergeRoomTypes`    | Types de localisation réduits à `site`, `bâtiment` et `local` (les bureaux et salles deviennent des locaux)          |

Avec Docker elle s'exécute au démarrage de l'API ; en développement : `npm run migration:run` dans `api`.

**Catégories** : Mobilier, Informatique & Télécom, Véhicules, Équipements techniques, Immobilier, Autres (la famille _immobilier_ concerne seulement la catégorie Immobilier).
**États** : En stock, En service, En maintenance, Inoccupé (immobilier), et trois états finaux : Cédé, Réformé, Perdu.

### Consulter les données avec DBeaver

| Champ               | Valeur (base Docker)        |
| ------------------- | --------------------------- |
| Host                | `localhost`                 |
| Port                | `5433`                      |
| Database            | `patrimoine`                |
| Username / Password | `patrimoine` / `patrimoine` |

### Sauvegarder et restaurer

```bash
# Sauvegarde de la base locale
docker compose exec -T db pg_dump -U patrimoine --no-owner --no-acl patrimoine > sauvegarde.sql

# Restauration dans une base vide
docker compose exec -T db psql -U patrimoine -d patrimoine < sauvegarde.sql
```

Pour copier une base **Neon** vers la base locale, utiliser un client de version 18 (celle de Neon) :

```bash
export NEON_URL='postgresql://utilisateur:motdepasse@hote/base?sslmode=require'   # connexion directe
docker run --rm postgres:18 pg_dump --no-owner --no-acl "$NEON_URL" > neon-backup.sql
docker compose exec -T db psql -U patrimoine -d patrimoine < neon-backup.sql
```

La sauvegarde contient aussi les comptes (mots de passe hachés) : ne pas la commiter. Les fichiers `.sql` de sauvegarde se rangent hors du dépôt.

---

## 7. Rôles et droits

| Action                                                    | Administrateur | Gestionnaire | Responsable | Chef de service | Auditeur / Comptable | Consultant |
| --------------------------------------------------------- | -------------- | ------------ | ----------- | --------------- | -------------------- | ---------- |
| Se connecter, consulter les biens, leurs affectations et la carte | oui    | oui          | oui         | oui             | oui                  | oui        |
| Consulter les sorties                                     | oui            | oui          | oui         | oui             | oui                  | non        |
| Consulter documents, historique d'un bien et historique global | oui       | oui          | oui         | non             | oui                  | non        |
| Exporter la liste des biens (CSV)                         | oui            | oui          | oui         | non             | oui                  | non        |
| Consulter le journal des comptes (historique global)      | oui            | non          | non         | non             | non                  | non        |
| Créer et modifier un bien                                 | oui            | oui          | non         | non             | non                  | non        |
| Valider l'enregistrement (RG04)                           | oui            | non          | oui         | non             | non                  | non        |
| Affecter, transférer, restituer un bien                   | oui            | oui          | non         | non             | non                  | non        |
| Demander une sortie                                       | oui            | oui          | non         | oui             | non                  | non        |
| Annuler une sortie                                        | oui            | oui          | non         | non             | non                  | non        |
| Valider ou refuser une sortie                             | oui            | non          | oui         | non             | non                  | non        |
| Ajouter ou supprimer un document                          | oui            | oui          | non         | non             | non                  | non        |
| Placer, déplacer ou retirer un bien sur la carte          | oui            | oui          | non         | non             | non                  | non        |
| Paramètres (utilisateurs, organisation, référentiels)     | oui            | non          | non         | non             | non                  | non        |

Gestionnaire et Responsable ne sont pas hiérarchisés : chacun a ses propres droits (le premier saisit, le second valide).
Le Chef de service peut demander la sortie d'un bien ; ses droits sur les affectations de son service restent à préciser.
Le droit de chaque rôle est appliqué par l'API (erreur 403) et l'interface masque les menus et boutons correspondants.

Les boutons de l'interface (Nouveau, Modifier, Valider l'enregistrement, Affecter, Transférer, Restituer, Demander une sortie, Valider, Refuser, Ajouter un document, Enregistrer la position) n'apparaissent que pour les rôles autorisés,
et l'API refuse de toute façon les actions non permises (erreur 403).

---

## 8. Règles de gestion

| Règle        | Comportement                                                                                                                                                                                        |
| ------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **RG04**     | Un bien ne peut passer « En service » qu'une fois son enregistrement validé. L'état est grisé dans le formulaire tant que ce n'est pas fait.                                                          |
| Validation   | L'enregistrement ne se valide qu'une fois (sinon erreur 409) et l'action est inscrite dans l'historique.                                                                                               |
| États finaux | Cédé, Réformé et Perdu ne peuvent pas être choisis dans le formulaire : ils sont réservés au processus de sortie (validation d'une sortie). Un bien déjà dans un état final ne peut plus être modifié. |
| Création     | Un nouveau bien ne peut pas être créé directement dans un état final.                                                                                                                               |
| Famille      | Un bien garde sa famille : à la modification, seules les catégories de la même famille sont proposées. Les détails fournis doivent correspondre à la famille (équipement ou immobilier).            |
| Lot          | Un bien immobilier n'est jamais géré par lot. Un bien hors lot a une quantité de 1.                                                                                                                 |
| Date         | La date d'acquisition ne peut pas être dans le futur.                                                                                                                                               |
| Localisation | La catégorie et l'état doivent exister ; la localisation est facultative pour un bien immobilier. Hiérarchie des localisations : un site n'a pas de parent, un bâtiment est dans un site, un local est dans un bâtiment. |
| Affectation  | Exige un enregistrement validé, un bien hors état final et sans sortie enregistrée. L'agent choisi doit appartenir au service choisi ; un bien immobilier n'est affecté qu'à un service (pas d'agent). La restitution reste possible dans tous les cas. |
| Quantités    | Hors lot, un seul affectataire (quantité 1). Pour un lot, la somme des quantités affectées ne dépasse jamais la quantité du bien (RG07, vérifiée par l'API et par un trigger de la base).          |
| Lot affecté  | La quantité d'un lot ne peut pas être modifiée en dessous du nombre d'unités déjà affectées.                                                                                                        |
| Concurrence  | Le bien est verrouillé pendant une affectation, un transfert ou une restitution : deux opérations simultanées ne peuvent pas dépasser la quantité.                                                  |
| Sortie       | Le bien doit avoir son enregistrement validé. Un bien (ou une unité) affecté ne peut pas sortir : on le restitue d'abord. Les unités d'une demande en attente sont réservées (non affectables). Hors lot, la sortie est entière ; pour un lot, elle peut être partielle.          |
| Décision     | Seuls un Responsable ou un Administrateur valident ou refusent. Une demande n'est décidée qu'une fois (sinon erreur 409). Le refus exige un motif. Après validation, la quantité (sortie partielle) ou l'état (sortie totale) change. |
| Documents    | PDF uniquement, 10 Mo maximum par fichier. Le bon d'affectation ou de transfert est créé dans la même transaction que l'opération : si le PDF échoue, l'opération est annulée.                    |
| Position     | Latitude entre −90 et 90, longitude entre −180 et 180 ; une seule position par bien ; chaque pose ou retrait est inscrit dans l'historique.                                                         |
| Référentiels | Nom unique dans chaque liste ; un élément utilisé par des biens ne se supprime pas ; les états du système ne se modifient pas et ne se suppriment pas. Un site, un bâtiment ou un local qui contient encore des éléments ne se supprime pas. |
| Organisation | Nom unique (direction, service dans sa direction) ; une direction non vide, un service avec des agents ou des biens affectés, un agent ayant reçu un bien ne se suppriment pas.                   |
| Comptes      | Un compte désactivé ne peut plus se connecter ; un administrateur ne peut ni changer son propre rôle ni se désactiver.                                                                            |
| Réinitialisation | Lien valable 30 minutes, à usage unique ; réponse identique que le compte existe ou non ; un e-mail par minute et par compte.                                                                |
| E-mail       | Unique parmi les utilisateurs ; seul l'administrateur peut le modifier.                                                                                                                             |
| Code         | Généré par la base à la création, jamais modifiable.                                                                                                                                                |
| Transaction  | Création et modification (bien + détails + historique) se font en une seule transaction : en cas d'erreur, rien n'est enregistré et aucun numéro de code n'est perdu.                               |

Ces règles sont codées dans `api/src/assets/asset.rules.ts` (fonctions pures) et appliquées par `assets.service.ts`. Le code d'inventaire, la quantité affectée et l'historique en ajout seul sont garantis par la base (triggers de `schema_v2.sql`).

L'historique enregistre la **création**, chaque **modification** (champ par champ, avant → après)
la **validation de l'enregistrement**, chaque **affectation**, **transfert** et **restitution** (avec les services, l'agent, la quantité et le motif),
les **demandes et décisions de sortie**, l'**ajout et la suppression de documents** et la **pose ou le retrait d'une position**
(codes `ASSET_CREATED`, `ASSET_UPDATED`, `ACQUISITION_VALIDATED`, `ASSET_ASSIGNED`, `ASSET_TRANSFERRED`, `ASSET_RETURNED`, `EXIT_REQUESTED`, `EXIT_VALIDATED`, `EXIT_REJECTED`, `EXIT_CANCELLED`, `DOCUMENT_ADDED`, `DOCUMENT_REMOVED`, `POSITION_SET`, `POSITION_REMOVED`). Les détails d'équipement ou d'immobilier ne sont consignés que s'ils ont réellement changé.
Les actions sur les comptes sont consignées à part (`USER_CREATED`, `USER_UPDATED`, `USER_ROLE_CHANGED`, `USER_DEACTIVATED`, `USER_REACTIVATED`, `USER_PASSWORD_RESET`) et visibles des seuls administrateurs. Les changements des référentiels, de l'organisation, les connexions et les exports ne sont pas encore tracés.

---

## 9. Routes de l'API

Préfixe `/api`. Toutes les routes sont protégées par un jeton JWT (en-tête `Authorization: Bearer ...`), sauf la connexion.

| Méthode | Route                                          | Rôles                        | Rôle de la route                   |
| ------- | ---------------------------------------------- | ---------------------------- | ---------------------------------- |
| POST    | `/auth/login`                                  | public                       | Connexion par nom ou e-mail (`identifier`, `password`) ; retourne le jeton |
| POST    | `/auth/forgot-password`                        | public                       | Demande de lien de réinitialisation (`email`) ; réponse identique dans tous les cas |
| POST    | `/auth/reset-password`                         | public                       | Nouveau mot de passe (`token`, `password`) |
| GET     | `/auth/me`                                     | tous                         | Utilisateur connecté               |
| GET     | `/lookups`                                     | tous                         | Catégories, états, localisations (triés par ordre alphabétique) |
| GET     | `/assets?page&limit&search&categoryId&stateId&sort` | tous                    | Liste paginée (`limit` de 1 à 100), tri et valeur totale |
| GET     | `/assets/export?…`                             | Administrateur, Gestionnaire, Responsable, Auditeur / Comptable | Export CSV (mêmes filtres que la liste) |
| GET     | `/assets/:id`                                  | tous                         | Détail d'un bien                   |
| GET     | `/assets/:id/history`                          | Admin., Gestionnaire, Responsable, Auditeur | Historique d'un bien       |
| POST    | `/assets`                                      | Administrateur, Gestionnaire | Créer un bien                      |
| PATCH   | `/assets/:id`                                  | Administrateur, Gestionnaire | Modifier un bien                   |
| POST    | `/assets/:id/validate-acquisition`             | Administrateur, Responsable  | Valider l'enregistrement           |
| GET     | `/assets/history?page&limit&search&action&sort&order` | Admin., Gestionnaire, Responsable, Auditeur | Historique de tous les biens (journal des comptes : administrateur seulement) |
| GET     | `/assets/:id/assignments`                      | tous                         | Quantités (totale / affectée / disponible) et mouvements du bien |
| POST    | `/assets/:id/assignments`                      | Administrateur, Gestionnaire | Affecter (`serviceId`, `agentId?` : refusé pour un bien immobilier, `quantity?`, `reason?`) |
| POST    | `/assets/:id/assignments/:aid/transfer`        | Administrateur, Gestionnaire | Transférer une affectation en cours (tout ou partie d'un lot) |
| POST    | `/assets/:id/assignments/:aid/return`          | Administrateur, Gestionnaire | Restituer une affectation en cours (tout ou partie d'un lot) |
| GET     | `/assets/:id/exits`                            | Tous sauf Consultant         | Unités pouvant sortir et demandes du bien |
| POST    | `/assets/:id/exits`                            | Administrateur, Gestionnaire, Chef de service | Demander une sortie (`reason`, `quantity?`, `residualValue?`, `comment?`) ; refusée si l'enregistrement n'est pas validé |
| GET     | `/exits?page&limit&search&status`              | Tous sauf Consultant         | Toutes les demandes de sortie      |
| POST    | `/exits/:id/validate`                          | Administrateur, Responsable  | Valider la sortie                  |
| POST    | `/exits/:id/reject`                            | Administrateur, Responsable  | Refuser (`comment` obligatoire)    |
| POST    | `/exits/:id/cancel`                            | Administrateur, Gestionnaire | Annuler une demande en attente     |
| GET     | `/assets/:id/documents`                        | Admin., Gestionnaire, Responsable, Auditeur | Documents d'un bien                |
| POST    | `/assets/:id/documents`                        | Administrateur, Gestionnaire | Joindre un ou plusieurs PDF (multipart, 10 Mo max chacun) |
| GET     | `/documents/:id/content`                       | Admin., Gestionnaire, Responsable, Auditeur | Contenu du PDF                     |
| DELETE  | `/documents/:id`                               | Administrateur, Gestionnaire | Supprimer un document              |
| GET     | `/assets/:id/position`                         | tous                         | Position d'un bien                 |
| PUT     | `/assets/:id/position`                         | Administrateur, Gestionnaire | Placer ou déplacer (`latitude`, `longitude`) |
| DELETE  | `/assets/:id/position`                         | Administrateur, Gestionnaire | Retirer le bien de la carte        |
| GET     | `/map/assets`                                  | tous                         | Biens localisés (carte générale)   |
| GET     | `/references`                                  | Administrateur               | Catégories, états, localisations avec le nombre de biens liés |
| POST, PATCH, DELETE | `/references/categories`, `/states`, `/locations` (+ `/:id`) | Administrateur | Ajouter, renommer, supprimer (refusé si utilisé) ; pour une localisation, `type` (`site`, `batiment`, `local`) et `parentId` sont contrôlés |
| GET     | `/users`                                       | Administrateur               | Liste des utilisateurs             |
| GET     | `/users/roles`                                 | Administrateur               | Rôles disponibles                  |
| POST    | `/users`                                       | Administrateur               | Créer un utilisateur               |
| PATCH   | `/users/:id`                                   | Administrateur               | Changer le nom, l'e-mail, le rôle, le mot de passe ou l'état actif / désactivé |
| GET     | `/organization`                                | tous                         | Arbre directions → services → agents |
| POST    | `/organization/directions`, `/services`, `/agents` | Administrateur           | Ajouter                            |
| PATCH   | `/organization/directions/:id`, `/services/:id` | Administrateur           | Renommer (refusé si le nom existe déjà) |
| PATCH   | `/organization/agents/:id`                     | Administrateur               | Modifier un agent ou le déplacer (`serviceId`) |
| DELETE  | `/organization/directions/:id`, `/services/:id`, `/agents/:id` | Administrateur | Supprimer (refusé si utilisé)  |

/assets/history est déclarée avant /assets/:id, sinon history serait lu comme un identifiant.
Les données reçues sont validées strictement : les champs inconnus sont refusés.

---

## 10. Choix techniques

Les décisions importantes et leurs raisons sont dans `docs/carnet_de_bord.md`. En résumé :

- **Authentification** : JWT en en-tête Bearer, garde globale (tout est protégé sauf `@Public()`), contrôle des rôles par `@Roles()`.
- **Schéma** : tables séparées (bien, équipement, immobilier) plutôt qu'une table unique ; règles métier dans les services NestJS.
- **Performances** : la base peut être distante, donc chaque requête coûte un aller-retour réseau. La liste et l'historique lancent leurs requêtes en parallèle,
  le détail tient en une requête, et les listes de référence (catégories, états, localisations) sont gardées en mémoire 5 minutes côté API
  et côté interface. Les requêtes de plus de 300 ms sont signalées dans les logs de l'API. L'interface garde aussi en mémoire la liste de biens par filtres, les fiches et les historiques déjà vus (affichés aussitôt, puis rafraîchis ; vidés à la déconnexion).
- **Interface** : composants autonomes Angular, signaux pour l'état, fenêtres modales natives (`<dialog>`) pour les formulaires d'action, un seul panneau pour la lecture, la modification et la création
  (mêmes champs, mêmes emplacements : rien ne bouge en passant en modification).
- **Documents et PDF** : fichiers en base (`bytea`) pour tout sauvegarder d'un coup et fonctionner sur Vercel sans disque persistant ; bons générés avec pdfkit et une police embarquée.
- **Carte** : Leaflet et OpenStreetMap (gratuit, sans clé) ; la recherche de lieu appelle Nominatim uniquement sur clic, pour respecter sa politique d'usage.
- **Mot de passe oublié** : jeton aléatoire de 32 octets, empreinte SHA-256 en base, usage unique, réponse identique que le compte existe ou non ; e-mail envoyé par Nodemailer (SMTP).
- **Docker** : l'API applique les migrations à chaque démarrage (sans effet si elles sont déjà faites) ; l'interface est compilée puis servie par nginx.

---

## 11. Dépannage

| Symptôme                                                                           | Cause et solution                                                                                                                                                                                                                                |
| ---------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `Configuration key "DATABASE_URL" does not exist`                                  | Le fichier `api/.env` manque (il n'est pas dans Git). `cp .env.example .env` puis le remplir.                                                                                                                                                    |
| `Cannot find module '.../dist/main'`                                               | Le fichier `api/tsconfig.build.tsbuildinfo` persiste alors que `dist/` a été vidé. Le supprimer, ou vérifier que `tsBuildInfoFile` pointe dans `dist/` (voir `api/tsconfig.json`).                                                               |
| `failed to read dockerfile: open Dockerfile: no such file or directory`            | Sous Linux, le nom doit être exactement `Dockerfile` (majuscule). Renommer : `git mv api/dockerfile api/Dockerfile` et `git mv web/dockerfile web/Dockerfile`. Windows ne fait pas la différence, Linux oui.                                     |
| `address already in use` sur le port 5432                                          | Un PostgreSQL local occupe déjà ce port. La base Docker utilise le port **5433** pour cette raison.                                                                                                                                              |
| `npm ci` échoue avec `ENOTFOUND registry.npmjs.org` pendant `docker compose build` | Certains réseaux (partage de connexion, pare-feu) ne laissent pas les conteneurs résoudre les noms. Essayer `network: host` dans la section `build` du service, ou une image `node:24-slim` au lieu de `node:24-alpine`.                         |
| `volume patrimoine-pg18 declared as external, but could not be found`              | Créer le volume : `docker volume create patrimoine-pg18`.                                                                                                                                                                                        |
| La page ne s'ouvre pas depuis un autre appareil                                    | Vérifier que les deux appareils sont sur le même réseau (pas un réseau « invités »), l'adresse utilisée, et le pare-feu (port 8081).                                                                                                             |
| L'API redémarre en boucle                                                          | `docker compose logs api` : en général `JWT_SECRET` ou la connexion à la base.                                                                                                                                                                   |
| Le lien de réinitialisation pointe vers `localhost`                                | `FRONTEND_URL` absente, ou modifiée sans redéployer. La corriger puis relancer un déploiement.                                                                                                                                                   |
| Aucun e-mail de réinitialisation reçu                                              | Vérifier `SMTP_*` et `MAIL_FROM`, le dossier des indésirables et les logs de l'API. Sans `SMTP_HOST`, le lien est seulement écrit dans les logs.                                                                                                |
| Erreur en générant un PDF sur Vercel (police `Helvetica` introuvable)              | La police Liberation Sans, intégrée dans `pdf-fonts.ts`, doit être utilisée par `voucher.ts` (aucune police standard de pdfkit).                                                                                                                                              |
| « Insufficient permissions » alors que le rôle est le bon                           | Le jeton contient l'ancien rôle, ou la session d'un autre compte (le jeton est partagé entre onglets). Se déconnecter puis se reconnecter ; utiliser une fenêtre privée pour un second compte. |
| `Failed to load module script … text/html` après un déploiement                    | Onglet resté ouvert sur d'anciens fichiers : recharger avec `Ctrl + Maj + R`.                                                                                                                                                                   |
| « Ma position » place le bien dans une autre ville                                 | Sur un ordinateur sans GPS, la position est déduite de l'adresse IP. Cliquer sur la carte, ou utiliser un téléphone.                                                                                                                             |
| La recherche d'un lieu ne répond pas                                               | Nominatim limite le nombre de requêtes : attendre quelques secondes ou saisir les coordonnées.                                                                                                                                                  |
| Page qui se recharge à la validation d'un formulaire | Un `<form>` sans `[formGroup]` ni `FormsModule` ignore `(ngSubmit)` : utiliser `(submit)="$event.preventDefault(); …"`. |
| Lenteurs avec une base Neon                                                        | La latence réseau multiplie chaque requête. Utiliser la base locale en développement, et héberger l'API dans la même région que Neon. Sur le plan gratuit, la base se met en veille après quelques minutes : la première requête est plus lente. |

---

## 12. Vocabulaire

La base est en français, le code en anglais.

| Base / métier | Code                        |
| ------------- | --------------------------- |
| bien          | `Asset`                     |
| catégorie     | `Category`                  |
| état          | `State`                     |
| localisation  | `Location`                  |
| historique    | `AssetHistory`              |
| équipement    | `AssetEquipment`            |
| immobilier    | `AssetRealEstate`           |
| lot           | `managedByLot` / `quantity` |
| affectation   | `Assignment`                |
| sortie        | `Exit`                      |
| document      | `Document`                  |
| position      | `AssetPosition`             |

Messages de commit : `feat` (fonctionnalité), `fix` (correction), `perf`, `docs`, `chore`, avec le périmètre entre parenthèses (`feat(web): ...`).

---

## 13. Limites actuelles et suite prévue

- **Sorties** : pas de document de sortie (procès-verbal) imprimable pour l'instant ; la destruction est rangée dans l'état « Réformé ».
- **Affectations** : un bien affecté ne peut pas encore être consulté « par service » (liste des biens d'un service ou d'un agent) ; l'information se lit bien par bien.
- **Droits à préciser** : Consultant et Auditeur / Comptable sont en lecture ; le Chef de service peut seulement demander des sorties. Ses droits sur les affectations de son service restent à définir.
- **Interface** : pas encore adaptée aux téléphones (seul l'affichage empilé sous 1000 px existe) ; la saisie sur mobile reste à travailler.
- **Sessions** : un jeton JWT reste valable jusqu'à son expiration (8 h), même après un changement de mot de passe ou de rôle ; le jeton est partagé entre les onglets d'un même navigateur.
- **Traçabilité** : les changements des référentiels et de l'organisation, les connexions et les exports ne sont pas encore inscrits dans l'historique.
- **Fichiers** : sur Vercel, une requête est limitée à environ 4,5 Mo ; un stockage d'objets externe lèverait cette limite.
- **Inventaire** : pas encore de campagne d'inventaire physique, d'import de données, d'export Excel (l'export CSV de la liste existe) ni de notifications par e-mail.
- **HTTPS** : non configuré avec Docker (usage en réseau local) ; Vercel le fournit.
- **Tests automatisés** : pas encore écrits.