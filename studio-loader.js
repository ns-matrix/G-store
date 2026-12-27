// Load Three.js on actual 3D pages only, not the storefront or account routes.
let studio, seller;
function ensureStudio() {
  if (document.querySelector('.studio3d[data-scene]') && !studio)
    studio = import('./scene3d.js').catch(() => { studio = null; });
  if (document.querySelector('.seller-shell') && !seller)
    seller = import('./seller-model.js').catch(() => { seller = null; });
}
document.addEventListener('heartcraft:render', ensureStudio);
ensureStudio();
