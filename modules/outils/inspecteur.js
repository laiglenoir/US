class Inspecteur {
    static init() {
        'use strict';

        const CLE_STOCKAGE = 'fz-inspecteur-v5';
        const DELAI_AUTO_MS = 2500;
        const MAX_ENVOIS = 25;

        let modeSelectionHtml = false;
        let selectionFigee = false; // après un clic, le survol ne change plus la zone
        let cibleActive = null;
        let dernierSurvol = null;
        let observer = null;
        let timerMutation = null;
        let historiqueEnvois = [];
        try { historiqueEnvois = JSON.parse(sessionStorage.getItem('fz-inspecteur-envois')) || []; } catch (e) { }

        const nettoyerTexte = (t) => String(t || '').replace(/\s+/g, ' ').trim();
        const tronquer = (t, max = 65) => {
            const s = nettoyerTexte(t);
            return s.length > max ? s.slice(0, max - 1) + '…' : s;
        };

        const estInspecteur = (el) =>
            Boolean(el && (el.dataset?.fzInspecteur === '1' || el.closest?.('[data-fz-inspecteur="1"]')));

        const estElementExterne = (el) => {
            if (!el || estInspecteur(el)) return false;
            const id = el.id || '';
            const cls = typeof el.className === 'string' ? el.className : '';
            return (
                /^fz[_-]/i.test(id) ||
                /\bfz[_-][a-z0-9_-]+/i.test(cls) ||
                Boolean(el.dataset?.fzOutil) ||
                Boolean(el.dataset?.greazz)
            );
        };

        function enregistrerEnvoi(type, details) {
            const heure = new Date().toTimeString().slice(0, 8);
            historiqueEnvois.unshift(`[${heure}] ${type} -> ${tronquer(details, 110)}`);
            if (historiqueEnvois.length > MAX_ENVOIS) {
                historiqueEnvois.length = MAX_ENVOIS;
            }
            try { sessionStorage.setItem('fz-inspecteur-envois', JSON.stringify(historiqueEnvois.map(masquer))); } catch (e) { }
        }

        function activerTraceEnvois() {
            const origFetch = window.fetch;
            if (typeof origFetch === 'function' && !origFetch.__fzTrace) {
                window.fetch = async function (...args) {
                    const url = typeof args[0] === 'string' ? args[0] : (args[0]?.url || '');
                    const opts = args[1] || {};
                    const body = typeof opts.body === 'string' ? opts.body : '';
                    if (url || body) {
                        const urlClean = url.replace(/([?&;])jt=[^&"'#\s]+/g, '$1jt=XXX');
                        const bodyClean = body.replace(/(jt=)[^&"'#\s]+/g, '$1XXX');
                        enregistrerEnvoi('fetch', `${(opts.method || 'GET').toUpperCase()} ${urlClean}${bodyClean ? ' | ' + bodyClean : ''}`);
                    }
                    return origFetch.apply(this, args);
                };
                window.fetch.__fzTrace = true;
            }

            const ouvrirXhr = XMLHttpRequest.prototype.open, envoyerXhr = XMLHttpRequest.prototype.send;
            XMLHttpRequest.prototype.open = function (methode, url) {
                this.__fz = `${methode} ${url}`;
                return ouvrirXhr.apply(this, arguments);
            };
            XMLHttpRequest.prototype.send = function (corps) {
                enregistrerEnvoi('xhr', masquer(`${this.__fz}${typeof corps === 'string' ? ' | ' + corps : ''}`));
                return envoyerXhr.apply(this, arguments);
            };

            document.addEventListener('submit', (e) => {
                const f = e.target;
                if (!f || estInspecteur(f)) return;
                const action = (f.getAttribute('action') || location.pathname).split('?')[0];
                const methode = (f.getAttribute('method') || 'GET').toUpperCase();
                const champs = f instanceof HTMLFormElement
                    ? [...new FormData(f).entries()]
                        .map(([k, v]) => `${k}=${k === 'jt' ? 'XXX' : tronquer(String(v), 20)}`)
                        .join('&')
                    : '';
                enregistrerEnvoi('submit', `${methode} ${action}${champs ? ' (' + champs + ')' : ''}`);
            }, true);

            document.addEventListener('click', (e) => {
                const cible = e.target?.closest?.(
                    'button, input[type="submit"], input[type="button"], a[onclick], [id*="flood" i], [id*="transfer" i], [name*="ChoixArmee"], [name*="Transferer"]'
                );
                if (!cible || estInspecteur(cible)) return;
                const label = nettoyerTexte(cible.value || cible.textContent || cible.id || cible.getAttribute('name') || '');
                const onclick = cible.getAttribute('onclick') || '';
                enregistrerEnvoi('clic', `${label || '(bouton)'}${onclick ? ' [onclick: ' + tronquer(onclick, 45) + ']' : ''}`);
            }, true);
        }

        function extraireAttributsUtiles(el) {
            const parts = [];
            const onclick = el.getAttribute('onclick');
            if (onclick) parts.push(`onclick="${tronquer(onclick, 45)}"`);

            const onchange = el.getAttribute('onchange');
            if (onchange) parts.push(`onchange="${tronquer(onchange, 35)}"`);

            const dataAttrs = [...(el.attributes || [])]
                .filter((a) => a.name.startsWith('data-') && a.name !== 'data-fz-inspecteur')
                .slice(0, 3)
                .map((a) => `${a.name}="${tronquer(a.value, 25)}"`);

            return [...parts, ...dataAttrs].join(' ');
        }

        function decrireElement(el) {
            const tag = el.tagName.toLowerCase();
            const id = el.id ? '#' + el.id : '';
            const name = el.getAttribute('name') ? `[name="${el.getAttribute('name')}"]` : '';
            const classes = [...(el.classList || [])].slice(0, 3).map((c) => '.' + c).join('');
            const cache = el.getClientRects().length === 0 ? ' (caché)' : '';
            const attrs = extraireAttributsUtiles(el);
            return `${tag}${id}${name}${classes}${cache}${attrs ? ' ' + attrs : ''}`;
        }

        function compresserDoublons(liste, limite = 35) {
            const compteurs = new Map();
            for (const item of liste) {
                if (!item) continue;
                compteurs.set(item, (compteurs.get(item) || 0) + 1);
            }
            return [...compteurs.entries()]
                .slice(0, limite)
                .map(([item, count]) => (count > 1 ? `${item} [x${count}]` : item));
        }

        function listerElements(selecteur, formateur, limite = 35) {
            const elements = [...document.querySelectorAll(selecteur)]
                .filter((el) => !estInspecteur(el))
                .map(formateur)
                .filter(Boolean);
            return compresserDoublons(elements, limite);
        }

        function lireStockage() {
            try {
                return JSON.parse(localStorage.getItem(CLE_STOCKAGE)) || {};
            } catch (e) {
                return {};
            }
        }

        function ecrireStockage(data) {
            try {
                localStorage.setItem(CLE_STOCKAGE, JSON.stringify(data));
            } catch (e) { }
        }

        function clePageCourante() {
            const params = [...new URLSearchParams(location.search).keys()].join(',');
            return location.pathname + (params ? '?' + params : '');
        }

        function analyserPageCourante() {
            const titres = listerElements('h1,h2,h3,h4,legend', (el) => tronquer(el.textContent, 65), 20);

            const boutons = listerElements(
                'button,input[type=button],input[type=submit],input[type=reset],[role=button]',
                (el) => {
                    const label = tronquer(
                        el.value || el.textContent || el.getAttribute('aria-label') || el.title || '',
                        40
                    );
                    const typeAttr = el.getAttribute('type') ? ` type=${el.getAttribute('type')}` : '';
                    return `${decrireElement(el)}${typeAttr}${label ? ' -> "' + label + '"' : ''}`;
                },
                30
            );

            const champs = listerElements(
                'input:not([type=hidden]):not([type=button]):not([type=submit]):not([type=reset]),select,textarea',
                (el) => {
                    const typeAttr = el.tagName === 'INPUT' && el.type ? ` (${el.type})` : '';
                    const ph = el.getAttribute('placeholder') ? ` ph="${tronquer(el.placeholder, 25)}"` : '';
                    return `${decrireElement(el)}${typeAttr}${ph}`;
                },
                30
            );

            const formulaires = listerElements(
                'form',
                (el) => {
                    const methode = (el.getAttribute('method') || 'GET').toUpperCase();
                    const action = (el.getAttribute('action') || '(courante)').split('?')[0];
                    return `${decrireElement(el)} [${methode}] -> ${action}`;
                },
                15
            );

            const tableaux = listerElements(
                'table',
                (el) => {
                    const lignes = el.rows ? el.rows.length : el.querySelectorAll('tr').length;
                    const entetes = [...el.querySelectorAll('th')]
                        .map((th) => tronquer(th.textContent, 25))
                        .filter(Boolean)
                        .slice(0, 6)
                        .join(' | ');
                    return `${decrireElement(el)} (${lignes} lignes)${entetes ? ' [th: ' + entetes + ']' : ''}`;
                },
                20
            );

            const externes = listerElements(
                '[id^="fz"],[class*="fz_"],[class*="fz-"],[data-fz-outil],[data-greazz],button,a,div,span',
                (el) => {
                    if (!estElementExterne(el)) return null;
                    const txt = tronquer(el.textContent, 30);
                    return `${decrireElement(el)}${txt ? ' : "' + txt + '"' : ''}`;
                },
                25
            );

            const liensUtiles = listerElements(
                'a[href]',
                (el) => {
                    const href = el.getAttribute('href') || '';
                    if (!href || href.startsWith('#') || href.startsWith('javascript:')) return null;
                    const hrefSansJt = href.replace(/([?&;])jt=[^&"'#\s]+/g, '$1jt=XXX');
                    const texte = tronquer(el.textContent, 28);
                    return `${texte ? '"' + texte + '" ' : ''}-> ${tronquer(hrefSansJt, 50)}`;
                },
                20
            );

            const scripts = listerElements(
                'script[src],script[id]',
                (el) => el.id || (el.src || '').split('?')[0],
                20
            );

            const envoisBloc = historiqueEnvois.length
                ? 'ENVOIS TRACES\n  ' + historiqueEnvois.join('\n  ')
                : '';

            const section = [
                'TITRES\n  ' + (titres.join('\n  ') || '(aucun)'),
                'BOUTONS\n  ' + (boutons.join('\n  ') || '(aucun)'),
                'CHAMPS\n  ' + (champs.join('\n  ') || '(aucun)'),
                'FORMULAIRES\n  ' + (formulaires.join('\n  ') || '(aucun)'),
                'TABLEAUX\n  ' + (tableaux.join('\n  ') || '(aucun)'),
                'EXT / SCRIPTS\n  ' + (externes.join('\n  ') || '(aucun)'),
                'LIENS\n  ' + (liensUtiles.join('\n  ') || '(aucun)'),
                'SCRIPTS\n  ' + (scripts.join('\n  ') || '(aucun)'),
                envoisBloc
            ]
                .filter(Boolean)
                .join('\n');

            const tout = lireStockage();
            const cle = clePageCourante();
            tout[cle] = {
                maj: new Date().toISOString().slice(0, 19).replace('T', ' '),
                contenu: section
            };
            ecrireStockage(tout);
            return { cle, entree: tout[cle], tout };
        }

        function genererSelecteur(el) {
            if (!el || el.nodeType !== 1) return '';
            if (el.id) return '#' + CSS.escape(el.id);

            const parts = [];
            let curr = el;
            while (curr && curr.nodeType === 1 && curr !== document.body && parts.length < 5) {
                let part = curr.tagName.toLowerCase();
                if (curr.id) {
                    parts.unshift('#' + CSS.escape(curr.id));
                    break;
                }
                const cls = [...(curr.classList || [])].filter((c) => !c.startsWith('fz-')).slice(0, 2);
                if (cls.length) part += '.' + cls.map((c) => CSS.escape(c)).join('.');

                const parent = curr.parentElement;
                if (parent) {
                    const memeTag = [...parent.children].filter((c) => c.tagName === curr.tagName);
                    if (memeTag.length > 1) {
                        part += `:nth-of-type(${memeTag.indexOf(curr) + 1})`;
                    }
                }
                parts.unshift(part);
                curr = parent;
            }
            return parts.join(' > ');
        }

        function htmlNettoye(el) {
            const clone = el.cloneNode(true);
            clone.querySelectorAll('script,[data-fz-inspecteur="1"]').forEach((n) => n.remove());
            clone.querySelectorAll('*').forEach((n) => {
                if (n.style && n.dataset?.fzSurvol) {
                    n.style.outline = n.dataset.fzAncienOutline || '';
                    delete n.dataset.fzSurvol;
                    delete n.dataset.fzAncienOutline;
                }
            });
            const cacherValeur = (n) => { if (n.matches('input[type=hidden],input[type=password]')) n.setAttribute('value', 'XXX'); };
            if (clone.matches('input')) cacherValeur(clone);
            clone.querySelectorAll('input').forEach(cacherValeur);
            clone.querySelectorAll('textarea').forEach((n) => { n.textContent = ''; });
            const selecteur = genererSelecteur(el);
            const corps = clone.outerHTML.replace(/([?&;]jt=)[^&"'#\s]+/g, '$1XXX');
            return `<!-- sélecteur: ${selecteur} -->\n${corps}`;
        }

        function masquer(texte) {
            const moi = document.querySelector('#pseudo')?.textContent.trim();
            let s = String(texte)
                .replace(/([?&;( |](?:jt|t)=)[^&"'#\s)<]+/g, '$1XXX')
                .replace(/\b[a-f0-9]{24,}\b/gi, 'XXX');
            if (moi) s = s.split(moi).join('MOI');
            return s;
        }

        async function copierTexte(brut) {
            const actifs = MODULES.filter((m) => !lireDesactives()[m.nom]).map((m) => m.nom).join(', ');
            const texte = masquer(`PAGE ${location.pathname} | écran ${innerWidth}x${innerHeight}\nMODULES ACTIFS ${actifs}\n\n${brut}`);
            const fallback = () => {
                const ta = document.createElement('textarea');
                ta.value = texte;
                ta.style.cssText = 'position:fixed;opacity:0;pointer-events:none';
                document.body.appendChild(ta);
                ta.select();
                let ok = false;
                try {
                    ok = document.execCommand('copy');
                } catch (e) { }
                ta.remove();
                return ok;
            };

            if (navigator.clipboard && navigator.clipboard.writeText) {
                try {
                    await navigator.clipboard.writeText(texte);
                    return true;
                } catch (e) {
                    return fallback();
                }
            }
            return fallback();
        }

        function nettoyerSurvol() {
            if (dernierSurvol && dernierSurvol.dataset?.fzSurvol) {
                dernierSurvol.style.outline = dernierSurvol.dataset.fzAncienOutline || '';
                delete dernierSurvol.dataset.fzSurvol;
                delete dernierSurvol.dataset.fzAncienOutline;
            }
            dernierSurvol = null;
        }

        function surlignerCible(el) {
            nettoyerSurvol();
            if (!el || el.nodeType !== 1 || estInspecteur(el)) return;
            cibleActive = el;
            el.dataset.fzSurvol = '1';
            el.dataset.fzAncienOutline = el.style.outline || '';
            el.style.outline = '2px solid #e53935';
            dernierSurvol = el;
            majBarreSelection();
        }

        function activerSelectionHtml(activer) {
            modeSelectionHtml = activer;
            selectionFigee = false;
            cibleActive = null;
            boutonInspecter.textContent = activer ? '🎯 Cible' : '🔍 HTML';
            boutonInspecter.style.background = activer ? '#ffeb3b' : '#fff';
            if (!activer) {
                nettoyerSurvol();
            }
            majBarreSelection();
        }

        async function copierCibleActive() {
            if (!cibleActive) return;
            const code = htmlNettoye(cibleActive);
            activerSelectionHtml(false);
            const ok = await copierTexte(code);
            if (!ok) prompt('Copie le code HTML :', code);
            boutonInspecter.textContent = ok ? '✅ Copié' : '⚠️ Manuel';
            setTimeout(() => {
                if (!modeSelectionHtml) boutonInspecter.textContent = '🔍 HTML';
            }, 2000);
        }

        document.addEventListener(
            'mouseover',
            (e) => {
                if (!modeSelectionHtml || selectionFigee || estInspecteur(e.target)) return;
                surlignerCible(e.target);
            },
            true
        );

        document.addEventListener(
            'click',
            async (e) => {
                if (!modeSelectionHtml || estInspecteur(e.target)) return;
                e.preventDefault();
                e.stopPropagation();

                // PC comme téléphone : on sélectionne, puis ↑ Parent / ↓ Fils, puis Copier
                selectionFigee = true;
                surlignerCible(e.target);
            },
            true
        );

        document.addEventListener('keydown', (e) => {
            if (!modeSelectionHtml || !cibleActive) return;
            if (e.key === 'Escape') {
                activerSelectionHtml(false);
            } else if (e.key === 'ArrowUp' && cibleActive.parentElement && !estInspecteur(cibleActive.parentElement)) {
                e.preventDefault();
                surlignerCible(cibleActive.parentElement);
            } else if (e.key === 'ArrowDown' && cibleActive.firstElementChild) {
                e.preventDefault();
                surlignerCible(cibleActive.firstElementChild);
            } else if (e.key === 'Enter') {
                e.preventDefault();
                copierCibleActive();
            }
        });

        const barre = document.createElement('div');
        barre.dataset.fzInspecteur = '1';
        barre.style.cssText = [
            'position:fixed',
            'left:8px',
            'bottom:8px',
            'z-index:2147483647',
            'display:flex',
            'flex-wrap:wrap',
            'gap:5px',
            'padding:6px',
            'max-width:calc(100vw - 16px)',
            'background:#dfc28a',
            'border:2px solid #88602c',
            'border-radius:8px',
            'font:12px/1.2 Arial,sans-serif'
        ].join(';');

        const barreSelection = document.createElement('div');
        barreSelection.dataset.fzInspecteur = '1';
        barreSelection.style.cssText = [
            'display:none',
            'width:100%',
            'align-items:center',
            'gap:4px',
            'margin-bottom:2px',
            'color:#38240e',
            'font-size:11px'
        ].join(';');

        const labelSelecteur = document.createElement('span');
        labelSelecteur.dataset.fzInspecteur = '1';
        labelSelecteur.style.cssText =
            'flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;color:#38240e';

        function creerBouton(texte, onClick, bg = '#fff', titre = '') {
            const b = document.createElement('button');
            b.type = 'button';
            b.dataset.fzInspecteur = '1';
            b.textContent = texte;
            if (titre) b.title = titre;
            b.style.cssText = [
                'padding:6px 8px',
                `background:${bg}`,
                'color:#111',
                'border:1px solid #111',
                'border-radius:6px',
                'cursor:pointer',
                'font-weight:600'
            ].join(';');
            b.addEventListener('click', (e) => {
                e.stopPropagation();
                onClick(b);
            });
            return b;
        }

        function majBarreSelection() {
            if (!modeSelectionHtml) {
                barreSelection.style.display = 'none';
                return;
            }
            barreSelection.style.display = 'flex';
            labelSelecteur.textContent = cibleActive ? genererSelecteur(cibleActive) : 'Tape/clic sur un élément…';
        }

        const btnParent = creerBouton('↑ Parent', () => {
            if (cibleActive?.parentElement && !estInspecteur(cibleActive.parentElement)) {
                surlignerCible(cibleActive.parentElement);
            }
        });
        const btnEnfant = creerBouton('↓ Fils', () => {
            if (cibleActive?.firstElementChild) {
                surlignerCible(cibleActive.firstElementChild);
            }
        });
        const btnCopierSel = creerBouton('📋 Copier', copierCibleActive, '#a5d6a7');

        barreSelection.append(labelSelecteur, btnParent, btnEnfant, btnCopierSel);
        barre.appendChild(barreSelection);

        const btnPage = creerBouton('📋 Page', async (b) => {
            const { cle, entree } = analyserPageCourante();
            const rapport = `=== ${cle} (${entree.maj}) ===\n${entree.contenu}`;
            const ok = await copierTexte(rapport);
            if (!ok) prompt('Copie le rapport de la page :', rapport);
            b.textContent = ok ? '✅ Page' : '⚠️ Manuel';
            setTimeout(() => {
                b.textContent = '📋 Page';
            }, 2000);
        }, '#fff', 'Copier la structure de la page courante');

        const btnTout = creerBouton('📚 Tout', async (b) => {
            const { tout } = analyserPageCourante();
            const rapport = Object.entries(tout)
                .map(([page, entree]) => `=== ${page} (${entree.maj || ''}) ===\n${entree.contenu}`)
                .join('\n\n');
            const ok = await copierTexte(rapport);
            if (!ok) prompt('Copie tout l’historique :', rapport);
            b.textContent = ok ? '✅ Tout' : '⚠️ Manuel';
            setTimeout(() => {
                b.textContent = '📚 Tout';
            }, 2000);
        }, '#fff', 'Copier toutes les pages analysées');

        const boutonInspecter = creerBouton('🔍 HTML', () => {
            activerSelectionHtml(!modeSelectionHtml);
        }, '#fff', 'Sélectionner un élément et copier son HTML nettoyé');

        const btnVider = creerBouton('🗑', (b) => {
            try {
                localStorage.removeItem(CLE_STOCKAGE);
            } catch (e) { }
            historiqueEnvois.length = 0;
            try { sessionStorage.removeItem('fz-inspecteur-envois'); } catch (e) { }
            b.textContent = 'Vidé';
            setTimeout(() => {
                b.textContent = '🗑';
            }, 1800);
        }, '#fff', 'Vider l’historique stocké et les envois tracés');

        barre.append(btnPage, btnTout, boutonInspecter, btnVider);
        document.body.appendChild(barre);

        activerTraceEnvois();
        setTimeout(analyserPageCourante, DELAI_AUTO_MS);

        observer = new MutationObserver((mutations) => {
            const pertinent = mutations.some((m) =>
                [...m.addedNodes].some((n) => n.nodeType === 1 && !estInspecteur(n))
            );
            if (!pertinent) return;
            clearTimeout(timerMutation);
            timerMutation = setTimeout(analyserPageCourante, 800);
        });
        observer.observe(document.body, { childList: true, subtree: true });
    }
}
