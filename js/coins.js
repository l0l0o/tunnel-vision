/* =========================================================================
   coins.js  —  Pièces collectibles néon (or) du tunnel.
   Expose window.Coins. Les pièces sont des ENFANTS de Coins.group
   (placées à leur angle de face LOCAL) ; la rotation du tunnel est gérée
   par main.js via Coins.group.rotation.z = Game.rotation chaque frame.
   Ne gère donc PAS la rotation globale ici.
   ========================================================================= */

window.Coins = (function () {
  const C = window.CONFIG;

  // -------------------------------------------------------------------------
  // État du module.
  // -------------------------------------------------------------------------
  const Coins = {
    group: null,   // THREE.Group, parent de toutes les pièces
    list:  [],     // [{ mesh, face }, ...] pièces actives
    _timer: 0      // compte à rebours avant le prochain spawn (s)
  };

  // -------------------------------------------------------------------------
  // Intervalle de spawn : base + jitter aléatoire ±30%.
  // -------------------------------------------------------------------------
  function spawnInterval() {
    const jitter = 1 + (Math.random() * 2 - 1) * 0.30; // facteur dans [0.7 ; 1.3]
    return C.COIN_SPAWN_INTERVAL * jitter;
  }

  // -------------------------------------------------------------------------
  // Dispose proprement un mesh : géométrie + matériau + enfants.
  // Imite disposeMesh de obstacles.js.
  // -------------------------------------------------------------------------
  function disposeMesh(mesh) {
    mesh.traverse(function (child) {
      if (child.geometry) child.geometry.dispose();
      if (child.material) child.material.dispose();
    });
  }

  // -------------------------------------------------------------------------
  // Création visuelle d'une pièce (anneau + éclat néon doré).
  // Forme : THREE.TorusGeometry (anneau) visible de face côté caméra.
  // Un LineSegments EdgesGeometry donne l'éclat néon.
  // -------------------------------------------------------------------------
  function makeCoinMesh(angle) {
    // Géométrie de l'anneau.
    const geom = new THREE.TorusGeometry(0.55, 0.16, 8, 20);

    // Corps semi-transparent or.
    const mat = new THREE.MeshBasicMaterial({
      color: C.colors.coin,
      transparent: true,
      opacity: 0.75,
      fog: true
    });
    const mesh = new THREE.Mesh(geom, mat);

    // Éclat néon : arêtes plus claires.
    const edgesGeom = new THREE.EdgesGeometry(geom);
    const edgesMat  = new THREE.LineBasicMaterial({
      color: C.colors.coinEdge,
      fog: true
    });
    const edges = new THREE.LineSegments(edgesGeom, edgesMat);
    mesh.add(edges); // les arêtes suivent le mesh

    // Placement radial : légèrement à l'intérieur du rayon du tunnel,
    // centré sur la face (même convention que makeObstacle dans obstacles.js).
    const r = C.R - 1.0;
    mesh.position.set(
      Math.cos(angle) * r,
      Math.sin(angle) * r,
      C.SPAWN_Z
    );

    // Le Torus est par défaut dans le plan XY (face visible depuis Z+).
    // On l'oriente pour qu'il soit dans le plan perpendiculaire au rayon
    // (lisible depuis la caméra au fond du tunnel).
    // rotation.x = π/2 → plan YZ → visible de face depuis -Z (la caméra).
    mesh.rotation.x = Math.PI / 2;

    return mesh;
  }

  // -------------------------------------------------------------------------
  // Détermine si une face i est "libre" au point de spawn.
  // Une face est occupée s'il existe un obstacle dans Obstacles.list dont
  // |obstacle.z - SPAWN_Z| <= BAND et dont la face == i.
  // -------------------------------------------------------------------------
  const SPAWN_BAND = 8; // demi-largeur de la bande de vérification au spawn

  function freeFacesAtSpawn(N) {
    const occupied = new Set();

    if (window.Obstacles && window.Obstacles.list) {
      const list = window.Obstacles.list;
      for (let k = 0; k < list.length; k++) {
        const o = list[k];
        if (Math.abs(o.mesh.position.z - C.SPAWN_Z) <= SPAWN_BAND) {
          occupied.add(o.face);
        }
      }
    }

    // Faces actuellement occupées par une AUTRE pièce dans la même bande.
    for (let k = 0; k < Coins.list.length; k++) {
      const p = Coins.list[k];
      if (Math.abs(p.mesh.position.z - C.SPAWN_Z) <= SPAWN_BAND) {
        occupied.add(p.face);
      }
    }

    const free = [];
    for (let i = 0; i < N; i++) {
      if (!occupied.has(i)) free.push(i);
    }
    return free;
  }

  // -------------------------------------------------------------------------
  // Spawn d'UNE pièce sur une face libre (si possible).
  // -------------------------------------------------------------------------
  function spawnCoin() {
    const N = Game.N;
    const free = freeFacesAtSpawn(N);

    if (free.length === 0) return; // aucune face libre : on attend le prochain cycle

    // Choisit une face libre au hasard.
    const face  = free[Math.floor(Math.random() * free.length)];
    const angle = window.faceCenterAngle(face, N);

    const mesh = makeCoinMesh(angle);
    mesh.userData.face = face;

    Coins.group.add(mesh);
    Coins.list.push({ mesh: mesh, face: face });
  }

  // -------------------------------------------------------------------------
  // init — Crée le groupe, réinitialise la liste et arme le timer.
  // -------------------------------------------------------------------------
  Coins.init = function (scene) {
    Coins.group = new THREE.Group();
    scene.add(Coins.group);
    Coins.list  = [];
    Coins._timer = spawnInterval(); // premier spawn après un intervalle
  };

  // -------------------------------------------------------------------------
  // update(dt) — Appelé chaque frame par main.js.
  // Retourne le nombre de pièces ramassées pendant cette frame (entier >= 0).
  // -------------------------------------------------------------------------
  Coins.update = function (dt) {
    let collected = 0;
    const advance = Game.speed * dt;

    // Parcours en sens inverse pour splice sûr.
    for (let k = Coins.list.length - 1; k >= 0; k--) {
      const piece = Coins.list[k];
      const mesh  = piece.mesh;

      // --- Avancée vers le vaisseau ---
      mesh.position.z += advance;

      // --- Rotation visuelle "pièce qui tourne" autour de Y ---
      // On utilise mesh.rotation.y pour l'effet de rotation propre.
      // (mesh.rotation.x est déjà fixé pour l'orientation, on tourne autour de Z global
      //  en modifiant rotation.z de l'objet, ce qui donne un effet de spin lisible.)
      mesh.rotation.z += C.COIN_SPIN * dt;

      // --- RAMASSAGE ---
      // La pièce est ramassée si :
      //  1. Son Z est dans la fenêtre de collision autour du vaisseau.
      //  2. Sa face est alignée avec le vaisseau (le joueur est dessus).
      const inWindow = (mesh.position.z >= C.SHIP_Z - C.COLLISION_HALF) &&
                       (mesh.position.z <= C.SHIP_Z + C.COLLISION_HALF);

      if (inWindow && window.faceIsAtShip(piece.face)) {
        // Ramassage !
        Coins.group.remove(mesh);
        disposeMesh(mesh);
        Coins.list.splice(k, 1);
        collected += 1;
        continue; // passe à la pièce suivante
      }

      // --- SUPPRESSION des pièces ratées (passées derrière la caméra) ---
      if (mesh.position.z > C.REMOVE_Z) {
        Coins.group.remove(mesh);
        disposeMesh(mesh);
        Coins.list.splice(k, 1);
      }
    }

    // --- Timer de SPAWN ---
    Coins._timer -= dt;
    if (Coins._timer <= 0) {
      spawnCoin();
      Coins._timer += spawnInterval(); // réarme (compense le dépassement)
      if (Coins._timer <= 0) Coins._timer = spawnInterval();
    }

    // Retourne le nombre de pièces ramassées cette frame.
    return collected;
  };

  // -------------------------------------------------------------------------
  // clear() — Retire et dispose TOUTES les pièces, vide la liste, réarme le
  // timer. Appelé par main.js quand N change (transition de difficulté).
  // -------------------------------------------------------------------------
  Coins.clear = function () {
    for (let k = 0; k < Coins.list.length; k++) {
      const mesh = Coins.list[k].mesh;
      if (Coins.group) Coins.group.remove(mesh);
      disposeMesh(mesh);
    }
    Coins.list   = [];
    Coins._timer = spawnInterval(); // réarme pour la prochaine vague
  };

  return Coins;
})();
