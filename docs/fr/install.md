---
icon: lucide/rocket
---

# Prise en main

## Prérequis

- **Python 3** (bibliothèque standard uniquement) pour le petit serveur local.
- Un **navigateur récent avec WebGL 2** : Chrome, Edge ou Firefox. Chrome ou Edge sont conseillés pour l'export
  MP4 (WebCodecs).
- Une **connexion Internet au premier chargement** : three.js (et, pour les films, les encodeurs MP4 et GIF) sont chargés
  depuis le CDN jsDelivr, puis gardés en cache par le navigateur.

Rien à compiler ni à installer.

```bash
git clone https://github.com/rprat-pro/exaDEM-visu.git
cd exaDEM-visu
```

## Lancer sur une simulation

Passer le **dossier du calcul** exaDEM (celui qui contient `ParaviewOutputFiles/` et/ou `CheckpointFiles/`) :

```bash
python3 serve.py ~/build-exaDEM/rotating_drum/PolyhedraRotatingDrumMixteDir
```

```text
Données : /home/moi/build-exaDEM/rotating_drum/PolyhedraRotatingDrumMixteDir (106 fichiers)
Visualiseur : http://localhost:8000/   (Ctrl+C pour arrêter)
```

Ouvrir <http://localhost:8000/> (le serveur essaie de l'ouvrir tout seul).

!!! tip "Quel dossier ?"
    Si on passe `ParaviewOutputFiles` ou `CheckpointFiles`, le serveur sert automatiquement le dossier parent,
    pour avoir à la fois les sorties ParaView, les dumps et le fichier de formes.

### Options du serveur

| Option | Défaut | Rôle |
|---|---|---|
| `--port` | `8000` | port HTTP |
| `--host` | `127.0.0.1` | adresse d'écoute (`0.0.0.0` pour y accéder depuis une autre machine — les données sont alors exposées sur le réseau) |
| `--no-browser` | — | ne pas ouvrir de navigateur |
| `--verbose` | — | journaliser chaque requête HTTP |

### Sans le serveur

Lancer `python3 serve.py` sans argument (ou ouvrir la page servie depuis n'importe où) : un écran d'accueil
permet de **choisir un dossier** ou de le **glisser-déposer** sur la page. Les fichiers sont alors lus
directement par le navigateur.

## Premiers pas

<figure markdown="span">
  ![Écran d'accueil avec les touches](images/help.png){ width="800" }
</figure>

1. **Cliquer** dans la vue : la souris est capturée et on pilote la caméra.
2. Voler avec ++z++ ++q++ ++s++ ++d++ (AZERTY) ou ++w++ ++a++ ++s++ ++d++ (QWERTY), ++space++ pour monter,
   ++c++ pour descendre, ++shift++ pour sprinter, molette pour la vitesse.
3. Avancer dans le temps avec ++arrow-left++ / ++arrow-right++, lecture avec ++p++.
4. Viser une particule avec le viseur : ses champs s'affichent. Clic pour la sélectionner, ++v++ pour la suivre.
5. ++escape++ libère la souris pour utiliser le panneau *Réglages* à droite.

La liste complète des touches est dans [Interface et commandes](interface.md).

### Sous WSL

Le serveur tourne dans WSL et la page s'ouvre dans le navigateur Windows : `http://localhost:8000/` est
redirigé automatiquement par WSL 2. Si le navigateur ne s'ouvre pas tout seul, copier l'URL affichée par
`serve.py`.
