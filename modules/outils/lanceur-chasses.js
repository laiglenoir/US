/*
 * Adapté d’Outiiil 2.0.1.1 (Hraesvelg, bdienot, LesageNils), GPL-3.0.
 * https://github.com/LesageNils/Outiiil
 * Calculs basés sur le lanceur de Calystène.
 * Modifications : JavaScript natif, noms actuels, validation individuelle,
 * renouvellement du jeton et un clic explicite pour chaque chasse.
 */
class LanceurChasses {
    static init() {
        'use strict';
        const NOM_UNITE = ["Ouvrière", "Jeune Soldate Naine", "Soldate Naine", "Naine d’Élite", "Jeune Soldate", "Soldate", "Concierge", "Concierge d’Élite", "Artilleuse", "Artilleuse d’Élite", "Soldate d’Élite", "Tank", "Tank d’Élite", "Tueuse", "Tueuse d’Élite"];
        const ATT_UNITE = [-1, 3, 5, 7, 10, 15, 1, 1, 30, 35, 24, 55, 80, 50, 55];
        const RATIO_CHASSE = [1, 2, 3, 4, 5, 6, 6.5, 7, 7.5, 8, 8.5, 9, 10];
        const PERTE_MIN_CHASSE = [0.103971824, 0.066805442, 0.036854146, 0.014477073, 0.010067247, 0.008361713, 0.00751662, 0.007060666, 0.006692853, 0.006402339, 0.006090569, 0.0057788, 0.005080623];
        const PERTE_MOY_CHASSE = [0.14183641, 0.089382202, 0.065595625, 0.037509208, 0.024982573, 0.018532185, 0.014281932, 0.011725921, 0.010437083, 0.009834768, 0.009339662, 0.008844556, 0.008502895];
        const PERTE_MAX_CHASSE = [0.33333334, 0.176739357, 0.113191158, 0.08245817, 0.051342954, 0.036955988, 0.03395735, 0.032083615, 0.026461955, 0.024588162, 0.021774264, 0.018960366, 0.017190797];
        const ORDRE_UNITE_CHASSE = [10, 3, 4, 1, 12, 7, 5, 13, 11, 9, 8, 6, 2];
        const ORDRE_XP_CHASSE = [10, 3, 4, 1, 12, 7, 5];
        const REPLIQUE_CHASSE = [0, 0, 0, 0.016, 0.093, 0.345, 0.577777778, 0.753, 0.837, 0.874, 0.937, 0.96, 0.989];
        const NOM_RAC_UNITE = ["Ouvrière", "JSN", "SN", "NE", "JS", "S", "C", "CE", "A", "AE", "SE", "Tk", "TkE", "Tu", "TuE"];
        const NOM_UNITES = ["Ouvrières", "Jeunes Soldates Naines", "Soldates Naines", "Naines d’Elites", "Jeunes Soldates", "Soldates", "Concierges", "Concierges d’élites", "Artilleuses", "Artilleuses d’élites", "Soldates d’élites", "Tanks", "Tanks d’élites", "Tueuses", "Tueuses d’élites"];
        const ORDRE_ENVOI = [0, 1, 2, 3, 4, 5, 7, 8, 9, 10, 12, 13, 11, 6];
        const format = n => Math.round(n).toLocaleString('fr-FR');
        const doc = html => new DOMParser().parseFromString(html, 'text/html');
        const normaliser = s => String(s).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[’`´]/g, "'").replace(/s\b/g, '').replace(/\s+/g, ' ').trim();
        const indexUnite = s => NOM_UNITE.findIndex((nom, i) => [nom, NOM_UNITES[i], NOM_RAC_UNITE[i]].some(n => normaliser(n) === normaliser(s))) - 1;
        function entier(n, nom) {
            if (!Number.isSafeInteger(n) || n < 0) throw new Error(`${nom} : valeur hors limites.`);
            return n;
        }
        function lire(s, nom, auto = false) {
            const v = String(s ?? '').trim().replace(/\s/g, '');
            if (!v && auto) return 0;
            if (!/^\d+$/.test(v)) throw new Error(`${nom} : entier positif ou nul attendu.`);
            return entier(Number(v), nom);
        }
        function lireJeu(s, nom) {
            return lire(String(s).trim().replace(/^niveau\s*:?\s*/i, '').replace(/\s*cm[²2]\s*$/i, ''), nom);
        }
        function attaqueBase(unites) {
            return entier(unites.reduce((s, n, i) => s + n * ATT_UNITE[i + 1], 0), 'Attaque de base');
        }
        function attaque(unites, profil) {
            const base = attaqueBase(unites);
            return entier(base + Math.round(base * profil[2] / 10), 'Attaque totale');
        }
        function difficultes(tdc, nombre, hf) {
            entier(tdc + nombre * hf, 'Terrain final');
            return Array.from({ length: nombre }, (_, i) => {
                const depart = tdc + hf * i;
                const d = (hf + depart * 0.01) * Math.pow(1.04, Math.round(Math.log(depart / 50) / Math.log(Math.pow(10, 0.1)))) * 3;
                if (!(d > 0) || !Number.isFinite(d)) throw new Error('Difficulté invalide.');
                return d;
            });
        }
        function pertes(d, ratio, profil, table) {
            return d * table[RATIO_CHASSE.indexOf(ratio)] / (10 + profil[1]) * 10;
        }
        function partager(n, poids) {
            const total = poids.reduce((a, b) => a + b, 0);
            let cumul = 0, places = 0;
            return poids.map((p, i) => {
                cumul += p;
                const fin = i === poids.length - 1 ? n : Math.max(places, Math.min(n, Math.floor(n * (cumul / total))));
                const part = fin - places;
                places = fin;
                return part;
            });
        }
        function valider(lignes, stock, ds, ratio, profil) {
            return lignes.length === ds.length && lignes.every((l, i) => l.length === 14 && l.every(n => Number.isSafeInteger(n) && n >= 0) && l[0] >= Math.ceil(pertes(ds[i], ratio, profil, PERTE_MAX_CHASSE)) && attaque(l, profil) / ds[i] >= ratio) && stock.every((n, u) => lignes.reduce((s, l) => s + l[u], 0) === n);
        }
        function repartir(stock, ds, ratio, profil, xp) {
            const minima = ds.map(d => Math.ceil(pertes(d, ratio, profil, PERTE_MAX_CHASSE)));
            if (minima.reduce((a, b) => a + b, 0) > stock[0]) return null;
            const base = attaqueBase(stock);
            const requis = ds.map(d => Math.ceil(d * ratio / (1 + profil[2] / 10)));
            const ordre = xp ? ORDRE_UNITE_CHASSE.filter(u => !ORDRE_XP_CHASSE.includes(u)).concat(ORDRE_XP_CHASSE, 0) : ORDRE_UNITE_CHASSE.concat(0);
            // Répartition d’Outiiil de la dernière chasse vers la première,
            // avec réservation préalable des JSN et complément de force de frappe.
            function essayer(proportionnel, repartirXp) {
                const restant = stock.slice();
                const lignes = minima.map(n => {
                    const l = Array(14).fill(0);
                    l[0] = n;
                    restant[0] -= n;
                    return l;
                });
                const objectifs = proportionnel ? partager(base, ds).map((n, i) => Math.max(n, requis[i])) : requis;
                if (repartirXp) {
                    for (const u of ORDRE_XP_CHASSE) {
                        const parts = partager(stock[u], ds);
                        for (let i = 0; i < ds.length; i++) {
                            const n = Math.min(parts[i], restant[u], Math.max(0, Math.floor((objectifs[i] - attaqueBase(lignes[i])) / ATT_UNITE[u + 1])));
                            lignes[i][u] += n;
                            restant[u] -= n;
                        }
                    }
                }
                for (let i = ds.length - 1; i >= 0; i--) {
                    let manque = objectifs[i] - attaqueBase(lignes[i]);
                    for (const arrondi of [Math.floor, Math.ceil]) {
                        for (const u of ordre) {
                            if (manque <= 0) break;
                            const n = Math.min(restant[u], arrondi(manque / ATT_UNITE[u + 1]));
                            lignes[i][u] += n;
                            restant[u] -= n;
                            manque -= n * ATT_UNITE[u + 1];
                        }
                    }
                    if (attaque(lignes[i], profil) / ds[i] < ratio) return null;
                }
                for (let u = 0; u < 14; u++) {
                    const parts = partager(restant[u], ds);
                    for (let i = 0; i < ds.length; i++) lignes[i][u] += parts[i];
                }
                return valider(lignes, stock, ds, ratio, profil) ? lignes : null;
            }
            function proportionnelle() {
                const lignes = minima.map(n => [n, ...Array(13).fill(0)]);
                for (let u = 0; u < 14; u++) {
                    const parts = partager(stock[u] - (u === 0 ? minima.reduce((a, b) => a + b, 0) : 0), ds);
                    parts.forEach((n, i) => { lignes[i][u] += n; });
                }
                return valider(lignes, stock, ds, ratio, profil) ? lignes : null;
            }
            return essayer(true, xp) || essayer(false, xp) || proportionnelle();
        }
        function calculer(stock, tdc, ratio, fixNb, fixHf, reste, profil, xp) {
            if (!tdc || !RATIO_CHASSE.includes(ratio) || reste < 1 || fixNb > reste || !attaque(stock, profil)) throw new Error('Terrain, armée, ratio ou nombre de chasses invalide.');
            const puissance = attaque(stock, profil);
            function evaluer(n, hf) {
                if (hf < 1 || hf > Math.floor((Number.MAX_SAFE_INTEGER - tdc) / n)) return null;
                const ds = difficultes(tdc, n, hf);
                if (puissance / ds.reduce((s, d) => s + d, 0) < ratio) return null;
                const lignes = repartir(stock, ds, ratio, profil, xp);
                return lignes ? { nb: n, hf, ds, lignes } : null;
            }
            // Comme Outiiil : le nombre automatique part d’une référence de 30 % du TdC.
            let maximum = fixNb || reste;
            if (!fixNb && !fixHf) {
                maximum = 1;
                const reference = Math.max(1, Math.round(tdc * 0.3));
                while (maximum < reste && evaluer(maximum + 1, reference)) maximum++;
            }
            for (let n = maximum; n >= (fixNb || 1); n--) {
                if (fixHf) {
                    const p = evaluer(n, fixHf);
                    if (p) return p;
                    continue;
                }
                let meilleur = evaluer(n, 1);
                if (!meilleur) continue;
                let bas = 1, haut = Math.floor((Number.MAX_SAFE_INTEGER - tdc) / n);
                while (bas < haut) {
                    const milieu = bas + Math.ceil((haut - bas) / 2);
                    const p = evaluer(n, milieu);
                    if (p) {
                        meilleur = p;
                        bas = milieu;
                    } else haut = milieu - 1;
                }
                return meilleur;
            }
            throw new Error('Aucune répartition valide trouvée : réduisez le terrain, le nombre de chasses ou les JSN réservées.');
        }
        async function requete(url, options = {}) {
            const r = await fetch(url, { credentials: 'same-origin', cache: 'no-store', ...options });
            if (!r.ok) throw new Error(`${url} : HTTP ${r.status}.`);
            const html = await r.text();
            if (html.includes('Une autre action est en cours')) throw new Error(`${url} : une autre action est en cours.`);
            return html;
        }
        function lireArmee(page) {
            const stock = Array(14).fill(0), vus = new Set();
            const lignes = Array.from(page.querySelectorAll(".simulateur tr[align='center']")).slice(0, 14);
            for (const tr of lignes) {
                const label = tr.querySelector('.pas_sur_telephone');
                if (!label) continue;
                const u = indexUnite(label.textContent);
                if (u < 0) throw new Error(`Troupe non reconnue : ${label.textContent.trim()}.`);
                if (vus.has(u)) throw new Error(`Troupe en double : ${NOM_UNITE[u + 1]}.`);
                vus.add(u);
                for (const span of tr.querySelectorAll('td span')) {
                    if (span.contains(label) || label.contains(span) || span.querySelector('span') || !/\d/.test(span.textContent)) continue;
                    stock[u] = entier(stock[u] + lireJeu(span.textContent, NOM_UNITE[u + 1]), 'Effectif');
                }
            }
            if (vus.size !== 14) throw new Error(`Armée : ${vus.size}/14 catégories reconnues. Manquantes : ${NOM_UNITE.slice(1).filter((_, i) => !vus.has(i)).join(', ')}.`);
            return stock;
        }
        function lireProfil(page) {
            const lignes = Array.from(page.querySelectorAll('.ligneAmelioration'));
            const profil = [];
            for (const i of [1, 2, 5]) {
                const n = lignes[i]?.querySelector('.niveau_amelioration');
                if (!n) throw new Error(`Laboratoire : niveau de recherche ${i} introuvable.`);
                profil[i] = lireJeu(n.textContent, `Recherche ${i}`);
            }
            if (profil[5] > 1000) throw new Error('Niveau de vitesse de chasse incohérent.');
            return profil;
        }
        function lireRessources(page) {
            const tdc = page.querySelector('#quantite_tdc'), bloc = page.querySelector('#boite_tdc');
            if (!tdc || !bloc) throw new Error('Terrain ou boîte des chasses introuvable.');
            return { terrain: lireJeu(tdc.textContent, 'Terrain actuel'), enCours: (bloc.textContent.match(/Vos\s+chasseuses\s+vont\s+conquérir/gi) || []).length };
        }
        // Protocole original : dernier #t, sans supposer la structure du formulaire.
        let dernierJeton = null;
        async function envoyerChasse(ligne, terrain) {
            const page = doc(await requete('/AcquerirTerrain.php'));
            const jetons = page.querySelectorAll('#t');
            const jeton = jetons[jetons.length - 1];
            const nom = jeton?.getAttribute('name'), valeur = jeton?.getAttribute('value');
            if (!nom || !valeur) throw new Error('AcquerirTerrain.php : dernier jeton #t introuvable ou vide. Aucun POST envoyé.');
            if (dernierJeton === valeur) throw new Error('Le serveur a retourné le jeton précédent. Aucun POST envoyé.');
            if (['ChoixArmee', 'AcquerirTerrain', ...ORDRE_ENVOI.map((_, i) => `unite${i + 1}`)].includes(nom)) throw new Error('Nom du jeton incohérent.');
            const corps = new URLSearchParams({ [nom]: valeur, ChoixArmee: '1', AcquerirTerrain: String(terrain) });
            ORDRE_ENVOI.forEach((u, i) => corps.set(`unite${i + 1}`, String(ligne[u])));
            dernierJeton = valeur;
            console.info('[Lanceur de chasses] POST AcquerirTerrain.php', { terrain, unites: ligne.slice() });
            try {
                const html = await requete('/AcquerirTerrain.php', { method: 'POST', body: corps });
                const pageRetour = doc(html);
                const texte = (pageRetour.body?.textContent || '').replace(/\s+/g, ' ');
                if (!html.includes('La chasse est lancée.') && !texte.includes('La chasse est lancée.')) {
                    const messages = Array.from(pageRetour.querySelectorAll('.erreur, .error, .message, .alerte, .red, #centre strong')).map(e => e.textContent.trim()).filter(Boolean).join(' | ').slice(0, 400);
                    throw new Error('Confirmation du jeu absente.' + (messages ? ` Message : ${messages}` : ' Consultez la réponse POST dans l’onglet Réseau.'));
                }
            } catch (e) {
                throw new Error(`${e.message} Envoi non confirmé : vérifiez le jeu avant toute nouvelle tentative.`);
            }
        }
        async function initialiser() {
            if (!/^\/ressources?\.php\/?$/i.test(location.pathname) || window.top !== window.self || document.getElementById('lc_boite')) return;
            const cible = document.querySelector('#boite_tdc');
            if (!cible) return;
            const boite = document.createElement('div');
            boite.id = 'lc_boite';
            boite.style.cssText = 'background:#fff8e8;color:#222;border:1px solid #a86;border-radius:8px;padding:10px;margin:10px auto;max-width:680px;text-align:left;font-size:14px';
            cible.after(boite);
            boite.textContent = 'Lanceur de chasses : chargement…';
            const ressources = lireRessources(document);
            const stock = lireArmee(doc(await requete('/Armee.php')));
            const profil = lireProfil(doc(await requete('/laboratoire.php')));
            const reste = profil[5] + 1 - ressources.enCours;
            if (reste < 1) throw new Error('Toutes les chasses disponibles sont déjà parties.');
            if (!attaque(stock, profil)) throw new Error('Aucune unité disponible.');
            const champ = 'font-size:16px;width:100%;box-sizing:border-box;margin:2px 0 8px';
            boite.innerHTML = `<b>Lanceur de chasses — 0.4.0</b><br>
            <label>Terrain à l’arrivée<input id="lc_tdc" inputmode="numeric" style="${champ}" value="${ressources.terrain}"></label>
            <label>Nombre de chasses (vide = auto, max ${reste})<input id="lc_nb" inputmode="numeric" style="${champ}"></label>
            <label>Terrain par chasse (vide = auto)<input id="lc_hf" inputmode="numeric" style="${champ}"></label>
            <label>Difficulté<select id="lc_diff" style="${champ}">${RATIO_CHASSE.map((r, i) => `<option value="${r}"${r === 9 ? ' selected' : ''}>${r} (réplique 10 % : ${REPLIQUE_CHASSE[i] >= 0.2 ? Math.round(100 * REPLIQUE_CHASSE[i]) + ' %' : '&lt; 20 %'})</option>`).join('')}</select></label>
            <label>JSN à garder (max ${format(stock[0])})<input id="lc_jsn" inputmode="numeric" style="${champ}" value="0"></label>
            <label><input type="checkbox" id="lc_xp"> Répartir l’XP sur toutes les chasses</label><br>
            <label>Intervalle minimal entre les chasses<select id="lc_int" style="${champ}"><option value="2">2 secondes</option><option value="30">30 secondes</option><option value="60">1 minute</option><option value="120">2 minutes</option></select></label>
            <div id="lc_recap" style="margin:8px 0"></div><div id="lc_table" style="overflow-x:auto"></div>
            <button type="button" id="lc_go" style="font-size:16px;padding:8px 16px;margin-top:8px">Envoyer la première chasse</button>
            <div id="lc_etat" role="status" style="margin-top:8px;white-space:pre-wrap"></div>`;
            const $ = id => boite.querySelector(`#${id}`);
            const bouton = $('lc_go');
            let plan = null, envoyees = 0, dernierEnvoi = 0, occupe = false, bloque = false;
            function preparer() {
                if (occupe || bloque || envoyees) return;
                plan = null;
                bouton.disabled = true;
                $('lc_table').textContent = '';
                $('lc_etat').textContent = '';
                try {
                    const tdc = lire($('lc_tdc').value, 'Terrain à l’arrivée');
                    const ratio = Number($('lc_diff').value);
                    const fixNb = lire($('lc_nb').value, 'Nombre de chasses', true);
                    const fixHf = lire($('lc_hf').value, 'Terrain par chasse', true);
                    if (($('lc_nb').value.trim() && !fixNb) || ($('lc_hf').value.trim() && !fixHf)) throw new Error('Laissez vide pour le mode automatique.');
                    const reserve = lire($('lc_jsn').value, 'JSN à garder');
                    if (reserve > stock[0]) throw new Error('Réserve JSN supérieure au stock.');
                    const disponible = stock.slice();
                    disponible[0] -= reserve;
                    const p = calculer(disponible, tdc, ratio, fixNb, fixHf, reste, profil, $('lc_xp').checked);
                    const ratios = p.lignes.map((l, i) => attaque(l, profil) / p.ds[i]);
                    const total = p.ds.reduce((a, b) => a + b, 0);
                    const duree = Math.round((ressources.terrain + p.hf) * Math.pow(0.9, profil[5]));
                    const intervalle = Number($('lc_int').value);
                    const derniere = duree + (p.nb - 1) * intervalle;
                    const retour = s => new Date(Date.now() + s * 1000).toLocaleString('fr-FR');
                    $('lc_recap').innerHTML = `${p.nb} × ${format(p.hf)} = <b>${format(p.nb * p.hf)} cm²</b><br>Durée : ${Math.floor(duree / 3600)} h ${Math.floor(duree % 3600 / 60)} min<br>Premier retour estimé : ${retour(duree)}<br>Dernier retour au plus tôt : ${retour(derniere)}<br>Rentabilité estimée : ${duree > 0 ? format(p.nb * p.hf / duree * 86400) : '—'} cm² / jour<br>Ratio minimal : ${Math.min(...ratios).toFixed(3)} (objectif ${ratio})<br>Pertes estimées au ratio demandé : ${format(pertes(total, ratio, profil, PERTE_MOY_CHASSE))} JSN (min ${format(pertes(total, ratio, profil, PERTE_MIN_CHASSE))}, max ${format(pertes(total, ratio, profil, PERTE_MAX_CHASSE))})`;
                    const cols = disponible.map((_, i) => i).filter(i => disponible[i]);
                    $('lc_table').innerHTML = `<table style="border-collapse:collapse;white-space:nowrap;font-size:12px"><tr><th>Chasse</th><th>Ratio</th>${cols.map(i => `<th title="${NOM_UNITE[i + 1]}" style="padding:3px">${NOM_RAC_UNITE[i + 1]}</th>`).join('')}</tr>${p.lignes.map((l, n) => `<tr id="lc_ligne_${n}"><td>${n + 1}</td><td>${ratios[n].toFixed(3)}</td>${cols.map(i => `<td style="padding:3px;text-align:right">${l[i] ? format(l[i]) : ''}</td>`).join('')}</tr>`).join('')}</table>`;
                    plan = { ...p, disponible, ratio, intervalle, reserve };
                    bouton.disabled = false;
                } catch (e) {
                    $('lc_recap').textContent = e.message;
                    console.warn('[Lanceur de chasses] Calcul', e);
                }
            }
            bouton.addEventListener('click', async () => {
                if (occupe || bloque) return;
                if (!envoyees) preparer();
                if (!plan) return;
                const attente = plan.intervalle * 1000 - (Date.now() - dernierEnvoi);
                if (envoyees && attente > 0) {
                    $('lc_etat').textContent = `Patientez encore ${Math.ceil(attente / 1000)} s, puis cliquez de nouveau.`;
                    return;
                }
                if (!confirm(`Envoyer la chasse ${envoyees + 1}/${plan.nb} de ${format(plan.hf)} cm² ?`)) return;
                occupe = true;
                bouton.disabled = true;
                boite.querySelectorAll('input,select').forEach(e => { e.disabled = true; });
                try {
                    if (!valider(plan.lignes, plan.disponible, plan.ds, plan.ratio, profil)) throw new Error('Plan invalide.');
                    $('lc_etat').textContent = 'Vérification de l’armée…';
                    const frais = lireArmee(doc(await requete('/Armee.php')));
                    const besoin = plan.lignes.slice(envoyees).reduce((a, l) => a.map((n, u) => n + l[u]), Array(14).fill(0));
                    besoin[0] += plan.reserve;
                    if (frais.some((n, u) => n < besoin[u])) throw new Error('Effectifs insuffisants pour le plan restant.');
                    // Le jeton est récupéré en dernier, après toute autre requête GET.
                    $('lc_etat').textContent = `Envoi de la chasse ${envoyees + 1}/${plan.nb}…`;
                    await envoyerChasse(plan.lignes[envoyees], plan.hf);
                    const ligne = $(`lc_ligne_${envoyees}`);
                    if (ligne) ligne.style.color = 'green';
                    envoyees++;
                    dernierEnvoi = Date.now();
                    $('lc_etat').textContent = `${envoyees}/${plan.nb} chasse(s) confirmée(s) par le jeu.`;
                    bloque = envoyees === plan.nb;
                    bouton.textContent = bloque ? 'Toutes les chasses sont confirmées' : `Envoyer la chasse ${envoyees + 1}/${plan.nb}`;
                } catch (e) {
                    bloque = true;
                    $('lc_etat').textContent = `${e.message}\n${envoyees}/${plan.nb} chasse(s) confirmée(s). Rechargez la page après vérification.`;
                    bouton.textContent = 'Envoi arrêté';
                    console.error('[Lanceur de chasses] Envoi', e);
                } finally {
                    occupe = false;
                    bouton.disabled = bloque;
                }
            });
            try {
                $('lc_xp').checked = localStorage.getItem('lc_xp') === '1';
                $('lc_xp').addEventListener('change', e => {
                    try { localStorage.setItem('lc_xp', e.target.checked ? '1' : '0'); } catch (_) { }
                });
            } catch (_) { }
            boite.querySelectorAll('input,select').forEach(e => e.addEventListener('change', preparer));
            preparer();
        }
        const ouvrir = document.createElement('button');
        ouvrir.type = 'button';
        ouvrir.id = 'lc_ouvrir';
        ouvrir.textContent = 'Lanceur de chasses';
        ouvrir.style.cssText = 'display:block;margin:8px auto;padding:5px 12px;cursor:pointer';
        const ancre = document.querySelector('#boite_tdc');
        if (!ancre || document.getElementById(ouvrir.id)) return;
        ancre.after(ouvrir);
        ouvrir.addEventListener('click', () => {
            ouvrir.remove();
            initialiser().catch(e => {
                console.error('[Lanceur de chasses 0.4.0]', e);
                const boite = document.getElementById('lc_boite');
                if (boite) boite.textContent = `Lanceur de chasses 0.4.0 : ${e.message}`;
            });
        });
    }
}
