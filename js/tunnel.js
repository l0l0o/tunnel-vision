/* =========================================================================
   tunnel.js  —  Géométrie du tunnel (wireframe néon, style Super Hexagon).
   Expose window.Tunnel avec :
     - Tunnel statique : build(scene), rebuild(N), group
     - Morph animé N -> N+1 : beginMorph(fromN,toN), updateMorph(t), endMorph()

   Convention angulaire (voir config.js) :
     - La face i a son CENTRE à l'angle  faceCenterAngle(i, N) = i*(2π/N) - π/2
     - La face 0 est EN BAS  (angle -π/2)
     - Les deux sommets bordant la face i sont aux angles
         faceCenterAngle(i, N) ± π/N   (au rayon circonscrit Rcirc)
     - La rotation globale du groupe est gérée par main.js (Tunnel.group.rotation.z).
       Ce module ne touche PAS à rotation.z.

   NOUVEAUTÉ : chaque face est un PANNEAU distinct légèrement rétréci
   (fraction CONFIG.FACE_GAP) → une fente sombre apparaît à chaque arête.
   ========================================================================= */

(function () {

  /* -----------------------------------------------------------------------
     Rayon du cercle circonscrit tel que l'apothème (axe→face) = CONFIG.R.
       apothème = Rcirc * cos(π/N)  =>  Rcirc = CONFIG.R / cos(π/N)
  ----------------------------------------------------------------------- */
  function circumRadius(N) {
    return CONFIG.R / Math.cos(Math.PI / N);
  }

  /* -----------------------------------------------------------------------
     Angles des deux bords (gauche/droite) du PANNEAU de la face i.
     On part des sommets théoriques (centre ± π/N) puis on rapproche chaque
     bord du centre d'une fraction CONFIG.FACE_GAP de la demi-largeur π/N,
     ce qui ouvre une fente entre panneaux voisins.
  ----------------------------------------------------------------------- */
  function panelEdgeAngles(i, N) {
    var center = faceCenterAngle(i, N);
    var half   = (Math.PI / N) * (1 - CONFIG.FACE_GAP); // demi-largeur rétrécie
    return { left: center - half, right: center + half };
  }

  // Position XY d'un coin de panneau (au rayon circonscrit) à un angle donné.
  function cornerXY(angle, Rcirc) {
    return { x: Rcirc * Math.cos(angle), y: Rcirc * Math.sin(angle) };
  }

  /* -----------------------------------------------------------------------
     Remplit le groupe avec les PANNEAUX de face (avec gap) pour N faces.
       - 2 arêtes longitudinales par panneau (bords gauche/droit), Z=0→-depth
       - segments d'anneau : à chaque profondeur de ring, un trait reliant le
         coin gauche au coin droit du panneau (anneaux segmentés, fente aux arêtes)
  ----------------------------------------------------------------------- */
  function fillGroup(group, N) {
    var depth   = CONFIG.DEPTH;
    var spacing = CONFIG.RING_SPACING;
    var Rcirc   = circumRadius(N);

    /* --- Matériaux (partagés, stockés pour dispose au rebuild) --- */
    var matRing = new THREE.LineBasicMaterial({
      color: CONFIG.colors.ring, fog: true, transparent: true, opacity: 0.55
    });
    var matA = new THREE.LineBasicMaterial({   // cyan — faces paires
      color: CONFIG.colors.tunnelA, fog: true, transparent: true, opacity: 0.80
    });
    var matB = new THREE.LineBasicMaterial({   // magenta — faces impaires
      color: CONFIG.colors.tunnelB, fog: true, transparent: true, opacity: 0.80
    });
    group.userData.materials = [matRing, matA, matB];

    // Liste des objets "anneaux" : on les fait défiler en Z (voir Tunnel.update).
    group.userData.rings = [];
    group.userData.spacing = spacing;

    // +1 anneau supplémentaire (caché dans le fog au fond) pour que le
    // défilement boucle sans couture : décaler l'ensemble d'un "spacing"
    // redonne exactement le même motif.
    var numRings = Math.floor(depth / spacing) + 2;

    /* --- Pour chaque face : un panneau distinct --- */
    for (var i = 0; i < N; i++) {
      var ang = panelEdgeAngles(i, N);
      var L   = cornerXY(ang.left,  Rcirc);  // coin gauche du panneau
      var Rr  = cornerXY(ang.right, Rcirc);  // coin droit du panneau
      var mat = (i % 2 === 0) ? matA : matB; // alternance cyan/magenta

      // -- 2 arêtes longitudinales (bord gauche, bord droit) --
      var leftGeo = new THREE.BufferGeometry();
      leftGeo.setAttribute('position', new THREE.Float32BufferAttribute(
        [L.x, L.y, 0,  L.x, L.y, -depth], 3));
      group.add(new THREE.Line(leftGeo, mat));

      var rightGeo = new THREE.BufferGeometry();
      rightGeo.setAttribute('position', new THREE.Float32BufferAttribute(
        [Rr.x, Rr.y, 0,  Rr.x, Rr.y, -depth], 3));
      group.add(new THREE.Line(rightGeo, mat));

      // -- Segments d'anneau : un trait L→R à chaque profondeur --
      var segPositions = [];
      for (var r = 0; r < numRings; r++) {
        var z = -r * spacing;
        segPositions.push(L.x, L.y, z,  Rr.x, Rr.y, z);
      }
      var segGeo = new THREE.BufferGeometry();
      segGeo.setAttribute('position', new THREE.Float32BufferAttribute(segPositions, 3));
      // LineSegments : chaque paire de sommets = un segment indépendant
      var ringObj = new THREE.LineSegments(segGeo, matRing);
      group.add(ringObj);
      group.userData.rings.push(ringObj); // pour le défilement
    }
  }

  /* -----------------------------------------------------------------------
     Dispose proprement tous les objets du groupe (sans retirer le groupe).
  ----------------------------------------------------------------------- */
  function clearGroup(group) {
    var children = group.children.slice();
    for (var i = 0; i < children.length; i++) {
      if (children[i].geometry) children[i].geometry.dispose();
    }
    if (group.userData.materials) {
      for (var m = 0; m < group.userData.materials.length; m++) {
        group.userData.materials[m].dispose();
      }
      group.userData.materials = [];
    }
    while (group.children.length > 0) {
      group.remove(group.children[0]);
    }
  }

  /* =======================================================================
     MORPH N -> toN
     Interpole la SECTION du tunnel entre un polygone à fromN côtés et un à
     toN côtés, en échantillonnant le rayon sur M angles fixes.
  ======================================================================= */
  var MORPH_SAMPLES = 120;   // points par anneau (résolution angulaire)
  var MORPH_LONGIS  = 24;    // nombre de lignes longitudinales

  // smoothstep classique sur [0,1]
  function smoothstep(t) {
    t = Math.max(0, Math.min(1, t));
    return t * t * (3 - 2 * t);
  }

  /* Rayon d'un polygone régulier à N côtés (apothème = CONFIG.R, face 0 en
     bas) à l'angle θ. δ = écart angulaire au centre de face le plus proche. */
  function polyRadius(theta, N) {
    var s = 2 * Math.PI / N;
    var u = theta + Math.PI / 2;
    var delta = ((u + s / 2) % s + s) % s - s / 2; // dans [-s/2, s/2]
    return CONFIG.R / Math.cos(delta);
  }

  /* -----------------------------------------------------------------------
     Recalcule (en place) toutes les positions de morph pour l'instant t.
     Réutilise les BufferGeometry existantes : on ne fait que mettre à jour
     l'attribut position (needsUpdate = true), pour la performance.
  ----------------------------------------------------------------------- */
  function writeMorphPositions(md, t) {
    var k = smoothstep(t);
    var depth   = CONFIG.DEPTH;
    var spacing = CONFIG.RING_SPACING;
    var M = MORPH_SAMPLES;

    // Rayon morphé pré-calculé pour chaque angle d'échantillon.
    var radii = md.radii;
    for (var s = 0; s < M; s++) {
      var theta = (s / M) * Math.PI * 2;
      var rFrom = polyRadius(theta, md.fromN);
      var rTo   = polyRadius(theta, md.toN);
      radii[s] = rFrom + (rTo - rFrom) * k;
    }

    // --- Anneaux (LineLoop de M points, répétés en Z) ---
    var rings = md.rings;
    for (var ri = 0; ri < rings.length; ri++) {
      var zPos = -ri * spacing;
      var pos  = rings[ri].geometry.attributes.position;
      var arr  = pos.array;
      for (var p = 0; p < M; p++) {
        var th = (p / M) * Math.PI * 2;
        var rad = radii[p];
        arr[p * 3]     = rad * Math.cos(th);
        arr[p * 3 + 1] = rad * Math.sin(th);
        arr[p * 3 + 2] = zPos;
      }
      pos.needsUpdate = true;
    }

    // --- Lignes longitudinales (sous-échantillon d'angles, Z=0→-depth) ---
    var longis = md.longis;
    for (var li = 0; li < longis.length; li++) {
      var sampleIndex = li * (M / MORPH_LONGIS); // angle de cette longitudinale
      var rr = radii[Math.floor(sampleIndex) % M];
      var thL = (sampleIndex / M) * Math.PI * 2;
      var x = rr * Math.cos(thL);
      var y = rr * Math.sin(thL);
      var lpos = longis[li].geometry.attributes.position;
      var larr = lpos.array;
      larr[0] = x; larr[1] = y; larr[2] = 0;
      larr[3] = x; larr[4] = y; larr[5] = -depth;
      lpos.needsUpdate = true;
    }
  }

  /* -----------------------------------------------------------------------
     API publique  window.Tunnel
  ----------------------------------------------------------------------- */
  window.Tunnel = {

    group: null,         // THREE.Group du tunnel statique (rotation.z gérée ailleurs)
    _scene: null,        // scène mémorisée (pour le morph)
    _morphGroup: null,   // groupe temporaire d'animation
    _morphData: null,    // refs internes du morph

    _scroll: 0,          // distance de défilement accumulée des anneaux (unités)
    IDLE_SPEED: 9,       // vitesse de défilement au repos (menu / game over)

    /* -------------------------------------------------------------------
       update(dt) : fait défiler les anneaux vers la caméra (+Z) pour donner
       la sensation d'avancer. Les anneaux étant équidistants de `spacing`,
       on décale tout le jeu d'anneaux d'un offset borné à [0, spacing) :
       quand l'offset boucle, le motif est identique → défilement sans couture.
       À appeler à chaque frame depuis main.js.
    ------------------------------------------------------------------- */
    update: function (dt) {
      if (!this.group || !this.group.userData.rings) return;
      var speed = (window.Game && Game.running) ? Game.speed : this.IDLE_SPEED;
      this._scroll += speed * dt;

      var spacing = this.group.userData.spacing || CONFIG.RING_SPACING;
      var offset = this._scroll % spacing; // [0, spacing)

      var rings = this.group.userData.rings;
      for (var i = 0; i < rings.length; i++) {
        rings[i].position.z = offset;
      }
    },

    /* ---- Tunnel statique : build(scene) ---- */
    build: function (scene) {
      this._scene = scene; // mémorise la scène pour beginMorph
      if (!this.group) this.group = new THREE.Group();
      if (!scene.children.includes(this.group)) scene.add(this.group);
      fillGroup(this.group, Game.N);
    },

    /* ---- Tunnel statique : rebuild(N) (3..8) ---- */
    rebuild: function (N) {
      if (!this.group) {
        console.warn('Tunnel.rebuild : group non initialisé, appelez Tunnel.build() d\'abord.');
        return;
      }
      var safeN = Math.max(3, Math.min(8, N));
      clearGroup(this.group);
      fillGroup(this.group, safeN);
    },

    /* -------------------------------------------------------------------
       beginMorph(fromN, toN)
       Prépare l'animation : crée _morphGroup (anneaux + longitudinales),
       l'ajoute à la scène, et masque le tunnel statique.
    ------------------------------------------------------------------- */
    beginMorph: function (fromN, toN) {
      var scene = this._scene || (this.group && this.group.parent);
      if (!scene) {
        console.warn('Tunnel.beginMorph : scène introuvable.');
        return;
      }

      // Nettoyage d'un éventuel morph précédent resté en place
      if (this._morphGroup) this.endMorph();

      var grp = new THREE.Group();
      grp.rotation.z = 0; // le morph n'a pas besoin de rotation
      var depth   = CONFIG.DEPTH;
      var spacing = CONFIG.RING_SPACING;
      var M = MORPH_SAMPLES;
      var numRings = Math.floor(depth / spacing) + 1;

      // Matériaux néon (cyan + magenta) propres au morph
      var matA = new THREE.LineBasicMaterial({
        color: CONFIG.colors.tunnelA, fog: true, transparent: true, opacity: 0.80
      });
      var matB = new THREE.LineBasicMaterial({
        color: CONFIG.colors.tunnelB, fog: true, transparent: true, opacity: 0.80
      });
      var matRing = new THREE.LineBasicMaterial({
        color: CONFIG.colors.ring, fog: true, transparent: true, opacity: 0.55
      });

      var rings = [];
      for (var r = 0; r < numRings; r++) {
        var rgeo = new THREE.BufferGeometry();
        rgeo.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(M * 3), 3));
        var loop = new THREE.LineLoop(rgeo, matRing);
        grp.add(loop);
        rings.push(loop);
      }

      var longis = [];
      for (var l = 0; l < MORPH_LONGIS; l++) {
        var lgeo = new THREE.BufferGeometry();
        lgeo.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(2 * 3), 3));
        var mat = (l % 2 === 0) ? matA : matB; // alternance néon
        var ln = new THREE.Line(lgeo, mat);
        grp.add(ln);
        longis.push(ln);
      }

      this._morphData = {
        fromN: fromN, toN: toN,
        rings: rings, longis: longis,
        radii: new Float32Array(M),
        materials: [matA, matB, matRing]
      };
      this._morphGroup = grp;
      scene.add(grp);

      // Masque le tunnel statique pendant l'animation
      if (this.group) this.group.visible = false;

      // Pose la géométrie initiale (t=0)
      writeMorphPositions(this._morphData, 0);
    },

    /* -------------------------------------------------------------------
       updateMorph(t)  : t ∈ [0,1]. Met à jour les positions en place.
    ------------------------------------------------------------------- */
    updateMorph: function (t) {
      if (!this._morphGroup || !this._morphData) return;
      writeMorphPositions(this._morphData, t);
    },

    /* -------------------------------------------------------------------
       endMorph() : dispose le morph et réaffiche le tunnel statique.
       (main.js aura déjà appelé Tunnel.rebuild(toN) au préalable.)
    ------------------------------------------------------------------- */
    endMorph: function () {
      if (this._morphGroup) {
        var grp = this._morphGroup;
        // Dispose les géométries des enfants
        for (var i = 0; i < grp.children.length; i++) {
          if (grp.children[i].geometry) grp.children[i].geometry.dispose();
        }
        // Dispose les matériaux
        if (this._morphData && this._morphData.materials) {
          for (var m = 0; m < this._morphData.materials.length; m++) {
            this._morphData.materials[m].dispose();
          }
        }
        if (grp.parent) grp.parent.remove(grp);
        this._morphGroup = null;
        this._morphData = null;
      }
      // Réaffiche le tunnel statique
      if (this.group) this.group.visible = true;
    }

  };

})();
