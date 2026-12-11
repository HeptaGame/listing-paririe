# Listing Prairie — Spécifications

## Contexte

Application web interne pour une équipe de scouts, permettant de gérer une liste de prairies (terrains de camp). Pas de commercialisation. Doit fonctionner sans intervention du développeur après son départ de l'unité.

Essais précédents : Trello, Monday.com, Plane — abandonnés (import échoué, fonctionnalités inadaptées).

---

## Contraintes techniques

- **Hébergement** : Cloudflare Workers + base D1 (SQLite). Gratuit, sans Raspberry Pi ni serveur loué.
- **Budget** : zéro dépense.
- **Pérennité** : l'appli doit continuer à fonctionner après le départ du développeur, sans dépendance à sa machine.
- **Dépôt** : https://github.com/HeptaGame/Listing-Paririe.git

---

## Comptes et permissions

- Connexion par identifiant + mot de passe.
- Mots de passe hachés côté serveur.
- Session via identifiant aléatoire côté serveur (cookie), durée très longue pour éviter les reconnexions fréquentes.
- Photos de profil pour chaque utilisateur.
- Permissions par rôles.
- Identifiant inconnu saisi sur la page de connexion → création d'une **candidature** avec identifiant et mot de passe haché.
- Le candidat ne voit qu'un message configurable par les admins et un bouton pour supprimer sa candidature.
- Les admins peuvent accepter une candidature en attribuant les droits de lecture, d'écriture ou d'administration, ou la refuser.
- Les admins peuvent supprimer un compte existant depuis le panneau administrateur (`/users`) : ses sessions sont révoquées, ses attributions de prairies sont levées et le compte est supprimé. L'historique des modifications est conservé (l'utilisateur y devient anonyme).
- Un utilisateur ne peut pas supprimer son propre compte, et le dernier administrateur ne peut pas être supprimé (évite de se retrouver sans aucun administrateur).

---

## Données : les prairies

Chaque prairie est une ligne avec les champs suivants :

| Champ | Type |
|---|---|
| Favori | Case à cocher |
| Cours d'eau | Case à cocher |
| Forêt à proximité | Case à cocher |
| Bâtiment | Case à cocher |
| Nom de la prairie | Texte |
| Propriétaire | Texte |
| Localité | Texte |
| Adresse | Texte |
| Superficie | Texte |
| Adresse e-mail | Texte |
| Description | Texte (long) |
| Prix | Nombre (€) |
| Caution | Nombre (€) |
| Téléphone | Texte — format obligatoire : commence par `+`, 12 caractères, validé à la saisie (ex. `+32...`) |
| Dernier contact | Date |
| Dernière visite | Date |
| Province | Présélection (liste) |
| Status | Présélection (liste, modifiable — voir Rapport) |
| Attribution | Utilisateur (assigné à un membre de l'équipe) |

---

## Statuts

Les statuts sont stockés en base de données, pas en dur dans le code. Ils sont donc modifiables sans déploiement.

Statuts initiaux :
- À appeler
- Non disponible
- Disponible en 2027
- Disponible en 2028
- Déjà été

---

## Vue 1 — Tableau

Affichage de toutes les prairies sous forme de tableau (une ligne = une prairie, une colonne = un champ). Ajout, modification et suppression de prairies depuis cette vue.

---

## Vue 2 — Kanban

Tableau Kanban où chaque colonne correspond à un statut. On peut faire glisser une prairie d'une colonne à l'autre pour changer son statut, et cliquer sur une carte pour l'ouvrir et la modifier.

---

## Vue 3 — Rapport

- Nombre total de prairies.
- Répartition par statut (et autres critères utiles).
- Bouton pour ajouter ou supprimer un statut.
- Bouton pour transférer toutes les prairies d'un statut vers un autre, avec double confirmation.

---

## Filtrage

Syntaxe `champ:valeur` saisie dans un champ texte unique.

Pour les champs numériques, opérateurs de plage :
- `prix:min:250`
- `prix:max:1000`

Ergonomie :
- Complétion par `Tab` (propose les noms de champs et les valeurs connues).
- Navigation aux flèches dans les suggestions.

---

## Historique des modifications

Chaque modification d'une prairie est enregistrée dès le départ : qui a changé quoi, quand. Visible dans l'interface (au moins par les admins).

---

## API et MCP

L'appli exposera une API (REST ou autre). Un serveur MCP sera ajouté en complément. Ces deux éléments sont prévus dès la conception du schéma de données, mais développés en dernier.

---

## Ce qui est hors périmètre (pour l'instant)

- Application mobile native.
- Notifications par e-mail ou push.
- Pièces jointes (photos de terrain, contrats).