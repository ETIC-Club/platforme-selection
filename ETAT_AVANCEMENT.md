# État d'avancement vs cahiers des charges

Comparaison du code (25/11/2026) avec le *Cahier des charges* et le *Prototype fonctionnel*.
Tests : 53 unitaires OK, 18 d'intégration ignorés (base de test requise).

## ❌ Non implémenté

| # | Fonctionnalité | Source | Constat |
|---|---|---|---|
| 1 | **Affectation manuelle** : sélectionner plusieurs candidatures → les affecter à des sélecteurs | Proto p.6, CdC p.4 | Seulement la répartition automatique + bouton « Compléter les affectations ». Aucune affectation / réaffectation manuelle. |
| 2 | **Interface « Stories »** (écrans successifs avant/arrière, décision à la fin) | CdC p.4, Proto p.4 | Remplacée par un tableau + fiche mobile. `CandidateStoriesModal.tsx` existe mais n'est utilisé nulle part. |

## ⚠️ Partiel

| # | Fonctionnalité | Manque |
|---|---|---|
| 3 | **Landing page** (Proto p.2) | Pas d'état *En cours / Terminé*, pas de description, pas du nombre de candidatures. Les événements clôturés n'y apparaissent pas (filtre `en_cours`). La « catégorie » est devinée depuis le nom. |
| 4 | **Liste des candidatures admin** (Proto p.6) | Affiche statut et progression, mais pas les **noms des sélecteurs assignés** (seulement des compteurs RH / Tech). |
| 5 | **Logs** (CdC p.9) | Pas de log distinct pour « modification de décision / commentaire » (tout = `SUBMIT_EVALUATION` ; `UPDATE_EVALUATION` n'est jamais émis). « Élément concerné » = `Event #3` (ID, pas le nom). |
| 6 | **CSV à la création** de l'événement (CdC p.3, Proto p.4) | Import fait après création, depuis le dashboard admin. |
| 7 | **Informations par type** (Proto p.4) | Défaut Technique sans CV ; RH sans « expérience » / « réponses ». Configurable par l'admin, mais les défauts diffèrent du prototype. |
| 8 | **Google OAuth + export Sheets** | Code présent, **jamais testé en réel** (identifiants Google absents). |
| 9 | **Page `/history`** | Textes en anglais (« Filter by date », « Event comments »). |

## ✅ Implémenté

- Connexion Google uniquement, rôles Admin / Sélecteur RH / Technique, accès API filtré par rôle
- Événements : création, modification, clôture, archivage (pas de suppression), quota max appliqué
- Import CSV + correspondance candidat ↔ ligne CSV (lot + n° d'enregistrement)
- Sélecteurs : ajout, type, capacité, désactivation ; permissions de champs par type
- Répartition auto : nb d'évaluations RH/Tech, sélecteurs distincts, alerte si capacité insuffisante
- Évaluation Accepter / Rejeter / En attente + commentaire + historique des modifications
- Dashboard admin (affectées, évaluations nécessaires/réalisées/restantes, acceptées, refusées, en attente, RH/Tech, places restantes, par candidat RH 2/3 · Tech 3/3)
- Espace sélecteur : mes candidatures, mon avancement, mes évaluations
- Clôture (évaluations bloquées, décisions conservées) + export CSV + export Google Sheets (nouvel onglet, 4 colonnes)
- Journal d'actions paginé et recherchable ; interface mobile
- Stack : React (Next.js), Express (`server.ts`), PostgreSQL

## 🧪 Vérifié sur données seedées (`npm run db:seed:demo`)

Événements ajoutés : **A** 30 candidats 3 RH + 3 Tech (pénurie RH) · **B** clôturé + export Sheets en échec · **C** capacité insuffisante · **D** quota 2/2 atteint · **E** vide. Candidats « pièges » inclus (XSS, texte très long, URL invalide, colonnes inconnues).

| Test (API, identités dev) | Résultat |
|---|---|
| Accepter un 3e candidat quand quota 2/2 | ✅ 409 refusé |
| Évaluer dans un événement clôturé | ✅ 409 refusé |
| Sélecteur → événement non associé / config admin | ✅ 403 |
| Export Sheets avant clôture / sans identifiants | ✅ 409 / 503 (message clair) |
| Dashboard A : manque RH signalé, RH 37/90, Tech 30/90 | ✅ |
| `POST /events/6/assignments` avec `candidateIds` + `eventSelectorId` | ❌ corps ignoré, relance juste la répartition auto (**gap #1 confirmé**) |
| `GET /api/events` (landing) | ❌ renvoie seulement les `en_cours`, sans statut/description/nb candidatures ; B et les anciens événements clôturés absents (**gap #3 confirmé**) |

Autre constat : 4 anciens utilisateurs (seed v2) ont `selector_type` = NULL (colonne ajoutée par la migration non commitée).

## 🧹 À finaliser

- Migration `20261104004614_add_selector_type_to_users` et changements `package.json` (cross-env) non commités.
- `SPEC_COMPLIANCE_REVIEW.md` est périmé (la plupart de ses constats S01–S11 sont corrigés).
