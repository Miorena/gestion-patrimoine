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
| T07 | Jessica clique « Valider l'enregistrement », puis Jane affecte | OK 21/12 |
| T08 | Affecter plus d'unités qu'il n'en reste | OK 21/12 `L'application refuse et dit de mettre une quantité dans la fourchette du disponible` |
| T09 | Transférer l'affectation | OK 21/12 |
| T10 | Restituer | OK 21/12 |
| T11 | Demander une sortie sur un bien affecté | OK 21/12 `Impossible car le bouton de demande de sortie est désactivé quand un bien est affecté` |
| T12 | Jessica valide une sortie totale | KO 22/12 `En validant la demande, la page se de sortie se recharge et rien ne se passe la demande est toujours en cours de demande` |
| T13 | Jessica refuse sans motif | OK KO 22/12 `Un message qui dit que le motif est obligatoire s'affiche et juste après la page de sortie se recharge et rien ne se passe la demande est toujours en cours de demande` |
| T14 | `psql` : `UPDATE historique SET action='X';` doit échouer (base locale) | |
| T15 | Ajouter un fichier non PDF | OK 22/12 `Un message d'erreur qui dit que le fichier n'est pas au format pdf ce qui empêche d'ajouter le fichier` |
| T16 | Ajouter un PDF > 10 Mo | `Je n'ai pas de fichier pdf > 10 Mo` |
| T17 | Placer un bien sur la carte, chercher un lieu, annuler | OK 22/12 |
| T18 | Supprimer une catégorie utilisée | OK 22/12 `Tout simplement impossible car le bouton supprimer est désactiver pour une catégorie utilisée` |
| T19 | Admin change l'e-mail d'un utilisateur ; essayer un e-mail déjà pris | OK 22/12 `Message d'erreur: Un utilisateur avec cette adresse e-mail existe déjà.` |
| T20 | « Mot de passe oublié » avec un e-mail inconnu | OK 22/12 `ça affiche un message neutre ce qui évite de savoir si l'e-mail existe en base ou pas, peut importe l'adresse email, si il n'est pas enregistrer dans la base, il ne reçevera pas le lien de changement de mot de passe` |
| T21 | Réutiliser un lien de réinitialisation déjà employé | OK 22/12 `ça nous amène sur une page vide avec une erreur qui dit que le site est inaccessible` |
| T22 | Affecter un bien sur la version en ligne, ouvrir le PDF | OK 22/12 `Le fichier d'affection qui se génère automatiquement est bien génèré et contient bien le modèle` |
| T23 | Désactiver un compte, essayer de s'y connecter | OK 22/12 `Message: Ce compte est désactivé. Contactez un administrateur.` |
| T24 | Admin essaie de désactiver son propre compte | OK 22/12 `Impossible de désactiver un compte Admin car l'option n'existe pas pour un compte Admin` |
| T25 | Chef de service : demander une sortie ; pas de bouton Annuler | OK 22/12 |
| T26 | Consultant : pas de menu Sorties/Historique ; `GET /assets/history` → 403 |  |
| T27 | Auditeur : « Exporter » avec un filtre, ouvrir le CSV | |
| T28 | Créer un bien immobilier : pas de champ Localisation | |
| T29 | Accueil > Paramètres > Accueil : la liste s'affiche aussitôt (après avoir appliqué cache.zip) | |
