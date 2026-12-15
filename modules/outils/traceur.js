class Traceur {
    static init() {
        'use strict';
        const MON_TAG = 'SFNL';
        const API = '/api/exports/';

        const el = (tag, style, text) => {
            const e = document.createElement(tag);
            e.style.cssText = style || '';
            if (text !== undefined) e.textContent = text;
            return e;
        };
        const json = async (url) => {
            const r = await fetch(url);
            if (!r.ok) throw new Error('HTTP ' + r.status);
            return r.json();
        };
        const toDate = (v) => new Date(Date.UTC(+v.slice(0, 4), v.slice(4, 6) - 1, +v.slice(6, 8), +v.slice(8, 10), +v.slice(10, 12)));
        const fmt = (n) => (n > 0 ? '+' : '') + n.toLocaleString('fr-FR');

        const panneau = el('div', 'display:none;position:fixed;left:0;right:0;margin:0 auto;width:92vw;max-width:680px;box-sizing:border-box;bottom:8px;overflow:auto;z-index:99999;background:#fff8e1;color:#222;border:2px solid #88602c;border-radius:8px;padding:8px;font:13px sans-serif');
        const choix = el('select');
        [[1, '1 heure'], [6, '6 heures'], [24, '24 heures'], [72, '3 jours'], [168, '7 jours']]
            .forEach(([h, t]) => choix.add(new Option('Depuis ' + t, h)));
        const resultat = el('div');
        panneau.append(choix, resultat);
        document.body.append(panneau);

        const filtreAlli = el('select');
        [['guerre', 'SFNL + guerres'], ['sfnl', 'SFNL seule'], ['tous', 'Tout le serveur']]
            .forEach(([v, t]) => filtreAlli.add(new Option(t, v)));
        const filtreType = el('select');
        [['tout', 'Tout'], ['liens', 'Prises liées (cm²)'], ['forts', 'Prises liées (cm² + trophées)'], ['tdc', 'Tous mouvements tdc'], ['tro', 'Tous mouvements trophées'], ['alli', 'Changements d’alliance']]
            .forEach(([v, t]) => filtreType.add(new Option(t, v)));
        const recherche = el('input', 'width:100%;box-sizing:border-box;margin:4px 0');
        recherche.placeholder = 'Pseudo ou tag…';
        const filtreHeure = el('select');
        const filtreStatut = el('select', 'display:none');
        [['deux', 'Vacances et bannis'], ['vac', 'Vacances seules'], ['ban', 'Bannis seuls'], ['nouveaux', 'Nouveaux bannis (24 h)']]
            .forEach(([v, t]) => filtreStatut.add(new Option(t, v)));
        choix.after(filtreAlli, filtreType, filtreStatut, filtreHeure, recherche);

        let onglet = 'mouv';
        const lire = (cle, defaut) => { try { return localStorage.getItem('traceur:' + cle) || defaut; } catch (e) { return defaut; } };
        const garder = (cle, v) => { try { localStorage.setItem('traceur:' + cle, v); } catch (e) { } };
        const alli = { mouv: lire('mouv', 'guerre'), statut: lire('statut', 'tous') };
        filtreAlli.value = alli.mouv;
        const selAlli = el('select');
        const saisie = el('input', 'width:100%;height:42px;font-size:16px;box-sizing:border-box;margin:0 0 8px');
        saisie.placeholder = 'Écris le tag de l’alliance…';
        const selDe = el('select'), selA = el('select');
        recherche.before(saisie, selAlli, selDe, selA);
        let tagsConnus = [];
        const propositions = el('div', 'display:flex;flex-wrap:wrap;gap:6px;margin-bottom:8px');
        saisie.after(propositions);

        function listerAlliances(choisi) {
            selAlli.textContent = '';
            tagsConnus.forEach((t) => selAlli.add(new Option(t, t)));
            selAlli.value = tagsConnus.includes(choisi) ? choisi : MON_TAG;
        }
        function proposer() {
            const q = saisie.value.trim().toLowerCase();
            propositions.textContent = '';
            if (!q) return;
            const debut = (t) => (t.toLowerCase().startsWith(q) ? 0 : 1);
            tagsConnus.filter((t) => t.toLowerCase().includes(q))
                .sort((a, b) => debut(a) - debut(b)).slice(0, 8)
                .forEach((t) => {
                    const b = el('button', 'padding:10px 14px;font-size:16px;border:1px solid #88602c;border-radius:6px;background:#d3ac65;color:#222', t);
                    b.onclick = () => {
                        selAlli.value = t;
                        garder('alliance', t);
                        saisie.value = '';
                        propositions.textContent = '';
                        saisie.blur();
                        rafraichir();
                    };
                    propositions.append(b);
                });
            if (!propositions.children.length) propositions.textContent = tagsConnus.length ? 'Aucune alliance avec ce nom.' : 'Chargement des alliances…';
        }
        saisie.oninput = proposer;
        selDe.onchange = selA.onchange = () => rafraichir();
        const barre = el('div', 'display:flex;gap:6px;margin-bottom:22px;clear:both');
        const onglets = [['mouv', 'Mouvements'], ['statut', 'Vacances / bannis'], ['alliance', 'Alliance']].map(([id, titre]) => {
            const b = el('button', '', titre);
            b.onclick = () => {
                if (id === onglet) return;
                onglet = id;
                if (alli[id]) filtreAlli.value = alli[id];
                majOnglet();
                rafraichir();
            };
            barre.append(b);
            return { id, b };
        });
        choix.before(barre);
        function majOnglet() {
            onglets.forEach((o) => {
                o.b.style.cssText = 'flex:1;padding:9px 4px';
                o.b.className = o.id === onglet ? 'actif' : '';
            });
            const statut = onglet === 'statut';
            const nouveaux = statut && filtreStatut.value === 'nouveaux';
            filtreType.style.display = statut ? 'none' : '';
            filtreStatut.style.display = statut ? '' : 'none';
            choix.style.display = filtreHeure.style.display = nouveaux ? 'none' : '';
            const suivi = onglet === 'alliance';
            selAlli.style.display = 'none';
            saisie.style.display = propositions.style.display = selDe.style.display = selA.style.display = suivi ? '' : 'none';
            recherche.style.display = suivi ? 'none' : '';
            filtreAlli.style.display = suivi ? 'none' : '';
            if (suivi) choix.style.display = filtreType.style.display = filtreStatut.style.display = filtreHeure.style.display = 'none';
        }
        [choix, filtreAlli, filtreType, filtreStatut, filtreHeure, selAlli, selDe, selA].forEach((f) => {
            Object.assign(f.style, { width: 'calc(50% - 4px)', height: '46px', fontSize: '16px', margin: '0 4px 10px 0', boxSizing: 'border-box' });
        });
        recherche.style.height = '42px';
        recherche.style.fontSize = '16px';
        majOnglet();
        function rafraichir() {
            majOnglet();
            if (onglet === 'alliance') suiviAlliance();
            else if (onglet === 'statut' && filtreStatut.value === 'nouveaux') nouveauxBannis();
            else if (intervalles.length) afficher();
            else charger();
        }

        async function suiviAlliance() {
            const moi = ++tour;
            resultat.textContent = 'Chargement…';
            try {
                const liste = (await json(API)).players;
                const actuels = await joueurs(liste[0]);
                if (moi !== tour) return;
                tagsConnus = [...new Set([...actuels.values()].map((j) => j.alliance).filter(Boolean))].sort((a, b) => a.localeCompare(b));
                listerAlliances(selAlli.value || lire('alliance', MON_TAG));
                const choisi = selAlli.value;
                proposer();

                const remplir = (sel, titre, defaut) => {
                    const garde = sel.options.length ? sel.value : defaut;
                    sel.textContent = '';
                    liste.forEach((v) => sel.add(new Option(titre + heure(v), v)));
                    sel.value = liste.includes(garde) ? garde : defaut;
                };
                const hier = liste.find((v) => toDate(v) <= toDate(liste[0]) - 86400000) || liste[liste.length - 1];
                remplir(selDe, 'Du ', hier);
                remplir(selA, 'Au ', liste[0]);
                const [de, fin] = [selDe.value, selA.value].sort();

                const membres = (m) => [...m.values()].filter((j) => j.alliance === choisi);
                const total = (m) => membres(m).reduce((n, j) => n + j.field, 0);
                const nombre = (n) => n.toLocaleString('fr-FR');
                const [avant, apres] = await Promise.all([joueurs(de), joueurs(fin)]);

                let versions = liste.filter((v) => v >= de && v <= fin);
                const parHeure = versions.length <= 50;
                if (!parHeure) {
                    const jours = new Map();
                    versions.forEach((v) => { if (!jours.has(v.slice(0, 8))) jours.set(v.slice(0, 8), v); });
                    versions = [...new Set([...jours.values(), de])];
                }
                const totaux = [];
                for (let i = 0; i < versions.length; i++) {
                    if (moi !== tour) return;
                    resultat.textContent = 'Chargement ' + (i + 1) + '/' + versions.length + '…';
                    totaux.push({ v: versions[i], t: total(await joueurs(versions[i])) });
                }
                if (moi !== tour) return;

                resultat.textContent = '';
                const alors = total(avant), ensuite = total(apres);
                resultat.append(
                    el('p', 'font-size:18px;font-weight:bold', '[' + choisi + '] : ' + nombre(ensuite) + ' cm² (' + membres(apres).length + ' membres)'),
                    ligne('Le ' + heure(de) + ' : ' + nombre(alors) + ' cm²'),
                    ligne('Le ' + heure(fin) + ' : ' + nombre(ensuite) + ' cm²'),
                    ligne('Évolution : ', chiffre(ensuite - alors)));

                resultat.append(el('h4', 'margin:14px 0 4px', parHeure ? 'Heure par heure' : 'Jour par jour'));
                totaux.forEach((x, i) => {
                    const precedent = totaux[i + 1];
                    resultat.append(ligne(heure(x.v) + ' : ' + nombre(x.t) + ' cm² ', ...(precedent ? [chiffre(x.t - precedent.t)] : [])));
                });

                resultat.append(el('h4', 'margin:14px 0 4px', 'Membres'));
                const ids = new Set([...membres(apres), ...membres(avant)].map((j) => j.id));
                [...ids].map((id) => ({ j: apres.get(id), a: avant.get(id) }))
                    .sort((x, y) => (y.j ? y.j.field : 0) - (x.j ? x.j.field : 0))
                    .forEach(({ j, a }) => {
                        const present = j && j.alliance === choisi, etait = a && a.alliance === choisi;
                        const d = el('div', 'border-top:1px solid #ddc;padding:4px 0');
                        d.append(nom({ j: j || a }), !etait ? ' · arrivé' : !present ? ' · parti' : '');
                        d.append(el('br'), (a ? nombre(a.field) : '?') + ' → ' + (j ? nombre(j.field) : '?') + ' cm² ');
                        if (a && j) d.append(chiffre(j.field - a.field));
                        resultat.append(d);
                    });
            } catch (e) {
                resultat.textContent = 'Erreur : ' + e.message;
            }
        }

        async function nouveauxBannis() {
            const moi = ++tour;
            resultat.textContent = 'Chargement…';
            try {
                const liste = (await json(API)).players;
                const cible = toDate(liste[0]) - 24 * 3600000;
                const ancienne = liste.find((v) => toDate(v) <= cible) || liste[liste.length - 1];
                const [avant, apres] = await Promise.all([joueurs(ancienne), joueurs(liste[0])]);
                if (moi !== tour) return;
                const jours = new Map();
                liste.filter((v) => v < ancienne).forEach((v) => { if (!jours.has(v.slice(0, 8))) jours.set(v.slice(0, 8), v); });
                const avantLimite = liste.filter((v) => v < ancienne).slice(0, 2);
                const anciens = [...new Set([...avantLimite, ...[...jours.values()].slice(0, 14)])];
                const dejaBannis = new Set();
                for (let i = 0; i < anciens.length; i++) {
                    resultat.textContent = 'Historique ' + (i + 1) + '/' + anciens.length + '…';
                    (await joueurs(anciens[i])).forEach((j) => { if (j.isBanned) dejaBannis.add(j.id); });
                    if (moi !== tour) return;
                }
                const q = recherche.value.trim().toLowerCase();
                const bannis = [...apres.values()].filter((j) => {
                    const a = avant.get(j.id);
                    return j.isBanned && a && a.isBanned === false && !dejaBannis.has(j.id) &&
                        (filtreAlli.value === 'tous' || (filtreAlli.value === 'sfnl' ? j.alliance === MON_TAG : suivies.has(j.alliance))) &&
                        (!q || [j.pseudo, j.alliance].some((t) => (t || '').toLowerCase().includes(q)));
                }).sort((x, y) => y.field - x.field);
                resultat.textContent = '';
                resultat.append(el('p', 'font-weight:bold', bannis.length + ' nouveau(x) banni(s) depuis le ' + heure(ancienne)));
                const total = (m) => [...m.values()].filter((j) => j.isBanned).length;
                resultat.append(el('p', 'color:#777', 'Contrôle : ' + total(avant) + ' bannis le ' + heure(ancienne) + ', ' + total(apres) + ' le ' + heure(liste[0])));
                if (bannis.length > 150) resultat.append(el('p', 'color:#777', '150 premiers affichés : écris un pseudo pour trouver les autres.'));
                bannis.slice(0, 150).forEach((j) => {
                    resultat.append(ligne(nom({ j }), ' · tdc ' + j.field.toLocaleString('fr-FR') + ' cm²'));
                    if (q) resultat.append(avantApres({ j, a: avant.get(j.id) }));
                });
            } catch (e) {
                resultat.textContent = 'Erreur : ' + e.message;
            }
        }

        const cache = new Map();
        async function joueurs(v) {
            if (!cache.has(v)) cache.set(v, new Map((await json(API + 'players/?version=' + v)).map((j) => [j.id, j])));
            return cache.get(v);
        }

        function associer(mouvements) {
            const relier = (p, g, fort) => { p.lien = g; g.lien = p; p.fort = g.fort = fort; };
            const pertes = mouvements.filter((m) => m.tdc < 0);
            const miroir = (p, g) => g.tdc === -p.tdc && p.tro !== 0 && g.tro === -p.tro;
            pertes.forEach((p) => {
                const g = mouvements.filter((m) => miroir(p, m));
                if (g.length === 1 && pertes.filter((x) => miroir(x, g[0])).length === 1) relier(p, g[0], true);
            });
            pertes.filter((p) => !p.lien).forEach((p) => {
                const g = mouvements.filter((m) => !m.lien && m.tdc === -p.tdc);
                if (g.length === 1 && pertes.filter((x) => !x.lien && x.tdc === p.tdc).length === 1) relier(p, g[0], false);
            });
        }

        let intervalles = [], suivies = new Set(), tour = 0;

        async function charger() {
            const moi = ++tour;
            intervalles = [];
            resultat.textContent = 'Chargement…';
            try {
                const [versions, alliances] = await Promise.all([json(API), json(API + 'alliances/')]);
                const liste = versions.players;
                if (!liste.length) throw new Error('aucun export disponible');
                const cible = toDate(liste[0]) - choix.value * 3600000;
                let fin = liste.findIndex((v) => toDate(v) <= cible);
                if (fin < 0) fin = liste.length - 1;
                const periode = liste.slice(0, fin + 1).reverse();

                suivies = new Set([MON_TAG]);
                alliances.forEach((x) => {
                    if (x.tag === MON_TAG) x.diplomacy.wars.forEach((t) => suivies.add(t));
                    else if (x.diplomacy.wars.includes(MON_TAG)) suivies.add(x.tag);
                });

                const trouves = [];
                let avant = await joueurs(periode[0]);
                for (let i = 1; i < periode.length; i++) {
                    if (moi !== tour) return;
                    resultat.textContent = 'Chargement ' + i + '/' + (periode.length - 1) + '…';
                    const apres = await joueurs(periode[i]);
                    const mouvements = [];
                    apres.forEach((j) => {
                        const a = avant.get(j.id);
                        if (!a) return;
                        const tdc = j.field - a.field, tro = j.trophyScore - a.trophyScore;
                        if (tdc || tro || j.alliance !== a.alliance || j.onHoliday !== a.onHoliday || j.isBanned !== a.isBanned) mouvements.push({ j, a, tdc, tro });
                    });
                    associer(mouvements);
                    trouves.unshift({ de: periode[i - 1], a: periode[i], mouvements });
                    avant = apres;
                }
                if (moi !== tour) return;
                intervalles = trouves;
                filtreHeure.textContent = '';
                filtreHeure.add(new Option('Toutes les heures', ''));
                trouves.forEach((it) => filtreHeure.add(new Option(heure(it.de) + ' → ' + heure(it.a), it.a)));
                afficher();
            } catch (e) {
                resultat.textContent = 'Erreur : ' + e.message;
            }
        }

        const nom = (m) => {
            const l = el('a', 'font-weight:bold;text-decoration:underline', m.j.pseudo);
            l.href = '/Membre.php?Pseudo=' + encodeURIComponent(m.j.pseudo);
            const s = el('span');
            s.append(l, ' [' + (m.j.alliance || '—') + ']');
            return s;
        };
        const heure = (v) => toDate(v).toLocaleString('fr-FR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });

        const statuts = (m) => [
            filtreStatut.value !== 'ban' && m.j.onHoliday !== m.a.onHoliday && (m.j.onHoliday ? 'part en vacances' : 'revient de vacances'),
            filtreStatut.value !== 'vac' && m.j.isBanned !== m.a.isBanned && (m.j.isBanned ? 'banni' : 'débanni')
        ].filter(Boolean);
        const tro = (m) => (m.tro ? ' · ' + fmt(m.tro) + ' tro.' : '');
        const ligne = (...contenu) => { const d = el('div'); d.append(...contenu); return d; };
        const chiffre = (n) => el('b', 'color:' + (n < 0 ? '#b00' : '#070'), fmt(n) + ' cm²');

        const colorer = (liste) => {
            const s = el('span');
            liste.forEach((t, i) => {
                const couleur = t === 'part en vacances' ? '#070' : t === 'revient de vacances' ? '#b00' : '#222';
                s.append(i ? ', ' : '', el('span', 'font-weight:bold;color:' + couleur, t));
            });
            return s;
        };
        const avantApres = (m) => ligne(m.j.pseudo + ' : tdc ' + m.a.field.toLocaleString('fr-FR') + ' → ' + m.j.field.toLocaleString('fr-FR') + ' cm²');

        function depliable(bloc, joueursConcernes, ouvert) {
            const detail = el('div', 'margin-top:4px;padding:4px 8px;background:#f3dba3;border-radius:4px');
            joueursConcernes.forEach((m) => {
                detail.append(avantApres(m));
                if (m.tro) detail.append(ligne(m.j.pseudo + ' : trophées ' + m.a.trophyScore + ' → ' + m.j.trophyScore));
            });
            detail.style.display = ouvert ? '' : 'none';
            const fleche = el('span', 'float:right;color:#88602c;padding-left:8px', ouvert ? '▲' : '▼');
            bloc.prepend(fleche);
            bloc.append(detail);
            bloc.style.cursor = 'pointer';
            bloc.onclick = (e) => {
                if (e.target.closest('a')) return;
                const ferme = detail.style.display === 'none';
                detail.style.display = ferme ? '' : 'none';
                fleche.textContent = ferme ? '▲' : '▼';
            };
        }

        function afficher() {
            majOnglet();
            if (onglet === 'alliance') return;
            if (onglet === 'statut' && filtreStatut.value === 'nouveaux') { nouveauxBannis(); return; }
            resultat.textContent = '';
            const q = recherche.value.trim().toLowerCase(), type = onglet === 'statut' ? 'statut' : filtreType.value;
            const concerne = (m) => filtreAlli.value === 'tous' ||
                [m.j.alliance, m.a.alliance].some((t) => (filtreAlli.value === 'sfnl' ? t === MON_TAG : suivies.has(t)));
            const exact = !!q && intervalles.some((it) => it.mouvements.some((m) => m.j.pseudo.toLowerCase() === q));
            const cherche = (m) => !q || (exact ? m.j.pseudo.toLowerCase() === q : [m.j.pseudo, m.j.alliance, m.a.alliance].some((t) => (t || '').toLowerCase().includes(q)));
            const voulu = (m) => type === 'tout' || (type === 'liens' && m.lien) || (type === 'forts' && m.fort) || (type === 'tdc' && m.tdc) ||
                (type === 'tro' && m.tro) || (type === 'alli' && m.j.alliance !== m.a.alliance) ||
                (type === 'statut' && statuts(m).length);
            let total = 0;
            const bilan = new Map();

            for (const it of intervalles) {
                if (filtreHeure.value && it.a !== filtreHeure.value) continue;
                const vus = new Set(), blocs = [];
                for (const m of [...it.mouvements].sort((x, y) => Math.abs(y.tdc) - Math.abs(x.tdc))) {
                    if (vus.has(m)) continue;
                    const paire = m.lien ? [m, m.lien] : [m];
                    if (!voulu(m) || !paire.some(concerne) || !paire.some(cherche)) continue;
                    paire.forEach((x) => vus.add(x));
                    const bloc = el('div', 'border-top:1px solid #ddc;padding:6px 0;line-height:1.5');
                    if (type === 'statut') {
                        bloc.append(
                            ligne(nom(m), ' : ', colorer(statuts(m))),
                            ligne('tdc : ' + m.j.field.toLocaleString('fr-FR') + ' cm²'));
                    } else if (type === 'alli') {
                        bloc.append(ligne(nom(m), ' : ' + (m.a.alliance || '—') + ' → ' + (m.j.alliance || '—')));
                    } else if (m.lien) {
                        const [g, p] = m.tdc > 0 ? [m, m.lien] : [m.lien, m];
                        if (q) {
                            const gMatch = (g.j.pseudo || '').toLowerCase().includes(q);
                            const pMatch = (p.j.pseudo || '').toLowerCase().includes(q);
                            if (gMatch !== pMatch) {
                                const tag = (gMatch ? p.j.alliance : g.j.alliance) || 'Sans alliance';
                                const s = bilan.get(tag) || { pris: 0, perdu: 0, tro: 0 };
                                if (gMatch) s.pris += g.tdc;
                                else s.perdu += g.tdc;
                                s.tro += gMatch ? g.tro : -g.tro;
                                bilan.set(tag, s);
                            }
                        }
                        bloc.append(
                            ligne(nom(g), ' prend à ', nom(p)),
                            ligne(chiffre(g.tdc), tro(g), el('span', 'color:#777', m.fort ? ' · cm² + trophées' : ' · cm² seuls')));
                    } else {
                        bloc.append(ligne(nom(m), ' ', ...(m.tdc ? [chiffre(m.tdc)] : []), tro(m)));
                        const infos = statuts(m);
                        if (m.j.alliance !== m.a.alliance) infos.push((m.a.alliance || '—') + ' → ' + (m.j.alliance || '—'));
                        if (infos.length) bloc.append(ligne(colorer(infos)));
                    }
                    depliable(bloc, paire, !!q);
                    if (total < 150) blocs.push(bloc);
                    total++;
                }
                if (blocs.length) resultat.append(el('h4', 'margin:14px 0 2px;background:#d3ac65;padding:4px 6px;border-radius:4px', heure(it.de) + ' → ' + toDate(it.a).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })), ...blocs);
            }
            if (bilan.size) {
                const encart = el('div', 'margin:10px 0;background:#d3ac65;border:1px solid #88602c;border-radius:6px;padding:6px 8px;line-height:1.5');
                encart.append(el('div', 'font-weight:bold;margin-bottom:4px', 'Bilan prises liées par alliance'));
                let totPris = 0, totPerdu = 0, totTro = 0;
                [...bilan.entries()].sort((a, b) => (b[1].pris + b[1].perdu) - (a[1].pris + a[1].perdu)).forEach(([tag, s]) => {
                    totPris += s.pris; totPerdu += s.perdu; totTro += s.tro;
                    const net = s.pris - s.perdu;
                    encart.append(ligne(
                        el('b', '', '[' + tag + ']'),
                        ' · pris : ', chiffre(s.pris),
                        ' · perdu : ', chiffre(-s.perdu),
                        ' · bilan : ', chiffre(net),
                        s.tro ? ' · ' + fmt(s.tro) + ' tro.' : ''
                    ));
                });
                if (bilan.size > 1) {
                    const d = el('div', 'border-top:1px solid #88602c;margin-top:4px;padding-top:4px');
                    d.append(
                        el('b', '', 'Total'),
                        ' · pris : ', chiffre(totPris),
                        ' · perdu : ', chiffre(-totPerdu),
                        ' · bilan : ', chiffre(totPris - totPerdu),
                        totTro ? ' · ' + fmt(totTro) + ' tro.' : ''
                    );
                    encart.append(d);
                }
                resultat.prepend(encart);
            }
            if (!total) resultat.textContent = 'Aucun mouvement avec ces filtres.';
            if (total > 150) resultat.append(el('p', 'font-weight:bold', '150 résultats affichés sur ' + total + ' : écris un pseudo ou affine les filtres.'));
        }

        filtreAlli.onchange = () => {
            alli[onglet] = filtreAlli.value;
            garder(onglet, filtreAlli.value);
            rafraichir();
        };
        filtreType.onchange = filtreHeure.onchange = () => { if (intervalles.length) afficher(); };
        filtreStatut.onchange = rafraichir;

        const enTexte = (noeud) => [...noeud.children].filter((e) => e.style.display !== 'none' && !/^[▲▼]$/.test(e.textContent)).map((e) => {
            if ([...e.children].some((c) => c.tagName === 'DIV')) return enTexte(e) + '\n';
            return (e.tagName === 'H4' ? '\n' : '') + [...e.childNodes].map((c) => (c.nodeName === 'BR' ? '\n' : c.textContent)).join('');
        }).join('\n');
        const copier = el('button', 'width:100%;height:42px;font-size:16px;margin:8px 0;border:1px solid #88602c;border-radius:6px;background:#d3ac65;color:#222', 'Copier les résultats');
        copier.onclick = () => {
            const filtres = [{ mouv: 'Mouvements', statut: 'Vacances / bannis', alliance: 'Alliance' }[onglet]].concat(
                [choix, filtreAlli, filtreType, filtreStatut, filtreHeure, selAlli, selDe, selA]
                    .filter((f) => f.style.display !== 'none' && f.selectedIndex >= 0)
                    .map((f) => f.options[f.selectedIndex].text));
            if (recherche.value.trim()) filtres.push('Recherche : ' + recherche.value.trim());
            const zone = el('textarea', 'position:fixed;top:0;left:0;opacity:0;font-size:16px');
            zone.value = filtres.join(' | ') + '\n\n' + enTexte(resultat).replace(/\n{3,}/g, '\n\n').trim();
            zone.readOnly = true;
            document.body.append(zone);
            zone.focus();
            zone.setSelectionRange(0, zone.value.length);
            const ok = document.execCommand('copy');
            zone.remove();
            copier.textContent = ok ? 'Copié ✓' : 'Copie impossible';
            setTimeout(() => { copier.textContent = 'Copier les résultats'; }, 2000);
        };
        resultat.before(copier);

        function placer() {
            const bandeau = document.getElementById('menu_horizontal');
            const haut = bandeau ? Math.max(0, bandeau.getBoundingClientRect().bottom) : 0;
            Object.assign(panneau.style, { top: haut + 'px', bottom: '8px', maxHeight: 'none' });
        }

        const suggestions = el('div', 'display:flex;flex-wrap:wrap;gap:6px;margin-bottom:8px');
        recherche.after(suggestions);
        function proposerJoueurs() {
            suggestions.textContent = '';
            const q = recherche.value.trim().toLowerCase();
            const derniere = [...cache.keys()].sort().pop();
            if (!q || !derniere || onglet === 'alliance') return;
            const debut = (j) => (j.pseudo.toLowerCase().startsWith(q) ? 0 : 1);
            [...cache.get(derniere).values()]
                .filter((j) => j.pseudo.toLowerCase().includes(q))
                .sort((a, b) => debut(a) - debut(b) || a.pseudo.localeCompare(b.pseudo)).slice(0, 8)
                .forEach((j) => {
                    const b = el('button', 'padding:10px 14px;font-size:16px;border:1px solid #88602c;border-radius:6px;background:#d3ac65;color:#222', j.pseudo);
                    b.onclick = () => {
                        recherche.value = j.pseudo;
                        suggestions.textContent = '';
                        recherche.blur();
                        rafraichir();
                    };
                    suggestions.append(b);
                });
        }
        onglets.forEach((o) => o.b.addEventListener('click', proposerJoueurs));

        const differer = (f) => { let t; return () => { clearTimeout(t); t = setTimeout(f, 400); }; };
        recherche.oninput = differer(() => { proposerJoueurs(); if (intervalles.length) afficher(); });

        function basculer() {
            const ouvrir = panneau.style.display === 'none';
            panneau.style.display = ouvrir ? 'block' : 'none';
            if (ouvrir) { placer(); intervalles = []; rafraichir(); }
        }
        choix.onchange = charger;


        panneau.id = 'fzTraceur';
        const relief = 'box-shadow:inset 0 1px 2px #ffffff90,inset 0 -1px 3px #00000015,0 3px 5px #67491d50';
        const style = el('style');
        style.textContent = `
    #fzTraceur{background:radial-gradient(ellipse at top,#ead4a0,transparent 80%),linear-gradient(145deg,#dfc28a,#bc9455) !important;color:#38240e !important;border:2px solid #88602c !important;border-radius:16px !important;box-shadow:0 8px 24px rgba(0,0,0,.45);font-family:Arial,sans-serif !important;text-align:left}
    #fzTraceur button,#fzTraceur select{background:linear-gradient(180deg,#f5d99b,#c99b4e) !important;color:#38240e !important;border:1px solid #88602c !important;border-radius:8px !important;font-weight:600;${relief}}
    #fzTraceur button.actif{background:linear-gradient(180deg,#a5d17c,#69a849 48%,#488333) !important}
    #fzTraceur input{background:#eddbaf !important;color:#38240e !important;border:1px solid #88602c !important;border-radius:10px !important;padding:0 10px}
    #fzTraceur h4{background:linear-gradient(180deg,#f4d58b,#d6a54b 48%,#b78330) !important;border:1px solid #88602c;border-radius:10px !important;${relief}}
  `;
        document.head.append(style);
        const entete = el('div', 'position:relative;display:flex;justify-content:center;align-items:center;min-height:38px;margin-bottom:10px');
        const titre = el('strong', 'background:linear-gradient(180deg,#f4d58b,#d6a54b 48%,#b78330);border:1px solid #88602c;border-radius:30px;padding:7px 28px;font-size:15px;text-transform:uppercase;' + relief, 'Traceur');
        const fermer = el('button', 'position:absolute;left:0;padding:7px 12px;font-size:13px', 'Fermer');
        fermer.onclick = () => { panneau.style.display = 'none'; };
        entete.append(titre, fermer);
        panneau.prepend(entete);
        const versProfiler = el('button', 'flex:1;padding:9px 4px', 'Profiler');
        const ongletTraceur = el('button', 'flex:1;padding:9px 4px', 'Traceur');
        ongletTraceur.className = 'actif';
        const onglesEspionnage = el('div', 'display:flex;gap:6px;margin-bottom:10px');
        onglesEspionnage.append(ongletTraceur, versProfiler);
        entete.after(onglesEspionnage);
        versProfiler.onclick = () => {
            panneau.style.display = 'none';
            ESPIONNAGE.profiler.ouvrir();
        };
        ESPIONNAGE.traceur = {
            ouvrir: () => { if (panneau.style.display === 'none') basculer(); },
            fermer: () => { panneau.style.display = 'none'; },
            majOnglets: () => { versProfiler.style.display = ESPIONNAGE.profiler ? '' : 'none'; }
        };
    }
}
