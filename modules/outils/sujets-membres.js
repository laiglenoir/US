class SujetsMembres {
    static init() {
        'use strict';

        const getJt = () => {
            const a = document.querySelector('a[href*="jt="]');
            const m = a && a.href.match(/[?&]jt=([^&#]+)/);
            return m ? m[1] : '';
        };
        const ALLIANCE_URL = (tag) => {
            const jt = getJt();
            return `/classementAlliance.php?alliance=${encodeURIComponent(tag)}` + (jt ? `&jt=${jt}` : '');
        };

        const TITLE_TEMPLATE = (pseudo) => `${pseudo} (OSD: / OSL: )`;
        const BODY_TEMPLATE = (pseudo) =>
            `[player]${pseudo}[/player]\nOSD :\nOSL :\nTDP :\nArmes :\nBouclier :\nVA :\nVC :\nArmée :`;

        const DELAY_MS = 300;
        const SECTION_TITLE_SELECTOR = 'h1, h2, .titre_forum, .forum_titre';
        const SUBMIT_RE = /envoyer|poster|valider|créer|creer|publier|ajouter|enregistrer|^ok$/i;
        const CANCEL_RE = /annuler|fermer|retour/i;

        const swordSvg = (mirror, color) => {
            const X = (v) => (mirror ? 32 - v : v);
            const ln = (a, b, c, d, w, s) =>
                `<line x1="${X(a)}" y1="${b}" x2="${X(c)}" y2="${d}" stroke="${s}" stroke-width="${w}" stroke-linecap="round"/>`;
            const ci = (a, b, r, f) => `<circle cx="${X(a)}" cy="${b}" r="${r}" fill="${f}"/>`;
            return (
                ln(5, 5, 17, 17, 7.5, '#000') + ln(15.5, 22.5, 22.5, 15.5, 4.6, '#000') +
                ln(20, 20, 25, 25, 5, '#000') + ci(26.5, 26.5, 3.6, '#000') +
                ln(5, 5, 17, 17, 4.5, color) + ln(15.5, 22.5, 22.5, 15.5, 2.2, '#f0c64b') +
                ln(20, 20, 25, 25, 2.6, '#4a4a4a') + ci(26.5, 26.5, 2.2, '#f0c64b')
            );
        };
        const ICON_HTML =
            '<svg width="18" height="18" viewBox="0 0 32 32" style="display:block">' +
            swordSvg(false, '#e8262f') + swordSvg(true, '#5594fa') + '</svg>';

        const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
        const isVisible = (e) => !!(e && (e.offsetParent !== null || (e.getClientRects && e.getClientRects().length)));

        async function waitFor(fn, timeout = 8000, step = 40) {
            const t0 = Date.now();
            while (Date.now() - t0 < timeout) {
                const v = fn();
                if (v) return v;
                await sleep(step);
            }
            return null;
        }

        function getSectionName() {
            let raw = '';
            const el = document.querySelector(SECTION_TITLE_SELECTOR);
            if (el) raw = el.textContent.trim();
            if (!raw) {
                const bold = [...document.querySelectorAll('td, div')]
                    .find((n) => n.children.length === 0 && /^[\w\-\[\] ]{2,40}$/.test(n.textContent.trim()));
                if (bold) raw = bold.textContent.trim();
            }
            const guess = raw.split(/\s+/)[0] || '';
            return (prompt("Nom de l'alliance (tag) :", guess) || '').trim();
        }

        function getExistingTitles() {
            return [...document.querySelectorAll('a')]
                .map((a) => a.textContent.trim().toLowerCase())
                .filter(Boolean);
        }

        async function getMembers(tag) {
            const res = await fetch(ALLIANCE_URL(tag), { credentials: 'include' });
            const html = await res.text();
            const doc = new DOMParser().parseFromString(html, 'text/html');
            const names = new Set();
            doc.querySelectorAll('a[href*="Pseudo="]').forEach((a) => {
                const m = a.href.match(/Pseudo=([^&]+)/i);
                const name = m ? decodeURIComponent(m[1]) : a.textContent.trim();
                if (name) names.add(name);
            });
            return [...names];
        }

        function findNewTopicBtn() {
            return document.querySelector('[onclick*="xajax_NouveauSujet"]');
        }

        function setValue(el, value) {
            el.focus();
            el.value = value;
            el.dispatchEvent(new Event('input', { bubbles: true }));
            el.dispatchEvent(new Event('change', { bubbles: true }));
        }

        function findSubmit(startEl) {
            let node = startEl;
            for (let i = 0; i < 6 && node; i++, node = node.parentElement) {
                const cands = [...node.querySelectorAll('input[type="submit"], input[type="button"], button, a, div[onclick], span[onclick], img[onclick]')]
                    .filter(isVisible);
                const hit = cands.find((c) => {
                    const txt = (c.value || c.textContent || c.alt || c.title || '').trim();
                    return SUBMIT_RE.test(txt) && !CANCEL_RE.test(txt);
                });
                if (hit) return hit;
            }
            return null;
        }

        function findTitleInput(textarea) {
            let node = textarea;
            for (let i = 0; i < 6 && node; i++, node = node.parentElement) {
                const inputs = [...node.querySelectorAll('input[type="text"], input:not([type])')].filter(isVisible);
                if (inputs.length) return { input: inputs[0], container: node };
            }
            return null;
        }

        async function createTopic(pseudo) {
            const before = new Set([...document.querySelectorAll('textarea')]);

            const openBtn = await waitFor(findNewTopicBtn, 5000);
            if (!openBtn) throw new Error('Bouton "Nouveau sujet" introuvable');
            openBtn.click();

            const textarea = await waitFor(
                () => [...document.querySelectorAll('textarea')].find((t) => !before.has(t) && isVisible(t)),
                8000
            );
            if (!textarea) throw new Error('Le formulaire de nouveau sujet ne s\'est pas ouvert');

            const found = findTitleInput(textarea);
            if (!found) throw Object.assign(new Error('Champ titre introuvable'), { html: textarea.parentElement.parentElement.outerHTML });

            setValue(found.input, TITLE_TEMPLATE(pseudo));
            setValue(textarea, BODY_TEMPLATE(pseudo));

            const submit = findSubmit(textarea);
            if (!submit) throw Object.assign(new Error('Bouton d\'envoi introuvable'), { html: found.container.outerHTML });
            submit.click();

            const done = await waitFor(() => !document.contains(textarea) || !isVisible(textarea), 10000);
            if (!done) throw Object.assign(new Error('Le formulaire est resté ouvert après l\'envoi'), { html: found.container.outerHTML });
        }

        async function run(btn) {
            if (btn.dataset.busy) return;
            const tag = getSectionName();
            if (!tag) return;

            if (!findNewTopicBtn()) return alert('Bouton "Nouveau sujet" introuvable sur cette page.');

            const reset = () => { delete btn.dataset.busy; btn.innerHTML = ICON_HTML; };
            btn.dataset.busy = '1';
            let members;
            try {
                members = await getMembers(tag);
            } catch (e) {
                reset();
                return alert('Erreur de lecture des membres : ' + e.message);
            }
            if (!members.length) {
                reset();
                return alert(`Aucun membre trouvé pour "${tag}". Vérifiez ALLIANCE_URL dans le script.`);
            }

            const existing = getExistingTitles();
            const todo = members.filter((m) => !existing.some((t) => t.startsWith(m.toLowerCase())));

            if (!confirm(
                `${members.length} membres trouvés pour "${tag}".\n` +
                `${todo.length} sujets à créer :\n\n${todo.join(', ')}\n\nContinuer ?`
            )) return reset();

            let ok = 0;
            for (const [i, pseudo] of todo.entries()) {
                btn.textContent = `${i + 1}/${todo.length}`;
                try {
                    await createTopic(pseudo);
                    ok++;
                } catch (e) {
                    console.error('[Fourmizzz sujets]', pseudo, e, e.html || '');
                    reset();
                    return alert(
                        `Arrêt sur "${pseudo}" (${ok} sujets créés) :\n${e.message}` +
                        (e.html ? '\n\nEnvoyez ceci à Claude :\n' + e.html.slice(0, 1500) : '')
                    );
                }
                await sleep(DELAY_MS);
            }
            reset();
            alert(`Terminé : ${ok} sujets créés.`);
            location.reload();
        }

        function addButton() {
            if (document.getElementById('fzz-sujets-btn')) return;
            if (!findNewTopicBtn()) return;

            const btn = document.createElement('span');
            btn.id = 'fzz-sujets-btn';
            btn.className = 'categorie_forum';
            btn.title = "Créer un sujet par membre de l'alliance";
            btn.innerHTML = ICON_HTML;
            btn.onclick = () => run(btn);

            const bubble = document.querySelector('[onclick*="marquerCommeLu"][class*="categorie_forum"]');
            if (bubble && bubble.parentElement) {
                btn.style.cssText =
                    'border:solid;border-width:1px;padding:3px;margin-left:5px;margin-right:5px;float:right;cursor:pointer;font-size:11px;line-height:18px;';
                bubble.insertAdjacentElement('afterend', btn);
            } else {
                btn.style.cssText =
                    'position:fixed;top:60px;right:15px;z-index:999999;padding:6px;background:#fff;' +
                    'border:2px solid #333;border-radius:4px;cursor:pointer;';
                document.body.appendChild(btn);
            }
        }

        addButton();
        setInterval(addButton, 1000);
    }
}
