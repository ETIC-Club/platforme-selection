# Création d'un événement et affectation automatique

## 1. Parcours

```text
Créer l'événement → Ajouter les sélecteurs → Importer le CSV → Évaluer → Clôturer
                                              (affectation automatique)
```

## 2. Création d'un événement

| Champ | Règle |
|---|---|
| Nom | obligatoire |
| Quota de participants | entier > 0 |
| Évaluations RH / Technique par candidature | défaut 1 / 1, **au moins 1 au total** |
| Lien Google Sheet | facultatif, format vérifié |
| Description | facultative |

Le système enregistre l'événement, les champs visibles par défaut pour RH et Technique, et un log.
**Aucune affectation à ce stade** : il n'y a pas encore de candidats.

## 3. Quand l'affectation se lance

- import d'un CSV ;
- ajout, modification ou retrait d'un sélecteur ;
- enregistrement de la configuration ;
- boutons « Compléter les affectations » et « Mettre toutes les capacités en automatique ».

Jamais sur un événement clôturé.

## 4. Algorithme

RH et Technique sont traités **séparément**. Seuls les sélecteurs actifs participent.

**Remplissage** (toujours) :

1. Chaque candidat reçoit un 1er évaluateur avant qu'un autre en reçoive un 2e.
2. Les candidats les moins couverts passent en premier.
3. Le sélecteur choisi n'a pas déjà ce candidat et a de la place. Priorité à celui qui a le plus de places libres (en automatique : le moins chargé).

**Rééquilibrage** (seulement **tant qu'aucune évaluation n'existe**) :

| Avant le remplissage | Après le remplissage |
|---|---|
| retirer le surplus d'évaluateurs | si des places restent bloquées, refaire la répartition à zéro |
| respecter les capacités réduites | déplacer des candidats des plus chargés vers les moins chargés (écart ≥ 2) |

Dès la première évaluation, le système **ajoute seulement** : rien n'est retiré ni déplacé.

**Capacité** : nombre maximum de candidats par sélecteur. Vide = automatique (sans limite).

## 5. Exemple

3 candidats, 2 RH + 1 Technique requis. RH : A, B, C. Technique : D.

| Candidat | RH | Technique |
|---|---|---|
| 1 | A, B | D |
| 2 | B, C | D |
| 3 | A, C | D |

Chaque RH a 2 candidats.

## 6. Protections

Une opération refusée est **entièrement annulée** (transaction).

| Action | Refusée si |
|---|---|
| Import CSV | une candidature n'aurait pas tous ses évaluateurs |
| Configuration / capacité | elle augmente le nombre d'évaluateurs manquants |
| Capacité (sélection commencée) | inférieure au nombre déjà affecté |
| Retrait d'un sélecteur (avant évaluation) | pas de remplaçant possible |
| Retrait d'un sélecteur (après évaluation) | jamais : simple avertissement |

Ces protections ne couvrent pas la désactivation ou le changement de rôle depuis la page Utilisateurs.

## 7. Code

| Fichier | Rôle |
|---|---|
| `src/app/api/events/route.ts` | création |
| `src/lib/assignment-plan.ts` | algorithme (sans base de données) |
| `src/lib/assignments.ts` | lecture et écriture en base |
| `src/lib/assignment-guard.ts` | refus en cas de manque |
| `src/app/api/candidates/import/route.ts` | import CSV |

> L'affectation manuelle n'est pas implémentée.
