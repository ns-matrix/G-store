// Use the visible viewport for overlay keyboards. Browsers that resize the
// layout viewport already provide the required space, so their inset is zero.
(() => {
  const root = document.documentElement;
  const viewport = window.visualViewport;
  const editable = 'textarea,[contenteditable="true"],input:not([type=button],[type=submit],[type=reset],[type=checkbox],[type=radio],[type=file],[type=hidden],[type=range],[type=color])';
  let frame, checkFocus = false, editing = false;
  function sync() {
    frame = 0;
    const field = document.activeElement;
    const input = field?.matches(editable) && !field.readOnly;
    const height = viewport?.height || window.innerHeight;
    const top = viewport?.offsetTop || 0;
    const bottom = Math.max(0, window.innerHeight - height - top);
    const overlay = (!viewport || viewport.scale <= 1.05) && window.innerHeight - height > 80;
    // Keep geometry stable when Tab moves from a field to a submit control.
    editing = !!(input || (editing && overlay));
    root.toggleAttribute('data-editing', editing);
    root.toggleAttribute('data-keyboard', editing && overlay);
    root.style.setProperty('--visible-height', height+'px');
    root.style.setProperty('--view-top', top+'px');
    root.style.setProperty('--view-bottom', bottom+'px');
    const dock = document.querySelector('.pocket-nav');
    const dockHeight = dock?.getBoundingClientRect().height || 0;
    root.style.setProperty('--field-space', Math.max(0,height-dockHeight)+'px');
    const reveal = checkFocus;
    checkFocus = false;
    if (!reveal || !field?.matches(editable+',select,button,a[href],summary') || !field.isConnected) return;
    const dialog = field.closest('dialog[open],.gift-choice');
    let start = top + 12, end = top + height - 12;
    if (dialog) {
      const box = dialog.getBoundingClientRect();
      start = Math.max(start, box.top+10);
      end = Math.min(end, box.bottom-10);
    } else {
      for (const bar of document.querySelectorAll('.header,.seller-sidebar,.pocket-nav')) {
        const rect = bar.getBoundingClientRect();
        if (!rect.height || !['fixed','sticky'].includes(getComputedStyle(bar).position)) continue;
        if (bar.matches('.pocket-nav')) end = Math.min(end, rect.top-8);
        else if (!bar.contains(field) && rect.height < height/2 && rect.top <= start)
          start = Math.max(start, rect.bottom+8);
      }
    }
    const rect = field.getBoundingClientRect();
    if (end <= start || !rect.height) return;
    if (rect.height > end-start) {
      // Keep native caret scrolling when a long editor already intersects the viewport.
      if (rect.top >= end || rect.bottom <= start)
        (dialog || window).scrollBy({top:rect.top-start,behavior:'instant'});
      return;
    }
    let target = rect.bottom;
    // Include a nearby submit action when both fit, without pinning it.
    const submit = input && field.form?.querySelector('button[type=submit],button:not([type]),input[type=submit]');
    if (submit && submit.offsetHeight) {
      const edge = submit.getBoundingClientRect().bottom;
      if (edge > target && edge - rect.top < end-start) target = edge;
    }
    const dy = rect.top < start ? rect.top-start : target > end ? target-end : 0;
    if (Math.abs(dy)>1) (dialog || window).scrollBy({top:dy,behavior:'instant'});
  }
  function schedule(reveal) {
    checkFocus ||= reveal;
    if (!frame) frame = requestAnimationFrame(sync);
  }
  document.addEventListener('focusin', () => schedule(true));
  document.addEventListener('focusout', () => schedule(false));
  window.addEventListener('resize', () => schedule(true));
  viewport?.addEventListener('resize', () => schedule(true));
  // Track native panning without fighting deliberate user scrolling.
  viewport?.addEventListener('scroll', () => schedule(false));
  window.addEventListener('pageshow', () => schedule(false));
  schedule(false);
})();
