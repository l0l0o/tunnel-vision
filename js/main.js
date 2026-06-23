/* =========================================================================
   main.js  —  ORCHESTRATEUR. Chargé EN DERNIER.
   Crée la scène / caméra / renderer, branche les modules et fait tourner
   la boucle de jeu. Il appelle l'API publique des autres modules :

     Tunnel.build(scene)   Tunnel.rebuild(N)   Tunnel.group
     Tunnel.beginMorph(fromN,toN)  Tunnel.updateMorph(t)  Tunnel.endMorph()
     Ship.create(scene)
     Controls.init()
     Obstacles.init(scene)  Obstacles.update(dt)  Obstacles.clear()  Obstacles.group
     Coins.init(scene)      Coins.update(dt)->n   Coins.clear()       Coins.group
     Collision.check()  -> bool
     UI.init()  UI.showStart()  UI.showGameOver(score)
     UI.hideOverlay()  UI.setScore(s)  UI.setFaces(n)  UI.setCoins(n)
   ========================================================================= */

(function () {
  const C = window.CONFIG;

  // --- Scène / caméra / renderer ---
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(C.colors.bg);
  scene.fog = new THREE.Fog(C.colors.bg, 30, C.DEPTH * 0.95);

  const camera = new THREE.PerspectiveCamera(
    72, window.innerWidth / window.innerHeight, 0.1, 600
  );
  camera.position.set(0, 0, 18);
  camera.lookAt(0, 0, -60);

  const renderer = new THREE.WebGLRenderer({ antialias: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.setSize(window.innerWidth, window.innerHeight);
  document.body.appendChild(renderer.domElement);

  window.addEventListener('resize', () => {
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(window.innerWidth, window.innerHeight);
  });

  // --- Construction des modules ---
  Tunnel.build(scene);
  Ship.create(scene);
  Obstacles.init(scene);
  Coins.init(scene);
  Boosts.init(scene);
  Repairs.init(scene);
  Controls.init();
  UI.init();
  UI.showStart();

  // --- État de la transition (morph d'ajout de face) ---
  let morphFrom = 3;
  let morphTo = 3;
  let morphTime = 0;

  // --- Barrel roll de la caméra pendant le boost ---
  let spinAngle = 0;  // roll caméra courant (rad)
  let spinVel = 0;    // vitesse angulaire courante (rad/s)

  // --- Calcule et pousse le score courant (temps + pièces) ---
  function refreshScore() {
    Game.score = Math.floor(Game.elapsed * 10) + Game.coinScore + Math.floor(Game.boostScore);
    UI.setScore(Game.score);
  }

  // Met à jour l'angle de roll des PLATEFORMES pendant le boost : vitesse max
  // juste après le ramassage, puis décélération jusqu'à 0 et réalignement sur
  // un tour complet (le décor revient exactement sur Game.rotation) AVANT la fin
  // du boost. spinAngle est l'offset ajouté à la rotation des groupes.
  function updateBoostSpin(dt) {
    let targetVel = 0;
    if (Game.boostTime > C.BOOST_ROLL_STOP) {
      const f = (Game.boostTime - C.BOOST_ROLL_STOP) /
                Math.max(0.001, C.BOOST_DURATION - C.BOOST_ROLL_STOP);
      targetVel = C.BOOST_ROLL_MAX * Math.min(1, f);
    }
    spinVel += (targetVel - spinVel) * Math.min(1, 3 * dt);
    spinAngle += spinVel * dt;

    // Plus de spin demandé et quasi arrêté : on réaligne sur le tour complet le
    // plus proche, puis on remet l'offset à 0 (même orientation, borne propre).
    if (targetVel < 0.001 && Math.abs(spinVel) < 0.05) {
      spinVel = 0;
      const settle = Math.round(spinAngle / (Math.PI * 2)) * (Math.PI * 2);
      spinAngle += (settle - spinAngle) * Math.min(1, 4 * dt);
      if (Math.abs(settle - spinAngle) < 1e-3) spinAngle = 0;
    }
  }

  // --- Changement INSTANTANÉ du nombre de faces (utilisé au démarrage) ---
  function setFaces(N) {
    Game.N = N;
    Game.faceAngle = (2 * Math.PI) / N;
    Game.step = 0;
    Game.rotation = 0;
    Tunnel.rebuild(N);
    Obstacles.clear();
    Coins.clear();
    Boosts.clear();
    Repairs.clear();
    if (Tunnel.group)    Tunnel.group.rotation.z = 0;
    if (Obstacles.group) Obstacles.group.rotation.z = 0;
    if (Coins.group)     Coins.group.rotation.z = 0;
    if (Boosts.group)    Boosts.group.rotation.z = 0;
    if (Repairs.group)   Repairs.group.rotation.z = 0;
    UI.setFaces(N);
  }

  // --- Démarre la TRANSITION animée vers newN (morph) ---
  function startTransition(newN) {
    Game.transitioning = true;
    morphFrom = Game.N;
    morphTo = newN;
    morphTime = 0;
    // On vide le terrain pour un morph propre.
    Obstacles.clear();
    Coins.clear();
    Boosts.clear();
    Repairs.clear();
    Tunnel.beginMorph(morphFrom, morphTo);
  }

  // --- Termine la transition : on bascule sur le nouveau tunnel statique ---
  function finishTransition() {
    Game.N = morphTo;
    Game.faceAngle = (2 * Math.PI) / morphTo;
    Game.step = 0;
    Game.rotation = 0;
    Tunnel.rebuild(morphTo);   // tunnel statique (avec gaps) prêt
    Tunnel.endMorph();         // dispose le morph et réaffiche le statique
    if (Tunnel.group)    Tunnel.group.rotation.z = 0;
    if (Obstacles.group) Obstacles.group.rotation.z = 0;
    if (Coins.group)     Coins.group.rotation.z = 0;
    if (Boosts.group)    Boosts.group.rotation.z = 0;
    if (Repairs.group)   Repairs.group.rotation.z = 0;
    UI.setFaces(morphTo);
    Game.transitioning = false;
  }

  // --- Cycle de partie ---
  function startGame() {
    // Si on relance pendant un morph, on nettoie proprement.
    if (Game.transitioning) {
      Tunnel.endMorph();
      Game.transitioning = false;
    }
    Game.elapsed = 0;
    Game.speed = C.BASE_SPEED;
    Game.coins = 0;
    Game.coinScore = 0;
    Game.boostTime = 0;
    Game.boostScore = 0;
    Game.repairs = 0;
    Game.score = 0;
    Game.running = true;
    spinAngle = 0;
    spinVel = 0;
    camera.rotation.z = 0;
    UI.setBoost(0);
    setFaces(3);
    UI.hideOverlay();
    UI.setScore(0);
    UI.setCoins(0);
    UI.setRepairs(0);
  }

  function gameOver() {
    Game.running = false;
    UI.showGameOver(Game.score);
  }

  // Victoire : à WIN_SCORE points, on "trouve la sortie".
  function win() {
    Game.running = false;
    if (Game.transitioning) { Tunnel.endMorph(); Game.transitioning = false; }
    UI.setBoost(0);
    UI.showWin(Game.score);
  }

  // Démarrage / redémarrage : n'importe quelle touche ou clic quand on ne joue pas.
  function tryStart() { if (!Game.running) startGame(); }
  window.addEventListener('keydown', tryStart);
  window.addEventListener('pointerdown', tryStart);

  // --- Boucle ---
  const clock = new THREE.Clock();

  function animate() {
    requestAnimationFrame(animate);
    const dt = Math.min(clock.getDelta(), 0.05); // clamp anti-saccade

    if (Game.running) {
      Game.elapsed += dt;
      Game.speed = C.BASE_SPEED + Game.elapsed * C.ACCEL;

      // --- Boost actif : accélère le jeu et double le gain de score (temps) ---
      if (Game.boostTime > 0 && !Game.transitioning) {
        Game.boostTime = Math.max(0, Game.boostTime - dt);
        Game.speed *= C.BOOST_SPEED_MULT;
        Game.boostScore += dt * 10 * (C.BOOST_SCORE_MULT - 1);
        UI.setBoost(Game.boostTime);
        if (Game.boostTime === 0) UI.setBoost(0);
      }

      if (Game.transitioning) {
        // --- Pendant le morph : on anime le tunnel, le gameplay est en pause ---
        morphTime += dt;
        const t = Math.min(1, morphTime / C.MORPH_DURATION);
        Tunnel.updateMorph(t);
        if (t >= 1) finishTransition();
        refreshScore(); // le score (temps) continue de courir
      } else {
        // --- Jeu normal ---
        // Faut-il monter en difficulté (ajout de face) ? -> transition morph.
        const wantN = C.facesForTime(Game.elapsed);
        if (wantN !== Game.N) {
          startTransition(wantN);
        } else {
          // Rotation interpolée vers la cible (step * angle d'une face).
          const target = Game.step * Game.faceAngle;
          Game.rotation += (target - Game.rotation) * Math.min(1, C.ROT_LERP * dt);

          // Pendant le boost : on fait tourner TOUT le décor autour de l'axe
          // (le vaisseau reste fixe en bas). spinAngle s'ajoute à Game.rotation.
          updateBoostSpin(dt);
          const rot = Game.rotation + spinAngle;
          if (Tunnel.group)    Tunnel.group.rotation.z = rot;
          if (Obstacles.group) Obstacles.group.rotation.z = rot;
          if (Coins.group)     Coins.group.rotation.z = rot;
          if (Boosts.group)    Boosts.group.rotation.z = rot;
          if (Repairs.group)   Repairs.group.rotation.z = rot;

          Obstacles.update(dt);

          // Pièces : update renvoie le nombre ramassé cette frame.
          const got = Coins.update(dt);
          if (got) {
            Game.coins += got;
            Game.coinScore += got * C.COIN_VALUE;
            UI.setCoins(Game.coins);
          }

          // Bonus de vitesse : ramassage -> (ré)arme le boost à pleine durée.
          if (Boosts.update(dt) > 0) {
            Game.boostTime = C.BOOST_DURATION;
            UI.setBoost(Game.boostTime);
          }

          // Pièces de réparation : ramassage -> progression vers la victoire.
          const fixed = Repairs.update(dt);
          if (fixed) {
            Game.repairs += fixed;
            UI.setRepairs(Game.repairs);
          }

          // Invincibilité pendant le boost : le décor tourne, l'esquive n'est
          // pas possible — les obstacles défilent (visibles) sans tuer.
          if (Game.boostTime <= 0 && Collision.check()) {
            gameOver();
          }

          refreshScore();
        }
      }

      // Condition de victoire : le tunnel est réparé (3 pièces ramassées).
      if (Game.running && Game.repairs >= C.REPAIR_TARGET) win();
    }

    // Défilement des anneaux du tunnel (sensation d'avancer), même au menu.
    // Placé ici pour profiter de la vitesse éventuellement boostée.
    Tunnel.update(dt);

    // Warp caméra : on élargit le FOV pendant le boost, retour doux sinon.
    const targetFov = (Game.boostTime > 0) ? C.BOOST_FOV : 72;
    if (Math.abs(camera.fov - targetFov) > 0.05) {
      camera.fov += (targetFov - camera.fov) * Math.min(1, 6 * dt);
      camera.updateProjectionMatrix();
    }

    renderer.render(scene, camera);
  }

  animate();
})();
