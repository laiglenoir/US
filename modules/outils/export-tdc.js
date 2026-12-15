class ExportTdC {
    static init() {
        'use strict';

        if (!location.pathname.toLowerCase().endsWith('/alliance.php')) return;

        // Adresse et clé gardées dans le navigateur : rien de secret dans le script publié.
        const CLE_CONFIG = 'fz_export_tdc';
        function lireConfig(redemander) {
            let c = null;
            try { c = JSON.parse(localStorage.getItem(CLE_CONFIG)); } catch (e) { }
            if (c && c.url && c.cle && !redemander) return c;
            const url = (prompt('Adresse de l’application Apps Script (https://script.google.com/…/exec) :', c?.url || '') || '').trim();
            const cle = url && (prompt('Clé d’export :', c?.cle || '') || '').trim();
            if (!url.startsWith('https://script.google.com/') || !cle) return null;
            try { localStorage.setItem(CLE_CONFIG, JSON.stringify({ url, cle })); } catch (e) { }
            return { url, cle };
        }

        // \u2b06\ufe0f = ⬆️, \u2191 = ↑
        const REGEX_CHASSE = /^(?:(?:\u2b06\ufe0f?|\u2191))?\s*([^:]+?)\s*:\s*([\d.,\s]+(?:[kmgt])?)\s*cm(?:²|2)\s+le\s+(\d{1,2})\/(\d{1,2})\/(\d{2}|\d{4})$/i;

        let enCours = false;
        let timerMaj = null;

        function nettoyerLigne(ligne) {
            return ligne
                .replace(/[\u00a0\u202f]/g, ' ')
                .replace(/\s+/g, ' ')
                .trim();
        }

        function extraireDepuisZone(zone) {
            if (!zone) return [];
            const clone = zone.cloneNode(true);
            clone.querySelectorAll('span[style*="float:right"], #btn-export-tdc').forEach(el => el.remove());

            const texte = clone.innerText || '';
            const lignesBrutes = texte.split(/\r?\n/).map(nettoyerLigne).filter(Boolean);

            let sectionActive = null; // 'RETOURS' | 'HISTORIQUE' | null
            const resultat = [];

            for (const ligne of lignesBrutes) {
                const upper = ligne.toUpperCase();

                if (upper.includes('RETOURS POSTES')) {
                    sectionActive = 'RETOURS';
                    continue;
                }

                if (upper.includes('HISTORIQUE')) {
                    sectionActive = 'HISTORIQUE';
                    continue;
                }

                if (
                    upper.startsWith('CHASSEURS') ||
                    upper.startsWith('PASSEURS') ||
                    upper.includes('FLOODEZ') ||
                    upper.startsWith('LIEN FICHIER')
                ) {
                    sectionActive = null;
                    continue;
                }

                if (sectionActive && REGEX_CHASSE.test(ligne)) {
                    resultat.push(ligne);
                }
            }

            return resultat;
        }

        function trouverBlocChasse() {
            const forum = document.querySelector('#forum') || document.body;
            if (!forum) return { lignes: [] };

            const candidats = Array.from(
                forum.querySelectorAll('[id^="editMessage"], [id^="editTopic"]')
            );

            let meilleuresLignes = [];

            for (const zone of candidats) {
                const lignes = extraireDepuisZone(zone);
                if (lignes.length > meilleuresLignes.length) {
                    meilleuresLignes = lignes;
                }
            }

            if (meilleuresLignes.length === 0) {
                meilleuresLignes = extraireDepuisZone(forum);
            }

            return { lignes: meilleuresLignes };
        }

        function envoyerChasses(lignes, bouton, redemander) {
            if (!lignes || !lignes.length) {
                alert('Aucune ligne RETOURS POSTES ou HISTORIQUE détectée sur la vue actuelle.');
                return;
            }

            const config = lireConfig(redemander);
            if (!config) return;

            const payload = {
                cle: config.cle,
                lignes: lignes
            };

            console.group('[Export TDC] Payload envoyé');
            console.log('URL cible:', config.url);
            console.log('Nombre de lignes:', payload.lignes.length);
            console.table(payload.lignes.map((ligne, idx) => ({ '#': idx + 1, ligne })));
            console.groupEnd();

            const texteInitial = bouton.dataset.libelle;
            bouton.dataset.envoi = '1';
            ecrireLibelle(bouton, 'Envoi...');

            fetch(config.url, {
                method: 'POST',
                mode: 'no-cors',
                headers: {
                    'Content-Type': 'text/plain;charset=utf-8'
                },
                body: JSON.stringify(payload)
            })
                .then(() => {
                    delete bouton.dataset.envoi;
                    ecrireLibelle(bouton, texteInitial);
                    alert(`Export envoyé (${lignes.length} ligne(s)).\n\n` + lignes.join('\n'));
                })
                .catch((err) => {
                    delete bouton.dataset.envoi;
                    ecrireLibelle(bouton, texteInitial);
                    console.error('[Export TDC] Erreur fetch :', err);
                    alert('Erreur lors de l’envoi : ' + err.message);
                });
        }

        // Le milieu de « Répondre » est en position absolue : on réserve sa largeur à droite
        function ajusterLargeur(btn) {
            const milieu = btn.querySelector('div');
            if (!milieu || btn.style.cssFloat !== 'right') return;
            const depasse = milieu.offsetLeft + milieu.offsetWidth + 5 - btn.offsetWidth;
            btn.style.marginRight = Math.max(0, depasse) + 'px';
        }

        const ICONE_EXPORT = `<svg width="25" height="23" viewBox="0 0 25 23" stroke-linejoin="round" style="vertical-align:top; background:url('images/bouton/nouveau_sujet_milieu.png') repeat">
        <rect x="10" y="4" width="14" height="15" rx="3" fill="#fff"/>
        <path d="M10 9V7a3 3 0 0 1 3-3h8a3 3 0 0 1 3 3v2z" fill="#3fa34d"/>
        <path d="M10 14h14M17 9v10" stroke="#a9d8a9" fill="none"/>
        <rect x="10" y="4" width="14" height="15" rx="3" fill="none" stroke="#1f6b2c" stroke-width="1.5"/>
        <path d="M1 9.5h5v-3l7 5-7 5v-3H1z" fill="#ffb020" stroke="#8a5200"/>
    </svg>`;

        function ecrireLibelle(btn, texte) {
            btn.dataset.libelle = texte;
            const cible = btn.querySelector('span') || btn;
            if (cible.textContent !== texte) cible.textContent = texte;
            ajusterLargeur(btn);
        }

        function placerBouton(btn) {
            const repondre = Array.from(document.querySelectorAll('#forum div[onclick*="xajax_repondre"]')).pop();

            if (repondre) {
                // Copie de l'habillage de « Répondre » (images et textes)
                if (!btn.querySelector('span')) {
                    btn.innerHTML = repondre.innerHTML;
                    btn.querySelector('span').style.outline = '';
                    btn.querySelector('div').style.paddingLeft = '6px'; // espace après l'icône
                    // Remplace la bulle par une icône d'export
                    const bulle = btn.querySelector('img');
                    if (bulle) bulle.outerHTML = ICONE_EXPORT;
                    const bout = btn.querySelector('div img');
                    if (bout) {
                        const gauche = bout.cloneNode();
                        gauche.setAttribute('style', 'position:absolute; right:100%; top:0; transform:scaleX(-1)');
                        btn.appendChild(gauche);
                    }
                    btn.querySelectorAll('img').forEach(img => img.addEventListener('load', () => ajusterLargeur(btn)));
                }
                btn.setAttribute('style', 'float:right; height:23px; display:inline-block; position:relative; white-space:nowrap; cursor:pointer');
                repondre.style.verticalAlign = 'top';
                if (repondre.previousElementSibling !== btn) {
                    repondre.insertAdjacentElement('beforebegin', btn);
                }
            } else {
                btn.remove();
                return;
            }

            ecrireLibelle(btn, btn.dataset.libelle || 'Exporter chasses');
        }

        function synchroniserBouton() {
            if (enCours) return;
            enCours = true;

            try {
                const { lignes } = trouverBlocChasse();
                let btn = document.getElementById('btn-export-tdc');

                // Uniquement sur un sujet du forum contenant des chasses
                if (!lignes.length || !document.querySelector('#forum div[onclick*="xajax_repondre"]')) {
                    if (btn) btn.remove();
                    return;
                }

                if (!btn) {
                    btn = document.createElement('div');
                    btn.id = 'btn-export-tdc';

                    btn.addEventListener('click', (e) => {
                        e.preventDefault();
                        e.stopPropagation();
                        if (btn.dataset.envoi) return;
                        const courant = trouverBlocChasse();
                        const lignesAJour = courant ? courant.lignes : [];
                        ecrireLibelle(btn, `Exporter chasses (${lignesAJour.length})`);
                        envoyerChasses(lignesAJour, btn, e.shiftKey); // Maj+clic : changer adresse ou clé
                    });
                }

                placerBouton(btn);
                ecrireLibelle(btn, btn.dataset.envoi ? 'Envoi...' : `Exporter chasses (${lignes.length})`);
            } catch (err) {
                console.error('[Export TDC] Erreur synchronisation :', err);
            } finally {
                enCours = false;
            }
        }

        function programmerSynchro(delai = 250) {
            clearTimeout(timerMaj);
            timerMaj = setTimeout(synchroniserBouton, delai);
        }

        const origOpen = XMLHttpRequest.prototype.open;
        const origSend = XMLHttpRequest.prototype.send;

        XMLHttpRequest.prototype.open = function (...args) {
            this._urlXhr = args[1] || '';
            return origOpen.apply(this, args);
        };

        XMLHttpRequest.prototype.send = function (...args) {
            this.addEventListener('loadend', () => {
                const urlStr = String(this._urlXhr || '');
                const bodyStr = String(args[0] || '');
                if (
                    urlStr.includes('alliance.php') ||
                    bodyStr.includes('callGetTopic') ||
                    bodyStr.includes('callGetForum') ||
                    bodyStr.includes('callGet')
                ) {
                    programmerSynchro(250);
                    setTimeout(synchroniserBouton, 700);
                }
            });
            return origSend.apply(this, args);
        };

        document.addEventListener('click', (e) => {
            if (e.target && e.target.closest && e.target.closest('#forum')) {
                programmerSynchro(300);
                setTimeout(synchroniserBouton, 800);
            }
        });

        const observateurForum = new MutationObserver(() => {
            const forum = document.querySelector('#forum');
            if (forum && !document.getElementById('btn-export-tdc')) {
                programmerSynchro(150);
            }
        });

        function demarrerObservateur() {
            const cible = document.querySelector('#forum') || document.body;
            if (cible) {
                observateurForum.observe(cible, { childList: true, subtree: true });
            }
            synchroniserBouton();
            setTimeout(synchroniserBouton, 600);
            setTimeout(synchroniserBouton, 1500);
        }

        if (document.readyState === 'loading') {
            document.addEventListener('DOMContentLoaded', demarrerObservateur);
        } else {
            demarrerObservateur();
        }
    }
}
