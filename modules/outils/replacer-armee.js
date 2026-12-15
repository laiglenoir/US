class ReplacerArmee {
    static init() {
        'use strict';

        if (!location.pathname.toLowerCase().endsWith('/armee.php')) return;

        const DEFAUT_TERRAIN = 1;
        const DEFAUT_DOME = 0;
        const DEBUG = false;
        const CLE_REGLAGES = 'bao_replacer_armee';
        const lireReglages = () => {
            try {
                const r = JSON.parse(localStorage.getItem(CLE_REGLAGES));
                if (r && Number.isInteger(r.terrain) && Number.isInteger(r.dome) && r.terrain >= 0 && r.dome >= 0) return r;
            } catch (e) { }
            return { terrain: DEFAUT_TERRAIN, dome: DEFAUT_DOME };
        };
        const ecrireReglages = (r) => { try { localStorage.setItem(CLE_REGLAGES, JSON.stringify(r)); } catch (e) { } };
        let ANTISONDE_TERRAIN = lireReglages().terrain;
        let ANTISONDE_DOME = lireReglages().dome;

        const ID_JEU = [1, 2, 3, 4, 5, 6, 14, 7, 8, 9, 10, 13, 11, 12];
        const NOMS = ["jeune soldate naine", "soldate naine", "naine d'elite", "jeune soldate", "soldate", "concierge",
            "concierge d'elite", "artilleuse", "artilleuse d'elite", "soldate d'elite", "tank", "tank d'elite", "tueuse", "tueuse d'elite"];
        const cle = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[’‘]/g, "'")
            .toLowerCase().trim().split(/\s+/).map((w) => w.replace(/s$/, '')).join(' ');
        const CLES = NOMS.map(cle);
        const num = (t) => parseInt(String(t || '').replace(/\D/g, ''), 10) || 0;

        const lignes = Array.from(document.querySelectorAll('.simulateur tr[align=center]')).slice(0, 14);
        const champT = document.getElementById('t');
        const premiereLigne = document.querySelector('.simulateur tr');
        if (lignes.length < 14 || !champT || !premiereLigne || document.getElementById('bao_replacerArmee')) return;

        const T = new Array(14).fill(0), D = new Array(14).fill(0), L = new Array(14).fill(0);
        lignes.forEach((tr, i) => {
            const nom = tr.querySelector('.pas_sur_telephone');
            let k = nom ? CLES.indexOf(cle(nom.textContent)) : -1;
            if (k < 0) k = i;
            const tds = Array.from(tr.querySelectorAll('td'));
            T[k] = num(tr.querySelector('td:nth-child(3) span')?.textContent);
            let d = 0;
            tds.slice(3, tds.length - 2).forEach((td) => { const v = num(td.textContent); if (v) d = v; });
            D[k] = d;
            L[k] = tds.length >= 2 ? num(tds[tds.length - 2].textContent) : 0;
        });

        const premiere = () => { for (let i = 0; i < 14; i++) if (T[i] + D[i] + L[i] > 0) return i; return -1; };
        const bienPlace = (ind, nbT, nbD) => {
            if (ind < 0) return false;
            for (let i = 0; i < 14; i++) if ((T[i] > 0 || D[i] > 0) && i !== ind) return false;
            if (T[ind] + D[ind] + L[ind] > nbT + nbD) {
                if (D[ind] > nbD || D[ind] < nbD * 0.9 || T[ind] > nbT || T[ind] < nbT * 0.9) return false;
            }
            return true;
        };
        const alea = (v) => Math.round(Math.random() * (v - v * 0.9) + v * 0.9);

        const tr = document.createElement('tr');
        tr.innerHTML = "<td colspan='10' style='text-align:right'><span id='bao_msgReplacer' style='margin-right:8px'></span>" +
            "Terrain <input type='number' min='0' step='1' id='bao_nbTerrain' value='" + ANTISONDE_TERRAIN + "' style='width:70px;margin:0 8px 0 2px'>" +
            "Dôme <input type='number' min='0' step='1' id='bao_nbDome' value='" + ANTISONDE_DOME + "' style='width:70px;margin:0 8px 0 2px'>" +
            "<button type='button' id='bao_replacerArmee'>Replacer l'armée</button>" +
            "<div id='bao_debug' style='text-align:left;font-size:11px;word-break:break-all;margin-top:4px'></div></td>";
        premiereLigne.parentNode.insertBefore(tr, premiereLigne.nextSibling);
        const champTerrain = document.getElementById('bao_nbTerrain');
        const champDome = document.getElementById('bao_nbDome');
        const bouton = document.getElementById('bao_replacerArmee');
        const msg = document.getElementById('bao_msgReplacer');

        const debug = document.getElementById('bao_debug');
        if (!DEBUG) debug.style.display = 'none';
        const trace = (texte) => { debug.appendChild(document.createElement('div')).textContent = texte; };
        bouton.addEventListener('click', () => {
            debug.textContent = '';
            trace('Clic reçu.');
            try { surClic(); } catch (e) { msg.textContent = 'Exception : ' + e.message; trace('Exception : ' + (e.stack || e.message)); }
        });
        const surClic = () => {
            const t = parseInt(champTerrain.value, 10), d = parseInt(champDome.value, 10);
            if (!(t >= 0) || !(d >= 0)) { msg.textContent = 'Quantités invalides.'; return; }
            ANTISONDE_TERRAIN = t; ANTISONDE_DOME = d;
            ecrireReglages({ terrain: t, dome: d });
            const ind = premiere();
            if (ind < 0) { msg.textContent = "Aucune unité n'est transférable."; return; }
            const dispo = T[ind] + D[ind] + L[ind];
            let nbD, nbT;
            if (dispo >= ANTISONDE_DOME + ANTISONDE_TERRAIN) {
                if (bienPlace(ind, ANTISONDE_TERRAIN, ANTISONDE_DOME)) { msg.textContent = 'Votre armée est déjà placée correctement.'; return; }
                nbD = alea(ANTISONDE_DOME); if (dispo < nbD) nbD = alea(dispo);
                const reste = dispo - nbD;
                nbT = alea(ANTISONDE_TERRAIN); if (reste < nbT) nbT = alea(reste);
            } else {
                if (bienPlace(ind, 1, dispo * 0.3)) { msg.textContent = 'Votre armée est déjà placée correctement.'; return; }
                nbD = Math.round(dispo * 0.3); nbT = 1;
            }
            let securite = champT.name + '=' + encodeURIComponent(champT.value);
            const etat = (doc) => {
                const l = Array.from(doc.querySelectorAll('.simulateur tr[align=center]')).slice(0, 14);
                const tr = l.find((x, i) => { const n = x.querySelector('.pas_sur_telephone'); const k = n ? CLES.indexOf(cle(n.textContent)) : i; return (k < 0 ? i : k) === ind; });
                if (!tr) return 'ligne introuvable';
                const tds = Array.from(tr.querySelectorAll('td'));
                let d = 0; tds.slice(3, tds.length - 2).forEach((td) => { const v = num(td.textContent); if (v) d = v; });
                return 'terrain ' + num(tr.querySelector('td:nth-child(3) span')?.textContent) + ', dôme ' + d + ', loge ' + num(tds[tds.length - 2]?.textContent);
            };
            const poster = (q) => fetch(location.origin + '/Armee.php?' + q + '&' + securite, { method: 'GET', credentials: 'same-origin' })
                .then((r) => {
                    if (!r.ok) throw new Error('HTTP ' + r.status);
                    return r.text().then((html) => {
                        const doc = new DOMParser().parseFromString(html, 'text/html');
                        const nouveau = doc.getElementById('t');
                        if (nouveau && nouveau.name) securite = nouveau.name + '=' + encodeURIComponent(nouveau.value);
                        trace('→ ' + q.replace(/&?ChoixUnite=/, ' unité=') + ' : HTTP ' + r.status + ' | ' + etat(doc));
                        return html;
                    });
                });
            const probleme = (html) => {
                const texte = new DOMParser().parseFromString(html, 'text/html').body.textContent.replace(/\s+/g, ' ');
                const m = texte.match(/[^.!?]{0,80}(impossible|pas assez|trop de|erreur|refus|invalide|limite)[^.!?]{0,120}/i);
                return m ? m[0].trim() : '';
            };
            const transferer = (dest, nb) => {
                if (nb <= 0) return Promise.resolve('');
                const lieu = dest === 2 ? 'Dôme' : 'Terrain';
                return poster('Transferer=Envoyer&LieuOrigine=3&LieuDestination=' + dest + '&ChoixUnite=unite' + ID_JEU[ind] + '&nbTroupes=' + nb)
                    .then((html) => { const p = probleme(html); console.info('[Boîte à outils] REPLACER-ARMEE', lieu, nb, p || 'ok'); return p ? lieu + ' (' + nb + ') : ' + p : ''; });
            };
            bouton.disabled = true; msg.textContent = DEBUG ? 'Placement en cours…' : '';
            const problemes = [];
            poster('deplacement=3')
                .then(() => transferer(2, nbD))
                .then((p) => { if (p) problemes.push(p); return transferer(1, nbT); })
                .then((p) => {
                    if (p) problemes.push(p);
                    if (problemes.length) { msg.textContent = problemes.join(' | ') + ' — rechargez la page pour voir l\'état réel.'; bouton.disabled = false; }
                    else if (DEBUG) { msg.textContent = 'Terminé — rechargez la page.'; bouton.disabled = false; }
                    else location.href = '/Armee.php';
                })
                .catch((e) => { console.error('[Boîte à outils] REPLACER-ARMEE', e); msg.textContent = 'Erreur : ' + e.message; trace('Erreur : ' + e.message); bouton.disabled = false; });
        };
    }
}
