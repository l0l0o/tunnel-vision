/* =========================================================================
   controls.js  —  Gestion des entrées joueur.
   Modifie uniquement Game.step (entier). Ne touche jamais à Game.rotation
   ni à aucun objet Three.js.

   API publique exposée sur window :
     Controls.init()     — installe les écouteurs (appelé une seule fois par main.js)
     Controls.enabled    — booléen, lecture seule depuis l'extérieur si besoin
   ========================================================================= */

window.Controls = (function () {

  /* ---- Anti-spam optionnel ------------------------------------------------
     On mémorise le timestamp du dernier cran validé.
     Si deux keydown arrivent en dessous de MIN_INTERVAL ms, on ignore le second.
     Valeur conservatrice : 60 ms (≈ 16 fps) pour laisser passer la répétition
     clavier native sans la doubler sur des claviers rapides.                 */
  const MIN_INTERVAL = 60; // ms
  let _lastTime = 0;

  /* ---- Handler clavier --------------------------------------------------- */
  function _onKeyDown(e) {
    // Démarrage / redémarrage géré par main.js → on ne fait rien si pas en jeu.
    if (!Game.running) return;

    // Anti-spam léger.
    const now = performance.now();
    if (now - _lastTime < MIN_INTERVAL) return;

    let moved = false;

    switch (e.key) {
      // Gauche : le tunnel "roule" vers la gauche → step augmente.
      case 'ArrowLeft':
      case 'a':
      case 'A':
      case 'q':   // AZERTY
      case 'Q':
        Game.step += 1;
        moved = true;
        break;

      // Droite : sens inverse → step diminue.
      case 'ArrowRight':
      case 'd':
      case 'D':
        Game.step -= 1;
        moved = true;
        break;

      default:
        break;
    }

    if (moved) {
      _lastTime = now;
      // Empêche le scroll de page sur les touches fléchées.
      e.preventDefault();
    }
  }

  /* ---- Support tactile (bonus) -------------------------------------------
     On écoute pointerdown (souris ou doigt).
     La moitié gauche de l'écran tourne dans un sens, la moitié droite dans
     l'autre. main.js écoute aussi pointerdown pour démarrer la partie, ce qui
     est cohérent : le premier pointerdown lance la partie (Game.running passe
     à true), mais comme notre guard "if (!Game.running) return" est évalué
     AVANT que main.js change l'état (ordre d'ajout des listeners), ce premier
     tap ne tourne pas. Les suivants tournent normalement.                     */
  function _onPointerDown(e) {
    if (!Game.running) return;

    // Ignorer les clics sur les éléments UI (overlay, boutons, etc.)
    if (e.target !== document.body &&
        e.target !== document.querySelector('canvas')) return;

    const now = performance.now();
    if (now - _lastTime < MIN_INTERVAL) return;

    const midX = window.innerWidth / 2;

    if (e.clientX < midX) {
      // Tap côté gauche → même sens que ArrowLeft
      Game.step += 1;
    } else {
      // Tap côté droit → même sens que ArrowRight
      Game.step -= 1;
    }

    _lastTime = now;
  }

  /* ---- init -------------------------------------------------------------- */
  function init() {
    // Un seul appel suffit ; on n'installe pas deux fois les listeners.
    window.addEventListener('keydown', _onKeyDown);
    window.addEventListener('pointerdown', _onPointerDown);
  }

  /* ---- API publique ------------------------------------------------------- */
  return {
    init,
    // Lecture seule : indique si le module répond aux entrées.
    get enabled() { return Game.running; }
  };

})();
