# Fiche d'essais à exécuter (≈ 45 min)

Les essais T01 à T29 sont dans le mémoire, Partie III, section 8.2. Pour chacun : faire l'action, noter **OK**, **KO** ou **corrigé** et la date. Renvoyez-moi la colonne Résultat et je mets à jour le tableau.

Comptes : Miorena (Administrateur), Jane (Gestionnaire), Jessica (Responsable). Créez un Consultant, un Chef de service et un Auditeur / Comptable dans Paramètres > Utilisateurs.

| N° | Comment faire | Résultat |
|---|---|---|
| T01 | Se connecter avec le nom, puis avec l'e-mail | OK 20/12 `Tous les comptes` |
| T02 | Se connecter avec un mauvais mot de passe | OK 20/12 `Identifiants incorrects.` |
| T03 | Se déconnecter, ouvrir `/assets` | OK 20/12 `On reviens sur la page de connexion` |
| T04 | Consultant : pas de bouton « Nouveau » ; DevTools > Réseau : `POST /assets` → 403 | OK 20/12 `Compte Consultant: Bouton absent, requête direct -> 403` |
| T05 | Jane crée un bien | OK 20/12 `Code PAT-2026-00011` |
| T06 | Jane essaie d'affecter ce bien avant validation | OK 20/12 `Impossible d'appuier sur bouton Affecter car le Bien est encore 'En attente de validation'` |
| T07 | Jessica clique « Valider l'enregistrement », puis Jane affecte | |
| T08 | Affecter plus d'unités qu'il n'en reste | |
| T09 | Transférer l'affectation | |
| T10 | Restituer | |
| T11 | Demander une sortie sur un bien affecté | |
| T12 | Jessica valide une sortie totale | |
| T13 | Jessica refuse sans motif | |
| T14 | `psql` : `UPDATE historique SET action='X';` doit échouer (base locale) | |
| T15 | Ajouter un fichier non PDF | |
| T16 | Ajouter un PDF > 10 Mo | |
| T17 | Placer un bien sur la carte, chercher un lieu, annuler | |
| T18 | Supprimer une catégorie utilisée | |
| T19 | Admin change l'e-mail d'un utilisateur ; essayer un e-mail déjà pris | |
| T20 | « Mot de passe oublié » avec un e-mail inconnu | |
| T21 | Réutiliser un lien de réinitialisation déjà employé | |
| T22 | Affecter un bien sur la version en ligne, ouvrir le PDF | |
| T23 | Désactiver un compte, essayer de s'y connecter | |
| T24 | Admin essaie de désactiver son propre compte | |
| T25 | Chef de service : demander une sortie ; pas de bouton Annuler | |
| T26 | Consultant : pas de menu Sorties/Historique ; `GET /assets/history` → 403 | |
| T27 | Auditeur : « Exporter » avec un filtre, ouvrir le CSV | |
| T28 | Créer un bien immobilier : pas de champ Localisation | |
| T29 | Accueil > Paramètres > Accueil : la liste s'affiche aussitôt (après avoir appliqué cache.zip) | |
