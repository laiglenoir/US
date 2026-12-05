// ==UserScript==
// @name         Fourmizzz - Livraisons
// @namespace    fourmizzz-livraisons
// @version      1.1.3
// @description  Bilan des dernières livraisons reçues.
// @match        *://*.fourmizzz.fr/*
// @author       laiglenoir
// @run-at       document-end
// @noframes
// @grant        none
// ==/UserScript==
(function() {
    'use strict';
    class InterfaceGraphique {
        static init() {
            if (document.getElementById('fzl-style-commun')) return;
            const style = document.createElement('style');
            style.id = 'fzl-style-commun';
            style.textContent = `
                :root {
                    --fzl-fond: #dfc28a;
                    --fzl-titre: #d6a54b;
                    --fzl-carte: #d3ac65;
                    --fzl-succes: #69a849;
                    --fzl-echec: #d77959;
                    --fzl-neutre: #c9b083;
                    --fzl-bordure: #88602c;
                    --fzl-texte: #38240e;
                    --fzl-texte-secondaire: #725d34;
                    --fzl-alerte: #a32d46;
                    --fzl-saisie: #eddbaf;
                    --fzl-gradient-fond:
                        radial-gradient(ellipse at top, #ead4a0, transparent 80%),
                        linear-gradient(145deg, #dfc28a, #bc9455);
                    --fzl-gradient-titre:
                        linear-gradient(180deg, #f4d58b, #d6a54b 48%, #b78330);
                    --fzl-gradient-carte:
                        linear-gradient(150deg, #f3dba3, #d3ac65);
                    --fzl-gradient-bouton:
                        linear-gradient(180deg, #f5d99b, #c99b4e);
                    --fzl-gradient-survol:
                        linear-gradient(180deg, #ffe4ac, #dab064);
                    --fzl-gradient-succes:
                        linear-gradient(180deg, #a5d17c, #69a849 48%, #488333);
                    --fzl-gradient-echec:
                        linear-gradient(180deg, #edaa8b, #d77959 48%, #b9573d);
                    --fzl-gradient-neutre:
                        linear-gradient(180deg, #e5d0a6, #c9b083, #ad9366);
                    --fzl-ombre-relief:
                        inset 0 1px 2px #ffffff90,
                        inset 0 -1px 3px #00000015,
                        0 3px 5px #67491d50;
                    --fzl-ombre-panneau: 0 8px 24px #38240e80;
                    --fzl-ombre-texte: 0 1px 1px #ffffff60;
                    --fzl-ombre-creuse: inset 0 1px 3px #67491d50;
                    --fzl-rayon-panneau: 16px;
                    --fzl-rayon-carte: 10px;
                    --fzl-rayon-bouton: 8px;
                    --fzl-espacement: 8px;
                    --fzl-padding: 10px;
                    --fzl-police: Arial, sans-serif;
                    --fzl-taille-ajustement: 1px;
                    --fzl-taille-11: calc(11px + var(--fzl-taille-ajustement));
                    --fzl-taille-12: calc(12px + var(--fzl-taille-ajustement));
                    --fzl-taille-13: calc(13px + var(--fzl-taille-ajustement));
                    --fzl-taille-14: calc(14px + var(--fzl-taille-ajustement));
                    --fzl-taille-15: calc(15px + var(--fzl-taille-ajustement));
                    --fzl-taille-16: calc(16px + var(--fzl-taille-ajustement));
                    --fzl-taille-18: calc(18px + var(--fzl-taille-ajustement));
                    --fzl-taille-texte: var(--fzl-taille-14);
                }
                .fzl-panneau,
                .fzl-panneau * { box-sizing: border-box; }
                .fzl-panneau[hidden],
                .fzl-panneau [hidden] { display: none !important; }
                .fzl-panneau { position: fixed; top: 4vh; left: 0; right: 0; margin: 0 auto; width: 92vw; max-width: 900px; max-height: 85vh; z-index: 2147483646; background: var(--fzl-gradient-fond, #dfc28a); background-color: #dfc28a; color: var(--fzl-texte); border: 2px solid var(--fzl-bordure); border-radius: var(--fzl-rayon-panneau); box-shadow: var(--fzl-ombre-panneau); display: flex; flex-direction: column; overflow: hidden; font: var(--fzl-taille-texte) var(--fzl-police); text-align: left; }
                .fzl-entete { position: relative; display: flex; align-items: center; justify-content: center; flex-shrink: 0; padding: 10px 85px; }
                .fzl-titre { background: var(--fzl-gradient-titre); box-shadow: var(--fzl-ombre-relief); text-shadow: var(--fzl-ombre-texte); border: 1px solid var(--fzl-bordure); border-radius: 30px; padding: 7px 20px; min-width: 55%; font-size: var(--fzl-taille-15); font-weight: 600; text-align: center; text-transform: uppercase; }
                .fzl-corps { overflow: auto; min-height: 0; padding: var(--fzl-padding); }
                .fzl-actions { display: flex; flex-wrap: wrap; justify-content: center; gap: var(--fzl-espacement); margin-bottom: 8px; }
                .fzl-panneau button.fzl-bouton { background: var(--fzl-gradient-bouton); box-shadow: var(--fzl-ombre-relief); text-shadow: var(--fzl-ombre-texte); transition: box-shadow 0.15s, transform 0.15s; color: var(--fzl-texte); border: 1px solid var(--fzl-bordure); border-radius: var(--fzl-rayon-bouton); padding: 7px 12px; font: 600 var(--fzl-taille-13) var(--fzl-police); cursor: pointer; }
                .fzl-panneau button.fzl-bouton:hover { background: var(--fzl-gradient-survol); }
                .fzl-panneau button.fzl-bouton:active { box-shadow: var(--fzl-ombre-creuse); transform: translateY(1px); }
                .fzl-fermer { position: absolute; right: 10px; }
                .fzl-cartes { display: grid; grid-template-columns: repeat( auto-fit, minmax(100px, 1fr) ); gap: var(--fzl-espacement); margin-bottom: 10px; }
                .fzl-carte { display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 4px; padding: 8px; background: var(--fzl-gradient-carte); border: 1px solid #b89a5e; box-shadow: var(--fzl-ombre-relief); text-shadow: var(--fzl-ombre-texte); border-radius: var(--fzl-rayon-carte); text-align: center; }
                .fzl-carte strong { font-size: var(--fzl-taille-16); font-weight: 600; }
                .fzl-detail { margin: 7px 0; border-radius: var(--fzl-rayon-carte); overflow: hidden; box-shadow: 0 2px 4px #5b431c33; }
                .fzl-detail > summary { padding: 8px 12px;  background: var(--fzl-gradient-carte); border-radius: var(--fzl-rayon-carte); box-shadow: inset 0 1px 2px #ffffff80; text-shadow: var(--fzl-ombre-texte); cursor: pointer; overflow-wrap: anywhere; }
                .fzl-detail[open] { box-shadow: inset 0 0 0 1px var(--fzl-bordure); }
                .fzl-succes,
                .fzl-detail.fzl-succes > summary { background: var(--fzl-gradient-succes); }
                .fzl-echec,
                .fzl-detail.fzl-echec > summary { background: var(--fzl-gradient-echec); }
                .fzl-neutre,
                .fzl-detail.fzl-neutre > summary { background: var(--fzl-gradient-neutre); }
                .fzl-panneau textarea.fzl-saisie { width: 100%; min-height: 125px; resize: vertical; background: var(--fzl-saisie); color: var(--fzl-texte); border: 1px solid var(--fzl-bordure); border-radius: var(--fzl-rayon-carte); padding: 10px; font: var(--fzl-taille-13) Consolas, monospace; box-shadow: var(--fzl-ombre-creuse); }
                .fzl-panneau table { width: 100%; border-collapse: collapse; margin: 10px 0; font-size: var(--fzl-taille-12); }
                .fzl-panneau th,
                .fzl-panneau td { border-bottom: 1px solid var(--fzl-bordure); padding: 6px; text-align: right; white-space: nowrap; }
                .fzl-panneau th:first-child,
                .fzl-panneau td:first-child { text-align: left; }
                .fzl-panneau small,
                .fzl-note { color: var(--fzl-texte-secondaire); }
                .fzl-note { margin: 8px 0; }
                .fzl-alerte { color: var(--fzl-alerte); }
                @media (max-width: 650px) { .fzl-panneau { top: 2vh; width: 96vw; max-height: 90vh; } .fzl-entete { padding: 10px 75px 10px 8px; } .fzl-titre { width: 100%; padding: 7px; font-size: var(--fzl-taille-13); } .fzl-carte { padding: 6px 3px; font-size: var(--fzl-taille-12); } .fzl-carte strong { font-size: var(--fzl-taille-14); } }
            `;
            document.head.append(style);
        }
    }
    class Livraisons {
        static JOURS = 7;
        static CLE = 'fzl-livraisons-ouverture';
        static MOIS = ['janvier', 'fevrier', 'mars', 'avril', 'mai', 'juin', 'juillet', 'aout', 'septembre', 'octobre', 'novembre', 'decembre'];
        static JOURS_SEMAINE = ['dimanche', 'lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi'];
        static fmt(n) { return n.toLocaleString('fr-FR'); }
        static date(texte, maintenant = new Date()) {
            const s = texte.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\s+a\s+/g, ' ').trim();
            const m = s.match(/^(?:(.*?)\s+)?(\d{1,2})h(\d{2})$/);
            if (!m || +m[2] > 23 || +m[3] > 59) return null;
            const d = new Date(maintenant);
            d.setHours(+m[2], +m[3], 0, 0);
            const p = m[1] || '';
            if (!p) return d;
            if (p === 'hier') { d.setDate(d.getDate() - 1); return d; }
            const semaine = this.JOURS_SEMAINE.indexOf(p);
            if (semaine >= 0) { d.setDate(d.getDate() - ((d.getDay() - semaine + 7) % 7 || 7)); return d; }
            const chiffre = p.match(/^(\d{1,2})\/(\d{1,2})\/(\d{2}|\d{4})$/);
            const lettre = p.match(/^(\d{1,2})\s+([a-z]+)$/);
            if (!chiffre && !lettre) return null;
            const jour = +(chiffre || lettre)[1];
            const mois = chiffre ? +chiffre[2] - 1 : this.MOIS.indexOf(lettre[2]);
            const annee = chiffre ? +chiffre[3] + (chiffre[3].length === 2 ? 2000 : 0) : d.getFullYear();
            if (mois < 0 || mois > 11) return null;
            d.setFullYear(annee, mois, jour);
            if (d.getDate() !== jour || d.getMonth() !== mois) return null;
            if (!chiffre && d > maintenant) d.setFullYear(annee - 1);
            return d;
        }
        static async extraire(doc, jours, statut) {
            const recus = [], erreurs = [], candidats = [];
            const conversations = [...doc.querySelectorAll('#table_liste_conversations tr.en_tete_message[data-type="Commerce"]')];
            let derniereDate = null, precedent = null;
            for (const tr of conversations) {
                const a = tr.querySelector('.intitule_message');
                if (!/^\s*Convoi reçu de\s+/i.test(a?.textContent || '')) continue;
                const date = this.date(tr.querySelector('.td_objet > span')?.textContent || '');
                if (!date) { erreurs.push(tr.id); continue; }
                if (derniereDate && derniereDate - date > jours * 86400000) { precedent = {date}; break; }
                candidats.push(tr);
                derniereDate = date;
            }
            candidats.reverse();
            for (let i = 0; i < candidats.length; i++) {
                const tr = candidats[i];
                const id = tr.id.replace('conversation_', 'message_');
                statut.textContent = `Analyse des conversations : ${i + 1} / ${candidats.length} — ${recus.length} convois analysés`;
                if (tr.getAttribute('ouvert') !== 'true') { tr.querySelector('.intitule_message').click(); }
                const message = await this.attendreMessage(id);
                if (!message) { erreurs.push(id); continue; }
                const table = message.closest('table');
                const lignes = table ? [...table.rows].filter(ligne => ligne.id.startsWith('message_')) : [message];
                for (const ligne of lignes) {
                    const r = this.extraireMessage(ligne);
                    if (r) { recus.push(r); } else { erreurs.push(ligne.id); } }
            }
            recus.sort((a, b) => b.date - a.date);
            return {recus, erreurs, precedent};
        }
        static session(recus, jours) {
            let fin = 1;
            while (fin < recus.length && recus[fin - 1].date - recus[fin].date <= jours * 86400000) fin++;
            return {retenus: recus.slice(0, fin), precedent: recus[fin] || null};
        }
        static statistiques(pseudo, recus) {
            const j = {pseudo, nombre: recus.length, jours: new Set(), nourriture: 0n, materiaux: 0n, maxNourriture: 0n, maxMateriaux: 0n};
            for (const r of recus) {
                j.jours.add(r.date.toLocaleDateString('fr-FR'));
                j.nourriture += r.nourriture;
                j.materiaux += r.materiaux;
                if (r.nourriture > j.maxNourriture) j.maxNourriture = r.nourriture;
                if (r.materiaux > j.maxMateriaux) j.maxMateriaux = r.materiaux;
            }
            j.jours = j.jours.size;
            return j;
        }
        static bilan(retenus) {
            const groupes = new Map();
            for (const r of retenus) {
                const cle = r.pseudo.toLowerCase();
                if (!groupes.has(cle)) groupes.set(cle, []);
                groupes.get(cle).push(r);
            }
            return [...groupes.values()].map(g => this.statistiques(g[0].pseudo, g)).sort((a, b) => a.materiaux === b.materiaux ? a.pseudo.localeCompare(b.pseudo) : a.materiaux > b.materiaux ? -1 : 1);
        }
        static ratio(n, d, decimales = 2, exportExcel = false) {
            n = BigInt(n); d = BigInt(d);
            if (!d) return '—';
            const facteur = 10n ** BigInt(decimales);
            const v = (n * facteur + d / 2n) / d;
            const entier = exportExcel ? String(v / facteur) : this.fmt(v / facteur);
            return decimales ? entier + (exportExcel ? '.' : ',') + String(v % facteur).padStart(decimales, '0') : entier;
        }
        static bouton() {
            const menu = document.getElementById('menuAlliance');
            const modele = menu?.querySelector('a.boutonMembres, a[href="alliance.php?Membres"]');
            if (!modele || document.getElementById('fz_boutonLivraisons')) return;
            const li = document.createElement('li'), a = document.createElement('a');
            a.id = 'fz_boutonLivraisons'; a.className = 'boutonMembres'; a.href = '/messagerie.php#Commerce';
            const span = document.createElement('span');
            const svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="black" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 7l9-4 9 4v10l-9 4-9-4zM3 7l9 4 9-4M12 11v10M7.5 5l9 4"/></svg>';
            const url = 'data:image/svg+xml;utf8,' + encodeURIComponent(svg);
            span.style.cssText = 'background:#fff!important;-webkit-mask:url("' + url + '") center/contain no-repeat;mask:url("' + url + '") center/contain no-repeat;min-width:18px;min-height:18px;';
            span.style.setProperty('background', getComputedStyle(modele).color, 'important');
            a.append(span, document.createTextNode('Livraisons'));
            a.onclick = e => {
                e.preventDefault();
                if (location.pathname === '/messagerie.php' && location.hash === '#Commerce') this.ouvrir();
                else { sessionStorage.setItem(this.CLE, '1'); location.href = a.href; }
            };
            li.append(a); menu.append(li);
        }
        static ouvrir() {
            if (!this.panneau) {
                InterfaceGraphique.init();
                const p = document.createElement('section');
                p.id = 'fzl-livraisons'; p.className = 'fzl-panneau';
                p.style.maxWidth = '1500px';
                const style = document.createElement('style');
                style.textContent = '#fzl-livraisons table {width:100%;border-collapse:collapse;font-variant-numeric:tabular-nums} #fzl-livraisons th,#fzl-livraisons td {padding:6px;border:1px solid var(--fzl-bordure);text-align:right;white-space:nowrap} #fzl-livraisons th:first-child,#fzl-livraisons td:first-child {text-align:left} #fzl-livraisons thead,#fzl-livraisons tfoot {background:var(--fzl-gradient-titre)}';
                p.innerHTML = `<div class="fzl-entete"><strong class="fzl-titre">Livraisons</strong><button class="fzl-bouton fzl-fermer">Fermer</button></div><div class="fzl-corps"><div class="fzl-actions"><label>Écart maximal : <input type="number" min="1" max="365" value="${this.JOURS}" style="width:65px"> jours</label><button class="fzl-bouton" data-action="actualiser">Actualiser</button><button class="fzl-bouton" data-action="copier">Copier Excel</button></div><div class="fzl-note" role="status"></div><div class="fzl-cartes"></div><div style="overflow:auto"><table></table></div><details class="fzl-detail"><summary>Détail des convois</summary><div style="overflow:auto"><table></table></div></details></div>`;
                p.append(style);
                document.body.append(p); this.panneau = p;
                p.querySelector('.fzl-fermer').onclick = () => { p.hidden = true; };
                p.querySelector('[data-action="actualiser"]').onclick = () => this.afficher();
                p.querySelector('input').onchange = () => this.afficher();
                p.querySelector('[data-action="copier"]').onclick = async () => {
                    try { await navigator.clipboard.writeText(this.tsv || ''); p.querySelector('[role="status"]').textContent += ' — Copié.'; }
                    catch { p.querySelector('[role="status"]').textContent += ' — Copie impossible.'; }
                };
            }
            this.panneau.hidden = false; this.afficher();
        }
        static tableau(table, entetes, lignes, total = null) {
            table.replaceChildren();
            const ajouter = (parent, valeurs, tag) => {
                const tr = parent.insertRow();
                for (const v of valeurs) { const td = document.createElement(tag); td.textContent = v; tr.append(td); }
            };
            ajouter(table.createTHead(), entetes, 'th');
            const corps = table.createTBody();
            for (const ligne of lignes) ajouter(corps, ligne, 'td');
            if (total) ajouter(table.createTFoot(), total, 'th');
        }
        static async afficher() {
            if (this.analyseEnCours) return;
            const p = this.panneau, statut = p.querySelector('[role="status"]');
            const jours = Number(p.querySelector('input').value);
            if (!Number.isInteger(jours) || jours < 1 || jours > 365) {
                statut.textContent = 'Seuil invalide.';
                return;
            }
            this.analyseEnCours = true;
            this.tsv = '';
            let recus, erreurs, precedent;
            try {
                ({recus, erreurs, precedent} = await this.extraire(document, jours, statut));
            } catch (e) {
                statut.textContent = `Erreur durant l'analyse : ${e.message}`;
                return;
            } finally {
                this.analyseEnCours = false;
            }
            const retenus = recus;
            const joueurs = this.bilan(retenus), date = d => d.toLocaleString('fr-FR', {
                day: '2-digit',
                month: '2-digit',
                year: 'numeric',
                hour: '2-digit',
                minute: '2-digit'
            });

            statut.textContent = retenus.length ? `Du ${date(retenus.at(-1).date)} au ${date(retenus[0].date)} — ${precedent ? 'Session précédente : ' + date(precedent.date) : 'Aucune rupture dans les messages chargés'}` : 'Aucun convoi reçu dans les messages chargés.';
            if (erreurs.length) statut.textContent += ` — ${erreurs.length} message(s) non reconnu(s) : bilan potentiellement incomplet.`;
            const cartes = p.querySelector('.fzl-cartes'); cartes.replaceChildren();
            for (const [label, valeur] of [['Joueurs', joueurs.length], ['Convois', retenus.length], ['Matériaux', joueurs.reduce((s,j) => s+j.materiaux, 0n)], ['Nourriture', joueurs.reduce((s,j) => s+j.nourriture, 0n)]]) {
                const c = document.createElement('div'); c.className = 'fzl-carte'; const fort = document.createElement('strong'); fort.textContent = this.fmt(valeur); c.append(label, fort); cartes.append(c);
            }
            const total = this.statistiques('TOTAL GÉNÉRAL', retenus);
            const entetes = ['Pseudo', 'Convois', 'Jours', 'Conv./j actif', 'Conv./j session', 'Total matériaux', 'Max matériaux', 'Moy. matériaux/convoi', 'Matériaux/jour', 'Part matériaux (%)', 'Total nourriture', 'Max nourriture', 'Moy. nourriture/convoi', 'Nourriture/jour', 'Part nourriture (%)'];
            const ligne = (j, excel = false) => {
                const fmt = n => excel ? String(n) : this.fmt(n);
                const ratio = (n, d, dec = 2) => this.ratio(n, d, dec, excel);
                return [j.pseudo, j.nombre, j.jours, ratio(j.nombre, j.jours), ratio(j.nombre, total.jours), fmt(j.materiaux), fmt(j.maxMateriaux), ratio(j.materiaux, j.nombre, 0), ratio(j.materiaux, j.jours, 0), ratio(j.materiaux * 100n, total.materiaux), fmt(j.nourriture), fmt(j.maxNourriture), ratio(j.nourriture, j.nombre, 0), ratio(j.nourriture, j.jours, 0), ratio(j.nourriture * 100n, total.nourriture)];
            };
            const tables = p.querySelectorAll('table');
            this.tableau(tables[0], entetes, joueurs.map(j => ligne(j)), ligne(total));
            this.tableau(tables[1], ['Date', 'Pseudo', 'Matériaux', 'Nourriture'], retenus.map(r => [date(r.date), r.pseudo, this.fmt(r.materiaux), this.fmt(r.nourriture)]));
            this.tsv = [entetes, ...joueurs.map(j => ligne(j, true)), ligne(total, true)].map(r => r.join('\t')).join('\n');
        }
        static init() {
            InterfaceGraphique.init();
            this.bouton();
            const observer = new MutationObserver(() => {
                this.bouton();
                if (location.pathname === '/messagerie.php' && location.hash === '#Commerce' && sessionStorage.getItem(this.CLE) && document.querySelector('#table_liste_conversations tr[data-type="Commerce"]')) {
                    sessionStorage.removeItem(this.CLE); this.ouvrir();
                }
            });
            observer.observe(document.body, {childList: true, subtree: true});
            if (location.pathname === '/messagerie.php' && location.hash === '#Commerce' && sessionStorage.getItem(this.CLE) && document.querySelector('#table_liste_conversations tr[data-type="Commerce"]')) { sessionStorage.removeItem(this.CLE); this.ouvrir(); }
        }
        static attendreMessage(id, delai = 10000) {
            return new Promise(resolve => {
                const chercher = () => {
                    const message = document.getElementById(id);
                    return message?.querySelector('.contenuJoueur') ? message : null;
                };
                const message = chercher();
                if (message) {
                    resolve(message);
                    return;
                }
                const observer = new MutationObserver(() => {
                    const message = chercher();
                    if (message) {
                        observer.disconnect();
                        clearTimeout(timer);
                        resolve(message);
                    }
                });
                const timer = setTimeout(() => {
                    observer.disconnect();
                    resolve(null);
                }, delai);
                observer.observe(document.getElementById('table_liste_conversations'), {
                    childList: true,
                    subtree: true
                });
            });
        }
        static extraireMessage(message) {
            const contenu = message.querySelector('.contenuJoueur');
            const pseudo = contenu?.querySelector('a')?.textContent.trim();
            const date = this.date(message.querySelector('.expe')?.textContent || '');
            if (!contenu || !pseudo || !date) return null;
            if (!contenu.textContent.includes('vient de vous livrer')) return null;
            let nourriture = null, materiaux = null;
            for (const img of contenu.querySelectorAll('img')) {
                const type = img.getAttribute('alt');
                const texte = img.previousSibling?.textContent || '';
                const q = texte.match(/(\d[\d\s]*)$/);
                if (!q) continue;
                const quantite = BigInt(q[1].replace(/\s/g, ''));
                if (type === 'nourriture') nourriture = quantite;
                if (type === 'matériaux') materiaux = quantite;
            }
            if (nourriture === null || materiaux === null) return null;
            return {id: message.id, pseudo, date, nourriture, materiaux};
        }
    }
    Livraisons.init();
})();
