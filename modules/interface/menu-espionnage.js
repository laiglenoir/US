class MenuEspionnage {
    static init() {
        const ICONE = '<svg viewBox="0 0 64 64" width="36" height="36" style="display:block;margin:0 auto" fill="none" stroke="#fff" stroke-linecap="round" stroke-linejoin="round"><circle cx="27" cy="27" r="23" stroke-width="4"/><path d="M45 45L59 59" stroke-width="8"/><g fill="#fff" stroke="none"><circle cx="27" cy="17" r="4.5"/><ellipse cx="27" cy="26" rx="3" ry="4.5"/><ellipse cx="27" cy="38" rx="5.5" ry="7.5"/></g><path stroke-width="2" d="M25 14L21 9L16 10M29 14L33 9L38 10M25 24L18 20L14 14M29 24L36 20L40 14M24 27L16 28L11 25M30 27L38 28L43 25M25 29L18 35L16 43M29 29L36 35L38 43"/></svg>';

        if (ESPIONNAGE.traceur) ESPIONNAGE.traceur.majOnglets();
        if (!ESPIONNAGE.traceur && !ESPIONNAGE.profiler) return;

        function basculer() {
            const t = ESPIONNAGE.traceur, p = ESPIONNAGE.profiler;
            if (p) p.fermer();
            if (t) t.ouvrir(); else p.ouvrir();
        }
        // Referme le menu Communauté : il reste fermé jusqu'au prochain clic sur « Communauté » (bandeau).
        function fermerMenu(menu) {
            menu.style.setProperty('display', 'none', 'important');
            const rouvrir = (e) => {
                const cible = e.target.closest && e.target.closest('#menu_horizontal, [id*="ommunaute"]');
                if (!cible || menu.contains(e.target)) return;
                menu.style.removeProperty('display');
                document.removeEventListener('click', rouvrir, true);
            };
            document.addEventListener('click', rouvrir, true);
        }
        function ajouterAuMenu() {
            if (document.getElementById('entreeEspionnage')) return;
            const menu = document.getElementById('menuCommunaute');
            const forum = menu && menu.querySelector('a.boutonForum');
            if (!forum) return;
            const li = forum.closest('li').cloneNode(true);
            li.id = 'entreeEspionnage';
            const a = li.querySelector('a');
            a.href = '#';
            a.removeAttribute('target');
            const icone = a.querySelector('span');
            const image = 'data:image/svg+xml,' + encodeURIComponent(ICONE.replace('<svg ', '<svg xmlns="http://www.w3.org/2000/svg" '));
            icone.style.setProperty('background', 'url("' + image + '") center / contain no-repeat', 'important');
            icone.style.transform = 'scale(1.25)';
            a.textContent = '';
            a.append(icone, 'Traceur');
            a.addEventListener('click', (e) => { e.preventDefault(); e.stopPropagation(); fermerMenu(menu); basculer(); });
            menu.append(li);
        }
        ajouterAuMenu();
        new MutationObserver(ajouterAuMenu).observe(document.body, { childList: true, subtree: true });
    }
}
