class ExportArmee {
    static init() {
        'use strict';

        if (!location.pathname.toLowerCase().endsWith('/armee.php')) return;
        if (document.getElementById('bao_exportArmeeBtn')) return;

        const DECALAGE_BOUTON = -8;
        const NB_LIEUX = 3;
        const NOMS_UNITES = [
            'Jeune Soldate Naine', 'Soldate Naine', 'Naine d’Élite',
            'Jeune Soldate', 'Soldate', 'Concierge', 'Concierge d’Élite',
            'Artilleuse', 'Artilleuse d’Élite', 'Soldate d’Élite',
            'Tank', 'Tank d’Élite', 'Tueuse', 'Tueuse d’Élite'
        ];

        const UNITES = {
            VIE: [8, 10, 13, 16, 20, 30, 40, 10, 12, 27, 35, 50, 50, 55],
            ATT: [3, 5, 7, 10, 15, 1, 1, 30, 35, 24, 55, 80, 50, 55],
            DEF: [2, 4, 6, 9, 14, 25, 35, 15, 18, 23, 1, 1, 50, 55],
            COUT: [16, 20, 26, 30, 36, 70, 100, 30, 34, 44, 100, 150, 80, 90]
        };

        const STATS_DOM = {
            'Vie': 'Vie',
            'Dégats en attaque': 'Attaque',
            'Dégats en défenses': 'Défense',
            'Consommation journalière': 'Conso/jour',
            'Effectif total': 'Effectif'
        };

        const nettoie = (s) => (s || '').replace(/[\s\u00a0\u202f]+/g, ' ').trim();

        const versNombre = (s) => {
            const t = nettoie(s);
            if (!/\d/.test(t)) return null;
            const n = parseInt(t.replace(/[^\d-]/g, '').replace(/^-+$/, ''), 10);
            return isNaN(n) ? null : n;
        };

        const fmt = (n) => {
            if (n === null || n === undefined || !Number.isFinite(n)) return '-';
            return String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
        };

        function normUnite(s) {
            return nettoie(s)
                .normalize('NFD')
                .replace(/[\u0300-\u036f]/g, '')
                .replace(/[’‘']/g, "'")
                .toLowerCase();
        }

        function indexUniteParNom(nom) {
            const n = normUnite(nom);
            const idxDirect = NOMS_UNITES.findIndex((u) => normUnite(u) === n);
            if (idxDirect >= 0) return idxDirect;
            if (n.includes('jeune soldate naine')) return 0;
            if (n.includes('soldate naine')) return 1;
            if (n.includes('naine')) return 2;
            if (n.includes('jeune soldate')) return 3;
            if (n.includes('concierge') && n.includes('elite')) return 6;
            if (n.includes('concierge')) return 5;
            if (n.includes('artilleuse') && n.includes('elite')) return 8;
            if (n.includes('artilleuse')) return 7;
            if (n.includes('soldate') && n.includes('elite')) return 9;
            if (n.includes('soldate')) return 4;
            if (n.includes('tank') && n.includes('elite')) return 11;
            if (n.includes('tank')) return 10;
            if (n.includes('tueuse') && n.includes('elite')) return 13;
            if (n.includes('tueuse')) return 12;
            return -1;
        }

        function sommeStat(unites, coefs) {
            return unites.reduce((acc, v, i) => acc + (v || 0) * (coefs[i] || 0), 0);
        }

        function vieLieu(unites, bouclier, lieuIdx, niveauLieu) {
            const base = sommeStat(unites, UNITES.VIE);
            let total = base + Math.round((base * (bouclier || 0)) / 10);
            if (lieuIdx === 1) total += Math.round((base * ((niveauLieu || 0) + 2)) / 20);
            else if (lieuIdx === 2) total += Math.round((base * (((niveauLieu || 0) + 2) * 3)) / 20);
            return total;
        }

        function statArmee(unites, coefs, armes) {
            const base = sommeStat(unites, coefs);
            return base + Math.round((base * (armes || 0)) / 10);
        }

        function consoJour(unites, lieuIdx) {
            return sommeStat(unites, UNITES.COUT) * 0.05 * (lieuIdx + 1);
        }

        function lireNiveauxPage(url) {
            return fetch(location.origin + url, { credentials: 'same-origin' })
                .then((r) => r.text())
                .then((html) => {
                    const doc = new DOMParser().parseFromString(html, 'text/html');
                    return Array.from(doc.querySelectorAll('.ligneAmelioration')).map((el) => {
                        const n = el.querySelector('.niveau_amelioration');
                        const m = n && n.textContent.match(/(\d+)/);
                        return m ? parseInt(m[1], 10) : 0;
                    });
                });
        }

        async function lireNiveauxJeu() {
            const cle = 'bao_export_armee_niveaux_v1';
            try {
                const c = JSON.parse(localStorage.getItem(cle) || 'null');
                if (c && Date.now() - c.t < 600000 && Array.isArray(c.constr) && Array.isArray(c.rech)) {
                    return c;
                }
            } catch (_) { }

            try {
                const [constr, rech] = await Promise.all([
                    lireNiveauxPage('/construction.php'),
                    lireNiveauxPage('/laboratoire.php')
                ]);
                const data = { t: Date.now(), constr, rech };
                try { localStorage.setItem(cle, JSON.stringify(data)); } catch (_) { }
                return data;
            } catch (_) {
                return { t: Date.now(), constr: [], rech: [] };
            }
        }

        function trouverTableArmee() {
            const tables = Array.from(document.querySelectorAll('table.simulateur'));
            return tables.find((t) => /Garnison/i.test(t.textContent)) || tables[0] || null;
        }

        function cellulesParLieu(tr) {
            const res = new Array(NB_LIEUX).fill(null);
            let pos = 0;
            Array.from(tr.children).slice(1).forEach((td) => {
                const groupe = Math.floor(pos / 3);
                const txt = nettoie(td.textContent);
                if (groupe < NB_LIEUX && /\d/.test(txt) && res[groupe] === null) res[groupe] = txt;
                pos += td.colSpan || 1;
            });
            return res;
        }

        function extraireLieux(table) {
            const lieux = [];
            const seen = new Set();

            for (const tr of table.querySelectorAll('tr')) {
                const cells = Array.from(tr.querySelectorAll('th, td'));
                const trouvesDansLigne = [];

                for (const cell of cells) {
                    if (cell.querySelector('input, select, form')) continue;

                    const spanTitre = cell.querySelector('span[title*="niveau"], [title*="niveau"]');
                    const titreTxt = nettoie(spanTitre?.getAttribute('title') || '');
                    const matchTitre = titreTxt.match(/^(.*?)(?:\s*Impériale)?\s*:\s*niveau\s*(\d+)/i);

                    const clone = cell.cloneNode(true);
                    clone.querySelectorAll('a, img, script, style').forEach((el) => el.remove());
                    const visibleTxt = nettoie(clone.textContent).replace(/Tout déplacer ici/gi, '').trim();
                    const matchVisible = visibleTxt.match(/^(Terrain de Chasse|Dôme|Loge(?:\s+Impériale)?)(?:\s*\((\d+)\))?$/i);

                    if (!matchTitre && !matchVisible) continue;

                    const nomBrut = nettoie((matchVisible?.[1] || matchTitre?.[1] || '')).replace(/\s+Impériale$/i, '');
                    const niveauStr = matchTitre?.[2] || matchVisible?.[2] || null;
                    const niveau = niveauStr ? parseInt(niveauStr, 10) : null;

                    if (!nomBrut) continue;
                    const cle = `${nomBrut.toLowerCase()}|${niveau ?? ''}`;
                    if (!seen.has(cle)) {
                        seen.add(cle);
                        trouvesDansLigne.push({ nom: nomBrut, niveau });
                    }
                }

                if (trouvesDansLigne.length) {
                    lieux.push(...trouvesDansLigne);
                    if (lieux.length >= NB_LIEUX) break;
                }
            }

            return lieux.slice(0, NB_LIEUX);
        }

        async function extraire() {
            const table = trouverTableArmee();
            if (!table) return null;

            const lieux = extraireLieux(table);
            const unitesTotales = {};
            const parLieu = [
                Array(14).fill(0),
                Array(14).fill(0),
                Array(14).fill(0)
            ];
            const statsDom = {};
            let aStatsDom = false;

            table.querySelectorAll('tr').forEach((tr) => {
                const premier = tr.children[0];
                if (!premier) return;

                const divNom = premier.querySelector('div.pas_sur_telephone');
                if (divNom) {
                    const nom = nettoie(divNom.textContent);
                    const idxUnite = indexUniteParNom(nom);
                    const vals = cellulesParLieu(tr).map(versNombre);
                    vals.forEach((v, lieuIdx) => {
                        if (v) {
                            unitesTotales[nom] = (unitesTotales[nom] || 0) + v;
                            if (idxUnite >= 0 && lieuIdx < NB_LIEUX) {
                                parLieu[lieuIdx][idxUnite] += v;
                            }
                        }
                    });
                    return;
                }

                const titre = tr.getAttribute('title');
                if (titre && STATS_DOM[titre]) {
                    const label = STATS_DOM[titre];
                    if (statsDom[label] === undefined) statsDom[label] = 0;
                    cellulesParLieu(tr).forEach((txt) => {
                        statsDom[label] += versNombre(txt) || 0;
                    });
                    aStatsDom = true;
                }
            });

            const nivDome = lieux.find((l) => /d[ôo]me/i.test(l.nom))?.niveau ?? 0;
            const nivLoge = lieux.find((l) => /loge/i.test(l.nom))?.niveau ?? 0;

            const niveaux = await lireNiveauxJeu();
            const hasRech = Array.isArray(niveaux.rech) && niveaux.rech.length > 0;
            const bouclier = hasRech ? (niveaux.rech[1] || 0) : null;
            const armes = hasRech ? (niveaux.rech[2] || 0) : null;

            let statsCalculees = null;
            if (aStatsDom) {
                statsCalculees = statsDom;
            } else if (hasRech) {
                const vieTot = [0, 1, 2].reduce((acc, l) => acc + vieLieu(parLieu[l], bouclier, l, l === 1 ? nivDome : nivLoge), 0);
                const attTot = [0, 1, 2].reduce((acc, l) => acc + statArmee(parLieu[l], UNITES.ATT, armes), 0);
                const defTot = [0, 1, 2].reduce((acc, l) => acc + statArmee(parLieu[l], UNITES.DEF, armes), 0);
                const consoTot = [0, 1, 2].reduce((acc, l) => acc + consoJour(parLieu[l], l), 0);
                statsCalculees = {
                    'Vie': vieTot,
                    'Attaque': attTot,
                    'Défense': defTot,
                    'Conso/jour': consoTot
                };
            }

            return {
                lieux,
                armes,
                bouclier,
                unites: unitesTotales,
                stats: statsCalculees
            };
        }

        function enTexte(t) {
            const lignes = [];

            const lieuxAvecNiveau = (t.lieux || []).filter((l) => l.niveau !== null);
            const ligneHaut = lieuxAvecNiveau.map((l) => `${l.nom} : ${l.niveau}`);
            if (t.armes !== null) ligneHaut.push(`Armes : ${fmt(t.armes)}`);
            if (t.bouclier !== null) ligneHaut.push(`Bouclier : ${fmt(t.bouclier)}`);

            if (ligneHaut.length) {
                lignes.push(ligneHaut.join(' | '));
                lignes.push('--');
            }

            const entreesUnites = Object.entries(t.unites || {});
            if (!entreesUnites.length) {
                lignes.push('(aucune troupe)');
                return lignes.join('\n');
            }

            entreesUnites.forEach(([n, v]) => lignes.push(`${n} : ${fmt(v)}`));

            if (t.stats && Object.keys(t.stats).length) {
                lignes.push('--');
                Object.entries(t.stats).forEach(([n, v]) => lignes.push(`${n} : ${fmt(v)}`));
            }

            return lignes.join('\n');
        }

        function copier(texte, onDone) {
            const ok = () => { if (typeof onDone === 'function') onDone(); };
            const secours = () => {
                const ta = document.createElement('textarea');
                ta.value = texte; ta.style.position = 'fixed'; ta.style.opacity = '0';
                document.body.appendChild(ta); ta.select();
                try { document.execCommand('copy'); ok(); } catch (_) { }
                ta.remove();
            };
            if (navigator.clipboard && navigator.clipboard.writeText) {
                navigator.clipboard.writeText(texte).then(ok, secours);
            } else {
                secours();
            }
        }

        function construireUi() {
            const table = trouverTableArmee();
            if (!table) return;

            const premiereCellule = table.querySelector('tr td[colspan]') || table.querySelector('tr td');
            if (!premiereCellule) return;

            premiereCellule.style.position = 'relative';

            const racine = document.createElement('div');
            racine.style.cssText = 'position:absolute;top:' + DECALAGE_BOUTON + 'px;right:0;z-index:99999;';

            const ouvrir = document.createElement('button');
            ouvrir.type = 'button';
            ouvrir.textContent = 'Exporter armée';

            const panneau = document.createElement('div');
            panneau.style.cssText =
                'display:none;position:absolute;right:0;top:100%;margin-top:2px;font:11px Arial,sans-serif;color:#222;background:#fff;border:1px solid #888;padding:8px;width:340px;max-width:90vw;box-shadow:0 2px 8px rgba(0,0,0,.3);text-align:left;font-weight:normal;';

            const zone = document.createElement('textarea');
            zone.readOnly = true;
            zone.style.cssText = 'width:100%;height:220px;box-sizing:border-box;font:11px monospace;';

            const btnCopier = document.createElement('button');
            btnCopier.type = 'button';
            btnCopier.textContent = 'Copier';
            btnCopier.style.cssText = 'margin-top:6px;padding:4px 10px;cursor:pointer;';

            const maj = async () => {
                const data = await extraire();
                if (!data) {
                    zone.value = "Tableau de l'armée introuvable sur cette page.";
                    return;
                }
                zone.value = enTexte(data);
            };

            btnCopier.addEventListener('click', () => {
                copier(zone.value, () => {
                    panneau.style.display = 'none';
                });
            });

            ouvrir.addEventListener('click', () => {
                const visible = panneau.style.display !== 'none';
                panneau.style.display = visible ? 'none' : 'block';
                if (!visible) {
                    zone.value = 'Calcul en cours...';
                    maj();
                }
            });

            panneau.append(zone, btnCopier);
            racine.append(ouvrir, panneau);
            premiereCellule.appendChild(racine);
        }

        const observerBouton = () => {
            const btn = [...document.querySelectorAll('button')].find((b) => b.textContent.trim() === 'Exporter armée');
            if (btn && !btn.id) btn.id = 'bao_exportArmeeBtn';
        };
        construireUi();
        observerBouton();
    }
}
