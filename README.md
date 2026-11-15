# ⚡ Winter Arc — Suivi Phase 3 (S17–S24)

Application web mobile-first (**PWA**) dédiée à la saisie rapide en salle de sport, synchronisée en temps réel avec le classeur Google Sheets **Suivi_Phase3_WinterArc_Enrique**.

## Fonctionnalités Clés

- **Ergonomie Gym-First sur Mobile (Offline-First)** :
  - Mode **Saisie Hybride** : boutons tactiles `+/-` et sélecteur RPE rapide par défaut, avec volet **« Détail série par série »** dépliable à la demande.
  - **Chronomètre de repos flottant horodaté** (`60s` à `120s`) : se déclenche automatiquement dès la validation d'une série ou d'un exercice, résiste à la mise en veille du téléphone et sonne + vibre à `00:00`.
  - **Timers de routines guidées** : Échauffement genou analgésique (6 min — Chaise au mur 60° + Tibialis) et Routine posturale (8 min — Psoas, Dead Bug / Bird-Dog) + chrono isométrique `45s` pour le Spanish Squat.
- **Protocole Quads « Osgood-Proof » Dynamique** :
  - Check douleur genou `0–10` avant les séances Mardi & Vendredi avec adaptation automatique des cibles (`-20%` si score 3–4, alerte substitution si score ≥ 5).
- **Analytics & Surcharge Progressive** :
  - Suggestions de charge intelligentes basées sur votre performance `S-1` et le RPE ressenti.
  - Calcul continu du **1RM estimé (Epley)**, suivi du tonnage hebdomadaire (S17–S24 dont S24 Deload à 70 séries), volume effectif par muscle et courbes biométriques (poids / tour de taille).
- **Pont Google Sheets (`apps-script/Code.gs`)** :
  - Synchronisation bidirectionnelle sécurisée par code PIN, avec file d'attente hors-ligne en cas d'absence de réseau à la salle.

## Développement local

```bash
npm install
npm test
npm run dev
```

## Déploiement

Le dépôt est configuré avec GitHub Actions (`.github/workflows/deploy.yml`) pour tester, builder et déployer automatiquement sur **GitHub Pages** à chaque push sur `main`.
