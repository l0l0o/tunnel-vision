/* =========================================================================
   collision.js  —  Détection de collision pour le vaisseau.

   Vérifie si AU MOINS un obstacle du tunnel touche le vaisseau fixe à Z=0.
   Un obstacle touche le vaisseau si :
     1. Son Z est dans la fenêtre de collision : |mesh.z - SHIP_Z| <= COLLISION_HALF
     2. ET sa face est alignée avec le vaisseau : faceIsAtShip(face) === true

   Exposé publiquement : window.Collision.check()
   ========================================================================= */

(function () {
  window.Collision = {
    check: function () {
      // Protection : si Obstacles n'existe pas ou n'a pas de liste, pas de collision
      if (!window.Obstacles || !window.Obstacles.list) {
        return false;
      }

      const C = window.CONFIG;
      const obstacles = window.Obstacles.list;

      // Parcourir tous les obstacles et chercher le premier qui touche le vaisseau
      for (let i = 0; i < obstacles.length; i++) {
        const obstacle = obstacles[i];
        const z = obstacle.mesh.position.z;
        const face = obstacle.face;

        // Condition 1 : le Z est dans la fenêtre de collision
        const zInWindow = Math.abs(z - C.SHIP_Z) <= C.COLLISION_HALF;

        // Condition 2 : la face est alignée avec le vaisseau
        const faceAligned = window.faceIsAtShip(face);

        // Si les deux conditions sont vraies, collision détectée
        if (zInWindow && faceAligned) {
          return true;
        }
      }

      // Aucun obstacle en collision
      return false;
    }
  };
})();
