# TUNNEL VISION

Un jeu d'arcade 3D façon *Super Hexagon*, en **Three.js**. Le vaisseau est fixe en
bas d'un tunnel néon qui défile ; tu fais **tourner le tunnel** pour amener une
face libre devant toi et esquiver les obstacles. Objectif : **réparer le tunnel**
en ramassant 3 pièces de réparation.

![Vaisseau](../image.png)

## 🎮 Jouer

Ouvre simplement **`index.html`** dans un navigateur récent.

> Three.js (r128) est chargé via CDN → une connexion internet est requise au
> premier lancement. Aucune installation, aucun build, aucun serveur : le jeu
> tourne directement en `file://`.

## 🕹️ Contrôles

| Action | Touches | Tactile / souris |
|--------|---------|------------------|
| Tourner le tunnel à gauche | `←`  ·  `A` / `Q` | tap moitié **gauche** de l'écran |
| Tourner le tunnel à droite | `→`  ·  `D` | tap moitié **droite** de l'écran |
| Démarrer / rejouer | n'importe quelle touche, ou le bouton **▶ JOUER** | clic |

## 🎯 But du jeu

- **Esquive** les barrières néon en alignant une face libre devant le vaisseau.
- **Répare le tunnel** : ramasse **3 pièces violettes** (◆) — elles apparaissent
  une à une, et une nouvelle réapparaît si tu en rates une. À **3/3**, tu gagnes :
  écran *TUNNEL RÉPARÉ !*.
- Une **collision** = game over.
- Le tunnel gagne des **faces** au fil du temps (3 → 8), augmentant la difficulté.

### Collectables

| Pièce | Couleur | Effet |
|-------|---------|-------|
| ◈ Pièce d'or | doré | +50 points |
| ◆ Gemme | mint | **Boost 7 s** : vitesse ×1.8, score ×2, *barrel roll* du décor + invincibilité |
| ◆ Pièce de réparation | violet | +1 réparation (3 pour gagner) |

### Score

`score = temps × 10 (×2 pendant un boost) + pièces d'or`. Le meilleur score est
conservé localement (`localStorage`).

## 🧩 Architecture

Pas de bundler ni d'ES modules (volontaire, pour fonctionner en `file://` sous
Windows) : chaque fichier est un `<script>` qui expose un global. **`config.js`
est chargé en premier, `main.js` en dernier.**

```
tunnel-game/
├── index.html          # DOM, styles (HUD + menu/overlays), chargement des scripts
├── js/
│   ├── config.js       # CONFIG (constantes) + Game (état global) + helpers géométriques
│   ├── tunnel.js       # géométrie wireframe du tunnel + défilement des anneaux + morph N→N+1
│   ├── ship.js         # vaisseau 3D (modèle néon d'après image.png)
│   ├── controls.js     # entrées clavier / tactile → Game.step
│   ├── obstacles.js    # barrières néon, vagues esquivables
│   ├── coins.js        # pièces d'or (points)
│   ├── boost.js        # bonus de vitesse (gemme mint)
│   ├── repairs.js      # pièces de réparation (condition de victoire)
│   ├── collision.js    # détection de collision vaisseau / obstacle
│   ├── ui.js           # HUD, menu, écrans game over / victoire
│   └── main.js         # orchestrateur : scène, caméra, boucle de jeu, machine à états
└── audio/              # ressources audio
```

### Convention géométrique

L'axe du tunnel est `Z`. La face `i` (parmi `N`) a son centre à l'angle
`faceCenterAngle(i, N) = i·(2π/N) − π/2`, donc la **face 0 est en bas**, là où se
trouve le vaisseau. Le vaisseau ne bouge pas : c'est le tunnel (et les obstacles,
pièces, etc.) qui tournent via `group.rotation.z = Game.rotation`. La collision
est **logique** (basée sur `Game.step`), indépendante de la rotation visuelle.

## ⚙️ Réglages rapides (`js/config.js`)

| Constante | Rôle |
|-----------|------|
| `R`, `DEPTH`, `RING_SPACING` | dimensions du tunnel |
| `BASE_SPEED`, `ACCEL` | vitesse et montée en difficulté |
| `REPAIR_TARGET` | nombre de réparations pour gagner (3) |
| `REPAIR_SPAWN_INTERVAL` | fréquence d'apparition des pièces de réparation |
| `BOOST_DURATION`, `BOOST_SPEED_MULT`, `BOOST_SCORE_MULT` | paramètres du boost |
| `BOOST_ROLL_MAX`, `BOOST_ROLL_STOP` | barrel roll pendant le boost |
| `COIN_VALUE`, `COIN_SPAWN_INTERVAL` | pièces d'or |
| `facesForTime(t)` | nombre de faces selon le temps écoulé |

## 🛠️ Développement

Le projet est en JavaScript pur (pas de dépendances locales). Pour vérifier la
syntaxe d'un module :

```bash
node --check js/main.js
```

---

*Style néon / wireframe — fait avec Three.js.*
