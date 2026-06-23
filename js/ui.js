/* =========================================================================
   ui.js  —  Gestion de l'interface HTML (score, faces, overlays).
   Expose window.UI avec les méthodes : init(), showStart(), showGameOver(),
   hideOverlay(), setScore(), setFaces().
   ========================================================================= */

window.UI = (() => {
  let elScore, elFaces, elCoins, elBoost, elRepairs, elOverlay;
  let highScore = 0;

  // Récupère et persiste le meilleur score via localStorage.
  const loadHighScore = () => {
    const saved = localStorage.getItem("neonTunnelBest");
    highScore = saved ? parseInt(saved) : 0;
  };

  // Sauvegarde le meilleur score en localStorage.
  const saveHighScore = () => {
    localStorage.setItem("neonTunnelBest", highScore.toString());
  };

  return {
    /* Initialise les références DOM et crée l'overlay réutilisable. */
    init() {
      elScore = document.getElementById("score");
      elFaces = document.getElementById("faces");
      elCoins = document.getElementById("coins");
      elBoost = document.getElementById("boost");
      elRepairs = document.getElementById("repairs");
      const elUI = document.getElementById("ui");

      // Crée l'overlay réutilisable (caché au démarrage).
      elOverlay = document.createElement("div");
      elOverlay.className = "overlay hidden";
      elUI.appendChild(elOverlay);

      loadHighScore();
    },

    /* Affiche le MENU de démarrage. */
    showStart() {
      elScore.classList.add("hidden");
      elFaces.classList.add("hidden");
      elCoins.classList.add("hidden");
      if (elBoost) elBoost.classList.add("hidden");
      if (elRepairs) elRepairs.classList.add("hidden");

      const target =
        window.CONFIG && CONFIG.REPAIR_TARGET ? CONFIG.REPAIR_TARGET : 3;
      elOverlay.innerHTML = `
        <div class="menu">
          <h1>TUNNEL VISION</h1>
          <p class="goal">🔧 Objectif : répare le tunnel en ramassant ${target} pièces violettes</p>
          <div class="legend">
            <p>← → &nbsp;tourne le tunnel pour esquiver les obstacles</p>
            <p><span style="color:#ffd23f;">◈</span> pièces d'or = points &nbsp;·&nbsp; <span style="color:#00ffa3;">◆</span> gemme = boost x2 (7 s)</p>
            <p><span style="color:#b14bff;">◆</span> pièce violette = réparation du tunnel</p>
          </div>
          <button id="playBtn" class="btn">▶ JOUER</button>
          <p class="best">MEILLEUR : ${highScore}</p>
        </div>
      `;
      elOverlay.classList.remove("hidden");
    },

    /* Affiche l'écran game over avec score et meilleur score. */
    showGameOver(score) {
      // Met à jour le highscore si nécessaire.
      if (score > highScore) {
        highScore = score;
        saveHighScore();
      }

      if (elBoost) elBoost.classList.add("hidden");
      if (elRepairs) elRepairs.classList.add("hidden");
      const coins = window.Game && Game.coins ? Game.coins : 0;
      const reps = window.Game && Game.repairs ? Game.repairs : 0;
      const target =
        window.CONFIG && CONFIG.REPAIR_TARGET ? CONFIG.REPAIR_TARGET : 3;
      elOverlay.innerHTML = `
        <h1>GAME OVER</h1>
        <p style="margin-top: 10px; font-size: 18px; color:#b14bff;">🔧 ${reps}/${target} réparations</p>
        <p style="margin-top: 20px; font-size: 24px;">SCORE: ${score}</p>
        <p style="margin-top: 6px; font-size: 18px; color:#ffd23f;">◈ ${coins} pièces</p>
        <p style="margin-top: 10px; font-size: 16px; opacity: 0.7;">MEILLEUR: ${highScore}</p>
        <div class="hint">APPUIE POUR REJOUER</div>
      `;
      elOverlay.classList.remove("hidden");
    },

    /* Affiche l'écran de victoire (tunnel réparé). */
    showWin(score) {
      if (score > highScore) {
        highScore = score;
        saveHighScore();
      }
      const coins = window.Game && Game.coins ? Game.coins : 0;
      if (elBoost) elBoost.classList.add("hidden");
      if (elRepairs) elRepairs.classList.add("hidden");
      elOverlay.innerHTML = `
        <h1 class="win">TUNNEL RÉPARÉ !</h1>
        <p style="margin-top: 14px; font-size: 26px; color:#00ffa3;">VICTOIRE</p>
        <p style="margin-top: 16px; font-size: 22px;">SCORE: ${score}</p>
        <p style="margin-top: 6px; font-size: 18px; color:#ffd23f;">◈ ${coins} pièces</p>
        <p style="margin-top: 10px; font-size: 16px; opacity: 0.7;">MEILLEUR: ${highScore}</p>
        <div class="hint">APPUIE POUR REJOUER</div>
      `;
      elOverlay.classList.remove("hidden");
    },

    /* Masque l'overlay et affiche le score/faces. */
    hideOverlay() {
      elOverlay.classList.add("hidden");
      elScore.classList.remove("hidden");
      elFaces.classList.remove("hidden");
      elCoins.classList.remove("hidden");
      if (elRepairs) elRepairs.classList.remove("hidden");
    },

    /* Met à jour le texte du score. */
    setScore(s) {
      elScore.textContent = s;
    },

    /* Met à jour le texte des faces. */
    setFaces(n) {
      elFaces.textContent = n + " FACES";
    },

    /* Met à jour le compteur de pièces. */
    setCoins(n) {
      elCoins.textContent = "◈ " + n;
    },

    /* Affiche/masque l'indicateur de boost. secs <= 0 => masqué. */
    setBoost(secs) {
      if (!elBoost) return;
      if (secs > 0) {
        elBoost.textContent = "⚡ BOOST " + secs.toFixed(1) + "s";
        elBoost.classList.remove("hidden");
      } else {
        elBoost.classList.add("hidden");
      }
    },

    /* Met à jour le compteur de réparations (n/target). */
    setRepairs(n) {
      if (!elRepairs) return;
      const target =
        window.CONFIG && CONFIG.REPAIR_TARGET ? CONFIG.REPAIR_TARGET : 3;
      elRepairs.textContent = "🔧 " + n + "/" + target;
    },
  };
})();
