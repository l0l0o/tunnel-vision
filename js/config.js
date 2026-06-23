/* =========================================================================
   config.js  —  Constantes et état global partagés par TOUS les modules.
   Chargé EN PREMIER. Tout est exposé sur window.
   ========================================================================= */

window.CONFIG = {
  // --- Géométrie ---
  R: 7,                  // rayon du tunnel (distance axe -> face)
  DEPTH: 130,            // longueur visible du tunnel (en Z négatif)
  RING_SPACING: 6.5,     // espacement des anneaux wireframe le long de Z

  // --- Positions clés en Z ---
  SPAWN_Z: -130,         // où apparaissent les obstacles (loin)
  REMOVE_Z: 18,          // au-delà (devant la caméra) on supprime l'obstacle
  SHIP_Z: 0,             // le vaisseau est fixe à Z = 0
  COLLISION_HALF: 2.4,   // demi-fenêtre en Z autour du vaisseau pour la collision

  // --- Victoire : réparer le tunnel ---
  REPAIR_TARGET: 3,            // nb de pièces de réparation à ramasser pour gagner
  REPAIR_SPAWN_INTERVAL: 9,    // intervalle de base d'apparition d'une pièce de réparation (s)
  REPAIR_SPIN: 1.4,            // vitesse de rotation visuelle de la pièce (rad/s)

  // --- Difficulté ---
  BASE_SPEED: 34,        // vitesse initiale des obstacles (unités/s)
  ACCEL: 1.6,            // accélération (unités/s ajoutées par seconde de jeu)
  BASE_SPAWN_INTERVAL: 1.5,  // intervalle de spawn initial (s)
  MIN_SPAWN_INTERVAL: 0.55,  // intervalle minimal (s)

  // --- Feel ---
  ROT_LERP: 13,          // vitesse d'interpolation de la rotation (plus grand = plus sec)

  // --- Couleurs (style néon) ---
  colors: {
    bg:            0x05060d,
    tunnelA:       0x00e5ff, // cyan  (faces paires)
    tunnelB:       0xff2bd6, // magenta (faces impaires)
    ring:          0x1b6f8c, // anneaux (plus discret)
    obstacle:      0xff3b3b, // corps de l'obstacle
    obstacleEdge:  0xffd000, // arêtes de l'obstacle
    ship:          0x9dff00, // vaisseau
    activeLane:    0xffffff, // surbrillance de la face active (en bas)
    coin:          0xffd23f, // pièces (or)
    coinEdge:      0xfff6c2, // éclat des pièces
    boost:         0x00ffa3, // bonus de vitesse (gemme mint)
    boostEdge:     0xffffff, // éclat du bonus
    repair:        0xb14bff, // pièce de réparation (violet)
    repairEdge:    0xe9c2ff  // éclat de la pièce de réparation
  },

  // --- Pièces (collectibles) ---
  COIN_VALUE: 50,            // points gagnés par pièce ramassée
  COIN_SPAWN_INTERVAL: 2.4,  // intervalle de base entre pièces (s)
  COIN_SPIN: 2.4,            // vitesse de rotation visuelle des pièces (rad/s)

  // --- Bonus de vitesse (boost) ---
  BOOST_DURATION: 7,         // durée du boost une fois ramassé (s)
  BOOST_SPEED_MULT: 1.8,     // multiplicateur de vitesse pendant le boost
  BOOST_SCORE_MULT: 2,       // multiplicateur du gain de score (temps) pendant le boost
  BOOST_SPAWN_INTERVAL: 12,  // intervalle de base entre apparitions de boost (s)
  BOOST_SPIN: 1.8,           // vitesse de rotation visuelle de la gemme (rad/s)
  BOOST_FOV: 88,             // FOV caméra pendant le boost (effet de warp ; 72 au repos)
  BOOST_ROLL_MAX: 6.0,       // vitesse max du roll caméra (barrel roll) pendant le boost (rad/s)
  BOOST_ROLL_STOP: 2.0,      // s restantes de boost où le roll atteint 0 (ralentit avant la fin)

  // --- Transition lors de l'ajout d'une face ---
  MORPH_DURATION: 0.55,      // durée du morph N -> N+1 (s)
  // Fente entre faces : fraction de la demi-largeur d'une face retirée de
  // CHAQUE côté pour créer un gap visible aux arêtes. 0 = pas de gap.
  FACE_GAP: 0.13,

  // Nombre de faces en fonction du temps écoulé (commence à 3, augmente).
  facesForTime(t) {
    if (t < 15)  return 3;
    if (t < 32)  return 4;
    if (t < 52)  return 5;
    if (t < 75)  return 6;
    if (t < 100) return 7;
    return 8;
  }
};

/* État mutable global du jeu. Lu/écrit par main.js, lu par les autres modules. */
window.Game = {
  N: 3,                          // nombre de faces courant
  step: 0,                       // nombre de crans de rotation (entier, +/-)
  rotation: 0,                   // rotation courante en radians (interpolée)
  faceAngle: (2 * Math.PI / 3),  // 2π/N
  elapsed: 0,                    // temps de jeu écoulé (s)
  speed: 34,                     // vitesse courante des obstacles
  running: false,                // partie en cours ?
  transitioning: false,          // morph d'ajout de face en cours ?
  coins: 0,                      // nombre de pièces ramassées
  coinScore: 0,                  // points issus des pièces (coins * COIN_VALUE)
  boostTime: 0,                  // temps de boost restant (s) ; 0 = pas de boost
  boostScore: 0,                 // points bonus accumulés grâce au boost
  repairs: 0,                    // pièces de réparation ramassées (victoire à REPAIR_TARGET)
  score: 0
};

/* ---- Helpers de géométrie partagés (CONTRAT commun à tous les modules) ----

   Convention angulaire :
   - L'axe du tunnel est Z. Les faces sont réparties autour de Z.
   - La face i a pour angle de CENTRE : i*(2π/N) - π/2
     => la face 0 est en BAS (-π/2), là où se trouve le vaisseau.
   - Le vaisseau est FIXE en bas (angle -π/2). C'est le tunnel (et les
     obstacles) qui tournent : on applique Game.rotation à leurs groupes.

   Collision :
   - Un obstacle "appartient" à une face i (mesh.userData.face = i).
   - Il menace le vaisseau quand, après rotation par 'step' crans :
        ((i + Game.step) mod N) === 0
     ET que son Z est dans la fenêtre [SHIP_Z - HALF, SHIP_Z + HALF].
*/

// Angle (radians) du centre de la face i pour un tunnel à N faces.
window.faceCenterAngle = function (i, N) {
  return i * (2 * Math.PI / N) - Math.PI / 2;
};

// Indice de la face actuellement EN BAS (devant le vaisseau) selon le step.
window.activeBottomFace = function () {
  return ((-Game.step) % Game.N + Game.N) % Game.N;
};

// Une face i est-elle alignée avec le vaisseau (en bas) au step courant ?
window.faceIsAtShip = function (i) {
  return (((i + Game.step) % Game.N) + Game.N) % Game.N === 0;
};
