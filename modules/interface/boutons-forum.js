function installerBoutonForum(id, libelle, action, fleche = false, condition = () => true) {
    if (!/\/alliance\.php$/i.test(location.pathname)) return;
    function synchroniser() {
        const forum = document.getElementById('forum');
        const repondre = forum && condition(forum) && [...forum.querySelectorAll('div[onclick*="xajax_repondre"]')].filter(e => e.getClientRects().length).pop();
        const existant = document.getElementById(id);
        if (!repondre) { existant?.remove(); return; }
        if (existant && forum.contains(existant) && existant.parentNode === repondre.parentNode) return;
        existant?.remove();
        const bouton = document.createElement('button');
        bouton.type = 'button';
        bouton.id = id;
        bouton.style.cssText = 'float:right;display:inline-flex;align-items:center;gap:4px;min-height:23px;margin:0 3px;padding:2px 6px;border:1px solid #88602c;border-radius:4px;background:#dfc28a;color:#38240e;font: bold 12px Arial,sans-serif;cursor:pointer';
        if (fleche) bouton.innerHTML = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M12 19V5m-6 6 6-6 6 6M5 3h14"/></svg>';
        bouton.append(document.createTextNode(libelle));
        bouton.addEventListener('click', e => { e.preventDefault(); e.stopPropagation(); action(forum); });
        repondre.insertAdjacentElement('beforebegin', bouton);
    }
    let timer;
    const observer = new MutationObserver(mutations => {
        const forum = document.getElementById('forum');
        if (!forum || !document.getElementById(id) || mutations.some(m => forum.contains(m.target) || [...m.addedNodes].some(n => n === forum || n.nodeType === 1 && n.contains(forum)))) {
            clearTimeout(timer);
            timer = setTimeout(synchroniser, 120);
        }
    });
    observer.observe(document.body, { childList: true, subtree: true });
    synchroniser();
}
