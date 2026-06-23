/* =========================================================================
   obstacles.js  —  Barrières néon (wireframe) du tunnel.
   Expose window.Obstacles. Les obstacles sont des ENFANTS de Obstacles.group
   (placés à leur angle de face LOCAL) ; la rotation du tunnel est gérée par
   main.js via Obstacles.group.rotation.z. Ne gère donc PAS la rotation ici.
   ========================================================================= */

window.Obstacles = (function () {
  const C = window.CONFIG;

  // État du module.
  const Obstacles = {
    group: null,   // THREE.Group, parent de tous les obstacles
    list: [],      // [{ mesh, face }, ...] obstacles actifs
    _timer: 0      // compte à rebours avant la prochaine vague (s)
  };

  // Profondeur (épaisseur Z) d'un obstacle. Doit rester en phase avec makeObstacle.
  const OBSTACLE_DEPTH = 3.5;

  // Demi-épaisseur d'une "bande" de collision en Z.
  // Une bande centrée sur z = [z - D, z + D]. Deux obstacles dont les bandes
  // se chevauchent sont considérés "simultanés" pour l'invariant d'esquive.
  // D = (profondeur/2) + COLLISION_HALF + marge.
  const D = OBSTACLE_DEPTH / 2 + C.COLLISION_HALF + 1.0;

  /* --------------------------------------------------------------------- */
  /* Initialisation                                                        */
  /* --------------------------------------------------------------------- */
  Obstacles.init = function (scene) {
    Obstacles.group = new THREE.Group();
    scene.add(Obstacles.group);
    Obstacles.list = [];
    Obstacles._timer = spawnInterval();   // premier spawn après un intervalle
  };

  /* --------------------------------------------------------------------- */
  /* Intervalle de BASE : interpole de BASE vers MIN selon Game.elapsed.    */
  /* Plein effet atteint vers ~70 s de jeu.                                 */
  /* --------------------------------------------------------------------- */
  function baseInterval() {
    const t = Math.min(1, Game.elapsed / 70);
    return C.BASE_SPAWN_INTERVAL +
           (C.MIN_SPAWN_INTERVAL - C.BASE_SPAWN_INTERVAL) * t;
  }

  /* --------------------------------------------------------------------- */
  /* Intervalle réel entre deux mini-vagues : base + jitter aléatoire ±30%. */
  /* --------------------------------------------------------------------- */
  function spawnInterval() {
    const jitter = 1 + (Math.random() * 2 - 1) * 0.30; // facteur dans [0.7 ; 1.3]
    return baseInterval() * jitter;
  }

  /* --------------------------------------------------------------------- */
  /* Création d'un obstacle (barrière néon) pour la face i.                 */
  /* --------------------------------------------------------------------- */
  function makeObstacle(i, zStart) {
    const N = Game.N;
    const angle = window.faceCenterAngle(i, N);
    if (zStart === undefined) zStart = C.SPAWN_Z;

    // Dimensions du panneau collé à la face.
    const width  = 2 * C.R * Math.sin(Math.PI / N) * 0.92; // largeur tangentielle
    const height = 2;                                       // hauteur radiale
    const depth  = 3.5;                                     // épaisseur en Z

    const geom = new THREE.BoxGeometry(width, height, depth);

    // Corps sombre/semi-transparent.
    const mat = new THREE.MeshBasicMaterial({
      color: C.colors.obstacle,
      transparent: true,
      opacity: 0.35,
      fog: true
    });
    const mesh = new THREE.Mesh(geom, mat);

    // Arêtes vives (look néon).
    const edgesGeom = new THREE.EdgesGeometry(geom);
    const edgesMat = new THREE.LineBasicMaterial({
      color: C.colors.obstacleEdge,
      fog: true
    });
    const edges = new THREE.LineSegments(edgesGeom, edgesMat);
    mesh.add(edges); // les arêtes suivent le mesh

    // Placement : à l'angle de la face, légèrement à l'intérieur du rayon.
    const r = C.R - 1.0;
    mesh.position.set(
      Math.cos(angle) * r,
      Math.sin(angle) * r,
      zStart
    );
    // Orientation : largeur tangente au tunnel (perpendiculaire au rayon).
    mesh.rotation.z = angle + Math.PI / 2;

    // Indice de face requis par le module de collision.
    mesh.userData.face = i;

    return mesh;
  }

  /* --------------------------------------------------------------------- */
  /* INVARIANT D'ESQUIVABILITÉ.                                             */
  /* Pour un Z candidat, renvoie l'ensemble (Set) des faces déjà bloquées   */
  /* dans la bande [z - D, z + D]. On parcourt à la fois les obstacles      */
  /* actifs (Obstacles.list) ET ceux déjà choisis pour la mini-vague        */
  /* courante (passés via 'pending').                                       */
  /* --------------------------------------------------------------------- */
  function blockedFacesInBand(z, pending) {
    const blocked = new Set();

    for (let k = 0; k < Obstacles.list.length; k++) {
      const o = Obstacles.list[k];
      if (Math.abs(o.mesh.position.z - z) <= 2 * D) blocked.add(o.face);
    }
    for (let k = 0; k < pending.length; k++) {
      const p = pending[k];
      if (Math.abs(p.z - z) <= 2 * D) blocked.add(p.face);
    }
    return blocked;
  }

  /* --------------------------------------------------------------------- */
  /* Spawn d'une MINI-VAGUE : 1 à 3 obstacles, DÉLIÉS en Z et sur des faces */
  /* différentes. Garantit qu'à tout instant il reste >= 1 face libre dans  */
  /* chaque bande de collision (invariant d'esquivabilité).                 */
  /* --------------------------------------------------------------------- */
  function spawnWave() {
    const N = Game.N;
    if (N < 2) return; // impossible de bloquer sans tout fermer

    // Difficulté : progresse de ~0 à ~1 sur ~70 s.
    const diff = Math.min(1, Game.elapsed / 70);

    // Taille de la mini-vague : tend vers 1 au début, 2-3 plus tard. Borné à 3.
    // borne haute = 1 (+1 vers 25 s) (+1 vers 50 s), max 3 — et jamais > N-1.
    let maxCount = 1 + Math.floor(diff * 2);            // 1, 2 ou 3
    maxCount = Math.min(3, maxCount, N - 1);
    const count = 1 + Math.floor(Math.random() * maxCount); // 1..maxCount

    // Écart minimal en Z entre deux obstacles sur des faces différentes :
    // ~0.2 s de temps de réaction converti en distance (le temps de tourner d'un cran).
    const minGapZ = Math.max(2 * D, Game.speed * 0.2);

    // Obstacles retenus pour CETTE mini-vague (positions Z + faces).
    const pending = [];
    let prevZ = C.SPAWN_Z; // le 1er obstacle part exactement à SPAWN_Z

    for (let k = 0; k < count; k++) {
      // Z délié : le 1er à SPAWN_Z, les suivants décalés PLUS LOIN (Z plus négatif).
      // Offset aléatoire 8..22, et au minimum minGapZ pour laisser le temps de tourner.
      let z;
      if (k === 0) {
        z = C.SPAWN_Z;
      } else {
        const off = Math.max(minGapZ, 8 + Math.random() * 14);
        z = prevZ - off;
      }

      // Choix d'une face LIBRE dans la bande autour de z, sans jamais
      // bloquer la dernière face libre. Si impossible, on repousse en Z.
      let placed = false;
      for (let attempt = 0; attempt < 6 && !placed; attempt++) {
        const blocked = blockedFacesInBand(z, pending);

        // Liste des faces encore libres dans cette bande.
        const free = [];
        for (let f = 0; f < N; f++) if (!blocked.has(f)) free.push(f);

        // Si ajouter un obstacle ne laisserait plus aucune face libre,
        // on n'ajoute PAS dans cette bande : on repousse plus loin.
        if (free.length >= 2) {
          const face = free[Math.floor(Math.random() * free.length)];
          pending.push({ face: face, z: z });
          prevZ = z;
          placed = true;
        } else {
          // Bande saturée (1 seule face libre) : on décale plus loin en Z.
          z -= minGapZ;
        }
      }
      // Sécurité : si on n'a pas pu placer après plusieurs essais, on abandonne
      // cet obstacle (l'esquivabilité prime sur le nombre).
    }

    // Matérialise les obstacles retenus.
    for (let k = 0; k < pending.length; k++) {
      const p = pending[k];
      const mesh = makeObstacle(p.face, p.z);
      Obstacles.group.add(mesh);
      Obstacles.list.push({ mesh: mesh, face: p.face });
    }
  }

  /* --------------------------------------------------------------------- */
  /* Dispose proprement un mesh (géométrie + matériau + arêtes enfants).    */
  /* --------------------------------------------------------------------- */
  function disposeMesh(mesh) {
    mesh.traverse(function (child) {
      if (child.geometry) child.geometry.dispose();
      if (child.material) child.material.dispose();
    });
  }

  /* --------------------------------------------------------------------- */
  /* Mise à jour : avancée, suppression, timer de spawn.                    */
  /* --------------------------------------------------------------------- */
  Obstacles.update = function (dt) {
    const advance = Game.speed * dt;

    // Avancée + suppression (parcours en sens inverse pour splice sûr).
    for (let k = Obstacles.list.length - 1; k >= 0; k--) {
      const o = Obstacles.list[k];
      o.mesh.position.z += advance;

      if (o.mesh.position.z > C.REMOVE_Z) {
        Obstacles.group.remove(o.mesh);
        disposeMesh(o.mesh);
        Obstacles.list.splice(k, 1);
      }
    }

    // Timer de spawn.
    Obstacles._timer -= dt;
    if (Obstacles._timer <= 0) {
      spawnWave();
      Obstacles._timer += spawnInterval(); // réarme (compense le dépassement)
      if (Obstacles._timer <= 0) Obstacles._timer = spawnInterval();
    }
  };

  /* --------------------------------------------------------------------- */
  /* Nettoyage total (appelé quand N change).                              */
  /* --------------------------------------------------------------------- */
  Obstacles.clear = function () {
    for (let k = 0; k < Obstacles.list.length; k++) {
      const mesh = Obstacles.list[k].mesh;
      if (Obstacles.group) Obstacles.group.remove(mesh);
      disposeMesh(mesh);
    }
    Obstacles.list = [];
    Obstacles._timer = spawnInterval();
  };

  return Obstacles;
})();
