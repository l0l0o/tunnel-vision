/* =========================================================================
   ship.js  —  Vaisseau du joueur (FIXE en bas du tunnel, Z=0).
   Le tunnel et les obstacles tournent autour de lui.

   Modèle 3D reconstruit d'après image.png : "masque" anguleux et symétrique
   composé de plaques — pointe centrale (nez), deux paires de lames verticales
   (intérieures + extérieures), une visière en V (chevron) et une mâchoire
   hexagonale. Rendu wireframe néon (arêtes lumineuses + remplissage discret),
   cohérent avec le reste du jeu.

   Orientation : la "face" (silhouette de l'image) regarde la caméra (+Z),
   le corps s'enfonce dans le tunnel (-Z). La pointe est vers le haut (+Y),
   exactement comme dans l'image.
   ========================================================================= */

window.Ship = {
  mesh: null,

  /* --- Réglages locaux ------------------------------------------------- */
  SCALE: 1.05,            // échelle globale du modèle
  EDGE_ANGLE: 18,         // seuil (deg) de détection des arêtes pour le wireframe
  PITCH: -Math.PI / 3,    // bascule avant : -90°=nez à plat dans le tunnel, 0=face caméra.
                          //  -60° => le nez pointe nettement vers l'avant tout en restant visible.

  /* -------------------------------------------------------------------------
     Demi-silhouette (côté droit, x >= 0) + parties centrales.
     Coordonnées 2D normalisées (x vers la droite, y vers le haut), centrées.
     Chaque entrée : { pts:[[x,y],...], depth, mirror }
       - mirror:true => la pièce est dupliquée en miroir sur le côté gauche.
     Modifier ces tableaux suffit pour retoucher la forme du vaisseau.
  ------------------------------------------------------------------------- */
  PARTS: [
    // Pointe centrale (nez) — triangle haut, dans l'axe.
    { pts: [[0, 1.20], [0.17, 0.18], [-0.17, 0.18]], depth: 0.55, mirror: false },

    // Quille centrale — lame fine qui descend jusqu'en bas.
    { pts: [[0, 0.22], [0.09, -1.16], [-0.09, -1.16]], depth: 0.40, mirror: false },

    // Mâchoire centrale — petit hexagone bas (le "menton" de l'image).
    { pts: [[0, -0.18], [0.20, -0.33], [0.20, -0.57], [0, -0.72], [-0.20, -0.57], [-0.20, -0.33]],
      depth: 0.62, mirror: false },

    // Aile extérieure (droite) — grande lame évasée : pointe vers l'avant,
    // base écartée vers l'extérieur/arrière (aile en flèche).
    { pts: [[0.48, 1.05], [1.00, -1.00], [0.72, -1.05]], depth: 0.34, mirror: true },

    // Bras de visière (droite) — barre inclinée formant le V (chevron).
    { pts: [[0.20, 0.06], [0.22, 0.26], [0.64, 0.74], [0.60, 0.50]], depth: 0.46, mirror: true },

    // Aile intérieure (droite) — fine lame entre le nez et l'aile extérieure.
    { pts: [[0.34, 0.32], [0.50, -1.00], [0.34, -1.02]], depth: 0.30, mirror: true }
  ],

  /**
   * Crée le maillage du vaisseau et l'ajoute directement à la scène.
   * @param {THREE.Scene} scene
   */
  create(scene) {
    const C = window.CONFIG;
    const color = C.colors.ship;

    // Groupe racine : on assemble toutes les plaques dedans.
    const root = new THREE.Group();

    for (const part of this.PARTS) {
      root.add(this._buildPlate(part.pts, part.depth, color));
      if (part.mirror) {
        root.add(this._buildPlate(this._mirrorX(part.pts), part.depth, color));
      }
    }

    root.scale.setScalar(this.SCALE);

    // Bascule avant : la pointe (silhouette vers +Y) s'enfonce dans le tunnel
    // (-Z), la "face" reste tournée vers la caméra (au-dessus/en avant).
    root.rotation.x = this.PITCH;

    // Position : en bas du tunnel (légèrement à l'intérieur), Z = 0.
    const yPos = -(C.R - 1.4);
    root.position.set(0, yPos, C.SHIP_Z);

    this.mesh = root;
    scene.add(root);
  },

  /**
   * Construit une plaque 3D (extrusion d'une polyligne 2D) en style néon :
   * une fine carrosserie translucide + des arêtes lumineuses par-dessus.
   * La face avant (silhouette) est en Z=0 et regarde +Z ; le corps s'enfonce en -Z.
   * @returns {THREE.Group}
   */
  _buildPlate(pts2D, depth, color) {
    const shape = new THREE.Shape();
    shape.moveTo(pts2D[0][0], pts2D[0][1]);
    for (let i = 1; i < pts2D.length; i++) shape.lineTo(pts2D[i][0], pts2D[i][1]);
    shape.closePath();

    const geo = new THREE.ExtrudeGeometry(shape, {
      depth,
      bevelEnabled: true,
      bevelThickness: 0.05,
      bevelSize: 0.035,
      bevelSegments: 1,
      curveSegments: 1
    });
    // L'extrusion va de Z=0 à Z=+depth : on la décale pour que la face avant
    // reste en Z≈0 (vers la caméra) et que le corps parte dans le tunnel (-Z).
    geo.translate(0, 0, -depth);

    const g = new THREE.Group();

    // Carrosserie : remplissage sombre+teinté, discret, pour masquer les
    // arêtes du fond et donner du volume sans tuer l'effet wireframe.
    const fill = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({
      color,
      transparent: true,
      opacity: 0.10,
      side: THREE.DoubleSide,
      depthWrite: true
    }));

    // Arêtes néon : silhouette + plis, lumineuses.
    const edges = new THREE.LineSegments(
      new THREE.EdgesGeometry(geo, this.EDGE_ANGLE),
      new THREE.LineBasicMaterial({ color })
    );

    g.add(fill, edges);
    return g;
  },

  /** Renvoie les points miroir (x -> -x), ordre inversé pour garder le winding. */
  _mirrorX(pts) {
    return pts.map(([x, y]) => [-x, y]).reverse();
  },

  /**
   * Anime le vaisseau : léger flottement + respiration. (Optionnel.)
   * @param {number} t  temps écoulé (s)
   */
  update(t) {
    if (!this.mesh) return;
    const baseY = -(window.CONFIG.R - 1.4);
    this.mesh.position.y = baseY + Math.sin(t * 2) * 0.1;

    const pulse = this.SCALE * (1 + Math.sin(t * 3) * 0.04);
    this.mesh.scale.setScalar(pulse);
  }
};
