/* =========================================================================
   repairs.js  —  Pièces de RÉPARATION du tunnel (collectable de victoire).
   Ramasser CONFIG.REPAIR_TARGET pièces (3) répare le tunnel et gagne la partie.

   Mêmes conventions que coins.js / boost.js : enfants de Repairs.group placés
   à leur angle de face LOCAL ; main.js applique la rotation du tunnel via
   Repairs.group.rotation.z chaque frame.

   Particularité : il n'y a qu'UNE pièce en vol à la fois, et si elle est
   ratée on en refait apparaître une après un délai — on continue tant que les
   3 ne sont pas ramassées (la victoire reste toujours atteignable).
   ========================================================================= */

window.Repairs = (function () {
  const C = window.CONFIG;

  const Repairs = {
    group: null,   // THREE.Group, parent des pièces de réparation
    list:  [],     // [{ mesh, face }, ...] (0 ou 1 élément en pratique)
    _timer: 0      // compte à rebours avant la prochaine apparition (s)
  };

  function spawnInterval() {
    const jitter = 1 + (Math.random() * 2 - 1) * 0.25; // [0.75 ; 1.25]
    return C.REPAIR_SPAWN_INTERVAL * jitter;
  }

  function disposeMesh(mesh) {
    mesh.traverse(function (child) {
      if (child.geometry) child.geometry.dispose();
      if (child.material) child.material.dispose();
    });
  }

  // Pièce : icosaèdre (noyau de réparation) violet + arêtes néon.
  function makeRepairMesh(angle) {
    const geom = new THREE.IcosahedronGeometry(0.62, 0);

    const mat = new THREE.MeshBasicMaterial({
      color: C.colors.repair,
      transparent: true,
      opacity: 0.6,
      fog: true
    });
    const mesh = new THREE.Mesh(geom, mat);

    const edges = new THREE.LineSegments(
      new THREE.EdgesGeometry(geom),
      new THREE.LineBasicMaterial({ color: C.colors.repairEdge, fog: true })
    );
    mesh.add(edges);

    const r = C.R - 1.0;
    mesh.position.set(Math.cos(angle) * r, Math.sin(angle) * r, C.SPAWN_Z);
    return mesh;
  }

  // Faces libres au spawn : évite obstacles, pièces, gemmes et autres réparations.
  const SPAWN_BAND = 8;

  function freeFacesAtSpawn(N) {
    const occupied = new Set();
    const others = [
      window.Obstacles && window.Obstacles.list,
      window.Coins && window.Coins.list,
      window.Boosts && window.Boosts.list,
      Repairs.list
    ];
    for (let s = 0; s < others.length; s++) {
      const list = others[s];
      if (!list) continue;
      for (let k = 0; k < list.length; k++) {
        if (Math.abs(list[k].mesh.position.z - C.SPAWN_Z) <= SPAWN_BAND) {
          occupied.add(list[k].face);
        }
      }
    }
    const free = [];
    for (let i = 0; i < N; i++) if (!occupied.has(i)) free.push(i);
    return free;
  }

  function spawnRepair() {
    const N = Game.N;
    const free = freeFacesAtSpawn(N);
    if (free.length === 0) return; // réessaiera au prochain cycle

    const face  = free[Math.floor(Math.random() * free.length)];
    const angle = window.faceCenterAngle(face, N);

    const mesh = makeRepairMesh(angle);
    mesh.userData.face = face;
    Repairs.group.add(mesh);
    Repairs.list.push({ mesh: mesh, face: face });
  }

  Repairs.init = function (scene) {
    Repairs.group = new THREE.Group();
    scene.add(Repairs.group);
    Repairs.list  = [];
    Repairs._timer = spawnInterval();
  };

  // update(dt) — retourne le nombre de pièces ramassées cette frame (0 ou 1).
  Repairs.update = function (dt) {
    let collected = 0;
    const advance = Game.speed * dt;

    for (let k = Repairs.list.length - 1; k >= 0; k--) {
      const piece = Repairs.list[k];
      const mesh  = piece.mesh;

      mesh.position.z += advance;
      mesh.rotation.y += C.REPAIR_SPIN * dt;
      mesh.rotation.x += C.REPAIR_SPIN * 0.5 * dt;
      const s = 1 + Math.sin(Game.elapsed * 5 + k) * 0.1;
      mesh.scale.setScalar(s);

      const inWindow = (mesh.position.z >= C.SHIP_Z - C.COLLISION_HALF) &&
                       (mesh.position.z <= C.SHIP_Z + C.COLLISION_HALF);

      if (inWindow && window.faceIsAtShip(piece.face)) {
        Repairs.group.remove(mesh);
        disposeMesh(mesh);
        Repairs.list.splice(k, 1);
        collected += 1;
        continue;
      }

      if (mesh.position.z > C.REMOVE_Z) {
        Repairs.group.remove(mesh);
        disposeMesh(mesh);
        Repairs.list.splice(k, 1);
      }
    }

    // (Ré)apparition : tant que les 3 ne sont pas ramassées et qu'aucune n'est
    // en vol, on en refait apparaître une après le délai (ratée => respawn).
    const done = (Game.repairs + collected) >= C.REPAIR_TARGET;
    if (!done && Repairs.list.length === 0) {
      Repairs._timer -= dt;
      if (Repairs._timer <= 0) {
        spawnRepair();
        Repairs._timer = spawnInterval();
      }
    } else {
      Repairs._timer = spawnInterval(); // réarme tant qu'une pièce est en vol
    }

    return collected;
  };

  Repairs.clear = function () {
    for (let k = 0; k < Repairs.list.length; k++) {
      const mesh = Repairs.list[k].mesh;
      if (Repairs.group) Repairs.group.remove(mesh);
      disposeMesh(mesh);
    }
    Repairs.list   = [];
    Repairs._timer = spawnInterval();
  };

  return Repairs;
})();
