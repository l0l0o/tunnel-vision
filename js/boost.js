/* =========================================================================
   boost.js  —  Bonus de vitesse collectible (gemme octaédrique néon mint).
   Ramassé comme une pièce (face alignée + fenêtre Z), il déclenche un boost :
   le jeu accélère pendant CONFIG.BOOST_DURATION secondes et le gain de score
   (temps) est multiplié. La logique d'activation/timer vit dans main.js ;
   ce module ne gère QUE le spawn, le déplacement et le ramassage.

   Même convention que coins.js : les gemmes sont enfants de Boosts.group,
   placées à leur angle de face LOCAL ; main.js applique la rotation du tunnel
   via Boosts.group.rotation.z = Game.rotation chaque frame.
   ========================================================================= */

window.Boosts = (function () {
  const C = window.CONFIG;

  const Boosts = {
    group: null,   // THREE.Group, parent de toutes les gemmes
    list:  [],     // [{ mesh, face }, ...]
    _timer: 0      // compte à rebours avant le prochain spawn (s)
  };

  // Intervalle de spawn : base + jitter ±30%.
  function spawnInterval() {
    const jitter = 1 + (Math.random() * 2 - 1) * 0.30; // [0.7 ; 1.3]
    return C.BOOST_SPAWN_INTERVAL * jitter;
  }

  function disposeMesh(mesh) {
    mesh.traverse(function (child) {
      if (child.geometry) child.geometry.dispose();
      if (child.material) child.material.dispose();
    });
  }

  // Gemme : octaèdre semi-transparent + arêtes néon (éclat blanc).
  function makeBoostMesh(angle) {
    const geom = new THREE.OctahedronGeometry(0.6, 0);

    const mat = new THREE.MeshBasicMaterial({
      color: C.colors.boost,
      transparent: true,
      opacity: 0.6,
      fog: true
    });
    const mesh = new THREE.Mesh(geom, mat);

    const edges = new THREE.LineSegments(
      new THREE.EdgesGeometry(geom),
      new THREE.LineBasicMaterial({ color: C.colors.boostEdge, fog: true })
    );
    mesh.add(edges);

    // Placement radial (même rayon que les pièces), au fond du tunnel.
    const r = C.R - 1.0;
    mesh.position.set(Math.cos(angle) * r, Math.sin(angle) * r, C.SPAWN_Z);
    return mesh;
  }

  // Faces libres au spawn : évite obstacles, pièces et autres gemmes proches.
  const SPAWN_BAND = 8;

  function freeFacesAtSpawn(N) {
    const occupied = new Set();

    if (window.Obstacles && window.Obstacles.list) {
      const list = window.Obstacles.list;
      for (let k = 0; k < list.length; k++) {
        if (Math.abs(list[k].mesh.position.z - C.SPAWN_Z) <= SPAWN_BAND) {
          occupied.add(list[k].face);
        }
      }
    }
    if (window.Coins && window.Coins.list) {
      const list = window.Coins.list;
      for (let k = 0; k < list.length; k++) {
        if (Math.abs(list[k].mesh.position.z - C.SPAWN_Z) <= SPAWN_BAND) {
          occupied.add(list[k].face);
        }
      }
    }
    for (let k = 0; k < Boosts.list.length; k++) {
      if (Math.abs(Boosts.list[k].mesh.position.z - C.SPAWN_Z) <= SPAWN_BAND) {
        occupied.add(Boosts.list[k].face);
      }
    }

    const free = [];
    for (let i = 0; i < N; i++) if (!occupied.has(i)) free.push(i);
    return free;
  }

  function spawnBoost() {
    const N = Game.N;
    const free = freeFacesAtSpawn(N);
    if (free.length === 0) return;

    const face  = free[Math.floor(Math.random() * free.length)];
    const angle = window.faceCenterAngle(face, N);

    const mesh = makeBoostMesh(angle);
    mesh.userData.face = face;
    Boosts.group.add(mesh);
    Boosts.list.push({ mesh: mesh, face: face });
  }

  Boosts.init = function (scene) {
    Boosts.group = new THREE.Group();
    scene.add(Boosts.group);
    Boosts.list  = [];
    Boosts._timer = spawnInterval();
  };

  // update(dt) — retourne le nombre de gemmes ramassées cette frame (0 ou 1+).
  Boosts.update = function (dt) {
    let collected = 0;
    const advance = Game.speed * dt;

    for (let k = Boosts.list.length - 1; k >= 0; k--) {
      const piece = Boosts.list[k];
      const mesh  = piece.mesh;

      mesh.position.z += advance;
      mesh.rotation.y += C.BOOST_SPIN * dt;
      mesh.rotation.x += C.BOOST_SPIN * 0.6 * dt;
      // Légère pulsation pour attirer l'œil.
      const s = 1 + Math.sin(Game.elapsed * 6 + k) * 0.12;
      mesh.scale.setScalar(s);

      const inWindow = (mesh.position.z >= C.SHIP_Z - C.COLLISION_HALF) &&
                       (mesh.position.z <= C.SHIP_Z + C.COLLISION_HALF);

      if (inWindow && window.faceIsAtShip(piece.face)) {
        Boosts.group.remove(mesh);
        disposeMesh(mesh);
        Boosts.list.splice(k, 1);
        collected += 1;
        continue;
      }

      if (mesh.position.z > C.REMOVE_Z) {
        Boosts.group.remove(mesh);
        disposeMesh(mesh);
        Boosts.list.splice(k, 1);
      }
    }

    Boosts._timer -= dt;
    if (Boosts._timer <= 0) {
      spawnBoost();
      Boosts._timer += spawnInterval();
      if (Boosts._timer <= 0) Boosts._timer = spawnInterval();
    }

    return collected;
  };

  Boosts.clear = function () {
    for (let k = 0; k < Boosts.list.length; k++) {
      const mesh = Boosts.list[k].mesh;
      if (Boosts.group) Boosts.group.remove(mesh);
      disposeMesh(mesh);
    }
    Boosts.list   = [];
    Boosts._timer = spawnInterval();
  };

  return Boosts;
})();
