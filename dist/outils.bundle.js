// ==UserScript==
// @name         Fourmizzz - Outils unifiés
// @namespace    fourmizzz-outils-reunis
// @version      2.3.6
// @author       darkfourmis & laiglenoir
// ==/UserScript==

(function () {
    "use strict";
    class IntegrationAdmin { static interface = null; static historique = null; static modes = ["standard"]; }

    class ReferentielJoueurs {
        static URL = '/api/exports/players/';
        static VALIDITE = 90 * 24 * 60 * 60 * 1000;
        static SERVEUR = location.hostname.split('.')[0];
        static CLE = 'fzzz_referentiel_joueurs_' + location.hostname;
        static caches = new Map();
        static requete = null;
        static dernierEchec = 0;
        static normaliser(pseudo) {
            return typeof pseudo === 'string' ? pseudo.trim().toLowerCase() : '';
        }
        static cle(serveur = this.SERVEUR) {
            if (!/^s\d+$/.test(serveur)) throw new Error('Serveur invalide.');
            return 'fzzz_referentiel_joueurs_' + serveur + '.' + location.hostname.split('.').slice(1).join('.');
        }
        static preparer(joueurs) {
            if (!Array.isArray(joueurs) || !joueurs.length) throw new Error('Export des joueurs vide ou invalide.');
            const ids = new Set();
            const pseudos = new Set();
            return Object.freeze(joueurs.map(j => {
                if (!j || typeof j.pseudo !== 'string' || !j.pseudo.trim() || !Number.isSafeInteger(j.id) || j.id <= 0 || !Number.isSafeInteger(j.x) || !Number.isSafeInteger(j.y)) throw new Error('Joueur invalide dans le référentiel.');
                const pseudo = j.pseudo.trim();
                const cle = this.normaliser(pseudo);
                if (ids.has(j.id) || pseudos.has(cle)) throw new Error('ID ou pseudo en double dans le référentiel.');
                ids.add(j.id);
                pseudos.add(cle);
                return Object.freeze({id: j.id, pseudo, x: j.x, y: j.y});
            }).sort((a, b) => a.id - b.id));
        }
        static indexer(donnees) {
            const indexPseudo = new Map();
            const indexNorm = new Map();
            for (const j of donnees.joueurs) {
                indexPseudo.set(this.normaliser(j.pseudo), j);
                const cle = Commun.norm(j.pseudo);
                indexNorm.set(cle, indexNorm.has(cle) ? null : j);
            }
            this.caches.set(donnees.serveur, {donnees: Object.freeze(donnees), indexPseudo, indexNorm});
            return donnees;
        }
        static estValide(donnees) {
            if (!donnees || !Number.isFinite(donnees.actualisation)) return false;
            const age = Date.now() - donnees.actualisation;
            return age >= 0 && age < this.VALIDITE;
        }
        static charger(serveur = this.SERVEUR, relire = false) {
            if (!/^s\d+$/.test(serveur)) return null;
            if (!relire && this.caches.has(serveur)) return this.caches.get(serveur)?.donnees ?? null;
            this.caches.set(serveur, null);
            try {
                const donnees = JSON.parse(localStorage.getItem(this.cle(serveur)));
                if (!donnees || (donnees.serveur !== serveur && !(serveur === this.SERVEUR && !donnees.serveur)) || !Number.isFinite(donnees.actualisation) || donnees.actualisation <= 0) return null;
                const joueurs = donnees.format === 'compact' && Array.isArray(donnees.joueurs) ? donnees.joueurs.map(j => Array.isArray(j) ? {id: j[0], pseudo: j[1], x: j[2], y: j[3]} : null) : donnees.joueurs;
                return this.indexer({serveur, actualisation: donnees.actualisation, joueurs: this.preparer(joueurs)});
            } catch (e) {
                return null;
            }
        }
        static async actualiser(serveur = this.SERVEUR, force = false) {
            if (serveur !== this.SERVEUR) {
                const donnees = this.charger(serveur, true);
                if (this.estValide(donnees)) return donnees;
                throw new Error('Référentiel ' + serveur.toUpperCase() + ' absent ou expiré. Exportez-le sur ce serveur puis importez-le dans la boîte à outils.');
            }
            if (this.requete) {
                if (!force) return this.requete;
                await this.requete.catch(() => null);
                return this.actualiser(serveur, true);
            }
            const donnees = this.charger();
            if (!force && this.estValide(donnees)) return donnees;
            const operation = async () => {
                const cache = this.charger(serveur, true);
                if (!force && this.estValide(cache)) return cache;
                return this.telecharger();
            };
            this.requete = Promise.resolve().then(() => {
                if (typeof navigator !== 'undefined' && navigator.locks && typeof navigator.locks.request === 'function') return navigator.locks.request(this.CLE, operation);
                return operation();
            });
            try {
                const resultat = await this.requete;
                this.dernierEchec = 0;
                return resultat;
            } catch (e) {
                this.dernierEchec = Date.now();
                throw e;
            } finally {
                this.requete = null;
            }
        }
        static async assurer() {
            if (this.estValide(this.charger())) return true;
            if (this.dernierEchec && Date.now() - this.dernierEchec < 60000) return false;
            try {
                await this.actualiser();
                return true;
            } catch (e) {
                console.warn('[Fzzz] ReferentielJoueurs', e);
                return false;
            }
        }
        static async telecharger() {
            const controleur = new AbortController();
            const delai = setTimeout(() => controleur.abort(), 15000);
            try {
                const reponse = await fetch(this.URL, {method: 'GET', credentials: 'same-origin', cache: 'no-store', signal: controleur.signal});
                if (!reponse.ok) throw new Error('Export des joueurs : HTTP ' + reponse.status);
                const joueurs = this.preparer(await reponse.json());
                const donnees = {serveur: this.SERVEUR, actualisation: Date.now(), joueurs};
                return this.enregistrer(donnees);
            } catch (e) {
                if (e.name === 'AbortError') throw new Error('Export des joueurs : délai dépassé.');
                throw e;
            } finally {
                clearTimeout(delai);
            }
        }
        static enregistrer(donnees) {
            const cle = this.cle(donnees.serveur);
            try {
                localStorage.setItem(cle, JSON.stringify(donnees));
            } catch (e) {
                if (e.name !== 'QuotaExceededError' && e.name !== 'NS_ERROR_DOM_QUOTA_REACHED') throw e;
                const compact = {serveur: donnees.serveur, actualisation: donnees.actualisation, format: 'compact', joueurs: donnees.joueurs.map(j => [j.id, j.pseudo, j.x, j.y])};
                try {
                    localStorage.setItem(cle, JSON.stringify(compact));
                } catch (e) {
                    throw new Error('Stockage local insuffisant pour le référentiel.');
                }
            }
            return this.indexer(donnees);
        }
        static parPseudo(pseudo, serveur = this.SERVEUR) {
            if (!this.estValide(this.charger(serveur))) return null;
            const cache = this.caches.get(serveur);
            return cache.indexPseudo.get(this.normaliser(pseudo)) ?? cache.indexNorm.get(Commun.norm(pseudo)) ?? null;
        }
        static obtenir(pseudo, serveur = this.SERVEUR) {
            const joueur = this.parPseudo(pseudo, serveur);
            return joueur ? {id: joueur.id, x: joueur.x, y: joueur.y} : null;
        }
        static liste(serveur = this.SERVEUR) {
            const donnees = this.charger(serveur);
            return this.estValide(donnees) ? donnees.joueurs : [];
        }
        static derniereActualisation(serveur = this.SERVEUR) {
            return this.charger(serveur)?.actualisation ?? null;
        }
        static distance(pseudo1, pseudo2, serveur = this.SERVEUR) {
            const a = this.parPseudo(pseudo1, serveur);
            const b = this.parPseudo(pseudo2, serveur);
            return a && b ? Math.hypot(b.x - a.x, b.y - a.y) : null;
        }
        static exporter(serveur = this.SERVEUR) {
            const donnees = this.charger(serveur);
            if (!this.estValide(donnees)) throw new Error('Référentiel absent ou expiré.');
            const url = URL.createObjectURL(new Blob([JSON.stringify(donnees, null, 4)], {type: 'application/json'}));
            const lien = document.createElement('a');
            lien.href = url;
            lien.download = 'joueurs_' + serveur + '.json';
            lien.click();
            setTimeout(() => URL.revokeObjectURL(url), 1000);
        }
        static importer(donnees) {
            if (!donnees || !['s1', 's5', this.SERVEUR].includes(donnees.serveur) || !this.estValide(donnees)) throw new Error('Référentiel importé invalide ou expiré.');
            const {serveur, actualisation} = donnees;
            const resultat = {serveur, actualisation, joueurs: this.preparer(donnees.joueurs)};
            const precedent = this.charger(serveur, true);
            if (this.estValide(precedent) && precedent.actualisation >= actualisation) return precedent;
            return this.enregistrer(resultat);
        }
    }

    class Commun {
        static NIVEAU_MAX_DEFAUT = 45;
        static NIVEAU_MAX_CLE = 'fz_rc_niveau_max';
        static niveauMaxValide(n) { return Number.isSafeInteger(n) && n >= 10 && n <= 100; }
        static lireNiveauMax() {
            try {
                const valeur = localStorage.getItem(this.NIVEAU_MAX_CLE);
                if (valeur !== null && this.niveauMaxValide(Number(valeur))) return Number(valeur);
            } catch (e) { }
            return this.NIVEAU_MAX_DEFAUT;
        }
        static NIVEAU_MAX = this.lireNiveauMax();
        static get VA_MAX() { return this.NIVEAU_MAX - 3; }
        static get COMMUNICATION_MAX() { return this.NIVEAU_MAX - 1; }
        static get EC_MAX() { return Math.max(0, this.COMMUNICATION_MAX - 9); }
        static get TDP_MAX() { return 3 * this.NIVEAU_MAX; }
        static SECONDES_MINUTE = 60;
        static intervalleCombat(dateReception) { return [dateReception - 60000, dateReception - 1]; }
        static intervalleRapport(date, vol = false) { return vol ? [date, date + 59999] : this.intervalleCombat(date); }
        static seuilOS(vieHB, vieAB) { return Math.max(3 * vieHB, vieAB); }
        static ORDRE_POST = Object.freeze([1, 2, 3, 4, 5, 6, 14, 7, 8, 9, 10, 13, 11, 12]);
        static NOMS = Object.freeze(['Jeune Soldate Naine', 'Soldate Naine', 'Naine d’Élite', 'Jeune Soldate', 'Soldate', 'Concierge', 'Concierge d’Élite', 'Artilleuse', 'Artilleuse d’Élite', 'Soldate d’Élite', 'Tank', 'Tank d’Élite', 'Tueuse', 'Tueuse d’Élite']);
        static NOMS_PLURIELS = Object.freeze(['Jeunes Soldates Naines', 'Soldates Naines', 'Naines d’Élites', 'Jeunes Soldates', 'Soldates', 'Concierges', 'Concierges d’Élites', 'Artilleuses', 'Artilleuses d’Élites', 'Soldates d’Élites', 'Tanks', 'Tanks d’Élites', 'Tueuses', 'Tueuses d’Élites']);
        static ALIAS = Object.freeze([ ['jeune soldate naine', 'jeunes soldates naines', 'jsn'], ['soldate naine', 'soldates naines', 'sn'], ["naine d'elite", "naines d'elite", 'ne'], ['jeune soldate', 'jeunes soldates', 'js'], ['soldate', 'soldates', 's'], ['concierge', 'concierges', 'c'], ["concierge d'elite", "concierges d'elite", 'ce'], ['artilleuse', 'artilleuses', 'a'], ["artilleuse d'elite", "artilleuses d'elite", 'ae'], ["soldate d'elite", "soldates d'elite", 'se'], ['tank', 'tanks', 'tk'], ["tank d'elite", "tanks d'elite", 'tke'], ['tueuse', 'tueuses', 'tu'], ["tueuse d'elite", "tueuses d'elite", 'tue'] ]);
        static INDEX_UNITES = new Map(this.ALIAS.flatMap((items, i) => items.map(a => [a, i])));
        static FORMAT_DATE_UTC = new Intl.DateTimeFormat('fr-FR', {timeZone: 'UTC', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit'});
        static fmt(n) { return Number.isFinite(n) ? Math.round(n).toLocaleString('fr-FR') : '—'; }
        static somme(a) { return a.reduce((s, v) => s + v, 0); }
        static cacheNorm = new Map();
        static norm(s) {
            const texte = String(s || '');
            if (texte.length <= 160 && Commun.cacheNorm.has(texte)) return Commun.cacheNorm.get(texte);
            const normalise = texte.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[’‘]/g, "'").toLowerCase().replace(/\s+/g, ' ').trim();
            if (texte.length <= 160) { if (Commun.cacheNorm.size >= 4096) Commun.cacheNorm.clear(); Commun.cacheNorm.set(texte, normalise); }
            return normalise;
        }
        static echapper(s) { return String(s ?? '').replace(/[&<>"']/g, (c) => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c])); }
        static indexUnite(libelle) { const s = this.norm(libelle).replace(/\.$/, '').replace(/d'\s*elites\b/g, "d'elite"); return this.INDEX_UNITES.get(s) ?? -1; }
        static armee(texte) {
            const resultat = Array(this.NOMS.length).fill(0), inconnues = [];
            for (const morceau of texte.replace(/\.$/, '').split(/\s*,\s*/)) {
                const m = morceau.trim().match(/^([\d\s\u00a0\u202f]+)\s+(.+)$/);
                if (!m) { if (morceau.trim()) inconnues.push(morceau.trim()); continue; }
                const i = this.indexUnite(m[2]);
                if (i < 0) inconnues.push(morceau.trim()); else resultat[i] += this.nombre(m[1]);
            }
            return {unites: resultat, inconnues};
        }
        static retirerPerte(unites, pertes) {
            const a = unites.slice();
            let reste = pertes;
            for (let i = 0; i < a.length && reste > 0; i++) { const n = Math.min(a[i], reste); a[i] -= n; reste -= n; }
            return {unites: a, excedent: reste};
        }
        static nettoyer(texte) {
            let s = String(texte || '');
            if (/<(?:br|div|p|td|tr|table|span|a)\b/i.test(s)) {
                const doc = new DOMParser().parseFromString(s, 'text/html');
                doc.querySelectorAll('br').forEach((e) => e.replaceWith('\n'));
                doc.querySelectorAll('tr,p,div').forEach((e) => e.append('\n'));
                s = doc.body.textContent || '';
            }
            return s.replace(/\[([^\]]+)\]\(https?:\/\/[^)]+\)/g, '$1').replace(/\*\*/g, '').replace(/<br\s*\/?\s*>/gi, '\n').replace(/\r/g, '\n').replace(/[\u00a0\u202f]/g, ' ');
        }
        static lireDate(texte) {
            const re = /(\d{1,2})[/.](\d{1,2})[/.](\d{2,4})[^\d]{0,12}?(\d{1,2})\s*[h:]\s*(\d{2})/g;
            let m, dernier = null;
            while ((m = re.exec(String(texte || '')))) dernier = m;
            if (!dernier) return null;
            const annee = Number(dernier[3]) < 100 ? 2000 + Number(dernier[3]) : Number(dernier[3]);
            const [jour, mois, heure, minute] = [dernier[1], dernier[2], dernier[4], dernier[5]].map(Number);
            const ms = Date.UTC(annee, mois - 1, jour, heure, minute);
            const d = new Date(ms);
            if (d.getUTCFullYear() !== annee || d.getUTCMonth() !== mois - 1 || d.getUTCDate() !== jour || d.getUTCHours() !== heure || d.getUTCMinutes() !== minute) return null;
            return {ms, texte: `${String(jour).padStart(2, '0')}/${String(mois).padStart(2, '0')}/${annee} ${String(heure).padStart(2, '0')}:${String(minute).padStart(2, '0')}`};
        }
        static UNITES = Object.freeze({
            VIE: Object.freeze([8, 10, 13, 16, 20, 30, 40, 10, 12, 27, 35, 50, 50, 55]),
            ATT: Object.freeze([3, 5, 7, 10, 15, 1, 1, 30, 35, 24, 55, 80, 50, 55]),
            DEF: Object.freeze([2, 4, 6, 9, 14, 25, 35, 15, 18, 23, 1, 1, 50, 55]),
            TEMPS: Object.freeze([300, 450, 570, 740, 1000, 1410, 1410, 1440, 1520, 1450, 1860, 1860, 2740, 2740]),
            COUT: Object.freeze([16, 20, 26, 30, 36, 70, 100, 30, 34, 44, 100, 150, 80, 90]),
            XP: Object.freeze([85, 125, 170, 227, 312, 434, 592, 295, 349, 460, 642, 990, 909, 1000]),
            FAMILLES_XP: Object.freeze([[0, 1, 2], [3, 4, 9], [5, 6], [7, 8], [10, 11], [12, 13]].map(f => Object.freeze(f))),
            NON_PONDABLES: Object.freeze([6, 11]),
            EVOLUTION: Object.freeze([1, 2, -1, 4, 9, 6, -1, 8, -1, -1, 11, -1, 13, -1])
        });
        static entierTexte(texte) {
            const s = String(texte ?? '').replace(/\s/g, '');
            return /^\d+$/.test(s) && Number.isSafeInteger(Number(s)) ? Number(s) : null;
        }
        static nombre(texte) { return parseInt(String(texte ?? '').replace(/\D/g, ''), 10) || 0; }
        static terrain(texte) {
            const s = String(texte ?? '').replace(/[\u00a0\u202f]/g, ' ').trim().replace(/\s*cm(?:²|2)?$/i, '').trim();
            const m = s.match(/^(\d+(?:[.,]\d+)?)\s*([kmgt])$/i);
            const n = m ? Math.round(Number(m[1].replace(',', '.')) * ({k: 1e3, m: 1e6, g: 1e9, t: 1e12})[m[2].toLowerCase()]) : /^(?:\d+|\d{1,3}(?:[ .]\d{3})+)$/.test(s) ? Number(s.replace(/[ .]/g, '')) : NaN;
            return Number.isSafeInteger(n) && n >= 0 ? n : null;
        }
        static sommeStat(unites, coefficients) { return unites.reduce((total, effectif, index) => total + effectif * coefficients[index], 0); }
        static appliquerNiveau(base, niveau) { return Number.isFinite(niveau) ? base + Math.round(base * niveau / 10) : base; }
        static appliquerProtection(base, bouclier, lieu = 0, niveauLieu = null) { let vie = this.appliquerNiveau(base, bouclier); if (Number.isFinite(niveauLieu)) { if (lieu === 1) vie += Math.round(base * ((niveauLieu + 2) / 20)); else if (lieu === 2) vie += Math.round(base * (((niveauLieu + 2) * 3) / 20)); } return vie; }
        static statTotale(unites, coefficients, niveau) { return this.appliquerNiveau(this.sommeStat(unites, coefficients), niveau); }
        static vieTotale(unites, bouclier, lieu = 0, niveauLieu = null) { return this.appliquerProtection(this.sommeStat(unites, this.UNITES.VIE), bouclier, lieu, niveauLieu); }
        static lieuCourt(lieu) { return {'fourmiliere': 'Dôme', 'loge imperiale': 'Loge', 'terrain de chasse': 'TdC'}[this.norm(lieu)] || lieu; }
        static pseudo = '';
        static alliance = '';
        static initialiser() { this.pseudo = document.getElementById('pseudo')?.textContent.trim() ?? ''; this.alliance = document.getElementById('tag_alliance')?.textContent.trim() ?? ''; }
        static get comptePlus() { return document.querySelector('#menuComptePlus a.boutonStatJoueur')?.textContent.trim() === 'Stat'; }
        static tempsPonte(unites, tdp = 0) { return this.sommeStat(unites, this.UNITES.TEMPS) * Math.pow(0.9, tdp); }
        static duree(secondes, format = false) {
            const court = format === true;
            const complet = format === 'complet';
            const trajet = format === 'trajet';
            let s = trajet ? secondes : court || complet ? Math.floor(secondes) : Math.round(secondes);
            if ((court || complet) && s <= 0) return '0 sec';
            const a = court || complet ? Math.floor(s / 31556952) : 0;
            s -= a * 31556952;
            const j = Math.floor(s / 86400), h = Math.floor(s % 86400 / 3600);
            const m = Math.floor(s % 3600 / 60), sec = s % 60;
            if (format === 'horloge') { return (j ? `${j} j ` : '') + [h, m, sec].map(v => String(v).padStart(2, '0')).join(':'); }
            if (trajet) return (j ? j + 'j ' : '') + (h || j ? h + 'h ' : '') + (m || h || j ? m + 'm ' : '') + sec + 's';
            if (!court && !complet) return [[j, 'j'], [h, 'h'], [m, 'min'], [sec, 's']].filter(([v]) => v > 0).map(([v, u]) => `${this.fmt(v)} ${u}`).join(' ') || '0 s';
            const p = [[a, 'A'], [j, 'J'], [h, 'h'], [m, 'm'], [sec, 's']].filter(([v]) => v > 0);
            return court ? p.slice(0, 2).map(([v, u]) => this.fmt(v) + u).join(' ') : p.map(([v, u]) => v + u).join(' ');
        }
        static fmtCourt(valeur, minimum = false) {
            if (!Number.isFinite(valeur)) return '—';
            const arrondir = minimum ? Math.floor : Math.ceil;
            const prefixe = minimum ? '≥' : '';
            for (const [diviseur, suffixe] of [[1e15, 'P'], [1e12, 'T'], [1e9, 'G'], [1e6, 'M'], [1e3, 'K']]) {
                if (Math.abs(valeur) >= diviseur) return prefixe + (arrondir(valeur / (diviseur / 100)) / 100).toLocaleString('fr-FR', {maximumFractionDigits: 2}) + suffixe;
            }
            return prefixe + this.fmt(arrondir(valeur));
        }
        static mutationConcerne(mutations, selecteur) {
            return mutations.some(m => {
                if (m.target.nodeType === 1 && m.target.closest(selecteur)) return true;
                return [...m.addedNodes, ...m.removedNodes].some(n => n.nodeType === 1 && (n.matches(selecteur) || n.querySelector(selecteur)));
            });
        }
        static TDC_RATIO_MIN = 0.5;
        static TDC_RATIO_MAX = 3;
        static TDC_TAUX_PRISE_MAX = 0.2;
        static attaqueAutorisee(attaquant, cible) { return cible >= attaquant * this.TDC_RATIO_MIN && cible < attaquant * this.TDC_RATIO_MAX; }
        static priseMax(cible) { return Math.floor(cible * this.TDC_TAUX_PRISE_MAX); }
        static priseMaxRestantAPortee(attaquant, cible) { if (!this.attaqueAutorisee(attaquant, cible)) return 0; const limite = Math.floor( (cible - attaquant * this.TDC_RATIO_MIN) / (1 + this.TDC_RATIO_MIN) ); return Math.max(0, Math.min(this.priseMax(cible), limite)); }
        static get estToolzzz() {
            if (!/\/(armee|ressources)\.php$/i.test(location.pathname)) return false;
            return !!document.querySelector('[src*="toolzzz.fr" i], [href*="toolzzz.fr" i]');
        }
    }

    class InterfaceGraphique {
        static init() {
            if (document.getElementById('fz-style-commun')) return;
            const style = document.createElement('style');
            style.id = 'fz-style-commun';
            style.textContent = `
                :root {
                    --fz-fond: #dfc28a;
                    --fz-titre: #d6a54b;
                    --fz-carte: #d3ac65;
                    --fz-succes: #69a849;
                    --fz-echec: #d77959;
                    --fz-neutre: #c9b083;
                    --fz-bordure: #88602c;
                    --fz-texte: #38240e;
                    --fz-texte-secondaire: #725d34;
                    --fz-alerte: #a32d46;
                    --fz-saisie: #eddbaf;
                    --fz-gradient-fond:
                        radial-gradient(ellipse at top, #ead4a0, transparent 80%),
                        linear-gradient(145deg, #dfc28a, #bc9455);
                    --fz-gradient-titre:
                        linear-gradient(180deg, #f4d58b, #d6a54b 48%, #b78330);
                    --fz-gradient-carte:
                        linear-gradient(150deg, #f3dba3, #d3ac65);
                    --fz-gradient-bouton:
                        linear-gradient(180deg, #f5d99b, #c99b4e);
                    --fz-gradient-survol:
                        linear-gradient(180deg, #ffe4ac, #dab064);
                    --fz-gradient-succes:
                        linear-gradient(180deg, #a5d17c, #69a849 48%, #488333);
                    --fz-gradient-echec:
                        linear-gradient(180deg, #edaa8b, #d77959 48%, #b9573d);
                    --fz-gradient-neutre:
                        linear-gradient(180deg, #e5d0a6, #c9b083, #ad9366);
                    --fz-ombre-relief:
                        inset 0 1px 2px #ffffff90,
                        inset 0 -1px 3px #00000015,
                        0 3px 5px #67491d50;
                    --fz-rayon-panneau: 16px;
                    --fz-rayon-carte: 10px;
                    --fz-rayon-bouton: 8px;
                    --fz-espacement: 8px;
                    --fz-padding: 10px;
                    --fz-police: Arial, sans-serif;
                    --fz-taille-ajustement: 1px;
                    --fz-taille-11: calc(11px + var(--fz-taille-ajustement));
                    --fz-taille-12: calc(12px + var(--fz-taille-ajustement));
                    --fz-taille-13: calc(13px + var(--fz-taille-ajustement));
                    --fz-taille-14: calc(14px + var(--fz-taille-ajustement));
                    --fz-taille-15: calc(15px + var(--fz-taille-ajustement));
                    --fz-taille-16: calc(16px + var(--fz-taille-ajustement));
                    --fz-taille-18: calc(18px + var(--fz-taille-ajustement));
                    --fz-taille-texte: var(--fz-taille-14);
                }
                #fz-premier-post { margin-left: 25px; margin-right: 0; }
                #fz-premier-post svg { width: 16px; height: 16px; margin-left: 5px; vertical-align: -3px; }
                #fz-premier-post > img { transform: scaleX(-1); }
                .fz-panneau,
                .fz-panneau * { box-sizing: border-box; }
                .fz-panneau[hidden],
                .fz-panneau [hidden] { display: none !important; }
                .fz-panneau { position: fixed; top: 4vh; left: 0; right: 0; margin: 0 auto; width: 92vw; max-width: 900px; max-height: 85vh; z-index: 2147483646; background: var(--fz-gradient-fond); color: var(--fz-texte); border: 2px solid var(--fz-bordure); border-radius: var(--fz-rayon-panneau); box-shadow: var(--fz-ombre-panneau); display: flex; flex-direction: column; overflow: hidden; font: var(--fz-taille-texte) var(--fz-police); text-align: left; }
                .fz-entete { position: relative; display: flex; align-items: center; justify-content: center; flex-shrink: 0; padding: 10px 44px; }
                .fz-titre { background: var(--fz-gradient-titre); box-shadow: var(--fz-ombre-relief); text-shadow: var(--fz-ombre-texte); border: 1px solid var(--fz-bordure); border-radius: 30px; padding: 7px 20px; min-width: 55%; font-size: var(--fz-taille-15); font-weight: 600; text-align: center; text-transform: uppercase; }
                .fz-corps { overflow: auto; min-height: 0; padding: var(--fz-padding); }
                .fz-actions { display: flex; flex-wrap: wrap; justify-content: center; gap: var(--fz-espacement); margin-bottom: 8px; }
                .fz-panneau button.fz-bouton { background: var(--fz-gradient-bouton); box-shadow: var(--fz-ombre-relief); text-shadow: var(--fz-ombre-texte); transition: box-shadow 0.15s, transform 0.15s; color: var(--fz-texte); border: 1px solid var(--fz-bordure); border-radius: var(--fz-rayon-bouton); padding: 7px 12px; font: 600 var(--fz-taille-13) var(--fz-police); cursor: pointer; }
                .fz-panneau button.fz-bouton:hover { background: var(--fz-gradient-survol); }
                .fz-panneau button.fz-bouton:active { box-shadow: var(--fz-ombre-creuse); transform: translateY(1px); }
                .fz-croix-fermeture { appearance: none; display: inline-flex; align-items: center; justify-content: center; width: 30px; height: 30px; padding: 0; border: 0; border-radius: 0; background: transparent; box-shadow: none; text-shadow: none; color: #b90000 !important; font: 900 29px/1 Arial, sans-serif; text-decoration: none !important; cursor: pointer; }
                .fz-croix-fermeture:hover { color: #e00000 !important; background: transparent; }
                .fz-croix-fermeture:focus-visible { outline: 2px solid #b90000; outline-offset: 1px; }
                .fz-entete > .fz-fermer { position: absolute; top: 50%; right: 10px; transform: translateY(-50%); }
                dialog > .fz-croix-fermeture { position: absolute; top: 6px; right: 6px; }
                dialog > .fz-croix-fermeture + h3 { padding-right: 28px; }
                .fz-cartes { display: grid; grid-template-columns: repeat( auto-fit, minmax(100px, 1fr) ); gap: var(--fz-espacement); margin-bottom: 10px; }
                .fz-carte { display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 4px; padding: 8px; background: var(--fz-gradient-carte); border: 1px solid #b89a5e; box-shadow: var(--fz-ombre-relief); text-shadow: var(--fz-ombre-texte); border-radius: var(--fz-rayon-carte); text-align: center; }
                .fz-carte strong { font-size: var(--fz-taille-16); font-weight: 600; }
                .fz-detail { margin: 7px 0; border-radius: var(--fz-rayon-carte); overflow: hidden; box-shadow: 0 2px 4px #5b431c33; }
                .fz-detail > summary { padding: 8px 12px;  background: var(--fz-gradient-carte); border-radius: var(--fz-rayon-carte); box-shadow: inset 0 1px 2px #ffffff80; text-shadow: var(--fz-ombre-texte); cursor: pointer; overflow-wrap: anywhere; }
                .fz-detail[open] { box-shadow: inset 0 0 0 1px var(--fz-bordure); }
                .fz-succes,
                .fz-detail.fz-succes > summary { background: var(--fz-gradient-succes); }
                .fz-echec,
                .fz-detail.fz-echec > summary { background: var(--fz-gradient-echec); }
                .fz-neutre,
                .fz-detail.fz-neutre > summary { background: var(--fz-gradient-neutre); }
                .fz-panneau textarea.fz-saisie { width: 100%; min-height: 125px; resize: vertical; background: var(--fz-saisie); color: var(--fz-texte); border: 1px solid var(--fz-bordure); border-radius: var(--fz-rayon-carte); padding: 10px; font: var(--fz-taille-13) Consolas, monospace; box-shadow: var(--fz-ombre-creuse); }
                .fz-panneau table { width: 100%; border-collapse: collapse; margin: 10px 0; font-size: var(--fz-taille-12); }
                .fz-panneau th,
                .fz-panneau td { border-bottom: 1px solid var(--fz-bordure); padding: 6px; text-align: right; white-space: nowrap; }
                .fz-panneau th:first-child,
                .fz-panneau td:first-child { text-align: left; }
                .fz-panneau small,
                .fz-note { color: var(--fz-texte-secondaire); }
                .fz-note { margin: 8px 0; }
                .fz-alerte { color: var(--fz-alerte); }
                .fz-interieur { padding: 10px; background: var(--fz-fond); overflow-x: auto; }
                .fz-table-scroll { overflow-x: auto; }
                @media (max-width: 650px) { .fz-panneau { top: 2vh; width: 96vw; max-height: 90vh; } .fz-entete { padding: 10px 42px; } .fz-titre { width: 100%; padding: 7px; font-size: var(--fz-taille-13); } .fz-carte { padding: 6px 3px; font-size: var(--fz-taille-12); } .fz-carte strong { font-size: var(--fz-taille-14); } }
            `;
            document.head.append(style);
        }
        static fenetres = new Map();
        static enregistrerFenetre(fenetre, fermer, declencheur = null) {
            this.fenetres.delete(fenetre);
            this.fenetres.set(fenetre, {fermer, declencheur});
            if (this.surveillanceFenetres) return;
            this.surveillanceFenetres = true;
            const dialogueActif = chemin => chemin.some(el => el.tagName === 'DIALOG' && el.open) || !!document.querySelector('dialog[open]');
            document.addEventListener('click', event => {
                const chemin = event.composedPath();
                if (dialogueActif(chemin)) return;
                const dernier = this.derniereFenetre();
                if (!dernier) return;
                const [fenetre, {fermer, declencheur}] = dernier;
                if (chemin.includes(fenetre)) return;
                fermer();
                if (declencheur && chemin.includes(declencheur)) {
                    event.preventDefault();
                    event.stopImmediatePropagation();
                }
            }, true);
            document.addEventListener('keydown', event => {
                if (event.key !== 'Escape' || dialogueActif(event.composedPath())) return;
                const dernier = this.derniereFenetre();
                if (!dernier) return;
                dernier[1].fermer('escape');
                event.preventDefault();
            }, true);
        }
        static oublierFenetre(fenetre) {
            this.fenetres.delete(fenetre);
        }
        static supprimerFenetre(id) {
            const fenetre = document.getElementById(id);
            if (!fenetre) return;
            this.oublierFenetre(fenetre);
            fenetre.remove();
        }
        static derniereFenetre() {
            for (const [fenetre] of this.fenetres) {
                if (!fenetre.isConnected || fenetre.hidden) this.fenetres.delete(fenetre);
            }
            return Array.from(this.fenetres.entries()).at(-1);
        }
        static fermetureDialogue(dialogue) {
            const dehors = event => {
                if (event.target !== dialogue) return false;
                const r = dialogue.getBoundingClientRect();
                return event.clientX < r.left || event.clientX > r.right || event.clientY < r.top || event.clientY > r.bottom;
            };
            let appuiDehors = false;
            dialogue.addEventListener('pointerdown', event => { appuiDehors = dehors(event); });
            dialogue.addEventListener('click', event => {
                if (appuiDehors && dehors(event)) dialogue.close();
                appuiDehors = false;
            });
            dialogue.querySelector('.fz-croix-fermeture').onclick = () => dialogue.close();
        }
        static details(titre, resume, contenu, id = '', classes = '') {
            return `<details${id ? ` id="${id}"` : ''} class="fz-detail${classes ? ` ${classes}` : ''}">
                <summary><strong>${titre}</strong>${resume ? ` — ${resume}` : ''}</summary>
                <div class="fz-interieur">${contenu}</div>
            </details>`;
        }
        static tableau(colonnes, lignes, id = '', classes = '') {
            return `<div class="fz-table-scroll">
                <table${id ? ` id="${id}"` : ''}${classes ? ` class="${classes}"` : ''}>
                    <thead><tr>${colonnes.map(c => `<th>${c}</th>`).join('')}</tr></thead>
                    <tbody>${lignes.join('')}</tbody>
                </table>
            </div>`;
        }
    }

    class Boutons {
        static ID_BOUTON = 'fz_boutonOutils';
        static ID_MENU = 'fz-menu-outils';
        static elements = new Map();
        static observateur = null;
        static icones = {
            fz_boutonAnalyses: ` <svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="lucide lucide-chart-no-axes-combined preview-icon"><path d="M12 16v5"/><path d="M16 14.639V21"/><path d="M20 10.656V21"/><path d="m22 3-8.646 8.646a.5.5 0 0 1-.708 0L9.354 8.354a.5.5 0 0 0-.707 0L2 15"/><path d="M4 18.463V21"/><path d="M8 14.656V21"/></svg> `,
            fz_boutonChasseurs: ` <svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="lucide lucide-target preview-icon"><circle cx="12" cy="12" r="10"/><circle cx="12" cy="12" r="6"/><circle cx="12" cy="12" r="2"/></svg> `,
            fz_boutonChaineTdc: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"/><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"/></svg>`,
            fz_boutonHorloge: ` <svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="lucide lucide-clock preview-icon"> <circle cx="12" cy="12" r="10"/> <path d="M12 6v6l4 2"/></svg> `,
            fz_boutonOutils: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16" fill="#434343" fill-rule="evenodd"><g transform="translate(0 1)"><path d="M14.217,14.949 C14.748,15.482 15.076,15.103 15.512,14.668 C15.948,14.233 16.326,13.904 15.795,13.372 C15.795,13.372 8.393,5.977 6.565,4.154 L4.987,5.731 L14.217,14.949 L14.217,14.949 Z"/><path d="M2.048,7.015 L2.662,6.411 C2.662,6.411 2.391,5.668 2.788,5.312 C3.185,4.956 3.855,5.176 3.855,5.176 L6.01,3.093 C6.01,3.093 5.859,2.01 6.059,1.81 C6.259,1.61 8.494,0.521 8.71,0.303 L8.251,-0.156 C8.251,-0.156 5.123,0.22 4.784,0.558 C4.585,0.758 3.096,2.262 2.034,3.324 C2.034,3.324 2.3,4.083 1.95,4.433 C1.599,4.784 0.809,4.533 0.809,4.533 C0.436,4.906 0.186,5.155 0.186,5.155 C-0.077,5.42 0.078,5.792 0.401,6.115 L1.087,6.801 C1.412,7.125 1.785,7.278 2.048,7.015 L2.048,7.015 Z"/><path d="M11.733,5.515 C12.81,6.026 14.161,5.869 15.055,4.975 C15.745,4.285 16.019,3.336 15.872,2.444 L14.351,3.963 L13.057,4.284 L11.595,2.842 L11.938,1.505 L13.445,0.017 C12.552,-0.129 11.543,0.082 10.853,0.773 C9.958,1.668 9.836,3.052 10.347,4.13 L9.353,5.123 C9.79,5.558 10.257,6.025 10.741,6.508 L11.733,5.515 L11.733,5.515 Z"/><path d="M7.432,10.119 L5.927,8.615 L4.619,9.924 C4.537,10.004 4.479,10.095 4.438,10.19 C4.361,10.16 4.318,10.159 4.291,10.17 C4.041,10.087 3.777,10.031 3.5,10.031 C2.119,10.031 1,11.136 1,12.5 C1,13.864 2.119,14.969 3.5,14.969 C4.881,14.969 6,13.864 6,12.5 C6,12.217 5.941,11.949 5.854,11.696 C5.849,11.672 5.848,11.65 5.834,11.615 C5.938,11.572 6.036,11.514 6.122,11.427 L7.432,10.119 L7.432,10.119 Z M3.5,13.938 C2.688,13.938 2.031,13.295 2.031,12.5 C2.031,11.705 2.687,11.062 3.5,11.062 C4.313,11.062 4.969,11.705 4.969,12.5 C4.969,13.295 4.312,13.938 3.5,13.938 L3.5,13.938 Z"/></g></svg>',
            fz_boutonConfiguration: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 2h2l.6 3a8 8 0 0 1 2 .9l2.7-1.6 1.4 1.4-1.6 2.7a8 8 0 0 1 .9 2l3 .6v2l-3 .6a8 8 0 0 1-.9 2l1.6 2.7-1.4 1.4-2.7-1.6a8 8 0 0 1-2 .9l-.6 3h-2l-.6-3a8 8 0 0 1-2-.9l-2.7 1.6-1.4-1.4 1.6-2.7a8 8 0 0 1-.9-2L2 13v-2l3-.6a8 8 0 0 1 .9-2L4.3 5.7l1.4-1.4 2.7 1.6a8 8 0 0 1 2-.9L11 2Z"/><circle cx="12" cy="12" r="3"/></svg>',
        };
        static icone(id) {
            const span = document.createElement('span');
            span.className = 'fz-icone-outil';
            span.setAttribute('aria-hidden', 'true');
            const dessin = this.icones[id];
            if (dessin) {
                const url = 'data:image/svg+xml;utf8,' + encodeURIComponent(dessin.trim());
                span.style.setProperty('-webkit-mask', 'url("' + url + '") center/contain no-repeat');
                span.style.setProperty('mask', 'url("' + url + '") center/contain no-repeat');
                span.style.setProperty('background', 'currentColor', 'important');
            }
            return span;
        }
        static actif(definition) {
            return (!definition.groupe || typeof Configuration === 'undefined' || Configuration.estActif(definition.groupe)) && (!definition.condition || definition.condition());
        }
        static visibles() {
            return [...this.elements.entries()].filter(([, d]) => this.actif(d)).sort((a, b) => a[1].libelle.localeCompare(b[1].libelle, 'fr'));
        }
        static ajouter(id, libelle, action = null, href = '#', groupe = null, titre = '') {
            this.elements.set(id, {libelle, action, href, groupe, titre});
            this.initialiser();
            this.rendre();
        }
        static installerAcces() {
            const s1 = location.hostname === 's1.fourmizzz.fr' && !!Commun.pseudo;
            const ajouter = (id, libelle, groupe, href, action = null, condition = null) => this.elements.set(id, {libelle, action, href, groupe, condition, titre: ''});
            ajouter('fz_boutonAnalyses', 'Analyses', 'analyse-rc-tdc', '#', () => {
                if (!MenuAnalyses.panneau) {
                    for (const module of [MenuAnalyses, AnalyseRC, BilanTdC]) Routeur.initialiser(module);
                }
                if (MenuAnalyses.panneau) MenuAnalyses.ouvrir();
            });
            ajouter('fz_boutonHorloge', 'Horloge', 'horloge', '#', () => {
                if (!Horloge.clock) {
                    Horloge.init();
                    if (Horloge.clock && !Horloge.active) Horloge.basculer();
                } else Horloge.basculer();
            });
            if (s1) {
                ajouter(ChaineTdcForum.ID_BOUTON, 'Chaîne TdC', 'chaine-tdc', '#', () => ChaineTdcForum.demarrer(), () => ChaineTdcForum.disponible);
                ajouter('fz_boutonChasseurs', 'Chasseurs', 'chasseurs', '/alliance.php?Membres#chasseurs');
            }
            this.initialiser();
            this.rendre();
        }
        static initialiser() {
            if (this.observateur) return;
            this.styliser();
            this.observateur = new MutationObserver(mutations => {
                if (Commun.mutationConcerne(mutations, '#menu_horizontal, #' + this.ID_BOUTON + ', #' + this.ID_MENU)) this.rendre();
            });
            this.observateur.observe(document.body, {childList: true, subtree: true});
            document.addEventListener('pointerdown', e => {
                const lien = document.getElementById(this.ID_BOUTON);
                if (lien && !lien.parentElement.contains(e.target)) this.fermer();
            });
        }
        static styliser() {
            if (document.getElementById('fz-style-bandeau-outils')) return;
            const style = document.createElement('style');
            style.id = 'fz-style-bandeau-outils';
            const menu = '#menu_horizontal:has(> li > #' + this.ID_BOUTON + ')';
            style.textContent = `
                ${menu} { display:flex!important; flex-direction:row!important; flex-wrap:nowrap!important; align-items:stretch!important; overflow:visible!important; }
                ${menu} > li { flex:1 1 0px!important; min-width:0!important; max-width:none!important; box-sizing:border-box!important; }
                ${menu} > li > a { box-sizing:border-box; min-width:0; max-width:100%; }
                ${menu} > li.fz-menu-outils-parent { position:relative!important; display:flex!important; flex-direction:column!important; align-items:stretch!important; justify-content:center!important; align-self:stretch!important; height:auto!important; overflow:visible!important; opacity:1!important; filter:none!important; }
                ${menu} #${this.ID_BOUTON}, ${menu} #${this.ID_BOUTON} > span { color:#fff!important; opacity:1!important; filter:none!important; }
                ${menu} #${this.ID_BOUTON} { position:static!important; display:flex!important; flex:1 1 auto!important; flex-wrap:wrap!important; align-items:center!important; align-content:center!important; justify-content:center!important; gap:1px 4px; white-space:nowrap; padding:0!important; margin:0!important; height:auto!important; min-height:0!important; overflow:visible!important; line-height:1.15; -webkit-text-fill-color:#fff!important; }
                ${menu} #${this.ID_BOUTON} > .fz-icone-outil { display:block!important; position:static!important; float:none!important; flex:0 0 24px!important; width:24px!important; height:24px!important; min-width:18px; min-height:18px; margin:0!important; }
                @media (max-width: 800px) {
                    ${menu} #${this.ID_BOUTON} { flex-direction:column!important; flex-wrap:nowrap!important; gap:1px; min-height:38px!important; }
                }
                #${this.ID_MENU} { display:none!important; position:absolute!important; top:100%!important; right:0!important; left:auto!important; margin:0!important; padding:3px!important; list-style:none!important; width:max-content!important; min-width:100%; max-width:min(310px,calc(100vw - 12px))!important; background:var(--fz-menu-fond,#454737)!important; border:1px solid var(--fz-menu-bordure,#77795f)!important; box-shadow:0 3px 8px #0005; z-index:1000001; box-sizing:border-box; direction:ltr!important; text-align:left!important; height:auto!important; max-height:min(65vh,480px)!important; overflow-y:auto!important; }
                .fz-menu-outils-parent[data-fz-ouvert="1"] > #${this.ID_MENU} { display:flex!important; flex-direction:column!important; align-items:stretch!important; justify-content:flex-start!important; visibility:visible!important; opacity:1!important; }
                #${this.ID_MENU} > li { display:block!important; position:static!important; width:100%!important; height:auto!important; float:none!important; text-align:left!important; margin:0!important; padding:0!important; }
                #${this.ID_MENU} > li > a { display:flex!important; position:static!important; float:none!important; flex-direction:row!important; direction:ltr!important; align-items:center!important; justify-content:flex-start!important; gap:7px; margin:0!important; color:var(--fz-menu-texte,#D3D9B8)!important; text-decoration:none; text-align:left!important; background:transparent!important; padding:6px 9px!important; width:100%!important; height:auto!important; min-height:30px; box-sizing:border-box; white-space:normal!important; line-height:1.25!important; cursor:pointer; }
                #${this.ID_MENU} > li > a:hover, #${this.ID_MENU} > li > a:focus-visible { background:var(--fz-menu-survol,#60634b)!important; outline:none; }
                #${this.ID_MENU} .fz-icone-outil { display:inline-block!important; position:static!important; float:none!important; order:0!important; flex:0 0 18px!important; width:18px!important; height:18px!important; min-width:18px!important; min-height:18px!important; margin:0!important; padding:0!important; }
            `;
            document.head.append(style);
        }
        static couleur(style, propriete, defaut) {
            const valeur = style?.[propriete];
            return valeur && valeur !== 'transparent' && valeur !== 'rgba(0, 0, 0, 0)' ? valeur : defaut;
        }
        static theme(li, modele, menu) {
            const sousMenu = menu.querySelector('#menuAlliance, #menuFourmiliere') || [...menu.querySelectorAll('li > ul')].find(el => el.id !== this.ID_MENU);
            const lien = sousMenu?.querySelector('li > a');
            const haut = getComputedStyle(modele);
            const liste = sousMenu ? getComputedStyle(sousMenu) : null;
            const item = lien ? getComputedStyle(lien) : null;
            const texte = this.couleur(item, 'color', this.couleur(haut, 'color', '#D3D9B8'));
            const fond = this.couleur(liste, 'backgroundColor', this.couleur(item, 'backgroundColor', '#454737'));
            const bordure = this.couleur(liste, 'borderColor', '#77795f');
            if (li.style.getPropertyValue('--fz-menu-fond') !== fond) li.style.setProperty('--fz-menu-fond', fond);
            if (li.style.getPropertyValue('--fz-menu-texte') !== texte) li.style.setProperty('--fz-menu-texte', texte);
            if (li.style.getPropertyValue('--fz-menu-bordure') !== bordure) li.style.setProperty('--fz-menu-bordure', bordure);
        }
        static creer() {
            const li = document.createElement('li');
            li.className = 'fz-menu-outils-parent';
            const lien = document.createElement('a');
            lien.id = this.ID_BOUTON;
            lien.href = '#';
            lien.title = 'Outils';
            lien.setAttribute('aria-controls', this.ID_MENU);
            lien.setAttribute('aria-expanded', 'false');
            lien.append(this.icone(this.ID_BOUTON), document.createTextNode('Outils'));
            const sousMenu = document.createElement('ul');
            sousMenu.id = this.ID_MENU;
            sousMenu.setAttribute('aria-label', 'Outils');
            li.append(lien, sousMenu);
            li.addEventListener('pointerenter', e => { if (e.pointerType === 'mouse') this.ouvrir(); });
            li.addEventListener('pointerleave', e => { if (e.pointerType === 'mouse') this.fermer(); });
            li.addEventListener('focusout', e => { if (!li.contains(e.relatedTarget) && !li.matches(':hover')) this.fermer(); });
            lien.addEventListener('click', e => {
                e.preventDefault();
                e.stopPropagation();
                if (li.dataset.fzOuvert === '1' && e.pointerType !== 'mouse') this.fermer();
                else this.ouvrir();
            });
            li.addEventListener('keydown', e => {
                if (e.key === 'Escape') {
                    e.preventDefault();
                    this.fermer();
                    lien.focus();
                } else if (e.target === lien && (e.key === 'ArrowDown' || e.key === ' ')) {
                    e.preventDefault();
                    this.ouvrir();
                    sousMenu.querySelector('a')?.focus();
                }
            });
            return li;
        }
        static ouvrir() {
            this.rendre();
            const lien = document.getElementById(this.ID_BOUTON);
            if (!lien) return;
            lien.parentElement.dataset.fzOuvert = '1';
            lien.setAttribute('aria-expanded', 'true');
        }
        static fermer() {
            const lien = document.getElementById(this.ID_BOUTON);
            if (!lien) return;
            delete lien.parentElement.dataset.fzOuvert;
            lien.setAttribute('aria-expanded', 'false');
        }
        static rendre() {
            const menu = document.getElementById('menu_horizontal');
            if (!menu) return;
            const modele = menu.querySelector('#boutonAide') || [...menu.children].map(li => li.querySelector(':scope > a')).find(a => a && a.id !== this.ID_BOUTON);
            if (!modele) return;
            const visibles = this.visibles();
            let li = [...menu.children].find(el => el.classList.contains('fz-menu-outils-parent'));
            for (const lien of document.querySelectorAll('#' + this.ID_BOUTON)) {
                if (li && lien.parentElement === li) continue;
                if (lien.parentElement?.tagName === 'LI' && lien.parentElement.children.length === 1) lien.parentElement.remove();
                else lien.remove();
            }
            if (!visibles.length) {
                li?.remove();
                return;
            }
            if (!li || !li.querySelector('#' + this.ID_BOUTON) || !li.querySelector('#' + this.ID_MENU)) {
                li?.remove();
                li = this.creer();
            }
            const aide = modele.closest('li');
            if (aide?.parentElement === menu && modele.id === 'boutonAide') {
                if (aide.nextElementSibling !== li) menu.insertBefore(li, aide.nextElementSibling);
            } else if (li.parentElement !== menu) menu.append(li);
            this.theme(li, modele, menu);
            const liste = li.querySelector('#' + this.ID_MENU);
            const signature = JSON.stringify(visibles.map(([id, d]) => [id, d.libelle, d.href, d.titre]));
            if (liste.dataset.fzSignature === signature && liste.children.length === visibles.length && visibles.every(([id], i) => liste.children[i]?.querySelector('a')?.id === id)) return;
            const lignes = visibles.map(([id, d]) => {
                const ligne = document.createElement('li');
                const lien = document.createElement('a');
                lien.id = id;
                lien.href = d.href;
                if (d.titre) lien.title = d.titre;
                lien.append(this.icone(id), document.createTextNode(d.libelle));
                lien.addEventListener('click', event => {
                    const def = this.elements.get(id);
                    if (!def || !this.actif(def)) {
                        event.preventDefault();
                        return;
                    }
                    this.fermer();
                    if (def.action) {
                        event.preventDefault();
                        event.stopPropagation();
                        def.action(event);
                    }
                });
                ligne.append(lien);
                return ligne;
            });
            for (const [id] of visibles) {
                for (const ancien of document.querySelectorAll('#' + id)) {
                    if (liste.contains(ancien)) continue;
                    if (ancien.parentElement?.tagName === 'LI' && ancien.parentElement.children.length === 1) ancien.parentElement.remove();
                    else ancien.remove();
                }
            }
            liste.replaceChildren(...lignes);
            liste.dataset.fzSignature = signature;
        }
    }

    class Horloge {
        static ID = 'fz-clock';
        static ID_PARAMETRES = 'fz-horloge-params';
        static CLE_TAILLE = 'fz_horloge_taille';
        static CLE_DECALAGE = 'fz_horloge_offset_ms';
        static CLE_MASQUEE = 'fz_horloge_masquee';
        static CLE_ANCIENNE = 'fz-horloge-active';
        static TAILLE_DEFAUT = 11;
        static TAILLE_MIN = 10;
        static TAILLE_MAX = 60;
        static PAS_MS = 100;
        static Z_HORLOGE = 999999;
        static clock = null;
        static intervalle = null;
        static active = true;
        static taille = this.TAILLE_DEFAUT;
        static decalage = 0;
        static lire(cle) {
            try { return localStorage.getItem(cle); } catch (e) { return null; }
        }
        static enregistrer(cle, valeur) {
            try { localStorage.setItem(cle, String(valeur)); } catch (e) {}
        }
        static normaliserTaille(valeur) {
            const n = parseInt(valeur, 10);
            return Number.isFinite(n) ? Math.min(this.TAILLE_MAX, Math.max(this.TAILLE_MIN, n)) : this.TAILLE_DEFAUT;
        }
        static normaliserDecalage(valeur) {
            const n = parseInt(valeur, 10);
            return Number.isSafeInteger(n) && Number.isFinite(new Date(Date.now() + n).getTime()) ? n : 0;
        }
        static init() {
            if (window.top !== window.self || this.clock) return;
            InterfaceGraphique.init();
            this.taille = this.normaliserTaille(this.lire(this.CLE_TAILLE));
            this.decalage = this.normaliserDecalage(this.lire(this.CLE_DECALAGE));
            const masquee = this.lire(this.CLE_MASQUEE);
            this.active = masquee === null ? this.lire(this.CLE_ANCIENNE) !== '0' : masquee !== '1';
            this.creerHorloge();
            this.creerParametres();
            this.appliquerEtat();
            window.addEventListener('resize', () => this.place());
            window.addEventListener('scroll', () => this.place(), {passive: true});
            window.addEventListener('load', () => this.place());
            if (typeof ResizeObserver !== 'undefined') {
                this.observateur = new ResizeObserver(() => this.place());
                for (const id of ['menu', 'centre']) {
                    const el = document.getElementById(id);
                    if (el) this.observateur.observe(el);
                }
            }
        }
        static creerHorloge() {
            this.clock = document.createElement('div');
            this.clock.id = this.ID;
            this.clock.style.cssText = 'display:inline-flex;align-items:center;position:fixed;box-sizing:border-box;border:1px solid #8C7737;border-radius:8px;background:#E2D19A;color:#000;box-shadow:none;user-select:none;white-space:nowrap;z-index:' + this.Z_HORLOGE;
            this.clock.innerHTML = `<span id="fz-horloge-heure" style="font-variant-numeric:tabular-nums"></span><button type="button" aria-label="Paramètres de l’horloge" title="Paramètres de l’horloge" aria-expanded="false" aria-controls="${this.ID_PARAMETRES}" style="display:inline-flex;align-items:center;justify-content:center;padding:0;border:1px solid #A8945A;border-radius:8px;background:rgba(255,255,255,.55);color:#000;cursor:pointer;flex:none"><svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="currentColor" style="display:block;pointer-events:none"><path d="M10 2h4v2.35c.78.18 1.51.49 2.16.9l1.66-1.66 2.83 2.83-1.66 1.66c.41.65.72 1.38.9 2.16H22v4h-2.35c-.18.78-.49 1.51-.9 2.16l1.66 1.66-2.83 2.83-1.66-1.66c-.65.41-1.38.72-2.16.9V22h-4v-2.35c-.78-.18-1.51-.49-2.16-.9l-1.66 1.66-2.83-2.83 1.66-1.66a7.96 7.96 0 0 1-.9-2.16H2v-4h2.35c.18-.78.49-1.51.9-2.16L3.69 5.68l2.83-2.83 1.66 1.66c.65-.41 1.38-.72 2.16-.9V2z"/><circle cx="12" cy="12" r="3.3" fill="#dfc28a"/></svg></button>`;
            this.heure = this.clock.querySelector('span');
            this.heure.style.cssText = 'display:block;font:inherit;color:#000;font-variant-numeric:tabular-nums;letter-spacing:0.4px;margin:0;padding:0;position:static';
            this.engrenage = this.clock.querySelector('button');
            this.engrenage.addEventListener('click', event => {
                event.preventDefault();
                event.stopPropagation();
                this.basculerParametres();
            });
            document.body.append(this.clock);
        }
        static creerParametres() {
            const pop = document.createElement('section');
            pop.id = this.ID_PARAMETRES;
            pop.className = 'fz-panneau';
            pop.hidden = true;
            pop.setAttribute('role', 'dialog');
            pop.setAttribute('aria-label', 'Paramètres de l’horloge');
            pop.style.cssText = 'position:fixed;left:auto;right:0;margin:0;width:230px;max-width:calc(100vw - 16px);min-width:0;max-height:calc(100vh - 16px);overflow:auto;padding:8px 10px;border-radius:8px;font:12px Arial,sans-serif;z-index:1000000;gap:6px;user-select:none;box-shadow:0 3px 8px #0005';
            const ligne = 'display:flex;align-items:center;justify-content:space-between;gap:4px';
            const bouton = 'padding:3px 7px;min-height:26px;font-size:11px';
            const champ = 'box-sizing:border-box;padding:3px 5px;background:var(--fz-saisie);color:var(--fz-texte);border:1px solid var(--fz-bordure);border-radius:5px;font:12px Arial,sans-serif;text-align:right';
            pop.innerHTML = `
                <strong style="text-align:center">Horloge</strong>
                <label style="${ligne}"><b>Décalage (ms) :</b><input type="number" step="50" data-horloge="decalage" style="${champ};width:74px"></label>
                <div style="${ligne}"><button type="button" class="fz-bouton" data-horloge="moins" style="${bouton}">-${this.PAS_MS}</button><button type="button" class="fz-bouton" data-horloge="plus" style="${bouton}">+${this.PAS_MS}</button><button type="button" class="fz-bouton" data-horloge="zero" style="${bouton}">0 ms</button></div>
                <div style="${ligne}"><label for="fz-horloge-taille"><b>Taille (px) :</b></label><div style="display:flex;align-items:center;gap:3px"><button type="button" class="fz-bouton" data-horloge="taille-moins" aria-label="Diminuer la taille" style="${bouton}">−</button><input id="fz-horloge-taille" data-horloge="taille" type="number" min="${this.TAILLE_MIN}" max="${this.TAILLE_MAX}" step="1" style="${champ};width:49px"><button type="button" class="fz-bouton" data-horloge="taille-plus" aria-label="Augmenter la taille" style="${bouton}">+</button></div></div>
                <label style="display:flex;align-items:center;gap:6px;cursor:pointer"><input type="checkbox" data-horloge="masquee" style="margin:0">Masquer l’horloge</label>
                <small>Pour la réafficher : Outils → Horloge.</small>
            `;
            this.pop = pop;
            const obtenir = id => pop.querySelector('[data-horloge="' + id + '"]');
            this.champDecalage = obtenir('decalage');
            this.champTaille = obtenir('taille');
            this.champMasquee = obtenir('masquee');
            this.champDecalage.addEventListener('change', () => this.reglerDecalage(this.champDecalage.value));
            this.champTaille.addEventListener('change', () => this.reglerTaille(this.champTaille.value));
            obtenir('moins').onclick = () => this.reglerDecalage(this.decalage - this.PAS_MS);
            obtenir('plus').onclick = () => this.reglerDecalage(this.decalage + this.PAS_MS);
            obtenir('zero').onclick = () => this.reglerDecalage(0);
            obtenir('taille-moins').onclick = () => this.reglerTaille(this.taille - 1);
            obtenir('taille-plus').onclick = () => this.reglerTaille(this.taille + 1);
            this.champMasquee.addEventListener('change', () => {
                if (this.champMasquee.checked && this.active) this.basculer();
            });
            document.body.append(pop);
        }
        static basculerParametres() {
            if (!this.active) return;
            if (!this.pop.hidden) {
                this.fermerParametres();
                return;
            }
            this.champDecalage.value = String(this.decalage);
            this.champTaille.value = String(this.taille);
            this.champMasquee.checked = !this.active;
            this.pop.hidden = false;
            this.engrenage.setAttribute('aria-expanded', 'true');
            this.place();
            InterfaceGraphique.enregistrerFenetre(this.pop, () => this.fermerParametres(), this.engrenage);
        }
        static fermerParametres() {
            if (!this.pop || this.pop.hidden) return;
            this.pop.hidden = true;
            this.engrenage.setAttribute('aria-expanded', 'false');
            InterfaceGraphique.oublierFenetre(this.pop);
        }
        static reglerDecalage(valeur) {
            this.decalage = this.normaliserDecalage(valeur);
            this.enregistrer(this.CLE_DECALAGE, this.decalage);
            if (this.champDecalage) this.champDecalage.value = String(this.decalage);
            this.update();
        }
        static reglerTaille(valeur) {
            this.taille = this.normaliserTaille(valeur);
            this.enregistrer(this.CLE_TAILLE, this.taille);
            if (this.champTaille) this.champTaille.value = String(this.taille);
            this.appliquerTaille();
            this.place();
        }
        static appliquerTaille() {
            if (!this.clock) return;
            const t = this.taille;
            const haut = Math.round(t * 32 / 18);
            const gear = Math.max(16, Math.round(t * 22 / 18));
            this.clock.style.height = haut + 'px';
            this.clock.style.padding = '0 ' + Math.round(t * 10 / 18) + 'px';
            this.clock.style.gap = Math.max(4, Math.round(t * 8 / 18)) + 'px';
            this.clock.style.font = '700 ' + t + 'px/normal Consolas,Menlo,monospace';
            this.engrenage.style.boxSizing = 'border-box';
            this.engrenage.style.margin = '0';
            this.engrenage.style.padding = '0';
            this.engrenage.style.minWidth = '0';
            this.engrenage.style.minHeight = '0';
            this.engrenage.style.width = this.engrenage.style.height = gear + 'px';
            const svg = this.engrenage.querySelector('svg');
            const d = String(Math.max(12, Math.round(gear * 16 / 22)));
            svg.setAttribute('width', d);
            svg.setAttribute('height', d);
        }
        static basculer() {
            if (!this.clock) return;
            this.active = !this.active;
            this.enregistrer(this.CLE_MASQUEE, this.active ? 0 : 1);
            this.appliquerEtat();
        }
        static appliquerEtat() {
            this.clock.style.display = this.active ? 'inline-flex' : 'none';
            this.clock.style.visibility = '';
            if (this.active) {
                this.appliquerTaille();
                this.update();
                this.place();
                if (this.intervalle === null) this.intervalle = setInterval(() => {
                    this.update();
                    this.ajusterProfondeur();
                }, 250);
            } else {
                this.fermerParametres();
                if (this.intervalle !== null) clearInterval(this.intervalle);
                this.intervalle = null;
            }
        }
        static calculerAncrage() {
            const menu = document.getElementById('menu') || document.querySelector('nav, header');
            const centre = document.getElementById('centre');
            const largeur = document.documentElement.clientWidth;
            let top = 44, right = 10;
            const rect = menu?.getBoundingClientRect();
            if (rect?.width > 0 && rect.height > 0 && rect.bottom > 0) {
                top = Math.round(rect.bottom + 2);
                right = Math.max(8, Math.round(largeur - rect.right));
            }
            const rc = centre?.getBoundingClientRect();
            if (rc?.width > 0 && rc.right > 0) right = Math.max(0, Math.round(largeur - rc.right));
            right = Math.min(right, Math.max(0, largeur - this.clock.offsetWidth - 8));
            top = Math.max(0, Math.min(top, window.innerHeight - this.clock.offsetHeight));
            return {top, right};
        }
        static place() {
            if (!this.clock || !this.active) return;
            const {top, right} = this.calculerAncrage();
            this.clock.style.top = top + 'px';
            this.clock.style.right = right + 'px';
            if (!this.pop.hidden) {
                this.pop.style.right = Math.min(right, Math.max(8, document.documentElement.clientWidth - this.pop.offsetWidth - 8)) + 'px';
                const dessous = top + this.clock.offsetHeight + 3;
                this.pop.style.top = Math.max(8, dessous + this.pop.offsetHeight <= window.innerHeight - 8 ? dessous : Math.min(top - this.pop.offsetHeight - 3, window.innerHeight - this.pop.offsetHeight - 8)) + 'px';
            }
            this.ajusterProfondeur();
        }
        static ajusterProfondeur() {
            if (!this.active || !this.clock) return;
            const r = this.clock.getBoundingClientRect();
            const chevauche = Array.from(document.querySelectorAll('ul[id^="menu"], div[id^="menu"], #fz-menu-outils')).some(menu => {
                if (menu.id !== 'fz-menu-outils' && !/^menu[A-Z]/.test(menu.id)) return false;
                const css = getComputedStyle(menu);
                if (css.display === 'none' || css.visibility === 'hidden' || Number(css.opacity) === 0) return false;
                const m = menu.getBoundingClientRect();
                return m.width > 0 && m.height > 0 && m.left < r.right && m.right > r.left && m.top < r.bottom && m.bottom > r.top;
            });
            const visibilite = chevauche ? 'hidden' : '';
            if (this.clock.style.visibility !== visibilite) this.clock.style.visibility = visibilite;
            if (chevauche) this.fermerParametres();
        }
        static update() {
            if (!this.heure) return;
            const d = new Date(Date.now() + this.decalage);
            const heure = [d.getHours(), d.getMinutes(), d.getSeconds()].map(n => String(n).padStart(2, '0')).join(':');
            if (this.heure.textContent !== heure) this.heure.textContent = heure;
        }
    }

    class MenuAnalyses {
        static panneau = null; static onglets = null; static contenu = null; static modules = new Map(); static actif = null; static dernierContexte = null;
        static init() {
            InterfaceGraphique.init();
            const style = document.createElement('style');
            style.textContent = `
                #fz-analyses-onglets { display: flex; justify-content: center; gap: var(--fz-espacement); padding: 0 var(--fz-padding) var(--fz-padding); flex-shrink: 0; }
                #fz-analyses-onglets button { flex: 1; }
                #fz-analyses-onglets button.actif { background: var(--fz-gradient-titre); box-shadow: var(--fz-ombre-creuse); }
                #fz-analyses { max-height: 85vh; max-height: 85dvh; }
                #fz-analyses-contenu { display: flex; flex-direction: column; min-height: 0; overflow: hidden; }
                #fz-analyses[data-fz-module="rc"] { height: 85vh; height: 85dvh; overflow: clip; }
                #fz-analyses[data-fz-module="rc"] #fz-analyses-contenu { flex: 1 1 0; overflow: clip; }
                #fz-analyses[data-fz-module="rc"] #rc-panneau { flex: 1 1 0; overflow: clip; }
                @media (max-width: 650px) { #fz-analyses { max-height: 90vh; max-height: 90dvh; } #fz-analyses[data-fz-module="rc"] { height: 90vh; height: 90dvh; } }
                #fz-analyses-contenu > section, #fz-analyses-contenu > div { display: flex; flex-direction: column; min-height: 0; overflow: hidden; }
                #fz-analyses-version { display: block; flex-shrink: 0; width: 100%; text-align: center; font-size: 10px; line-height: 10px; margin: -8px 0 0; padding: 0; }
                `;
            document.head.append(style);
            this.panneau = document.createElement('section');
            this.panneau.id = 'fz-analyses';
            this.panneau.className = 'fz-panneau';
            this.panneau.hidden = true;
            this.panneau.innerHTML = `
                <div class="fz-entete">
                    <strong class="fz-titre">Analyses</strong>
                    <button type="button" id="fz-analyses-fermer" class="fz-croix-fermeture fz-fermer" aria-label="Fermer" title="Fermer">×</button>
                </div>
                <div id="fz-analyses-onglets"></div>
                <div id="fz-analyses-contenu"></div>
                <span id="fz-analyses-version">v${typeof GM_info !== 'undefined' ? GM_info.script?.version ?? '?' : '?'}</span>
            `;
            document.body.append(this.panneau);
            this.onglets = this.panneau.querySelector( '#fz-analyses-onglets' );
            this.contenu = this.panneau.querySelector( '#fz-analyses-contenu' );
            this.panneau.querySelector( '#fz-analyses-fermer' ).onclick = () => this.fermer();
        }
        static enregistrer(id, libelle, ouvrir, reinitialiser = null) { this.modules.set(id, {libelle, ouvrir, reinitialiser}); const bouton = document.createElement('button'); bouton.type = 'button'; bouton.className = 'fz-bouton'; bouton.dataset.module = id; bouton.textContent = libelle; bouton.onclick = () => this.selectionner(id); this.onglets.append(bouton); }
        static ouvrir() { const contexte = SourceDonnees.contexte(); if (this.dernierContexte !== contexte) { for (const module of this.modules.values()) module.reinitialiser?.(); this.dernierContexte = contexte; } this.panneau.hidden = false; InterfaceGraphique.enregistrerFenetre(this.panneau, () => this.fermer(), document.getElementById(Boutons.ID_BOUTON)); const id = this.actif || (SourceDonnees.estForum && this.modules.has('tdc') ? 'tdc' : 'rc'); this.selectionner(id); }
        static fermer() { this.panneau.hidden = true; InterfaceGraphique.oublierFenetre(this.panneau); }
        static selectionner(id) { const module = this.modules.get(id); if (!module) return; this.actif = id; this.panneau.dataset.fzModule = id; for (const element of this.contenu.children) { element.hidden = true; } for (const bouton of this.onglets.children) { const actif = bouton.dataset.module === id; bouton.classList.toggle('actif', actif); bouton.setAttribute('aria-pressed', actif); } module.ouvrir(); }
    }
    class SourceDonnees {
        static get estForum() {
            if (location.pathname.toLowerCase() !== '/alliance.php') return false;
            const parametres = new URLSearchParams(location.search);
            return [...parametres.keys()].some(cle => cle.toLowerCase() === 'forum_menu') ||
                !!document.getElementById('forum')?.textContent.trim();
        }
        static get estMessagerie() { return location.pathname.toLowerCase() === '/messagerie.php'; }
        static get pageDisponible() { return this.estForum || this.estMessagerie; }
        static page() { if (this.estForum) return this.texteForum(); if (this.estMessagerie) return this.texteMessages(); return ''; }
        static texteMessages() { const rapports = [...document.querySelectorAll('#table_liste_conversations tr[id^="message_"] .contenuJoueur')] .filter((element) => { const ligne = element.closest('tr[id^="message_"]'); return ligne && element.getClientRects().length > 0 && getComputedStyle(element).visibility !== 'hidden'; }) .map((element) => { const copie = element.cloneNode(true); copie.querySelectorAll('br').forEach((br) => br.replaceWith('\n')); let ligne = element.closest('tr[id^="message_"]'); let date = null; for (let i = 0; ligne && i < 3 && !date; i++, ligne = ligne.previousElementSibling) { const meta = ligne.cloneNode(true); meta.querySelectorAll('.contenuJoueur').forEach((n) => n.remove()); date = Commun.lireDate(meta.textContent); } return (date ? date.texte + '\n' : '') + (copie.textContent || ''); }) .filter((texte) => /Troupes en attaque\s*:/i.test(texte) && /Troupes en d[eé]fense\s*:/i.test(texte)); return rapports.join('\n\n'); }
        static texteForum() { const root = document.getElementById('forum'); if (!root) return ''; const out = []; var BLOCK = /^(DIV|P|LI|UL|OL|TR|TABLE|TBODY|H[1-6]|SECTION|ARTICLE|BLOCKQUOTE|FORM|TD|TH)$/; (function walk(n) { if (n.nodeType === 3) { out.push(n.nodeValue); return; } if (n.nodeType !== 1) return; if (n.id === 'tdc-panel' || n.id === 'fz_boutonBilanTdC' || n.id === 'fz-premier-post') return; var tag = n.tagName; if (tag === 'SCRIPT' || tag === 'STYLE' || tag === 'NOSCRIPT' || tag === 'TEXTAREA' || tag === 'SELECT') return; if (tag === 'BR') { out.push('\n'); return; } if (tag === 'A' && /Membre\.php\?Pseudo=/i.test(n.getAttribute('href') || '')) { out.push('\n[' + n.textContent.trim() + '](x)'); return; } var block = BLOCK.test(tag); if (block) out.push('\n'); for (var c = n.firstChild; c; c = c.nextSibling) walk(c); if (block) out.push('\n'); })(root); return out.join(''); }
        static moisIndex(texte) { const mois = Commun.norm(texte).replace(/\./g, ''); if (mois.startsWith('juin')) return 5; if (mois.startsWith('juil')) return 6; return ['jan', 'fev', 'mar', 'avr', 'mai', 'juin', 'juil', 'aou', 'sep', 'oct', 'nov', 'dec'].indexOf(mois.slice(0, 3)); }
        static dateForum(texte, now = new Date()) { const s = Commun.norm(texte); const relatif = s.match(/^(hier|aujourd'hui)\s+a\s+(\d{1,2})h(\d{2})$/); if (relatif) { const date = new Date(now); if (relatif[1] === 'hier') date.setDate(date.getDate() - 1); date.setHours(+relatif[2], +relatif[3], 0, 0); return date; } const m = s.match(/^(\d{1,2})\s+([a-z.]+)(?:\s+(\d{4}))?\s+a\s+(\d{1,2})h(\d{2})$/); if (!m) return null; const mois = this.moisIndex(m[2]); if (mois < 0 || +m[4] > 23 || +m[5] > 59) return null; let annee = m[3] ? +m[3] : now.getFullYear(); let date = new Date(annee, mois, +m[1], +m[4], +m[5]); if (!m[3] && date.getTime() > now.getTime() + 86400000) date = new Date(--annee, mois, +m[1], +m[4], +m[5]); if (date.getMonth() !== mois || date.getDate() !== +m[1]) return null; return date; }
        static blocsAuteur(lignes, auteur, date) { const blocs = []; let bloc = {auteurPost: auteur, auteur, datePost: date, date, lignes: []}; for (let i = 0; i < lignes.length; i++) { const ligne = lignes[i].trim().replace(/^Modifier\s*/, '').trim(); if (!ligne) continue; const pseudo = ligne.replace(/^\[([^\]]+)\]\([^)]*\)$/, '$1').replace(/\s+\([^()]+\)$/, '').trim(); const dateSuivante = this.dateForum(lignes[i + 1] || '', date || new Date()); if (/^[\p{L}\p{N}_.-]+$/u.test(pseudo) && dateSuivante) { if (bloc.lignes.length) blocs.push(bloc); bloc = {auteurPost: auteur, auteur: pseudo, datePost: date, date: dateSuivante, lignes: []}; i++; } else { bloc.lignes.push(ligne); } } if (bloc.lignes.length) blocs.push(bloc); return blocs; }
        static contexte() { return JSON.stringify([location.href, this.page()]); }
        static postsForum(texte, now = new Date()) { const lignes = texte.replace(/\r/g, '').split('\n').map(l => l.replace(/[\u00a0\u202f]/g, ' ').trim()).filter(Boolean); const posts = []; let post = null; for (let i = 0; i < lignes.length; i++) { const m = lignes[i].match(/^\[([^\]]+)\]\([^)]*\)(.*)$/); if (m) { let reste = m[2].trim(), tag = ''; const tm = reste.match(/^\(([^)]+)\)/); if (tm) { tag = tm[1].trim(); reste = reste.slice(tm[0].length).trim(); } let j = i + 1; if (!tag && !reste && /^\([^)]+\)$/.test(lignes[j] || '')) { tag = lignes[j].slice(1, -1).trim(); j++; } const date = this.dateForum(reste || lignes[j] || '', now); if (date) { post = {author: m[1], tag, date, lines: []}; posts.push(post); i = reste ? i : j; continue; } if (post) { const texte = (m[1] + m[2]).trim(); if (post.lines.length) post.lines[post.lines.length - 1] += ' ' + texte; else post.lines.push(texte); } } else if (post && lignes[i] !== 'Corbeille') { post.lines.push(lignes[i]); } } return posts; }
        static contenusForum(texte, now = new Date()) { const posts = this.postsForum(texte, now); return posts.flatMap(p => this.blocsAuteur(p.lines, p.author, p.date).map(b => ({ author: b.auteur, authorPost: p.author, date: b.date, datePost: p.date, tag: b.auteur === p.author ? p.tag : '', tagPost: p.tag, lines: b.lignes }))); }
        static mentionsVol(p) {
            const mentions = [];
            let jour = null;
            for (const [indexLigne, ligne] of p.lines.entries()) {
                const seul = ligne.match(/^(\d{1,2}[/.]\d{1,2}[/.]\d{2,4})$/);
                if (seul) { jour = seul[1]; continue; }
                const m = ligne.match(/(?:^|\s)(?:(\d{1,2}[/.]\d{1,2}[/.]\d{2,4})\s*(?:à\s*)?)?(\d{1,2})h(\d{2})\s*(?:Vol par\s+([^:]+)\s*:|([^\s]+)\s+vous a pris)\s*([\d\s]+)\s*cm/i);
                const explicite = m?.[1] || (m?.[5] ? jour : null);
                jour = null;
                if (!m) continue;
                const attaquant = (m[4] || m[5]).trim(), quantite = Commun.nombre(m[6]);
                const heure = `${m[2].padStart(2,'0')}h${m[3]}`;
                const signature = JSON.stringify([Commun.norm(attaquant), heure, quantite]);
                mentions.push({attaquant, quantite, heure, signature, ligne, indexLigne, resume: !!m[4], jourExplicite: explicite ?? null});
            }
            return mentions;
        }
        static preparerForum(texte) {
            return this.contenusForum(texte).map(p => ({...p, mentionsVol: this.mentionsVol(p)}));
        }
        static dateDepuisPublication(publication, heure, relatif = null) {
            const JOUR = 86400000;
            if (!Number.isSafeInteger(publication) || !Number.isSafeInteger(heure) || heure < 0 || heure >= JOUR) return null;
            const jour = Math.floor(publication / JOUR) * JOUR;
            const ms = jour + heure + (relatif ?? (jour + heure > publication ? -1 : 0)) * JOUR;
            if (ms > publication) return null;
            const iso = new Date(ms).toISOString();
            return Commun.lireDate(`${iso.slice(8,10)}/${iso.slice(5,7)}/${iso.slice(0,4)} ${iso.slice(11,16)}`);
        }
        static dateSuffixeVol(ligne, heure) { const suffixe = /[^\d](\d{1,2}[/.]\d{1,2}[/.]\d{2,4})\s*$/.exec(ligne); return suffixe ? Commun.lireDate(`${suffixe[1]} à ${heure}`) : null; }
        static encadrerMessages(lignes, sens) {
            if (!['descendant', 'ascendant'].includes(sens)) return null;
            const rangs = sens === 'descendant' ? lignes.slice().reverse() : lignes;
            const JOUR = 86400000, min = [], max = [];
            let borne = -Infinity;
            for (const [i, l] of rangs.entries()) {
                if (Number.isSafeInteger(l.date)) { if (l.date < borne || l.date % JOUR !== l.heure) return null; borne = l.date;
                } else if (Number.isFinite(borne)) borne = l.heure + Math.ceil((borne - l.heure) / JOUR) * JOUR;
                min[i] = borne;
            }
            borne = Infinity;
            for (let i = rangs.length - 1; i >= 0; i--) {
                const l = rangs[i];
                if (Number.isSafeInteger(l.date)) { if (l.date > borne) return null; borne = l.date;
                } else if (Number.isFinite(borne)) borne = l.heure + Math.floor((borne - l.heure) / JOUR) * JOUR;
                max[i] = borne;
            }
            if (min.some((v, i) => v > max[i])) return null;
            const resultat = rangs.map((l, i) => ({indexLigne: l.indexLigne, min: Number.isFinite(min[i]) ? min[i] : null,
                max: Number.isFinite(max[i]) ? max[i] : null, date: Number.isFinite(min[i]) && min[i] === max[i] ? min[i] : null}));
            return sens === 'descendant' ? resultat.reverse() : resultat;
        }
        static repereMessage(ligne, indexLigne) {
            const m = /^Fourmizzz\s*(?:(\d{1,2}[/.]\d{1,2}[/.]\d{2,4})\s*(?:à\s*)?|(?:(\d{1,2})\s+([\p{L}.]+)(?:\s+(\d{4}))?)\s*(?:à\s*)?|(?:hier|aujourd'hui)\s*(?:à\s*)?)?(\d{1,2})h(\d{2})(?!\d)/iu.exec(ligne);
            if (!m || +m[5] > 23 || +m[6] > 59) return null;
            const heure = `${m[5]}h${m[6]}`;
            const mois = m[3] ? this.moisIndex(m[3]) : null;
            if (m[3] && (mois < 0 || +m[2] < 1 || +m[2] > 31)) return null;
            const calendrier = m[3] ? {jour: +m[2], mois: mois + 1} : null;
            const debut = m[1] ? Commun.lireDate(`${m[1]} à ${heure}`) : m[4] ? Commun.lireDate(`${m[2]}/${mois + 1}/${m[4]} à ${heure}`) : null;
            const fin = this.dateSuffixeVol(ligne, heure);
            if (((m[1] || m[4]) && !debut) || (debut && fin && debut.ms !== fin.ms)) return null;
            const date = (debut ?? fin)?.ms ?? null;
            if (date !== null && calendrier && (new Date(date).getUTCDate() !== calendrier.jour || new Date(date).getUTCMonth() + 1 !== calendrier.mois)) return null;
            return {indexLigne, heure: (+m[5] * 60 + +m[6]) * 60000, date, calendrier, relatif: /\bhier\b/i.test(ligne.slice(0, m[0].length)) ? -1 : /aujourd[’']hui/i.test(m[0]) ? 0 : null};
        }
        static dateCivile(d) { return d ? Date.UTC(d.getFullYear(), d.getMonth(), d.getDate(), d.getHours(), d.getMinutes()) : null; }
        static lignesHistorique(lignes) {
            const resultat = [];
            const marqueur = /(?:Effacer\s*|Modifier\s*|Non[\s-]*lu\s*)*(?:Fourmizzz|ourmizzz)(?:\s*(?:Effacer|Modifier|Non[\s-]*lu))*(?=\s*(?:\d|hier\b|aujourd'hui\b|$))/gi;
            const horaireDate = /(?<=[.!?])(?=\d{1,2}[/.]\d{1,2}[/.]\d{2,4}\s*(?:à\s*)?\d{1,2}h\d{2})/g;
            for (const [indexSource, brute] of lignes.entries()) {
                let texte = brute.replace(/[\u00a0\u202f\t]/g, ' ').replace(marqueur, '\nFourmizzz ').replace(horaireDate, '\n');
                texte = texte.replace(/(Vol par[^\n]*?cm(?:²|2)?[^\n]*?)\s+(?=\d{1,2}[/.]\d{1,2}[/.]\d{2,4}\s*(?:à\s*)?\d{1,2}h\d{2}\s*[^\s]+\s+vous a pris)/gi, '$1\n');
                for (const morceau of texte.split('\n')) { const ligne = morceau.replace(/^(?:(?:Effacer|Modifier|Non[\s-]*lu)\s*)+/i, '').trim(); if (ligne) resultat.push({ligne, indexSource}); }
            }
            const H = /^(?:Fourmizzz\s*)?(?:(?:\d{1,2}[/.]\d{1,2}[/.]\d{2,4}\s*(?:à\s*)?|\d{1,2}\s+[\p{L}.]+(?:\s+\d{4})?\s*(?:à\s*)?|(?:hier|aujourd'hui)\s*))?\d{1,2}h\d{2}$/iu;
            const V = /^(?:Vol par\s+[^:]+:|[^\s]+\s+vous a pris)\s*[\d ]+\s*cm(?:²|2)?/iu;
            const out = [];
            for (let i=0;i<resultat.length;i++) {
                let a = resultat[i], b = resultat[i+1];
                if (/^Fourmizzz$/i.test(a.ligne) && b) { a = {...b, ligne: 'Fourmizzz '+b.ligne}; i++; b=resultat[i+1]; }
                if (b && H.test(a.ligne) && (V.test(b.ligne) || /^(?:Invasion|Attaque |Soumission|Libération|Tyran |Colonie |Vous attaquez|[^\s]+ attaque votre|[^\s]+ attaque une de vos colonies)/i.test(b.ligne))) { out.push({...b, ligne: a.ligne+' '+b.ligne}); i++; continue; }
                if (b && /Vol par|vous a pris/i.test(a.ligne) && /^\d{1,2}[/.]\d{1,2}[/.]\d{2,4}\s*(?:à\s*)?\d{1,2}h\d{2}$/.test(b.ligne)) {
                    const h = a.ligne.match(/\d{1,2}h\d{2}/);
                    if (!h && V.test(a.ligne)) { out.push({...a, ligne:b.ligne+' '+a.ligne}); i++; continue; }
                    if (h && b.ligne.endsWith(h[0]) && !/\d{1,2}[/.]\d{1,2}[/.]\d{2,4}/.test(a.ligne)) { out.push({...a, ligne:a.ligne+' '+b.ligne.split(/\s/)[0]}); i++; continue; }
                }
                out.push(a);
            }
            return out;
        }
        static mentionsHistorique(lignes) {
            const mentions=[];
            let jour=null;
            const re = /(?:Vol par\s+([^:]+)\s*:|([^\s]+)\s+vous a pris)\s*([\d ]+)\s*cm(?:²|2)?(?![\p{L}\d])/iu;
            for (const [indexLigne, s] of lignes.entries()) {
                const l=s.ligne;
                const seul=l.match(/^(\d{1,2}[/.]\d{1,2}[/.]\d{2,4})$/);
                if(seul){jour=seul[1];continue;}
                const h=[...l.matchAll(/(\d{1,2})h(\d{2})(?!\d)/g)].find(h=>re.test(l.slice(h.index+h[0].length).trim()));
                const debut=h?h.index+h[0].length:0;
                const corps=l.slice(debut).trim(), m=re.exec(corps), precedent=jour; jour=null;
                if(!m)continue;
                const avant=l.slice(0,debut), heureMatch=h;
                const heure=heureMatch?`${heureMatch[1].padStart(2,'0')}h${heureMatch[2]}`:null;
                const attaquant=(m[1]||m[2]).trim(),quantite=Commun.nombre(m[3]);
                const prefixe=heure&&Commun.lireDate(avant);
                const dateTexte=heure&&this.repereMessage(/^Fourmizzz/i.test(l)?l:'Fourmizzz '+l,indexLigne);
                const dateEntete=Number.isSafeInteger(dateTexte?.date)?{ms:dateTexte.date,texte:new Date(dateTexte.date).toISOString()}:null;
                const suffixe=heure&&this.dateSuffixeVol(l,heure);
                const datePrecedente=heure&&precedent?Commun.lireDate(`${precedent} à ${heure}`):null;
                const dates=[prefixe,suffixe,datePrecedente,dateEntete].filter(Boolean);
                const conflitDate=new Set(dates.map(d=>d.ms)).size>1 || !!(heure && (/\d{1,2}[/.]\d{1,2}[/.]\d{2,4}/.test(avant)&&!prefixe || /[^\d]\d{1,2}[/.]\d{1,2}[/.]\d{2,4}\s*$/.test(l)&&!suffixe || precedent&&!datePrecedente));
                const date=conflitDate?null:dates[0]??null;
                const origineDate=prefixe?'detail_explicite':suffixe?'date_suffixe':datePrecedente||dateEntete?'detail_explicite':null;
                const cible = !m[1] ? /\blors de sa dernière attaque chez\s+([\p{L}\p{N}_.-]+)/iu.exec(corps)?.[1] ?? null : null;
                mentions.push({attaquant,cible,quantite,heure,signature:JSON.stringify([Commun.norm(attaquant),heure,quantite]),ligne:l,indexLigne,indexSource:s.indexSource,resume:!!m[1],jourExplicite:prefixe?prefixe.texte.split(' ')[0]:precedent,date,origineDate,conflitDate});
            }
            return mentions;
        }
        static detecterRepublications(posts) {
            const groupes = new Map();
            for (const p of posts) {
                const c = p.chronologieSource;
                const lignes = c.lignes.map(l => Commun.norm(l).replace(/\s+/g, ' ').trim());
                if (lignes.length < 5 || !p.mentionsVol.length || !lignes.some(l => /\d{1,2}\/\d{1,2}\/\d{2,4}/.test(l))) continue;
                const cle = JSON.stringify([Commun.norm(p.author), Commun.norm(p.authorPost), lignes[0]]);
                const precedents = groupes.get(cle) ?? [];
                for (const a of precedents) {
                    if (a.p.chronologieSource.publication >= c.publication || a.lignes.length > lignes.length) continue;
                    let i = 0;
                    for (const l of lignes) if (l === a.lignes[i]) i++;
                    if (i !== a.lignes.length) continue;
                    a.p.chronologieSource.remplacePar = c.postIndex;
                    (c.republications ??= []).push(a.p.chronologieSource.postIndex);
                }
                precedents.push({p, lignes});
                groupes.set(cle, precedents);
            }
        }
        static daterSectionsHebdomadaires(p) {
            const c = p.chronologieSource;
            const noms = ['dimanche','lundi','mardi','mercredi','jeudi','vendredi','samedi'];
            const sections = [];
            for (const [i, l] of c.lignesNormalisees.entries()) { const j = noms.indexOf(Commun.norm(l.ligne).trim()); if (j >= 0) sections.push({i, j}); }
            for (const [k, section] of sections.entries()) {
                const fin = sections[k + 1]?.i ?? Infinity;
                const jours = new Set();
                for (const l of c.lignesNormalisees.slice(section.i + 1, fin)) { const d = Commun.lireDate(l.ligne); if (d) jours.add(Math.floor(d.ms / 86400000) * 86400000); }
                if (jours.size !== 1) continue;
                const jour = [...jours][0];
                if (new Date(jour).getUTCDay() !== section.j) continue;
                for (const m of p.mentionsVol) {
                    if (m.indexLigne <= section.i || m.indexLigne >= fin || m.date || !m.heure || m.conflitDate || m.jourExplicite) continue;
                    const [h, min] = m.heure.split('h').map(Number);
                    const ms = jour + (h * 60 + min) * 60000;
                    if (ms > c.publication) continue;
                    m.date = {ms, texte: new Date(ms).toISOString()};
                    m.origineDate = 'section_jour_datee';
                    m.encadrement = {references: [c.postIndex], section: section.i};
                }
            }
        }
        static preparerHistorique(contenus) {
            const prepares = contenus.map((p, postIndex) => {
                const normalisees = this.lignesHistorique(p.lines);
                const lignes = normalisees.map(s=>s.ligne);
                const mentionsVol = this.mentionsHistorique(normalisees);
                const parLigne = new Map(mentionsVol.map(m=>[m.indexLigne,m]));
                const reperes=[], listes=[], preuves=[];
                let liste=[], courant=null;
                const terminer=()=>{if(liste.length)listes.push(liste);liste=[];courant=null;};
                const H=/(\d{1,2})h(\d{2})(?!\d)/;
                const RC=/(?:Vous attaquez|[^\s]+ attaque votre|[^\s]+ attaque une de vos colonies)/i;
                const jour=ms=>Math.floor(ms/86400000);
                const minute=ms=>ms%86400000;
                const pub=this.dateCivile(p.date);
                const fixer=(m,date,origine,preuve)=>{
                    if(!m||m.date||m.conflitDate||m.rattachementAmbigu||!Number.isSafeInteger(date)||pub!==null&&date>pub)return;
                    m.date={ms:date,texte:new Date(date).toISOString()};m.origineDate=origine;m.encadrement=preuve??null;
                    preuves.push({indexLigne:m.indexLigne,indexSource:m.indexSource,date,origine,...preuve});
                };
                const dateLigne = i=>{
                    const l=lignes[i], h=l?.match(H); if(!h)return null;
                    return Commun.lireDate(l)??(/^\d{1,2}[/.]\d{1,2}[/.]\d{2,4}$/.test(lignes[i-1]??'')?Commun.lireDate(lignes[i-1]+' '+h[0]):null)??this.dateSuffixeVol(l,h[0]);
                };
                const detail=/vous a pris|vous avez pris/i;
                for(const m of mentionsVol.filter(m=>!m.date&&!m.resume&&m.heure&&!m.conflitDate)){
                    const candidats=[];
                    for(const sens of [-1,1]){
                        for(let i=m.indexLigne+sens;i>=0&&i<lignes.length;i+=sens){
                            const l=lignes[i];
                            if(/^\d{1,2}[/.]\d{1,2}[/.]\d{2,4}$/.test(l))continue;
                            if(!detail.test(l)||/^Fourmizzz/i.test(l)||!l.toLowerCase().includes(m.attaquant.toLowerCase()+' vous a pris'))break;
                            const d=dateLigne(i);
                            if(l.match(H)?.[0]!==m.heure)break;
                            if(d)candidats.push({date:d.ms,indexLigne:i,sens});
                        }
                    }
                    const dates=[...new Set(candidats.map(c=>c.date))];
                    if(dates.length===1&&candidats.some(c=>c.sens<0)&&candidats.some(c=>c.sens>0))fixer(m,dates[0],'details_meme_message',{reperes:candidats});
                }
                for(const [k,t] of mentionsVol.entries())if(t.resume){
                    const equivalents=mentionsVol.filter(m=>!m.resume&&m.date&&!m.conflitDate&&m.signature===t.signature);
                    const datesEquivalentes=[...new Set(equivalents.map(m=>m.date.ms))];
                    if(!t.date&&!t.conflitDate&&datesEquivalentes.length>1){ t.rattachementAmbigu=datesEquivalentes; t.detailsRattaches=[equivalents.slice().sort((a,b)=>b.date.ms-a.date.ms)[0].indexLigne]; continue; }
                    const candidats=[];
                    for(let j=k+1;j<mentionsVol.length;j++){
                        const m=mentionsVol[j];
                        if(m.resume||Commun.norm(m.attaquant)!==Commun.norm(t.attaquant))break;
                        if(lignes.slice(t.indexLigne+1,m.indexLigne+1).some(l=>/^Fourmizzz\s+.*(?:Vol par|Invasion|Soumission|Libération)/i.test(l)||/^\*{3,}$/.test(l)))break;
                        candidats.push(m);
                        if(Commun.somme(candidats.map(x=>x.quantite))>=t.quantite)break;
                    }
                    const total=Commun.somme(candidats.map(x=>x.quantite));
                    if(!candidats.length||total>t.quantite||[t,...candidats].some(m=>m.conflitDate))continue;
                    const complet=total===t.quantite;
                    const jours=[...new Set([t,...candidats].filter(m=>m.date).map(m=>jour(m.date.ms)))];
                    if(jours.length===1&& ![t,...candidats].some(m=>m.conflitDate)){
                        for(const m of candidats){
                            const h=m.heure?.match(H);
                            if(h&&(!t.heure||m.heure===t.heure||candidats.every(x=>x.date)))fixer(m,jours[0]*86400000+(+h[1]*60+ +h[2])*60000,'titre_detail',{titre:t.indexSource});
                        }
                        if(t.heure){const h=t.heure.match(H);fixer(t,jours[0]*86400000+(+h[1]*60+ +h[2])*60000,'titre_detail',{details:candidats.map(x=>x.indexSource)});}
                    }
                    if(candidats.every(m=>m.heure)&&(!t.date||candidats.every(m=>m.date&&jour(m.date.ms)===jour(t.date.ms)))){
                        if(complet||candidats.some(m=>t.heure&&m.heure!==t.heure)){ t.detailsRattaches=candidats.map(m=>m.indexLigne); if(!complet)t.reliquatNonVentile=t.quantite-total; }
                    }
                }
                const ancresRC=[];
                for(const [i,l] of lignes.entries()){
                    if(!RC.test(l)&&!/Invasion(?: repoussée)? de /i.test(l))continue;
                    let date=Commun.lireDate(l);const h=l.match(H);
                    if(!date&&h&&/^\d{1,2}[/.]\d{1,2}[/.]\d{2,4}$/.test(lignes[i-1]??''))date=Commun.lireDate(lignes[i-1]+' '+h[0]);
                    if(date)ancresRC.push({indexLigne:i,date:date.ms,ligne:l});
                    const entete=this.repereMessage(/^Fourmizzz/i.test(l)?l:'Fourmizzz '+l,i);
                    if(Number.isSafeInteger(entete?.date))ancresRC.push({indexLigne:i,date:entete.date,ligne:l});
                }
                for(const [i,l] of lignes.entries()){
                    const m=parLigne.get(i);
                    let r=this.repereMessage(l,i);
                    if(!r&&m?.heure&&m.resume)r=this.repereMessage('Fourmizzz '+l,i);
                    if(!r&&RC.test(l)&&!courant){const a=ancresRC.find(a=>a.indexLigne===i);if(a)r={indexLigne:i,heure:minute(a.date),date:a.date,calendrier:null};}
                    if(r){
                        if(m?.date)r.date=m.date.ms;
                        if(r.date===null&&/Invasion|Attaque (?:échouée|réussie|repoussée)/i.test(l)){
                            const prochain=lignes.findIndex((x,j)=>j>i&&/^Fourmizzz\s/.test(x));
                            const dates=[...new Set(ancresRC.filter(a=>a.indexLigne>i&&(prochain<0||a.indexLigne<prochain)&&minute(a.date)===r.heure).map(a=>a.date))];
                            if(dates.length===1)r.date=dates[0];
                        }
                        courant=r;liste.push(r);reperes.push({indexLigne:i,ligne:l,message:r});
                    }else if(courant&&(/^(?:\d{1,2}[/.]\d{1,2}[/.]\d{2,4}(?:\s|$)|\d{1,2}h\d{2}|Troupes en |Vous infligez|L[’']ennemi|Vous venez|Vous avez infiltré|Vous avez gagné|Vous avez perdu|Vous n[’']avez fait qu[’']une bouchée|Les unités survivantes ont appris|Vos troupes|Écrasante victoire|Combat |Victoire |Défaite |[-–]\s*\d)/i.test(l)||m)){
                    }else terminer();
                    if(!r && (m || /\d{1,2}h\d{2}|\d{1,2}[/.]\d{1,2}[/.]\d{2,4}/.test(l)))reperes.push({indexLigne:i,ligne:l,message:null});
                }
                terminer();
                for(const m of mentionsVol.filter(m=>!m.date&&m.heure)){
                    const dates=[...new Set(ancresRC.filter(a=>(a.ligne.toLowerCase().includes(m.attaquant.toLowerCase()+' attaque')||a.ligne.toLowerCase().includes('invasion de '+m.attaquant.toLowerCase()+' :')||a.ligne.toLowerCase().includes('invasion repoussée de '+m.attaquant.toLowerCase()+' :'))&&minute(a.date)===(+m.heure.slice(0,2)*60+ +m.heure.slice(3))*60000).map(a=>a.date))];
                    if(dates.length===1)fixer(m,dates[0],'rc_meme_message',{rc:ancresRC.filter(a=>a.date===dates[0]).map(a=>a.indexLigne)});
                }
                for(const l of listes){
                    for(const r of l){const m=parLigne.get(r.indexLigne);if(m?.date)r.date=m.date.ms;}
                    const ancres=l.filter(r=>Number.isSafeInteger(r.date));
                    if (l.some(r => r.relatif != null)) continue;
                    if(!ancres.length||ancres.some(a=>pub!==null&&a.date>pub))continue;
                    const hs=['descendant','ascendant'].map(sens=>{
                        const borne=pub===null?null:{indexLigne:-1,heure:minute(pub),date:pub};
                        const serie=borne?(sens==='descendant'?[borne,...l]:[...l,borne]):l;
                        const b=this.encadrerMessages(serie,sens);
                        return {sens,bornes:b?.filter(r=>r.indexLigne!==-1)};
                    }).filter(x=>x.bornes);
                    if(!hs.length)continue;
                    for(const [i,r] of l.entries()){
                        const date=hs[0].bornes[i].date;
                        if (r.relatif !== null && r.relatif !== undefined && pub !== null && date !== jour(pub)*86400000 + r.relatif*86400000 + r.heure) continue;
                        if(Number.isSafeInteger(date)&&hs.every(h=>h.bornes[i].date===date)&&(!r.calendrier||new Date(date).getUTCDate()===r.calendrier.jour&&new Date(date).getUTCMonth()+1===r.calendrier.mois))fixer(parLigne.get(r.indexLigne),date,'encadrement_messages',{sens:hs.map(h=>h.sens),ancres});
                    }
                }
                return {...p,mentionsVol,chronologieSource:{postIndex,auteur:p.author,auteurPost:p.authorPost,publication:pub,publicationPost:this.dateCivile(p.datePost),nombreLignes:p.lines.length,lignes:p.lines.slice(),lignesNormalisees:normalisees,reperes,listes,preuves}};
            });
            this.detecterRepublications(prepares);
            for (const p of prepares) this.daterSectionsHebdomadaires(p);
            this.reconstruireChronologie(prepares.filter(p => p.chronologieSource.remplacePar == null));
            const indexDetails = new Map();
            const cle = (p, m) => JSON.stringify([Commun.norm(m.cible ?? p.author), m.signature]);
            for (const p of prepares) for (const m of p.mentionsVol) {
                if (!m.date || m.conflitDate || m.datePresumeeContextuelle) continue;
                const k = cle(p, m);
                if (!indexDetails.has(k)) indexDetails.set(k, new Set());
                indexDetails.get(k).add(m.date.ms);
            }
            for (const p of prepares) for (const m of p.mentionsVol) {
                if (m.conflitDate || m.rattachementAmbigu || !m.heure) continue;
                const pub = p.chronologieSource.publication;
                const [h, min] = m.heure.split('h').map(Number);
                const heure = (h * 60 + min) * 60000;
                const relatif = /^(?:Fourmizzz\s*)?hier\b/i.test(m.ligne) ? -1 : /^(?:Fourmizzz\s*)?aujourd[’']hui/i.test(m.ligne) ? 0 : null;
                if (m.date && !m.datePresumeeContextuelle) continue;
                const details = (m.detailsRattaches ?? []).map(i => p.mentionsVol.find(d => d.indexLigne === i)).filter(d => d?.date && d.heure === m.heure);
                const datesDetails = [...new Set(details.map(d => d.date.ms))];
                if (datesDetails.length === 1 && relatif === null) {
                    const ms = datesDetails[0];
                    const iso = new Date(ms).toISOString();
                    m.date = Commun.lireDate(`${iso.slice(8,10)}/${iso.slice(5,7)}/${iso.slice(0,4)} ${iso.slice(11,16)}`);
                    m.datePresumeeContextuelle = false;
                    m.origineDate = 'titre_detail';
                    continue;
                }
                const dates = [...(indexDetails.get(cle(p, m)) ?? [])].filter(ms => ms <= pub);
                const d = dates.length === 1 && relatif === null ? this.dateDepuisPublication(dates[0], heure) : this.dateDepuisPublication(pub, heure, relatif);
                if (!d) continue;
                m.date = d;
                m.datePresumeeContextuelle = false;
                m.origineDate = dates.length === 1 && relatif === null ? 'detail_correspondant' : relatif !== null ? 'date_relative_auteur' : 'jour_publication_selon_heure';
            }
            return prepares;
        }
        static reconstruireDatesRC(rapports) {
            const JOUR = 86400000, index = new Map();
            const cle = r => JSON.stringify([Commun.norm(r.attaquant), Commun.norm(r.cible), r.lieu, r.a, r.d, r.finAtt, r.finDef, r.tours]);
            for (const r of rapports) {
                if (!r.dateEstimee && Number.isSafeInteger(r.date?.ms) && Array.isArray(r.a) && Array.isArray(r.d)) {
                    const k = cle(r);
                    if (!index.has(k)) index.set(k, []);
                    index.get(k).push(r);
                }
            }
            return rapports.map(r => {
                if (!r.dateEstimee || !Number.isSafeInteger(r.heureRC) || !Number.isSafeInteger(r.dateAuteur?.ms)) return r;
                const pub = r.dateAuteur.ms;
                const candidats = (index.get(cle(r)) ?? []).filter(a => a.date.ms <= pub && a.date.ms % JOUR === r.heureRC);
                const dates = [...new Set(candidats.map(a => a.date.ms))];
                const relative = r.relatifRC != null ? Math.floor(pub / JOUR) * JOUR + r.relatifRC * JOUR + r.heureRC : null;
                const ms = relative !== null ? relative : dates.length === 1 ? dates[0] : null;
                if (ms === null || ms > pub || relative !== null && dates.length && !dates.includes(relative)) return r;
                return {...r, date: {ms, texte: new Date(ms).toISOString()}, dateEstimee: false,
                    provenanceDateRC: {origine: relative !== null ? 'date_relative_auteur' : 'rc_correspondant_autre_post', references: candidats.map(a => a.numero)}};
            });
        }
        static reconstruireChronologie(posts) {
            const JOUR = 86400000;
            const jour = ms => Math.floor(ms / JOUR) * JOUR;
            const index = new Map(), precedents = new Map();
            const ajouter = (cle, valeur) => {
                if (!index.has(cle)) index.set(cle, []);
                index.get(cle).push(valeur);
            };
            const cleVol = (p, m) => JSON.stringify([Commun.norm(p.author), m.signature, m.resume]);
            for (const p of posts) {
                const c = p.chronologieSource;
                for (const m of p.mentionsVol) {
                    if (m.date && !m.conflitDate && m.date.ms <= c.publication && ['detail_explicite', 'date_suffixe'].includes(m.origineDate)) {
                        ajouter(cleVol(p, m), {date: m.date.ms, postIndex: c.postIndex});
                    }
                }
            }
            for (const p of posts) {
                const c = p.chronologieSource, pub = c.publication;
                const auteur = Commun.norm(p.author);
                const precedent = precedents.get(auteur);
                if (Number.isSafeInteger(pub)) {
                    for (const m of p.mentionsVol) {
                        if (!m.heure || m.conflitDate || m.rattachementAmbigu) continue;
                        const h = m.heure.split('h').map(Number);
                        const minute = (h[0] * 60 + h[1]) * 60000;
                        const relatif = m.ligne.match(/^(?:Fourmizzz\s*)?(hier|aujourd[’']hui)\s*(?:à\s*)?/i);
                        const dateRelative = relatif ? jour(pub) + (Commun.norm(relatif[1]) === 'hier' ? -JOUR : 0) + minute : null;
                        const fixer = (date, origine, references, presumee = false) => {
                            if (!Number.isSafeInteger(date) || date > pub) return;
                            m.date = {ms: date, texte: new Date(date).toISOString()};
                            m.origineDate = origine;
                            m.datePresumeeContextuelle = presumee;
                            m.encadrement = {references};
                            c.preuves.push({indexLigne: m.indexLigne, date, origine, references, presumee});
                        };
                        if (m.date) {
                            if (dateRelative !== null && m.date.ms !== dateRelative) c.preuves.push({indexLigne: m.indexLigne, origine: 'contradiction_relative', date: m.date.ms, dateRelative});
                            continue;
                        }
                        if (dateRelative !== null) { fixer(dateRelative, 'date_relative_auteur', [c.postIndex]); continue; }
                        if (m.jourExplicite) continue;
                        const candidats = (index.get(cleVol(p, m)) ?? []).filter(a => a.postIndex !== c.postIndex && a.date <= pub);
                        const dates = [...new Set(candidats.map(a => a.date))];
                        if (dates.length === 1) {
                            fixer(dates[0], 'vol_correspondant_autre_post', candidats.map(a => a.postIndex), true);
                            continue;
                        }
                        if (dates.length > 1) continue;
                        const ancres = c.reperes.filter(r => Number.isSafeInteger(r.message?.date) && r.message.date <= pub);
                        const suivantes = ancres.filter(r => r.indexLigne > m.indexLigne);
                        const joursRC = [...new Set(suivantes.map(r => jour(r.message.date)))];
                        if (joursRC.length === 1) {
                            const ms = joursRC[0] + minute;
                            const proches = suivantes.filter(r => Math.abs(r.message.date - ms) <= 60000);
                            if (ms <= pub && proches.length) {
                                fixer(ms, 'rc_voisin_meme_post', proches.map(r => ({postIndex: c.postIndex, indexLigne: r.indexLigne})));
                                continue;
                            }
                        }
                        if (precedent && precedent.publication < pub) {
                            const datesRC = precedent.reperes.filter(r => Number.isSafeInteger(r.message?.date) && r.message.date <= precedent.publication).map(r => r.message.date);
                            const min = minute + Math.ceil((precedent.publication - minute) / JOUR) * JOUR;
                            const max = minute + Math.floor((pub - minute) / JOUR) * JOUR;
                            if (min === max) {
                                fixer(min, 'entre_publications_meme_auteur', [precedent.postIndex, c.postIndex]);
                            } else if (datesRC.length) {
                                const borne = Math.max(...datesRC);
                                const debut = minute + Math.ceil((borne - minute) / JOUR) * JOUR;
                                if (debut === max) fixer(debut, 'entre_publications_meme_auteur', [precedent.postIndex, c.postIndex]);
                            }
                        }
                    }
                    if (!precedent || precedent.publication < pub) precedents.set(auteur, c);
                }
            }
        }
        static volsHistoriqueForum(texte, contenus = this.preparerForum(texte)) {
            if (contenus.some(p => !p.chronologieSource)) contenus = this.preparerHistorique(contenus);
            const resultats = [], dates = new Map();
            const formatJour = new Intl.DateTimeFormat('fr-FR'), formatHeure = new Intl.DateTimeFormat('fr-FR', {hour:'2-digit', minute:'2-digit'});
            for (const [postIndex, p] of contenus.entries()) {
                if (p.chronologieSource.remplacePar != null) continue;
                const cacheMeta = new Map();
                const meta = d => {
                    if (!d) return null;
                    if (!cacheMeta.has(d)) cacheMeta.set(d, {ms: Date.UTC(d.getFullYear(), d.getMonth(), d.getDate(), d.getHours(), d.getMinutes()), texte: formatJour.format(d) + ' à ' + formatHeure.format(d)});
                    return {...cacheMeta.get(d)};
                };
                const mentions = p.mentionsVol.filter(m => m.attaquant && Number.isSafeInteger(m.quantite) && m.quantite > 0)
                    .map(m => ({...m, date: m.conflitDate ? null : m.date ?? (m.jourExplicite && m.heure ? Commun.lireDate(`${m.jourExplicite} à ${m.heure}`) : null)}));
                const parLigne = new Map(mentions.map(m=>[m.indexLigne,m]));
                const details = new Map();
                for (const m of mentions) if (m.date && !m.resume) { if (!details.has(m.signature)) details.set(m.signature, new Map()); details.get(m.signature).set(m.date.ms, m.date); }
                const groupesDetails = new Map();
                for (const m of mentions) if (m.date && !m.resume) {
                    const cle = JSON.stringify([Commun.norm(m.attaquant), Commun.norm(m.cible ?? p.author), m.heure, m.date.ms]);
                    if (!groupesDetails.has(cle)) groupesDetails.set(cle, {attaquant: Commun.norm(m.attaquant), cible: Commun.norm(m.cible ?? p.author), heure: m.heure, date: m.date, quantites: []});
                    groupesDetails.get(cle).quantites.push(m.quantite);
                }
                for (const m of mentions) {
                    const correspondances = details.get(m.signature);
                    const compatibles = d => !m.conflitDate && (m.date ? d.ms === m.date.ms : !m.jourExplicite && (!p.date || d.ms <= meta(p.date).ms));
                    const datesDetails = m.resume ? [...(correspondances?.values() ?? [])].filter(compatibles) : [];
                    const datesSommes = m.resume ? [...groupesDetails.values()].filter(g =>
                        g.attaquant === Commun.norm(m.attaquant) && g.cible === Commun.norm(m.cible ?? p.author) && g.heure === m.heure && g.quantites.length >= 2 &&
                        compatibles(g.date) && Commun.somme(g.quantites) === m.quantite).map(g => g.date) : [];
                    const datesRattachement = [...datesDetails, ...datesSommes].sort((a, b) => b.ms - a.ms);
                    const datesUniques=[...new Map(datesRattachement.map(d=>[d.ms,d])).values()];
                    const dateRattachement = datesUniques.length===1 ? datesUniques[0] : null;
                    const detailsRattaches = (m.detailsRattaches??[]).map(i=>parLigne.get(i)).filter(Boolean);
                    const dernierDetail = detailsRattaches.at(-1);
                    const sommeRattachee = !!dernierDetail || !!dateRattachement && datesSommes.some(d => d.ms === dateRattachement.ms);
                    const rattache = !!dernierDetail || !!dateRattachement;
                    const date = dernierDetail ? dernierDetail.date : m.date ?? dateRattachement;
                    const heureGroupe = dernierDetail ? dernierDetail.heure : m.heure;
                    const jourPublication = !date && !m.conflitDate && m.heure && !m.jourExplicite && p.date ? Commun.lireDate(`${p.date.getDate()}/${p.date.getMonth() + 1}/${p.date.getFullYear()} à ${m.heure}`) : null;
                    const posterieurePublication = !!jourPublication && jourPublication.ms > meta(p.date).ms;
                    const preuve = {detailsMemesMinute: detailsRattaches.length > 0 && detailsRattaches.every(d => d.date && d.date.ms === date?.ms), ligne: p.lines[m.indexSource] ?? m.ligne, ligneNormalisee: m.ligne, indexLigne: m.indexSource, indexNormalise: m.indexLigne, indexSource: m.indexSource, postIndex, heure: m.heure, detailsRattaches: m.detailsRattaches??[], reliquatNonVentile: m.reliquatNonVentile??null, rattachementAmbigu: m.rattachementAmbigu??null, dateMention: m.date?.ms??null, forme: m.resume ? 'recapitulatif' : 'detail',
                        jourExplicite: m.jourExplicite, dateRapportExplicite: !!m.date && ['detail_explicite','date_suffixe'].includes(m.origineDate),
                        datePresumeeContextuelle: !!m.datePresumeeContextuelle, origineDate: m.origineDate ?? null, encadrement: m.encadrement ?? null, conflitDate: !!m.conflitDate, rattacheAuDetail: !!rattache,
                        recapitulatifSomme: sommeRattachee, jourPublicationIncompatible: posterieurePublication,
                        datePresumee: posterieurePublication ? null : jourPublication,
                        auteur: p.author, auteurPost: p.authorPost, dateAuteur: meta(p.date), datePublication: meta(p.datePost), quantite: m.quantite};
                    const cible = m.cible ?? p.author;
                    const cle = date ? JSON.stringify([Commun.norm(m.attaquant), Commun.norm(cible), date.ms]) : JSON.stringify(['post', postIndex, Commun.norm(m.attaquant), Commun.norm(p.author), heureGroupe, dernierDetail?.jourExplicite??m.jourExplicite]);
                    let vol = cle ? dates.get(cle) : null;
                    if (!vol) {
                        vol = {numero: -(resultats.length + 1), attaquant: m.attaquant, cible, auteur: p.author,
                            auteurPost: p.authorPost, dateAuteur: meta(p.date), date, dateEstimee: !date || !!m.datePresumeeContextuelle,
                            lieu: 'Terrain de chasse', defense: true, occupation: false, volTDC: true, quantitesTDC: [],
                            provenanceTDC: {dateRapportExplicite: false, mentions: []}};
                        resultats.push(vol);
                        if (cle) dates.set(cle, vol);
                    }
                    if (!sommeRattachee && !vol.quantitesTDC.includes(m.quantite)) vol.quantitesTDC.push(m.quantite);
                    vol.provenanceTDC.mentions.push(preuve);
                    if (date && (m.date || dernierDetail?.date) && !m.datePresumeeContextuelle && !dernierDetail?.datePresumeeContextuelle) {
                        vol.dateEstimee = false;
                        vol.provenanceTDC.dateRapportCertaine = true;
                        if (['detail_explicite','date_suffixe'].includes(m.origineDate)) vol.provenanceTDC.dateRapportExplicite = true;
                    }
                }
            }
            return resultats;
        }
    }

    class PerformancesHistorique {
        static executer(fn) { return fn(); }
        static debut() { return null; }
        static fin() {}
        static mesurer(nom, fn) { return fn(); }
    }

    class CalculTempsTrajet {
        static distance(a, b) { return Math.hypot(a.x - b.x, a.y - b.y); }
        static tempsDepuisDistance(niveau, distance) { return Math.ceil(Math.pow(0.9, niveau) * 637200 * (1 - Math.exp(-distance / 350))); }
    }

    class HistoriqueArmees {
        static FAMILLES = Commun.UNITES.FAMILLES_XP;
        static NON_PONDABLES = Commun.UNITES.NON_PONDABLES;
        static cloner(a) { return a == null ? null : JSON.parse(JSON.stringify(a)); }
        static composition(a) {
            if (!Array.isArray(a) || a.length !== Commun.UNITES.EVOLUTION.length) return null;
            const unites = Array.from(a); // Array.every seul ignore les cases absentes.
            if (!unites.every(n => Number.isSafeInteger(n) && n >= 0) || !Number.isSafeInteger(Commun.somme(unites))) return null;
            // Les statistiques de combat et de production doivent rester exactes en entiers JS.
            if (![Commun.UNITES.ATT, Commun.UNITES.DEF, Commun.UNITES.VIE, Commun.UNITES.TEMPS].every(c =>
                Number.isSafeInteger(Commun.sommeStat(unites, c)))) return null;
            return unites;
        }
        static egales(a, b) { return Array.isArray(a) && Array.isArray(b) && a.length === b.length && a.every((n, i) => n === b[i]); }
        static fdf(a) { return a ? Commun.sommeStat(a, Commun.UNITES.ATT) : null; }
        static rapport(a, b) { return Number.isFinite(a) && b > 0 ? a / b : null; }
        static camp(r, pseudo) {
            const p = Commun.norm(pseudo);
            if (!p) return null;
            const att = Commun.norm(r.attaquant) === p;
            const def = Commun.norm(r.cible) === p && !r.occupation;
            return att === def ? null : att ? 'att' : 'def';
        }
        // Correction locale : jamais de rapprochement par sous-chaîne ou pseudo approchant.
        static corrigerIdentite(r, pseudo) {
            const p = Commun.norm(pseudo), corrections = [];
            let resultat = r;
            for (const champ of ['attaquant', 'cible']) {
                const valeur = String(r[champ] ?? '').trim();
                const m = valeur.match(/^([01]?\d|2[0-3])h([0-5]\d)\s*(.+)$/i);
                if (!m || Commun.norm(valeur) === p || Commun.norm(m[3]) !== p) continue;
                // Le titre doit corroborer le préfixe horaire pour éviter de modifier un pseudo réel.
                if (!Commun.norm(r.titre).includes(Commun.norm(valeur))) continue;
                if (resultat === r) resultat = {...r};
                resultat[champ] = m[3];
                corrections.push({champ, original: valeur, corrige: m[3], heureDansTitre: `${m[1]}h${m[2]}`});
            }
            return {r: resultat, corrections};
        }
        static derniereTuee(initiales, survivantes) {
            if (!initiales || !survivantes) return null;
            for (let i = initiales.length - 1; i >= 0; i--) if (initiales[i] > survivantes[i]) return i;
            return null;
        }
        static normaliser(r, pseudo, source, index, distance = () => null) {
            const original = r;
            const identite = this.corrigerIdentite(r, pseudo);
            r = identite.r;
            const camp = this.camp(r, pseudo), anomalies = [];
            if (identite.corrections.length) anomalies.push('identite_corrigee_localement');
            const date = Number.isSafeInteger(r.date?.ms) && Math.abs(r.date.ms) <= 8640000000000000 - 60000 ? r.date.ms : null;
            const nature = r.volTDC ? 'vol' : r.butin ? 'butin' : camp === 'att' ? 'attaque' : camp === 'def' ? 'defense' : 'indetermine';
            const initiales = camp ? this.composition(camp === 'att' ? r.a : r.d) : null;
            const survivantes = camp ? this.composition(camp === 'att' ? r.finAtt : r.finDef) : null;
            const pertes = initiales && survivantes ? initiales.map((n, i) => n - survivantes[i]) : null;
            const pertesAnnoncees = camp ? (camp === 'att' ? r.pertesAtt : r.pertesDef) : null;
            const pertesValides = !!pertes && pertes.every(n => n >= 0);
            if (!camp) anomalies.push('camp_indetermine');
            if (r.occupation) anomalies.push('occupation');
            if (date === null || r.dateEstimee) anomalies.push('date_incertaine');
            if (!initiales || !survivantes) anomalies.push('composition_inconnue');
            if (initiales && !Commun.somme(initiales)) anomalies.push('aucune_troupe_engagee');
            if (pertes && !pertesValides) anomalies.push('survivantes_superieures');
            if (pertesValides && Number.isFinite(pertesAnnoncees) && pertesAnnoncees !== Commun.somme(pertes)) anomalies.push('pertes_incoherentes');
            if (r.exces > 0) anomalies.push('exces_pertes_RC');
            const campAuteurDeclare = typeof r.defense === 'boolean' ? (r.defense ? 'def' : 'att') : null;
            const auteurOriginal = r.auteur ?? null;
            const campIdentifie = auteurOriginal ? this.camp(r, auteurOriginal) : null;
            const conflitAuteur = !!campIdentifie && !!campAuteurDeclare && campIdentifie !== campAuteurDeclare;
            const campAuteur = conflitAuteur ? null : campAuteurDeclare;
            if (conflitAuteur) anomalies.push('camp_auteur_contradictoire');
            // La rubrique XP appartient à l'auteur du RC original, jamais automatiquement au joueur suivi.
            const xpConcerneJoueur = camp !== null && camp === campAuteur && camp === campIdentifie;
            const xpSource = xpConcerneJoueur && Array.isArray(r.xp) ? this.cloner(r.xp) : [];
            const xpBrute = xpConcerneJoueur && Array.isArray(r.xpBrute) ? this.cloner(r.xpBrute) : [];
            const xpExtractionIncomplete = xpBrute.some(x => !x || !Number.isInteger(x.source) || x.source < 0 || !Number.isInteger(x.dest) || x.dest < 0)
                || (xpBrute.length > 0 && xpBrute.length !== xpSource.length);
            const xpHorsReferentiel = xpSource.some(x => !x || !Number.isInteger(x.source) || Commun.UNITES.EVOLUTION[x.source] !== x.dest);
            if (xpExtractionIncomplete) anomalies.push('xp_extraction_incomplete');
            if (xpHorsReferentiel) anomalies.push('xp_transformation_hors_referentiel');
            const xpSansSurvivantes = (xpSource.length > 0 || xpBrute.length > 0) && !!survivantes && Commun.somme(survivantes) === 0;
            if (xpSansSurvivantes) anomalies.push('xp_auteur_sans_survivantes');
            const xpValide = xpConcerneJoueur && !xpSansSurvivantes;
            const xp = xpValide ? xpSource : [];
            const apresXP = xpValide && xp.length && !xpExtractionIncomplete ? this.composition(r.apresXP) : null;
            const d = Number.isFinite(r.distance) ? r.distance : distance(r);
            const total = initiales ? Commun.somme(initiales) : null;
            const detruite = total > 0 && pertesValides && Commun.somme(survivantes) === 0;
            return {
                id: `${source}:${Commun.norm(pseudo)}:${index}:${r.numero ?? '?'}`, source, numero: r.numero ?? null,
                pseudo: Commun.norm(pseudo), attaquant: r.attaquant ?? null, cible: r.cible ?? null,
                camp, nature, lieu: Commun.lieuCourt(r.lieu ?? ''), date, dateTexte: r.date?.texte ?? null, dateEstimee: !!r.dateEstimee,
                provenanceDateRC: this.cloner(r.provenanceDateRC), dateAuteur: this.cloner(r.dateAuteur), datePublicationPost: this.cloner(r.datePublicationPost), auteurPost: r.auteurPost ?? null, auteur: r.auteur ?? null,
                intervalleDate: date !== null && !r.dateEstimee ? Commun.intervalleRapport(date, !!(r.volTDC || r.butin)) : null,
                distance: Number.isFinite(d) && d >= 0 ? d : null,
                initiales, survivantes, pertes: pertesValides ? pertes : null, pertesAnnoncees: pertesAnnoncees ?? null,
                derniereTuee: pertesValides ? this.derniereTuee(initiales, survivantes) : null,
                xpDocumentee: xp.length > 0 && !xpExtractionIncomplete, xp, apresXP, tauxXP: xpValide && !xpExtractionIncomplete && !xpHorsReferentiel && r.tauxXP ? this.cloner(r.tauxXP) : null,
                fdf: this.fdf(initiales), fdfSurvivantes: this.fdf(survivantes), effectif: total, detruite,
                niveaux: this.cloner(r.niveauxHistoriques ? {att: r.niveauxHistoriques.att?.bruts ?? null, def: r.niveauxHistoriques.def?.bruts ?? null} : null),
                ...(xpBrute.length ? {xpBrute} : {}),
                combat: {titre: r.titre ?? null, issueAuteur: r.issue ?? null, campAuteur, campAuteurDeclare,
                    initialesAdverses: camp ? this.composition(camp === 'att' ? r.d : r.a) : null,
                    survivantesAdverses: camp ? this.composition(camp === 'att' ? r.finDef : r.finAtt) : null,
                    tours: Array.isArray(r.tours) ? r.tours.map(t => ({...t})) : [],
                    defenses: this.cloner(r.defenses)},
                quantitesTDC: Array.isArray(r.quantitesTDC) ? r.quantitesTDC.slice() : [],
                provenanceTDC: this.cloner(r.provenanceTDC),
                doublonsSignales: Array.isArray(r.doublons) ? this.cloner(r.doublons) : [],
                correctionsIdentite: identite.corrections,
                // Un camp inconnu n'autorise pas à perdre les deux compositions d'origine.
                donneesBrutes: !camp || !initiales || !survivantes || !pertesValides ? this.cloner({a: original.a ?? null, d: original.d ?? null,
                    finAtt: original.finAtt ?? null, finDef: original.finDef ?? null,
                    pertesAtt: original.pertesAtt ?? null, pertesDef: original.pertesDef ?? null,
                    xp: xpConcerneJoueur ? original.xp ?? [] : [], apresXP: xpConcerneJoueur ? original.apresXP ?? null : null,
                    auteur: original.auteur ?? null, auteurPost: original.auteurPost ?? null,
                    dateAuteur: original.dateAuteur ?? null}) : null,
                anomalies, envoi: null, phase: null,
                exploitable: !!camp && !r.occupation && date !== null && !r.dateEstimee && total > 0 && pertesValides && !anomalies.includes('pertes_incoherentes') && !anomalies.includes('exces_pertes_RC')
            };
        }
        static grouperEnvois(evenements) {
            const minutes = new Map(), groupes = [], derniers = new Map();
            const parRapport = new Map(evenements.map(e => [e.id, e]));
            const rang = {TdC: 0, 'Dôme': 1, Loge: 2};
            for (const e of evenements) {
                if (e.repostDe || e.volRattacheA || e.conflitAttribution || !e.intervalleDate || !e.camp || !e.cible || !e.attaquant || e.anomalies.includes('occupation')) continue;
                const paire = JSON.stringify([Commun.norm(e.attaquant), Commun.norm(e.cible)]);
                const cle = JSON.stringify([paire, e.date]);
                if (!minutes.has(cle)) minutes.set(cle, {paire, date: e.date, rapports: []});
                minutes.get(cle).rapports.push(e);
            }
            // Les différents combats d’une invasion peuvent dépasser la minute.
            // En dehors d’une continuité de composition et de lieu, deux minutes
            // voisines ne sont pas assimilées automatiquement au même envoi.
            const compatibles = (a, b) => {
                if (!a.exploitable || !b.exploitable || a.detruite || a.camp !== 'att' || b.camp !== 'att' ||
                    !(a.lieu in rang) || !(b.lieu in rang) || rang[a.lieu] >= rang[b.lieu]) return false;
                return this.variantes(a).some(v => {
                    const u = v.apresXP;
                    if (!u || Commun.somme(u) !== b.effectif) return false;
                    if (this.egales(u, b.initiales)) return true;
                    return v.xp === 'non_documentee' && this.comparaisonComposition(u, b.initiales).xpCommunes.some(x => x.effectif === b.effectif);
                });
            };
            for (const m of [...minutes.values()].sort((a,b) => a.date - b.date)) {
                const precedent = derniers.get(m.paire);
                let g = null;
                if (precedent && m.date - precedent.fin === 60000) {
                    const avant = precedent.rapports.map(id => parRapport.get(id)).filter(e => e.date === precedent.fin && e.exploitable && e.camp === 'att');
                    const apres = m.rapports.filter(e => e.exploitable && e.camp === 'att');
                    if (avant.length === 1 && apres.length === 1 && compatibles(avant[0], apres[0])) g = precedent;
                }
                if (!g) {
                    g = {id: `envoi:${m.rapports[0].id}`, debut: m.date, fin: m.date, rapports: [], statut: 'envoi_presume'};
                    groupes.push(g); derniers.set(m.paire, g);
                } else {
                    g.statut = 'invasion_presumee_composition_corroboree';
                }
                g.fin = m.date;
                for (const e of m.rapports) { g.rapports.push(e.id); e.envoi = g.id; }
            }
            const parEnvoi = new Map(groupes.map(g => [g.id, g]));
            for (const e of evenements) if (e.repostDe) {
                e.envoi = parRapport.get(e.repostDe)?.envoi ?? null;
                if (e.envoi) parEnvoi.get(e.envoi)?.rapports.push(e.id);
            }
            return groupes;
        }
        static doublonsPublication(evenements) {
            const signatures = new Map(), doublons = [];
            for (const e of evenements) {
                // Même auteur original, même RC complet, même date et lieu, même si republié plus tard.
                // Ne jamais dédupliquer sur la minute ou la composition seules.
                if (!e.intervalleDate || !e.auteur || !e.auteurPost || !Number.isSafeInteger(e.dateAuteur?.ms) ||
                    !['attaque', 'defense'].includes(e.nature) || !e.exploitable || !e.combat.initialesAdverses ||
                    !e.combat.survivantesAdverses || !e.combat.tours.length) continue;
                const cle = JSON.stringify([Commun.norm(e.auteur),
                    e.date, e.lieu, Commun.norm(e.attaquant), Commun.norm(e.cible), e.combat.titre,
                    e.combat.campAuteur, e.combat.issueAuteur, e.initiales, e.survivantes, e.pertesAnnoncees,
                    e.combat.initialesAdverses, e.combat.survivantesAdverses, e.combat.tours,
                    e.xp, e.apresXP]);
                if (!signatures.has(cle)) signatures.set(cle, []);
                signatures.get(cle).push(e);
            }
            for (const groupe of signatures.values()) {
                if (groupe.length < 2) continue;
                groupe.sort((a, b) => a.source.localeCompare(b.source) || (a.numero ?? Infinity) - (b.numero ?? Infinity) || a.id.localeCompare(b.id));
                const publications = new Map();
                for (const e of groupe) {
                    const cle = JSON.stringify([e.source, Commun.norm(e.auteurPost), e.datePublicationPost?.ms ?? e.dateAuteur.ms]);
                    if (!publications.has(cle)) publications.set(cle, []);
                    publications.get(cle).push(e);
                }
                const publication = e => e.datePublicationPost?.ms ?? e.dateAuteur.ms;
                const series = [...publications.values()].sort((a, b) => publication(a[0]) - publication(b[0]) || (a[0].numero ?? Infinity) - (b[0].numero ?? Infinity));
                for (let rang = 0; rang < Math.max(...series.map(g => g.length)); rang++) {
                    const [original, ...copies] = series.map(g => g[rang]).filter(Boolean);
                    if (!copies.length) continue;
                    const ids = copies.map(e => e.id);
                    doublons.push({original: original.id, copies: ids, statut: 'publication_identique'});
                    original.doublonsPublication = ids;
                    for (const e of copies) {
                        e.doublonPublicationDe = original.id;
                        e.repostDe = original.id;
                        e.exploitable = false;
                        e.anomalies.push('publication_identique');
                    }
                }
            }
            return doublons;
        }
        // Un rapport identique attribué à deux cibles différentes à la même minute
        // est ambigu. Les deux originaux sont conservés sans preuve de déplacement.
        static signalerConflits(evenements, corrections = []) {
            const signatures = new Map(), conflits = [];
            for (const e of evenements) {
                if (!e.exploitable || e.repostDe || e.nature !== 'attaque' || !e.combat.initialesAdverses || !e.combat.survivantesAdverses) continue;
                const cle = JSON.stringify([e.date, e.lieu, Commun.norm(e.attaquant), e.initiales,
                    e.survivantes, e.combat.initialesAdverses, e.combat.survivantesAdverses, e.combat.tours]);
                if (!signatures.has(cle)) signatures.set(cle, []);
                signatures.get(cle).push(e);
            }
            for (const groupe of signatures.values()) {
                if (new Set(groupe.map(e => Commun.norm(e.cible))).size < 2) continue;
                const rapports = groupe.map(e => e.id);
                // Une correction explicite n'est appliquée qu'à un groupe de combats identiques.
                // La correspondance exacte des cibles, auteurs, date et joueur évite une correction globale du pseudo.
                const candidats = corrections.flatMap(c => {
                    if (c.originalId) return groupe.filter(e => e.id === c.originalId);
                    if (groupe.length !== 2 || !c.original || !c.repost) return [];
                    const correspond = (e, x) => Commun.norm(e.cible) === Commun.norm(x.cible) &&
                        Commun.norm(e.auteurPost) === Commun.norm(x.auteurPost);
                    if (groupe.some(e => e.pseudo !== Commun.norm(c.pseudo) || e.date !== c.date)) return [];
                    const originals = groupe.filter(e => correspond(e, c.original));
                    const copies = groupe.filter(e => correspond(e, c.repost));
                    return originals.length === 1 && copies.length === 1 && originals[0] !== copies[0] ? originals : [];
                });
                const idsConfirmes = new Set(candidats.map(e => e.id));
                const original = idsConfirmes.size === 1 ? candidats[0] : null;
                if (original) {
                    const reposts = groupe.filter(e => e.id !== original.id).map(e => e.id);
                    conflits.push({nature: 'combat_identique_cibles_distinctes', statut: 'repost_confirme', rapports, original: original.id, reposts});
                    original.repostsConfirmes = reposts;
                    for (const e of groupe) if (e !== original) {
                        e.repostDe = original.id;
                        e.exploitable = false;
                        e.anomalies.push('repost_confirme');
                    }
                } else {
                    conflits.push({nature: 'combat_identique_cibles_distinctes', statut: 'attribution_ambigue', rapports});
                    for (const e of groupe) {
                        e.anomalies.push('combat_identique_cibles_distinctes');
                        e.conflitAttribution = rapports;
                    }
                }
            }
            return conflits;
        }
        // Heuristique expérimentale, versionnée et auditable. Aucun seuil d'effectif fixe.
        // Le maximum historique (non réinitialisé) évite les cascades de petites destructions.
        static chuteFDF(indices, {minutesSuivantes, partApres}) {
            return indices.nbMinutes === minutesSuivantes && indices.partApres !== null && indices.partApres <= partApres && !indices.conflitMinute;
        }
        static indicesDestructions(evenements, options = {}) {
            const {partAvant = 0.9, partApres = 0.1, minutesSuivantes = 5} = options;
            const groupes = new Map(), indices = new Map();
            for (const e of evenements) if (e.exploitable && !e.conflitAttribution && !e.repostDe) {
                if (!groupes.has(e.date)) groupes.set(e.date, []);
                groupes.get(e.date).push(e);
            }
            const minutes = [...groupes.values()];
            let maximum = null, maximumPhasePresumee = null, rupturePresumee = null;
            const exclusions = new Set(options.rupturesExclues ?? []);
            const confirmations = new Set(options.rupturesConfirmees ?? []);
            for (let i = 0; i < minutes.length; i++) {
                const groupe = minutes[i], candidates = [];
                const suivants = minutes.slice(i + 1, i + 1 + minutesSuivantes).flat();
                const maxApres = suivants.length ? Math.max(...suivants.map(e => e.fdf)) : null;
                for (const e of groupe) {
                    e.phasePresumeeDepuis = rupturePresumee;
                    e.partFDFPhasePresumee = this.rapport(e.fdf, maximumPhasePresumee);
                    if (!e.detruite) continue;
                    const avant = this.rapport(e.fdf, maximum);
                    const apres = this.rapport(maxApres, e.fdf);
                    const autresMemeMinute = groupe.filter(x => x.id !== e.id);
                    const conflitMinute = autresMemeMinute.some(x => x.envoi !== e.envoi ? x.fdf >= e.fdf * partAvant :
                        !x.detruite && x.fdfSurvivantes >= e.fdf * partAvant);
                    const nbMinutes = new Set(suivants.map(x => x.date)).size;
                    const chute = this.chuteFDF({nbMinutes, partApres: apres, conflitMinute}, {partApres, minutesSuivantes});
                    const detection = avant !== null && avant >= partAvant && chute;
                    const phasePresumee = rupturePresumee !== null && e.partFDFPhasePresumee !== null && e.partFDFPhasePresumee >= partAvant && chute;
                    if (!exclusions.has(e.id) && (confirmations.has(e.id) || options.autoDestructions !== false && (detection || phasePresumee))) candidates.push(e);
                    indices.set(e.id, {detection, phasePresumee, rupturePresumeePrecedente: rupturePresumee,
                        partPhasePresumeeAvant: e.partFDFPhasePresumee, partAvant: avant, partApres: apres, maxApres, nbMinutes, conflitMinute,
                        rapportsSuivants: suivants.map(x => x.id)});
                }
                maximum = Math.max(maximum ?? 0, ...groupe.map(e => e.fdf));
                // Cette segmentation est uniquement une hypothèse : elle ne crée pas de rupture confirmée.
                if (candidates.length) {
                    candidates.sort((a,b) => b.fdf - a.fdf || a.id.localeCompare(b.id));
                    rupturePresumee = candidates[0].id;
                    maximumPhasePresumee = null;
                } else maximumPhasePresumee = Math.max(maximumPhasePresumee ?? 0, ...groupe.map(e => e.fdf));
            }
            return indices;
        }
        static qualifierEnvois(historique, options = {}) {
            const {partSonde = 0.001, tempsSondeMax = Commun.SECONDES_MINUTE} = options;
            const preuvesTDP = (historique.observationsTDP ?? []).filter(o => o.statut === 'minimum_confirme' &&
                o.independanteQualification === true && Number.isSafeInteger(o.date) &&
                Number.isInteger(o.minimum) && o.minimum >= 0 && o.minimum <= Commun.TDP_MAX);
            const phases = new Map(historique.phases.map(p => [p.id, p]));
            const parId = new Map(historique.evenements.map(e => [e.id, e]));
            for (const e of historique.evenements) {
                e.qualificationEnvoi = 'indetermine';
                if (e.repostDe) { e.qualificationEnvoi = e.doublonPublicationDe ? 'publication_identique' : 'repost_confirme'; continue; }
                if (!e.exploitable || !e.effectif || e.conflitAttribution) continue;
                const phase = phases.get(e.phase);
                const partFinale = this.rapport(e.fdf, phase?.maximumFDF);
                const part = e.partFDFPhase ?? partFinale;
                const retrospective = e.partFDFPhase === null && partFinale !== null;
                const nonPondables = this.NON_PONDABLES.some(i => e.initiales[i] > 0);
                const tdpMax = CalculVASocle.plafondBase(e, 'TDP', Commun.TDP_MAX);
                const borneTDP = CalculVASocle.borneBase(e, 'TDP');
                const temps = nonPondables ? null : Commun.tempsPonte(e.initiales, tdpMax);
                // Une borne acquise au cours de la même minute ou après le combat ne vaut pas pour celui-ci.
                const precedentes = preuvesTDP.filter(o => o.date <= e.intervalleDate[0] && o.minimum <= tdpMax);
                const minimumConfirme = Math.max(borneTDP && borneTDP.min <= tdpMax ? borneTDP.min : 0, ...precedentes.map(o => o.minimum));
                const tempsGaranti = nonPondables ? null : Commun.tempsPonte(e.initiales, minimumConfirme);
                const rapideConfirmee = tempsGaranti !== null && tempsGaranti <= tempsSondeMax;
                const rapidePossible = temps !== null && temps <= tempsSondeMax;
                const historiques = (historique.observationsTDP ?? []).filter(o => o.statut === 'ancien_moteur_non_revalide' &&
                    Number.isSafeInteger(o.date) && o.date <= e.intervalleDate[0] && Number.isInteger(o.minimum) && o.minimum >= 0 && o.minimum <= Commun.TDP_MAX);
                const ancienMinimum = historiques.length ? Math.max(...historiques.map(o => o.minimum)) : null;
                const tempsAncienMinimum = nonPondables || ancienMinimum === null ? null : Commun.tempsPonte(e.initiales, ancienMinimum);
                const debutPhase = phase?.apres ? Math.max(...phase.apres.map(id => parId.get(id).date)) : null;
                const dureeReconstruction = debutPhase !== null ? (e.date - debutPhase) / 1000 : null;
                const indices = {partFDFPhase: part, partFDFPhaseFinale: partFinale, retrospective, nonPondables,
                    partFDFPhasePresumee: e.partFDFPhasePresumee ?? null, rupturePresumeePrecedente: e.phasePresumeeDepuis ?? null,
                    referenceFDF: retrospective ? 'maximum_phase_retrospectif' : part !== null ? 'maximum_phase_anterieur' : null,
                    tdpUtilise: nonPondables ? null : tdpMax, tempsPonteTheoriqueAuMaximum: temps,
                    tdpMinimumConfirmeSonde: nonPondables ? null : minimumConfirme,
                    preuvesTDPQualification: precedentes.map(o => ({date: o.date, minimum: o.minimum, rc: o.rc ?? null, source: o.source ?? null})),
                    tempsPonteAuMinimumConfirme: tempsGaranti, ponteRapideConfirmee: rapideConfirmee,
                    ponteRapidePossibleDansDomaine: rapidePossible, tempsSondeMax, partSonde,
                    tdpMinimumAncienNonRevalide: ancienMinimum, tempsPonteAncienMinimumNonRevalide: tempsAncienMinimum,
                    sondeProbableSousHypotheseTDP: e.camp === 'att' && !retrospective && part !== null && part <= partSonde &&
                        tempsAncienMinimum !== null && tempsAncienMinimum <= tempsSondeMax && !rapideConfirmee,
                    qualificationExperimentale: true,
                    tempsPonteAuMinimum: nonPondables ? null : e.tempsPonteAuMinimum, tdpSource: nonPondables ? null : 'plafond_domaine_hypothese',
                    tdpSourceQualification: precedentes.length ? 'minimum_confirme_independant' : 'minimum_universel_0', dureeReconstruction,
                    productionDepuisRuptureCompatible: temps !== null && dureeReconstruction !== null ? temps <= dureeReconstruction + (e.intervalleDate[1] - e.intervalleDate[0]) / 1000 : null};
                // Aucun effectif absolu ne définit une sonde : 10 000 JSN peuvent être l'armée principale.
                // Une référence rétrospective donne une hypothèse, jamais une sonde probable à elle seule.
                if (e.camp === 'att' && part !== null && part <= partSonde) {
                    e.qualificationEnvoi = !retrospective && rapideConfirmee ? 'sonde_probable' : 'sonde_possible';
                } else if (part !== null && part >= 0.9) {
                    e.qualificationEnvoi = 'armee_importante_observee';
                } else if (indices.productionDepuisRuptureCompatible) {
                    e.qualificationEnvoi = 'compatible_avec_ponte';
                }
                e.indicesQualification = {...indices, armeeCompleteDemontree: false,
                    armeePartielleDemontree: false, ponteCompatibleNeProuvePasSonde: true};
            }
        }
        static documenterArmeesParalleles(historique) {
            const parId = new Map(historique.evenements.map(e => [e.id, e]));
            const mouvements = CalculVASocle.mouvements(historique).flatMap(m => {
                const e = m.rc;
                const minimum = Math.max(e.exploitable ? e.effectif ?? 0 : 0, m.effectifMinimumVol ?? 0);
                if (!minimum || !e.intervalleDate || !CalculVASocle.distanceValide(e)) return [];
                const dernierDepart = e.intervalleDate[1] - CalculTempsTrajet.tempsDepuisDistance(CalculVASocle.plafondBase(e, 'VA', Commun.VA_MAX), e.distance) * 1000;
                return dernierDepart < e.intervalleDate[0] ? [{envoi: m.envoi, rc: e, minimum, dernierDepart}] : [];
            });
            for (const e of historique.evenements) {
                if (!e.indicesQualification || !e.intervalleDate || !e.exploitable || e.repostDe || e.conflitAttribution) continue;
                const autres = mouvements.filter(m => m.envoi !== e.envoi &&
                    (e.camp === 'def' || Commun.norm(m.rc.cible) !== Commun.norm(e.cible)) &&
                    m.dernierDepart < e.intervalleDate[0] && e.intervalleDate[1] < m.rc.intervalleDate[0]);
                // Ne pas sommer plusieurs mouvements sans vérifier qu’ils sont tous distincts.
                // Le plus grand minimum suffit à établir que des troupes supplémentaires existent.
                const indices = e.indicesQualification;
                const minimumAutres = Math.max(0, ...autres.map(m => m.minimum));
                indices.effectifDistinctEnTrajetMinimum = minimumAutres;
                indices.effectifGlobalMinimum = e.effectif + minimumAutres;
                indices.partEffectifGlobalMaximum = e.effectif / indices.effectifGlobalMinimum;
                indices.armeePartielleDemontree = minimumAutres > 0;
                indices.porteeArmeePartielle = 'dans_domaine_VA_configure';
                indices.vaPlafond = Commun.VA_MAX;
                indices.referencesTroupesDistinctes = autres.map(m => ({rc: m.rc.id, minimum: m.minimum, dernierDepart: m.dernierDepart}));
                if (minimumAutres > 0 && e.qualificationEnvoi === 'armee_importante_observee') e.qualificationEnvoi = 'armee_importante_partielle';
                else if (minimumAutres > 0 && !['sonde_possible', 'sonde_probable'].includes(e.qualificationEnvoi)) e.qualificationEnvoi = 'armee_partielle_observee';
            }
            for (const d of historique.destructions) {
                const e = parId.get(d.rc);
                d.destructionTroupesEngagees = true;
                d.destructionGlobaleExclueDansDomaine = !!e?.indicesQualification?.armeePartielleDemontree;
                d.effectifAutresTroupesMinimum = e?.indicesQualification?.effectifDistinctEnTrajetMinimum ?? null;
            }
        }
        // Heure murale du jeu : les composantes affichées priment sur un ancien timestamp local.
        static datePublicationVol(meta) {
            if (!meta) return null;
            const texte = String(meta.texte ?? '');
            const directe = Commun.lireDate(texte);
            if (directe) return directe.ms;
            const m = Commun.norm(texte).match(/^(\d{1,2})\s+([a-z.]+)\s+(\d{4})\s+a\s+(\d{1,2})h(\d{2})$/);
            if (m) {
                const mois = ['jan', 'fev', 'mar', 'avr', 'mai', 'juin', 'juil', 'aou', 'sep', 'oct', 'nov', 'dec'];
                const nom = m[2].replace(/\./g, '');
                const index = mois.findIndex(v => nom.startsWith(v));
                if (index >= 0) return Commun.lireDate(`${m[1]}/${index + 1}/${m[3]} à ${m[4]}h${m[5]}`)?.ms ?? null;
            }
            return !texte && Number.isSafeInteger(meta.ms) ? meta.ms : null;
        }
        static daterVol(e, ms, origine, references = []) {
            e.date = ms;
            e.dateTexte = Commun.FORMAT_DATE_UTC.format(ms);
            e.dateVol = {origine, references};
        }
        // Les prises distinctes d'une même minute impliquent autant de fourmis envoyées
        // que de cm² volés. Un titre récapitulatif ne s'ajoute jamais à ses détails.
        static borneVol(e) {
            const quantites = e.quantitesTDC.filter(q => Number.isSafeInteger(q) && q > 0);
            const mentions = e.provenanceTDC?.mentions ?? [];
            const posts = new Map();
            for (const m of mentions) {
                if (!Number.isSafeInteger(m.quantite) || m.quantite <= 0) continue;
                const cle = JSON.stringify([Commun.norm(m.auteurPost ?? e.auteurPost),
                    this.datePublicationVol(m.datePublication ?? m.dateAuteur ?? e.dateAuteur), m.postIndex ?? null]);
                if (!posts.has(cle)) posts.set(cle, {details: [], titres: []});
                const post = posts.get(cle);
                if (m.forme === 'detail') post.details.push(m.quantite);
                else if ((!m.rattacheAuDetail && !m.recapitulatifSomme) || m.detailsMemesMinute) post.titres.push(m.quantite);
            }
            // Pour une quantité répétée dans différents posts, retenir le nombre maximal
            // de prises documentées dans un seul post, pas le nombre de publications.
            const occurrences = new Map();
            const titres = new Map();
            for (const post of posts.values()) {
                const compte = new Map();
                for (const q of post.details) compte.set(q, (compte.get(q) ?? 0) + 1);
                for (const [q, n] of compte) occurrences.set(q, Math.max(n, occurrences.get(q) ?? 0));
                const titresPost = new Map();
                for (const q of post.titres) titresPost.set(q, 1);
                for (const [q, n] of titresPost) titres.set(q, Math.max(n, titres.get(q) ?? 0));
            }
            const details = [...occurrences].flatMap(([q, n]) => Array(n).fill(q));
            const sommeDetails = Commun.somme(details);
            // Des titres différents peuvent être des récapitulatifs qui se recouvrent.
            // Sans preuve de prises distinctes, retenir leur maximum, jamais leur somme.
            const sommeTitres = Math.max(0, ...titres.keys());
            const minimum = Math.max(sommeDetails, sommeTitres, ...quantites, 0);
            const valide = Number.isSafeInteger(minimum) && minimum > 0;
            return {parPrise: details, minimumObserve: valide ? minimum : null,
                totalPrisesDetaillees: Number.isSafeInteger(sommeDetails) && details.length ? sommeDetails : null,
                totalTitresNonRattaches: Number.isSafeInteger(sommeTitres) && titres.size ? sommeTitres : null,
                origine: details.length ? 'prises_detaillees_cumulees' : titres.size ? 'titre_vol' : 'export_ancien_sans_provenance'};
        }
        static rapprocherDatesVolsRC(evenements) {
            const index = new Map();
            for (const e of evenements) {
                if (e.lieu !== 'TdC' || !e.intervalleDate || e.dateEstimee || !e.camp || !['attaque','defense'].includes(e.nature)) continue;
                const armee = e.camp === 'att' ? e.initiales : e.combat.initialesAdverses;
                if (!armee) continue;
                const cle = JSON.stringify([Commun.norm(e.attaquant), Commun.norm(e.cible), Commun.somme(armee)]);
                if (!index.has(cle)) index.set(cle, []);
                index.get(cle).push(e);
            }
            for (const e of evenements) {
                if (e.nature !== 'vol' || !e.dateEstimee || e.anomalies.includes('vol_posterieur_publication')) continue;
                const mentions = e.provenanceTDC?.mentions ?? [];
                if (mentions.some(m => m.conflitDate || m.jourExplicite || (Number.isSafeInteger(m.dateMention) && m.dateMention > this.datePublicationVol(e.dateAuteur)))) continue;
                const q = this.borneVol(e).minimumObserve;
                const cle = JSON.stringify([Commun.norm(e.attaquant), Commun.norm(e.cible), q]);
                const pub = this.datePublicationVol(e.dateAuteur);
                const heures = [...new Set(mentions.map(m => m.heure).filter(Boolean))];
                const candidats = (index.get(cle) ?? []).filter(r => r.date <= pub && (!heures.length || heures.includes(new Date(r.date).toISOString().slice(11,16).replace(':','h'))));
                const dates = [...new Set(candidats.map(r => r.date))];
                if (dates.length !== 1 || pub === null) continue;
                this.daterVol(e, dates[0], 'rc_effectif_correspondant', candidats.map(r => r.id));
                e.dateEstimee = false;
                e.intervalleDate = Commun.intervalleCombat(e.date);
                e.provenanceTDC.dateRapportCertaine = true;
                e.provenanceTDC.rapprochementRC = candidats.map(r => r.id);
                e.anomalies = e.anomalies.filter(a => a !== 'date_incertaine');
            }
        }
        static documenterVols(evenements) {
            const posts = new Map();
            const clePost = (e, meta) => JSON.stringify([e.source, Commun.norm(e.auteurPost), Commun.norm(e.auteur), meta]);
            const publication = e => this.datePublicationVol(e.dateAuteur);
            for (const e of evenements) {
                const pub = publication(e);
                if (!e.auteurPost || !e.auteur || pub === null || !e.intervalleDate || e.date > pub) continue;
                if (e.nature === 'vol' && !(e.provenanceTDC?.dateRapportExplicite || e.provenanceTDC?.dateRapportCertaine)) continue;
                if (!['attaque', 'defense', 'vol'].includes(e.nature)) continue;
                const cle = clePost(e, pub);
                if (!posts.has(cle)) posts.set(cle, []);
                posts.get(cle).push(e);
            }
            for (const e of evenements) {
                if (e.nature !== 'vol') continue;
                const mentions = e.provenanceTDC?.mentions ?? [];
                const {minimumObserve, ...bornesVol} = this.borneVol(e);
                e.effectifMinimumVol = minimumObserve;
                e.bornesVol = bornesVol;
                // Une date complète issue du message est valide indépendamment du post.
                const explicite = mentions.some(m => m.dateRapportExplicite && !m.conflitDate && m.dateMention === e.date);
                if (explicite) {
                    this.daterVol(e, e.date, 'detail_explicite', [e.id]);
                    e.dateEstimee = false;
                    e.intervalleDate = [e.date, e.date + 59999];
                    e.anomalies = e.anomalies.filter(a => !['date_incertaine', 'date_incoherente', 'vol_posterieur_publication', 'vol_posterieur_publication_edition_possible'].includes(a));
                    continue;
                }
                if (e.dateVol?.origine === 'rc_effectif_correspondant') continue;
                e.dateVol = null;
                if (!(e.provenanceTDC?.dateRapportExplicite || e.provenanceTDC?.dateRapportCertaine) && e.date !== null) {
                    // Une date extraite par l'ancien parseur sans sa provenance est une
                    // hypothèse : elle ne doit pas fixer les groupes d'envois certains.
                    e.dateEstimee = true;
                    e.intervalleDate = null;
                    if (!e.anomalies.includes('date_incertaine')) e.anomalies.push('date_incertaine');
                    const contexte = mentions.find(m => m.datePresumeeContextuelle);
                    this.daterVol(e, e.date, contexte?.origineDate ?? 'export_ancien_date_non_verifiee', contexte?.encadrement?.references ?? []);
                    if (contexte) continue;
                }
                const pub = publication(e);
                if ((e.provenanceTDC?.dateRapportExplicite || e.provenanceTDC?.dateRapportCertaine) && e.intervalleDate) {
                    if (pub !== null && e.date > pub) {
                        e.anomalies.push('vol_posterieur_publication', 'date_incoherente');
                        e.dateIncoherenteOriginale = e.date;
                        e.exploitable = false;
                        e.intervalleDate = null;
                        e.dateEstimee = true;
                        e.date = null;
                    } else {
                        const origine = mentions.some(m => m.origineDate === 'detail_explicite') ? 'detail_explicite' :
                            mentions.some(m => m.origineDate === 'date_suffixe') ? 'date_suffixe' :
                            mentions.some(m => m.origineDate === 'encadrement_messages') ? 'encadrement_messages' :
                            mentions.find(m=>m.origineDate)?.origineDate ?? 'detail_explicite';
                        this.daterVol(e, e.date, origine, [e.id]);
                    }
                    continue;
                }
                const temporelles = mentions.filter(m => !m.rattacheAuDetail || m.forme === 'detail');
                const heures = [...new Set(temporelles.map(m => m.heure).filter(Boolean))];
                if (heures.length !== 1 || pub === null || temporelles.some(m => m.jourExplicite || m.conflitDate)) continue;
                const h = heures[0].match(/^(\d{1,2})h(\d{2})$/);
                if (!h || +h[1] > 23 || +h[2] > 59) continue;
                const horaire = (+h[1] * 60 + +h[2]) * 60000;
                const d = SourceDonnees.dateDepuisPublication(pub, horaire);
                if (d) {
                    this.daterVol(e, d.ms, 'jour_publication_selon_heure');
                    e.dateEstimee = false;
                    e.intervalleDate = [d.ms, d.ms + 59999];
                    e.provenanceTDC.dateRapportCertaine = true;
                    e.anomalies = e.anomalies.filter(a => a !== 'date_incertaine');
                }
            }
        }
        static dedupliquerCompilationsVols(evenements) {
            const titres = new Map(), posts = new Map();
            const signature = (e, m) => JSON.stringify([e.source, Commun.norm(e.attaquant), m.heure, m.quantite]);
            for (const e of evenements) {
                if (e.nature !== 'vol') continue;
                for (const m of e.provenanceTDC?.mentions ?? []) {
                    if (m.forme !== 'recapitulatif' || !m.heure || !Number.isSafeInteger(m.quantite) || m.postIndex == null) continue;
                    const pub = this.datePublicationVol(m.datePublication ?? m.dateAuteur);
                    if (pub === null) continue;
                    const item = {e, m, pub, auteur: Commun.norm(m.auteurPost ?? e.auteurPost)};
                    const k = signature(e, m), p = JSON.stringify([e.source, m.postIndex, item.auteur]);
                    if (!titres.has(k)) titres.set(k, []);
                    titres.get(k).push(item);
                    if (!posts.has(p)) posts.set(p, []);
                    posts.get(p).push(item);
                }
            }
            for (const post of posts.values()) {
                const correspondances = [];
                for (const copie of post) {
                    if (copie.m.detailsRattaches?.length || copie.e.bornesVol?.parPrise?.length || copie.e.dateEstimee || copie.e.repostDe) continue;
                    const candidats = (titres.get(signature(copie.e, copie.m)) ?? []).filter(o => {
                        if (o.e === copie.e || o.pub >= copie.pub || o.auteur === copie.auteur || o.e.repostDe || o.e.volRattacheA) return false;
                        const date = o.m.dateMention ?? o.m.datePresumee?.ms ?? o.e.date;
                        return date === copie.e.date;
                    });
                    // Ne pas choisir arbitrairement entre des victimes différentes.
                    const cibles = new Set(candidats.map(o => Commun.norm(o.e.cible)));
                    if (cibles.size !== 1) continue;
                    candidats.sort((a, b) => a.pub - b.pub || a.m.postIndex - b.m.postIndex);
                    correspondances.push({copie, original: candidats[0]});
                }
                // Une compilation doit corroborer plusieurs victimes indépendantes.
                if (new Set(correspondances.map(x => x.original.auteur)).size < 2) continue;
                for (const {copie, original} of correspondances) {
                    const e = copie.e, o = original.e;
                    e.repostDe = o.id;
                    e.doublonPublicationDe = o.id;
                    e.volRattacheA = o.id;
                    e.exploitable = false;
                    e.anomalies.push('vol_republie_compilation');
                    (o.volsRepublies ??= []).push(e.id);
                    // Le récapitulatif daté peut corroborer le jour du titre original.
                    if (o.dateEstimee && o.date === e.date && !o.anomalies.includes('date_incoherente')) {
                        this.daterVol(o, e.date, 'compilation_correspondante', [e.id]);
                        o.dateEstimee = false;
                        o.intervalleDate = [o.date, o.date + 59999];
                        o.anomalies = o.anomalies.filter(a => a !== 'date_incertaine');
                    }
                }
            }
        }
        static rattacherVols(evenements) {
            const groupes = new Map();
            for (const e of evenements) {
                if (e.nature !== 'vol' || !e.dateVol || !e.auteurPost || !e.auteur) continue;
                const pub = this.datePublicationVol(e.dateAuteur);
                if (pub === null) continue;
                const cle = JSON.stringify([e.source, Commun.norm(e.auteurPost), Commun.norm(e.auteur), pub,
                    Commun.norm(e.attaquant), Commun.norm(e.cible), e.date]);
                if (!groupes.has(cle)) groupes.set(cle, []);
                groupes.get(cle).push(e);
            }
            for (const groupe of groupes.values()) {
                const certains = groupe.filter(e => !e.dateEstimee && e.bornesVol.parPrise.length);
                for (const e of groupe) {
                    if (!e.dateEstimee || e.bornesVol.parPrise.length || !e.effectifMinimumVol) continue;
                    // Réconciliation d'un titre conservé séparément dans un ancien export.
                    // Le titre ne vaut pas une prise supplémentaire si son montant est déjà détaillé.
                    const indices = (v) => new Set((v.provenanceTDC?.mentions ?? []).map(m => m.postIndex).filter(i => i != null));
                    const ix = indices(e);
                    const matches = certains.filter(d => {
                        const iy = indices(d);
                        return (!ix.size || !iy.size || [...ix].some(i => iy.has(i))) &&
                            (d.bornesVol.totalPrisesDetaillees === e.effectifMinimumVol || d.bornesVol.parPrise.includes(e.effectifMinimumVol));
                    });
                    if (matches.length !== 1) continue;
                    const original = matches[0];
                    e.volRattacheA = original.id;
                    e.anomalies.push('titre_vol_rattache_aux_details');
                    (original.titresVolRattaches ??= []).push(e.id);
                }
            }
        }
        // Un déplacement est une référence à un RC, pas une seconde copie du RC.
        static mouvements(historique) {
            const groupes = new Map(), incertains = [], adverses = [];
            const parId = new Map(historique.evenements.map(e => [e.id, e]));
            for (const e of historique.evenements) {
                if (!e.camp || !['attaque', 'defense', 'vol', 'butin'].includes(e.nature) || e.repostDe || e.volRattacheA) continue;
                const dateVerifiee = !['vol', 'butin'].includes(e.nature) || (e.provenanceTDC?.dateRapportExplicite || e.provenanceTDC?.dateRapportCertaine) === true;
                const statut = !dateVerifiee ? 'date_vol_a_verifier' : !e.intervalleDate ? 'date_incertaine' :
                    e.conflitAttribution ? 'attribution_incertaine' : e.distance === null ? 'distance_inconnue' : 'observation_temporelle';
                const observation = {rc: e.id, statut};
                if (e.camp !== 'att') { adverses.push(observation); continue; }
                if (!e.envoi || statut !== 'observation_temporelle') { incertains.push(observation); continue; }
                if (!groupes.has(e.envoi)) groupes.set(e.envoi, {envoi: e.envoi, observations: []});
                groupes.get(e.envoi).observations.push(observation);
            }
            for (const groupe of groupes.values()) {
                const parMinute = new Map();
                for (const {rc} of groupe.observations) {
                    const e = parId.get(rc);
                    if (e.nature === 'vol' && e.effectifMinimumVol !== null) parMinute.set(e.date, Math.max(parMinute.get(e.date) ?? 0, e.effectifMinimumVol));
                }
                const total = Commun.somme([...parMinute.values()]);
                const minimum = Math.max(0, ...parMinute.values());
                groupe.effectifMinimumVol = minimum > 0 && Number.isSafeInteger(minimum) ? minimum : null;
                groupe.totalPrisesVolObservees = total > 0 && Number.isSafeInteger(total) ? total : null;
                groupe.minimumsVolParMinute = [...parMinute].map(([date, minimum]) => ({date, minimum}));
            }
            return {envois: [...groupes.values()], incertains, adverses};
        }
        static construire(pseudo, lots, options = {}) {
            const evenements = [], ids = new Set();
            for (const lot of lots) {
                if (!lot.source || ids.has(lot.source)) throw new Error('Identifiant de source absent ou dupliqué');
                ids.add(lot.source);
                lot.rapports.forEach((r, i) => {
                    const e = this.normaliser(r, pseudo, lot.source, i, options.distance);
                    evenements.push(e);
                });
            }
            for (const e of evenements) {
                if (e.nature === 'vol' || !e.intervalleDate || !e.provenanceDateRC || e.provenanceDateRC.origine === 'date_explicite') continue;
                const pub = this.datePublicationVol(e.dateAuteur);
                if (pub === null || e.date <= pub) continue;
                e.dateIncoherenteOriginale = e.date;
                e.date = null;
                e.intervalleDate = null;
                e.dateEstimee = true;
                e.exploitable = false;
                e.anomalies.push('date_incoherente');
            }
            this.rapprocherDatesVolsRC(evenements);
            this.documenterVols(evenements);
            this.rattacherVols(evenements);
            this.dedupliquerCompilationsVols(evenements);
            for (const e of evenements) {
                // Ne jamais décaler les dates de publication ou celles des vols explicitement datés.
                const combat = e.nature !== 'vol' && e.nature !== 'butin';
                const volDateParRC = e.nature === 'vol' && e.dateVol?.origine === 'rc_effectif_correspondant';
                e.dateReceptionRC = combat ? e.dateIncoherenteOriginale ?? e.date : null;
                e.intervalleDate = Number.isSafeInteger(e.date) && !e.dateEstimee ? Commun.intervalleRapport(e.date, !(combat || volDateParRC)) : null;
                e.origineIntervalleDate = combat || volDateParRC ? 'minute_precedant_reception_RC' : 'minute_affichee_vol_ou_butin';
            }
            evenements.sort((a, b) => (a.date ?? Infinity) - (b.date ?? Infinity) || a.id.localeCompare(b.id));
            const doublonsPublication = this.doublonsPublication(evenements);
            const conflits = this.signalerConflits(evenements, options.repostsConfirmes ?? []);
            const envois = this.grouperEnvois(evenements);
            const chronoPhases = PerformancesHistorique.debut('reconstructionPhases');
            const paramDestructions = {partAvant: 0.9, partApres: 0.1, minutesSuivantes: 5, ...options.detectionDestructions};
            const indicesRuptures = this.indicesDestructions(evenements, {...paramDestructions, autoDestructions: options.autoDestructions,
                rupturesExclues: options.rupturesExclues, rupturesConfirmees: options.rupturesConfirmees});
            const ruptures = new Set(options.rupturesConfirmees ?? []), phases = [{id: 0, apres: null, maximumFDF: null}];
            const exclusions = new Set(options.rupturesExclues ?? []);
            let phase = phases[0], maximum = null;
            const destructions = [], rupturesParEnvoi = new Map(), tdp = (options.observationsTDP ?? []).filter(o => Number.isFinite(o.date) && Number.isInteger(o.minimum) && o.minimum >= 0).sort((a, b) => a.date - b.date);
            let ti = 0, minimumTDP = null;
            for (let i = 0; i < evenements.length;) {
                const date = evenements[i].date;
                let j = i + 1;
                while (j < evenements.length && evenements[j].date === date) j++;
                const groupe = evenements.slice(i, j);
                if (date !== null) while (ti < tdp.length && tdp[ti].date < date) {
                    minimumTDP = Math.max(minimumTDP ?? 0, tdp[ti++].minimum);
                }
                // Une minute ne donne pas l'ordre des événements. Les maxima antérieurs sont figés pour tout le groupe.
                let maxMinute = maximum, maxPhase = phase.maximumFDF;
                const confirmees = [];
                for (const e of groupe) {
                    e.phase = e.intervalleDate ? phase.id : null;
                    e.fdfMaxAnterieure = e.intervalleDate ? maximum : null;
                    e.fdfMaxPhaseAnterieure = e.intervalleDate ? phase.maximumFDF : null;
                    e.partFDFHistorique = this.rapport(e.fdf, e.fdfMaxAnterieure);
                    e.partFDFPhase = this.rapport(e.fdf, e.fdfMaxPhaseAnterieure);
                    e.tdpMinimumAnterieur = e.intervalleDate ? minimumTDP : null;
                    e.tempsPonteBase = e.initiales ? Commun.tempsPonte(e.initiales) : null;
                    // Indication conditionnelle : temps de production de cet effectif au minimum historique, pas preuve de ponte.
                    e.tempsPonteAuMinimum = e.initiales && minimumTDP !== null && e.intervalleDate ? Commun.tempsPonte(e.initiales, minimumTDP) : null;
                    e.qualification = e.detruite ? 'destruction_troupes_engagees' : 'indeterminee';
                    if (e.exploitable && !e.repostDe && !e.conflitAttribution) {
                        maxMinute = Math.max(maxMinute ?? 0, e.fdf);
                        maxPhase = Math.max(maxPhase ?? 0, e.fdf);
                        if (e.detruite) {
                            const indices = indicesRuptures.get(e.id);
                            // Référence de la phase courante, sans effacer le maximum de toute la carrière.
                            // Le même constat de chute postérieure reste nécessaire. Une ponte rapide au
                            // TDP minimum (ou un TDP inconnu) ne suffit pas à confirmer une nouvelle rupture.
                            const candidatPhase = phase.id > 0 && !!indices && e.partFDFPhase !== null &&
                                e.partFDFPhase >= paramDestructions.partAvant && this.chuteFDF(indices, paramDestructions);
                            const productionRapide = e.tempsPonteAuMinimum !== null && e.tempsPonteAuMinimum <= Commun.SECONDES_MINUTE &&
                                !this.NON_PONDABLES.some(k => e.initiales[k] > 0);
                            const phaseEtayee = candidatPhase;
                            if (indices) Object.assign(indices, {partPhaseAvant: e.partFDFPhase, candidatPhase, phaseEtayee, productionRapide,
                                tdpMinimum: e.tdpMinimumAnterieur, tempsPonteAuMinimum: e.tempsPonteAuMinimum});
                            const automatique = options.autoDestructions !== false && !e.conflitAttribution && (!!indices?.detection || !!indices?.phasePresumee || phaseEtayee);
                            const deja = e.envoi ? rupturesParEnvoi.get(e.envoi) ?? null : null;
                            const confirmee = !deja && !exclusions.has(e.id) && ruptures.has(e.id);
                            const origine = exclusions.has(e.id) ? 'exclue_manuellement' : deja ? 'rupture_deja_comptee_envoi' : ruptures.has(e.id) ? 'manuelle' : automatique ?
                                (indices?.detection ? 'candidate_automatique' : indices?.phasePresumee ? 'candidate_automatique_phase_presumee' : 'candidate_automatique_phase') : candidatPhase ? 'candidate_phase' : 'non_retenue';
                            destructions.push({rc: e.id, date: e.date, fdf: e.fdf, maximumAnterieur: maximum, maximumPhaseAnterieur: phase.maximumFDF, partHistorique: e.partFDFHistorique, partPhase: e.partFDFPhase, confirmee, origine, ruptureLiee: deja, candidate: !confirmee && !deja && !exclusions.has(e.id) && (automatique || candidatPhase), indices});
                            if (confirmee) {
                                e.qualification = 'destruction_armee_principale'; confirmees.push(e.id);
                                if (e.envoi) rupturesParEnvoi.set(e.envoi, e.id);
                            }
                        }
                    }
                }
                maximum = maxMinute; phase.maximumFDF = maxPhase;
                if (confirmees.length) {
                    phase = {id: phases.length, apres: confirmees, maximumFDF: null};
                    phases.push(phase);
                }
                i = j;
            }
            const reconnues = new Set(destructions.filter(d => d.confirmee || d.ruptureLiee).map(d => d.rc));
            for (const id of ruptures) if (!exclusions.has(id) && !reconnues.has(id)) throw new Error(`Rupture non valide : ${id}`);
            const historique = {versionSchema: 16, pseudo: Commun.norm(pseudo), evenements, envois, phases, destructions, conflits, doublonsPublication,
                observationsTDP: tdp.map(o => ({...o})), maximumFDF: maximum,
                parametresExperimentaux: {destructions: {...paramDestructions, referencePhase: true, phasesPresumees: true, confirmationAutomatique: false, gardePonteRapideSecondaire: false}, envois: {partSonde: 0.001, tempsSondeMax: Commun.SECONDES_MINUTE, ...options.qualificationEnvois}}};
            PerformancesHistorique.fin(chronoPhases);
            PerformancesHistorique.mesurer('qualificationArmees', () => this.qualifierEnvois(historique, options.qualificationEnvois));
            historique.mouvements = PerformancesHistorique.mesurer('continuitesDisponibilite', () => this.mouvements(historique));
            PerformancesHistorique.mesurer('continuitesDisponibilite', () => this.documenterArmeesParalleles(historique));
            return historique;
        }
        static variantes(e) {
            if (!e.survivantes || !e.initiales) return [];
            const bases = [{correction: 0, type: null, unites: e.survivantes.slice()}];
            const i = e.derniereTuee;
            if (i !== null) for (const delta of [-1, 1]) {
                const n = e.survivantes[i] + delta;
                if (n < 0 || n > e.initiales[i]) continue;
                const unites = e.survivantes.slice(); unites[i] = n;
                // Ne jamais corriger la catégorie suivante si celle de la dernière tuée est vide.
                bases.push({correction: delta, type: i, unites});
            }
            return bases.map(b => {
                if (!e.xpDocumentee) return {...b, apresXP: b.unites, xp: e.anomalies.includes('xp_extraction_incomplete') ? 'documentee_incomplete' : 'non_documentee'};
                const sorties = Array(b.unites.length).fill(0), entrees = sorties.slice();
                for (const x of e.xp) {
                    if (!x || !Number.isInteger(x.source) || x.source < 0 || x.source >= b.unites.length ||
                        !Number.isInteger(x.dest) || x.dest < 0 || Commun.UNITES.EVOLUTION[x.source] !== x.dest ||
                        !Number.isSafeInteger(x.quantite) || x.quantite < 0) return {...b, apresXP: null, xp: 'documentee_incompatible'};
                    sorties[x.source] += x.quantite;
                    // Une unité issue de cette XP ne peut pas évoluer une deuxième fois au cours du même RC.
                    if (sorties[x.source] > b.unites[x.source]) return {...b, apresXP: null, xp: 'documentee_incompatible'};
                    entrees[x.dest] += x.quantite;
                }
                const a = b.unites.map((n, k) => n - sorties[k] + entrees[k]);
                return {...b, apresXP: a, xp: 'documentee'};
            });
        }
        static cmpFraction(a, b) {
            const x = a[0] * b[1], y = b[0] * a[1];
            if (Number.isSafeInteger(a[0]) && Number.isSafeInteger(a[1]) && Number.isSafeInteger(b[0]) && Number.isSafeInteger(b[1]) && Number.isSafeInteger(x) && Number.isSafeInteger(y)) return x < y ? -1 : x > y ? 1 : 0;
            const d = BigInt(a[0]) * BigInt(b[1]) - BigInt(b[0]) * BigInt(a[1]);
            return d < 0n ? -1 : d > 0n ? 1 : 0;
        }
        static intersection(a, b) {
            const min = this.cmpFraction(a.min, b.min) >= 0 ? a.min : b.min;
            const c = this.cmpFraction(a.max, b.max);
            const max = c <= 0 ? a.max : b.max;
            const maxInclus = c < 0 ? a.maxInclus : c > 0 ? b.maxInclus : a.maxInclus && b.maxInclus;
            const ordre = this.cmpFraction(min, max);
            return ordre < 0 || (ordre === 0 && maxInclus) ? {min, max, maxInclus} : null;
        }
        static transformationsFamille(a, b, famille) {
            const entrants = Array(a.length).fill(0), transformations = [];
            for (const i of famille) {
                const q = a[i] + entrants[i] - b[i], dest = Commun.UNITES.EVOLUTION[i];
                if (dest < 0) { if (q !== 0) return null; continue; }
                if (q < 0 || q > a[i]) return null;
                entrants[dest] += q;
                if (a[i] > 0) transformations.push({source: i, dest, quantite: q});
            }
            return transformations;
        }
        static xpFamille(a, b, famille) {
            const transformations = this.transformationsFamille(a, b, famille);
            if (!transformations) return null;
            let intervalle = {min: [0, 1], max: [1, 1], maxInclus: true};
            for (const {source, quantite: q} of transformations) {
                const n = a[source];
                const limite = q === n ? {min: [1, 1], max: [1, 1], maxInclus: true} : {min: [q, n], max: [q + 1, n], maxInclus: false};
                intervalle = this.intersection(intervalle, limite);
                if (!intervalle) return null;
            }
            return {...intervalle, transformations: transformations.filter(t => t.quantite)};
        }
        static chevauchementFamille(a, b, indices, index, etapesXP) {
            const disponibles = indices.map(i => a[i]);
            let maximum = 0;
            for (let j = indices.length - 1; j >= 0; j--) {
                let besoin = b[indices[j]];
                for (let i = j; i >= Math.max(0, j - etapesXP) && besoin > 0; i--) {
                    const n = Math.min(besoin, disponibles[i]);
                    disponibles[i] -= n; besoin -= n; maximum += n;
                }
            }
            const totalAvant = indices.reduce((n, i) => n + a[i], 0);
            const totalApres = indices.reduce((n, i) => n + b[i], 0);
            return {index, maximum, totalAvant, totalApres, nouvellesNecessaires: totalApres - maximum};
        }
        static chevauchementFamilles(a, b, etapesXP = Infinity, cache = null) {
            // Borne supérieure de réutilisation, jamais preuve d'identité.
            // 0 : composition fixée ; 1 : un seul combat ; Infinity : historique.
            // Pour une étape, le taux XP commun n'est pas imposé : borne permissive.
            const familles = this.FAMILLES.map((indices, index) => {
                const entree = cache?.[index];
                if (!entree) return this.chevauchementFamille(a, b, indices, index, etapesXP);
                if (!entree.recouvrements.has(etapesXP)) entree.recouvrements.set(etapesXP, this.chevauchementFamille(a, b, indices, index, etapesXP));
                // Les objets exportés restent indépendants des objets du cache.
                return {...entree.recouvrements.get(etapesXP)};
            });
            return {familles, maximum: Commun.somme(familles.map(f => f.maximum)),
                nouvellesNecessaires: Commun.somme(familles.map(f => f.nouvellesNecessaires)),
                statut: 'borne_compatibilite_non_reconnaissance'};
        }
        static profilReutilisation(variante, cible, historiqueCalcule = null, cache = null) {
            const a = variante.apresXP;
            if (!a || !cible) return null;
            const documentee = variante.xp === 'documentee' || variante.xp === 'destruction';
            const fixe = this.chevauchementFamilles(a, cible, 0, cache);
            const directe = documentee ? fixe : this.chevauchementFamilles(a, cible, 1, cache);
            const historique = historiqueCalcule ?? this.chevauchementFamilles(a, cible, Infinity, cache);
            return {correction: variante.correction, xp: variante.xp,
                sansEvolutionSupplementaire: fixe.maximum,
                maximumDirect: directe.maximum, maximumHistorique: historique.maximum,
                complementMinimumDirect: directe.nouvellesNecessaires,
                complementMinimumHistorique: historique.nouvellesNecessaires,
                etapesDirectesMaximum: documentee ? 0 : 1,
                compositionApresXPFixee: documentee,
                tauxCommunVerifiePourBorneDirecte: false,
                preuveReutilisation: false};
        }
        static cacheFamilles(a, b, cache) {
            const signatures = u => {
                if (!cache.signatures.has(u)) cache.signatures.set(u, this.FAMILLES.map(f => f.map(i => u[i]).join(',')));
                return cache.signatures.get(u);
            };
            const sa = signatures(a), sb = signatures(b);
            return this.FAMILLES.map((indices, index) => {
                const cle = sa[index] + '|' + sb[index], map = cache.familles[index];
                if (map.has(cle)) return map.get(cle);
                const entree = {faits: null, xp: undefined, recouvrements: new Map()};
                // Cache borné, propre à un seul parcours de rapprochements.
                if (map.size >= 8192) map.clear();
                map.set(cle, entree);
                return entree;
            });
        }
        static famillesComposition(a, b, xpDocumentee = false, xpPartielle = [], cache = null) {
            return this.FAMILLES.map((indices, index) => {
                const entree = cache?.[index];
                let faits = entree?.faits;
                if (!faits) {
                    const avant = indices.reduce((s, i) => s + a[i], 0), apres = indices.reduce((s, i) => s + b[i], 0);
                    const conservee = avant > 0 && avant === apres;
                    faits = {index, indices, avant, apres, variation: apres - avant, conservee,
                        identique: conservee && indices.every(i => a[i] === b[i]), fdfApres: indices.reduce((s, i) => s + b[i] * Commun.UNITES.ATT[i], 0)};
                    if (entree) entree.faits = faits;
                }
                const identique = faits.identique && !xpPartielle.some(x => x && indices.includes(x.source) && x.quantite > 0 && Commun.UNITES.EVOLUTION[x.source] === x.dest);
                let xp = null;
                if (faits.conservee && !xpDocumentee) {
                    xp = entree?.xp;
                    if (xp === undefined) { xp = this.xpFamille(a, b, indices); if (entree) entree.xp = xp; }
                }
                return {...faits, identique, xp};
            });
        }
        static comparaisonComposition(a, b, xpDocumentee = false, xpPartielle = [], familles = this.famillesComposition(a, b, xpDocumentee, xpPartielle), cache = null) {
            // Pour des intervalles dont la borne inférieure est incluse, toute
            // intersection maximale contient la plus grande borne inférieure
            // de ses membres. Tester ces seuls points suffit, sans énumérer 2^n sous-ensembles.
            const possibles = familles.filter(f => f.xp), masques = new Set();
            for (const {xp: pivot} of possibles) {
                let masque = 0;
                for (let k = 0; k < possibles.length; k++) {
                    const xp = possibles[k].xp;
                    if (this.cmpFraction(pivot.min, xp.min) < 0) continue;
                    const c = this.cmpFraction(pivot.min, xp.max);
                    if (c < 0 || (c === 0 && xp.maxInclus)) masque |= 1 << k;
                }
                if (masque) masques.add(masque);
            }
            const liste = [...masques].sort((a, b) => a - b);
            const xpCommunes = liste.filter(m => !liste.some(n => m !== n && (m & n) === m)).map(m => {
                let intervalle = {min: [0, 1], max: [1, 1], maxInclus: true};
                const retenues = [];
                for (let k = 0; k < possibles.length; k++) if (m & (1 << k)) {
                    retenues.push(possibles[k].index);
                    intervalle = this.intersection(intervalle, possibles[k].xp);
                }
                return {familles: retenues, intervalle};
            });
            const fdf = this.fdf(b);
            const resume = indices => ({familles: indices, effectif: indices.reduce((s, i) => s + familles[i].apres, 0), fdf: indices.reduce((s, i) => s + familles[i].fdfApres, 0)});
            const identiques = resume(familles.filter(f => f.identique).map(f => f.index));
            for (const x of xpCommunes) { Object.assign(x, resume(x.familles)); x.partFDF = this.rapport(x.fdf, fdf); }
            const delta = b.map((n, i) => n - a[i]);
            const productionSansAutreMouvement = delta.every(n => n >= 0) && this.NON_PONDABLES.every(i => delta[i] === 0);
            return {identique: this.egales(a, b), familles, identiques, xpCommunes, delta,
                chevauchementPossible: this.chevauchementFamilles(a, b, Infinity, cache),
                fdfSuivante: fdf, partFDFIdentique: this.rapport(identiques.fdf, fdf),
                fractionDirectePossible: delta.every(n => n <= 0) && delta.some(n => n < 0) && Commun.somme(b) > 0,
                productionSansAutreMouvement: productionSansAutreMouvement ? {unites: delta, tempsBase: Commun.tempsPonte(delta)} : null};
        }
        // Les combats successifs d'une invasion ne sont pas autant d'armées disponibles.
        // Reconnaître uniquement une succession complète et non ambiguë, sans VA.
        static suitesCombat(historique) {
            const rc = new Map(historique.evenements.map(e => [e.id, e]));
            const rang = {TdC: 0, 'Dôme': 1, Loge: 2};
            const suites = new Map();
            for (const g of historique.envois) {
                const combats = g.rapports.map(id => rc.get(id)).filter(e => e?.camp === 'att' &&
                    e.exploitable && !e.repostDe && !e.conflitAttribution && e.lieu in rang);
                const candidats = [];
                for (const a of combats) {
                    if (a.detruite) continue;
                    const variantes = this.variantes(a).filter(v => v.apresXP);
                    for (const b of combats) {
                        if (b.date < a.date || rang[b.lieu] <= rang[a.lieu]) continue;
                        const compatible = variantes.some(v => {
                            const u = v.apresXP;
                            if (Commun.somme(u) !== b.effectif) return false;
                            if (this.egales(u, b.initiales)) return true;
                            if (v.xp !== 'non_documentee') return false;
                            const comparaison = this.comparaisonComposition(u, b.initiales);
                            return comparaison.xpCommunes.some(x => x.effectif === b.effectif);
                        });
                        if (compatible) candidats.push({a, b});
                    }
                }
                // Priorité au lieu immédiatement suivant lorsqu'il est compatible.
                // Une concurrence entre plusieurs RC du même rang reste indéterminée.
                const retenus = candidats.filter(({a, b}) => !candidats.some(x =>
                    (x.a === a && rang[x.b.lieu] < rang[b.lieu]) ||
                    (x.b === b && rang[x.a.lieu] > rang[a.lieu])));
                for (const {a, b} of retenus) {
                    if (retenus.filter(x => x.a === a).length === 1 && retenus.filter(x => x.b === b).length === 1) suites.set(a.id, b.id);
                }
            }
            return suites;
        }
        static comparer(a, b, variantes = this.variantes(a), filtrer = false, cache = null) {
            if (a.pseudo !== b.pseudo || a.repostDe || b.repostDe || !a.exploitable || !b.exploitable || a.date >= b.date || a.detruite || (a.envoi && a.envoi === b.envoi)) return null;
            const preparees = variantes.filter(v => v.apresXP).map(v => {
                const local = cache ? this.cacheFamilles(v.apresXP, b.initiales, cache) : null;
                return {v, local, familles: this.famillesComposition(v.apresXP, b.initiales, v.xp === 'documentee', v.xp === 'documentee_incomplete' ? a.xp : [], local)};
            });
            // Un intervalle XP non vide produit au moins un groupe maximal. Si
            // aucune variante ne passe le filtre de sortie, ne pas bâtir les détails.
            if (filtrer && !preparees.some(({v, familles}) => familles.some(f => f.identique || f.xp) || this.egales(v.apresXP, b.initiales))) return null;
            return {avant: a.id, apres: b.id, dureeObservee: (b.date - a.date) / 1000,
                dureeMax: (b.intervalleDate[1] - a.intervalleDate[0]) / 1000,
                changementPhase: a.phase !== b.phase,
                conflitAttribution: !!(a.conflitAttribution || b.conflitAttribution),
                variantes: preparees.map(({v, familles: preparees, local}) => {
                    const {familles, delta, fdfSuivante, ...indices} = this.comparaisonComposition(v.apresXP, b.initiales, v.xp === 'documentee', v.xp === 'documentee_incomplete' ? a.xp : [], preparees, local);
                    return {correction: v.correction, type: v.type, xp: v.xp, ...indices,
                        profilReutilisation: this.profilReutilisation(v, b.initiales, indices.chevauchementPossible, local)};
                })};
        }
        // Les formules XP sont fournies par CalculXP ; aucun niveau consolidé n'est réinjecté.
        // Un résultat négatif ne rejette pas une continuité : d'autres RC peuvent manquer.
        static basesXPLocales(e, calculXP) {
            if (!calculXP || !e.camp || !e.niveaux || !e.combat.initialesAdverses ||
                !e.combat.survivantesAdverses || e.combat.survivantesAdverses.some(n => n > 0) || e.detruite) return null;
            const h = e.niveaux;
            if (!h.att || !h.def) return null;
            const niveauxCompletes = [];
            const completer = (n, defense) => {
                const camp = defense ? 'def' : 'att';
                const plage = Array.from({length: Commun.NIVEAU_MAX + 1}, (_, i) => i);
                const lieu = e.lieu === 'Loge' ? 'L' : e.lieu === 'Dôme' ? 'D' : null;
                const r = {...n, bruts: n};
                const couples = defense && lieu ? n[lieu === 'L' ? 'BL' : 'BD'] : null;
                if (!r.B?.length) {
                    r.B = couples?.length ? [...new Set(couples.map(x => x[0]))] : plage;
                    if (!couples?.length) niveauxCompletes.push(`${camp}.B`);
                }
                if (defense && lieu && !couples?.length && !r[lieu]?.length) {
                    r[lieu] = plage;
                    niveauxCompletes.push(`${camp}.${lieu}`);
                }
                return r;
            };
            // Pour ce contrôle, les armes doivent être déterminées localement.
            // Les protections inconnues sont explorées dans le domaine configuré,
            // pas fixées à une estimation ni déduites d'une consolidation future.
            if (h.att.A?.length !== 1 || h.def.A?.length !== 1) return null;
            const r = {a: e.camp === 'att' ? e.initiales : e.combat.initialesAdverses,
                d: e.camp === 'def' ? e.initiales : e.combat.initialesAdverses, lieu: e.lieu,
                niveauxHistoriques: {att: completer(h.att, false), def: completer(h.def, true)}};
            const bases = calculXP.basesDepuisRC(r, e.camp === 'def');
            return bases?.length ? {valeurs: bases.sort((a,b) => a-b), niveauxCompletes} : null;
        }
        static verifierXP(e, variante, ensemble, suivantes, bases, calculXP) {
            // Pour une famille conservée, les transformations sont déterminées
            // par les effectifs avant/après, y compris les transformations nulles.
            // Vérifier ces quantités entières évite de reconstruire les 14 catégories
            // et d'allouer des tableaux pour chaque combinaison de bonus défensifs.
            const a = variante.apresXP, contraintes = [];
            let possible = true;
            for (const f of ensemble.familles) {
                const transformations = this.transformationsFamille(a, suivantes, this.FAMILLES[f]);
                if (!transformations) { possible = false; break; }
                // Même si la rubrique XP est incomplète, une transformation lue
                // reste une contrainte locale pour toute famille conservée testée.
                if (variante.xp === 'documentee_incomplete') {
                    const connues = new Map();
                    for (const x of e.xp ?? []) {
                        if (!x || !this.FAMILLES[f].includes(x.source) || Commun.UNITES.EVOLUTION[x.source] !== x.dest ||
                            !Number.isSafeInteger(x.quantite) || x.quantite < 0) continue;
                        connues.set(x.source, (connues.get(x.source) ?? 0) + x.quantite);
                    }
                    if ([...connues].some(([source, quantite]) =>
                        (transformations.find(t => t.source === source)?.quantite ?? 0) !== quantite)) {
                        return {statut: 'incompatible_modele_XP', ec: [], motif: 'contradiction_XP_documentee_partielle',
                            niveauxCompletes: bases?.niveauxCompletes ?? [], domaineEC: [0, Commun.EC_MAX]};
                    }
                }
                for (const t of transformations) contraintes.push([a[t.source], t.quantite]);
            }
            // Toutes les quantités floor(effectif * taux) sont monotones en taux.
            // Pour chaque EC, chercher le premier taux atteignant toutes les
            // bornes inférieures entières, puis vérifier les égalités. Aucun epsilon.
            if (!bases?.valeurs?.length) return {statut: 'non_evaluable', ec: null};
            const ec = [], valeurs = bases.valeurs;
            const atteint = taux => {
                for (const [effectif, q] of contraintes) if (Math.floor(effectif * taux) < q) return false;
                return true;
            };
            const correspond = taux => {
                for (const [effectif, q] of contraintes) if (Math.floor(effectif * taux) !== q) return false;
                return true;
            };
            const borne = CalculVASocle.borneBase(e, 'EC');
            if (borne && borne.min > Commun.EC_MAX) return {statut: 'non_evaluable', ec: null, motif: 'EC_base_hors_domaine'};
            const domaineEC = [borne?.min ?? 0, Math.min(Commun.EC_MAX, borne?.max ?? Infinity)];
            if (possible) for (let n = domaineEC[0]; n <= domaineEC[1]; n++) {
                const premier = calculXP.taux(valeurs[0], n);
                if (atteint(premier)) {
                    if (correspond(premier)) ec.push(n);
                    continue;
                }
                if (!atteint(calculXP.taux(valeurs[valeurs.length - 1], n))) continue;
                let g = 1, d = valeurs.length - 1;
                while (g < d) {
                    const m = Math.floor((g + d) / 2);
                    if (!atteint(calculXP.taux(valeurs[m], n))) g = m + 1;
                    else d = m;
                }
                if (correspond(calculXP.taux(valeurs[g], n))) ec.push(n);
            }
            return {statut: ec.length ? 'compatible_modele_XP' : 'incompatible_modele_XP', ec,
                niveauxCompletes: bases.niveauxCompletes, domaineEC};
        }
        static enrichirRelations(historique, liens, calculXP = null) {
            const parId = new Map(historique.evenements.map(e => [e.id, e]));
            const cache = new Map();
            for (const l of liens) {
                const a = parId.get(l.avant), b = parId.get(l.apres);
                if (!cache.has(a.id)) cache.set(a.id, {bases: this.basesXPLocales(a, calculXP), variantes: this.variantes(a), verifications: new Map()});
                const {bases, variantes, verifications} = cache.get(a.id);
                for (const v of l.variantes) {
                    const avant = variantes.find(x => x.correction === v.correction);
                    for (const x of v.xpCommunes) {
                        const cle = JSON.stringify([v.correction, x.familles, x.familles.flatMap(f => this.FAMILLES[f].map(i => b.initiales[i]))]);
                        if (!verifications.has(cle)) verifications.set(cle, this.verifierXP(a, avant, x, b.initiales, bases, calculXP));
                        const resultat = verifications.get(cle);
                        x.verificationEC = {...resultat, ec: resultat.ec?.slice() ?? null};
                        x.porteeVerification = 'xp_du_seul_combat_source';
                        x.continuiteIntermediaire = resultat.statut === 'incompatible_modele_XP' ? 'non_demontree_combats_intermediaires_possibles' : 'conditionnelle';
                        if (resultat.niveauxCompletes) x.verificationEC.niveauxCompletes = resultat.niveauxCompletes.slice();
                        if (resultat.domaineEC) x.verificationEC.domaineEC = resultat.domaineEC.slice();
                    }
                    const p = v.productionSansAutreMouvement;
                    // Borne permissive : aucun temps de trajet déduit. Le TDP minimum
                    // historique n'est pas une borne supérieure de la production possible.
                    if (p && p.tempsBase > 0) {
                        const minimumTDP = b.tdpMinimumAnterieur;
                        const auMinimum = minimumTDP === null ? null : p.tempsBase * Math.pow(0.9, minimumTDP);
                        const tdpMax = CalculVASocle.plafondBase(b, 'TDP', Commun.TDP_MAX);
                        const auMaximum = p.tempsBase * Math.pow(0.9, tdpMax);
                        p.contrainteProduction = {dureeDisponibleMax: l.dureeMax, minimumTDP, tempsAuMinimum: auMinimum,
                            tdpMaxTeste: tdpMax, tempsAuMaximum: auMaximum,
                            compatibleAuMinimum: auMinimum === null ? null : auMinimum <= l.dureeMax,
                            compatibleDansDomaine: auMaximum <= l.dureeMax,
                            hypothese: 'production_seule_sans_XP_supplementaire_ni_temps_de_trajet'};
                    }
                }
            }
            return liens;
        }
        static *rapprochements(historique) {
            const e = historique.evenements.filter(r => r.exploitable && !r.repostDe && !r.conflitAttribution);
            const index = this.FAMILLES.map(() => new Map()), sansFiltre = [];
            const cache = {signatures: new WeakMap(), familles: this.FAMILLES.map(() => new Map())};
            for (let j = 0; j < e.length; j++) {
                if (!(e[j].effectif > 0)) { sansFiltre.push(j); continue; }
                this.FAMILLES.forEach((f, k) => {
                    const total = f.reduce((n, u) => n + e[j].initiales[u], 0);
                    if (!(total > 0)) return;
                    if (!index[k].has(total)) index[k].set(total, []);
                    index[k].get(total).push(j);
                });
            }
            for (let i = 0; i < e.length; i++) {
                if (e[i].detruite) continue;
                const variantes = this.variantes(e[i]);
                const sommes = variantes.filter(v => v.apresXP).map(v => this.FAMILLES.map(f => f.reduce((n, k) => n + v.apresXP[k], 0)));
                const candidats = new Set(sansFiltre.filter(j => j > i));
                // Union des mêmes candidats que le préfiltre par famille ; ordre historique conservé.
                for (const v of sommes) for (let k = 0; k < v.length; k++) {
                    for (const j of index[k].get(v[k]) ?? []) if (j > i) candidats.add(j);
                }
                for (const j of [...candidats].sort((a, b) => a - b)) {
                    if (e[i].date >= e[j].date || (e[i].envoi && e[i].envoi === e[j].envoi)) continue;
                    const r = this.comparer(e[i], e[j], variantes, true, cache);
                    if (!r) continue;
                    if (r.variantes.some(v => v.identiques.familles.length || v.xpCommunes.length || v.identique)) yield r;
                }
            }
        }
    }

    // Calculs temporels sur le socle commun. Aucun recours à l'ancien moteur VA.
    // Les résultats sont des contraintes conditionnelles, pas des niveaux consolidés.
    class CalculVASocle {
        static borneBase(e, type) {
            const b = e?.contraintesBase?.[type];
            if (!b || !this.dateValide(e)) return null;
            const [debut, fin] = e.intervalleDate;
            const min = b.avant && b.avant.date + 59999 < debut ? b.min : 0;
            const max = b.apres && b.apres.date > fin ? b.max : Infinity;
            return {min, max};
        }
        static plafondBase(e, type, plafond) {
            const b = this.borneBase(e, type);
            return b && b.min <= plafond ? Math.min(plafond, b.max) : plafond;
        }
        static distanceValide(e) {
            return Number.isFinite(e.distance) && e.distance > 0;
        }
        static dateValide(e, autoriserPresumee = false) {
            if (e.anomalies?.includes('date_incoherente') || e.anomalies?.includes('vol_posterieur_publication')) return false;
            if (autoriserPresumee && e.dateEstimee && e.nature === 'vol' && Number.isSafeInteger(e.date) &&
                e.provenanceTDC?.mentions?.length && ['rc_meme_post_meme_heure', 'rc_meme_post', 'publication_meme_jour_presume', 'publication_veille_presumee'].includes(e.dateVol?.origine)) return true;
            return Array.isArray(e.intervalleDate) && e.intervalleDate.length === 2 &&
                e.intervalleDate.every(Number.isFinite) && e.intervalleDate[0] <= e.intervalleDate[1] &&
                !e.dateEstimee;
        }
        static valide(e, autoriserPresumee = false) {
            return !!e && e.nature !== 'butin' && !e.repostDe && !e.volRattacheA && !e.conflitAttribution && this.dateValide(e, autoriserPresumee);
        }
        static intervalle(e) {
            // Pour une hypothèse datée uniquement : même précision d'une minute,
            // mais la date elle-même demeure présumée, jamais modifiée dans le socle.
            return e.intervalleDate ?? Commun.intervalleRapport(e.date, e.nature === 'vol' || e.nature === 'butin');
        }
        static minimum(a, b, max = Commun.VA_MAX, autoriserPresumee = false) {
            if (!this.valide(a, autoriserPresumee) || !this.valide(b, autoriserPresumee) || b.camp !== 'att' ||
                !this.distanceValide(b) || !a.camp || a.detruite || this.intervalle(a)[1] >= this.intervalle(b)[0] ||
                (a.envoi && a.envoi === b.envoi)) return null;
            // Rappel particulier uniquement après une victoire en Loge.
            const rappel = SoclePhysique.retourLoge(a);
            if (rappel && !this.distanceValide(a)) return null;
            const disponibleMs = this.intervalle(b)[1] - this.intervalle(a)[0];
            const temps = va => 1000 * (CalculTempsTrajet.tempsDepuisDistance(va, b.distance) +
                (rappel ? CalculTempsTrajet.tempsDepuisDistance(va, a.distance) : 0));
            max = this.plafondBase(b, 'VA', max);
            let g = 0, d = max + 1;
            while (g < d) {
                const m = Math.floor((g + d) / 2);
                if (temps(m) <= disponibleMs) d = m;
                else g = m + 1;
            }
            return {minimum: g <= max ? g : null, disponibleMs, rappel,
                tempsAuMinimumMs: g <= max ? temps(g) : null, vaMaxTeste: max, horsDomaine: g > max, datePresumee: !!(a.dateEstimee || b.dateEstimee)};
        }
        static mouvements(h) {
            const parId = new Map(h.evenements.map(e => [e.id, e]));
            return h.mouvements.envois.map(g => {
                const observations = g.observations.filter(o => o.statut === 'observation_temporelle')
                    .map(o => parId.get(o.rc)).filter(e => this.valide(e) && e.camp === 'att' && this.distanceValide(e));
                // Un envoi présumé représente une seule observation temporelle ; conserver
                // la première arrivée (un RC de combat prime sur le vol à minute égale).
                observations.sort((a, b) => this.intervalle(a)[0] - this.intervalle(b)[0] || Number(a.nature === 'vol') - Number(b.nature === 'vol') || a.id.localeCompare(b.id));
                return observations.length ? {envoi: g.envoi, rc: observations[0], effectifMinimumVol: g.minimumsVolParMinute?.find(v => v.date === observations[0].date)?.minimum ?? null} : null;
            }).filter(Boolean).sort((a, b) => this.intervalle(a.rc)[0] - this.intervalle(b.rc)[0] || a.envoi.localeCompare(b.envoi));
        }
        static successives(h, liens, suites = HistoriqueArmees.suitesCombat(h)) {
            const parId = new Map(h.evenements.map(e => [e.id, e]));
            const observations = [];
            for (const l of liens) {
                const a = parId.get(l.avant), b = parId.get(l.apres);
                // Les survivantes d’un combat intermédiaire ne sont pas disponibles.
                if (suites.has(a.id)) continue;
                const calcul = this.minimum(a, b);
                if (!calcul || l.conflitAttribution) continue;
                // Ne pas substituer une VA supposée à la reconnaissance d'armée.
                // Le lien référence les variantes, leur FDF et leur XP déjà calculées.
                observations.push({avant: a.id, apres: b.id, envois: [a.envoi, b.envoi], ...calcul,
                    changementPhase: l.changementPhase, hypothese: 'reutilisation_des_troupes_reconnues'});
            }
            const groupes = new Map();
            for (const {envois, ...observation} of observations) {
                const cle = JSON.stringify(envois);
                if (!groupes.has(cle)) groupes.set(cle, {envois, transitions: []});
                groupes.get(cle).transitions.push(observation);
            }
            return [...groupes.values()];
        }
        static COUT_MIN = Math.min(...Commun.UNITES.TEMPS.filter((_, i) => !Commun.UNITES.NON_PONDABLES.includes(i)));
        static capaciteProductionMax(dureeMs, tdp = Commun.TDP_MAX) {
            const temps = this.COUT_MIN * Math.pow(0.9, tdp);
            return Math.max(0, Math.ceil(Math.max(0, dureeMs) / 1000 / temps));
        }
        static survivantesMax(e) {
            if (!e.survivantes) return null;
            if (e.detruite) return 0;
            return Math.max(Commun.somme(e.survivantes), ...HistoriqueArmees.variantes(e).filter(v => v.apresXP).map(v => Commun.somme(v.apresXP)));
        }
        static chevauchementCompositions(a, b) {
            if (!a.survivantes || !b.initiales) return null;
            const variantes = a.detruite ? [{apresXP: a.survivantes, correction: 0, xp: 'destruction'}] : HistoriqueArmees.variantes(a).filter(v => v.apresXP);
            let maximum = null;
            const profils = [];
            for (const v of variantes) {
                const x = HistoriqueArmees.chevauchementFamilles(v.apresXP, b.initiales);
                if (!maximum || x.maximum > maximum.maximum) maximum = {...x, correction: v.correction};
                profils.push(HistoriqueArmees.profilReutilisation(v, b.initiales, x));
            }
            return maximum ? {...maximum, effectifApres: b.effectif, inclusionApresPossible: maximum.maximum === b.effectif,
                partApresMaximum: b.effectif ? maximum.maximum / b.effectif : null,
                maximumDirect: Math.max(...profils.map(p => p.maximumDirect)),
                profilsReutilisation: profils, preuveReutilisation: false} : null;
        }
        static transitionsCompositions(historique, suites) {
            // Une invasion se compare à l'entrée pour la composition initiale,
            // à la sortie pour les survivantes. Ne pas traiter un combat interne
            // comme une nouvelle armée disponible ni supprimer l'entrée.
            const observations = [], nonInitiaux = new Set(suites.values());
            const combats = historique.evenements.filter(e => e.exploitable && this.valide(e) && e.survivantes);
            const terminaux = combats.filter(e => !suites.has(e.id));
            for (const b of combats) {
                if (nonInitiaux.has(b.id)) continue;
                const avant = terminaux.filter(a => a.intervalleDate[1] < b.intervalleDate[0] &&
                    (!a.envoi || a.envoi !== b.envoi));
                const date = Math.max(-Infinity, ...avant.map(a => a.intervalleDate[0]));
                for (const a of avant) {
                    if (a.intervalleDate[0] !== date) continue;
                    const x = this.chevauchementCompositions(a, b);
                    if (x) observations.push({avant: a.id, apres: b.id, ...x});
                }
            }
            return observations;
        }
        static minimumEffectifEvenement(e) {
            if (e.nature === 'vol') return e.camp === 'att' && Number.isSafeInteger(e.effectifMinimumVol) ? e.effectifMinimumVol : 0;
            return e.exploitable && Number.isSafeInteger(e.effectif) ? e.effectif : 0;
        }
        static trajetCertainEffectif(e) {
            if (!this.valide(e) || e.camp !== 'att' || !this.distanceValide(e)) return null;
            const minimum = this.minimumEffectifEvenement(e);
            if (minimum <= 0) return null;
            const [debut, fin] = this.intervalle(e);
            // Le trajet le plus court du domaine est une borne permissive.
            // Ne compter que les instants strictement intérieurs à tout trajet possible.
            const vaMaxTeste = this.plafondBase(e, 'VA', Commun.VA_MAX);
            const depart = fin - CalculTempsTrajet.tempsDepuisDistance(vaMaxTeste, e.distance) * 1000 + 1;
            return depart < debut ? {rc: e.id, envoi: e.envoi ?? e.id, cible: Commun.norm(e.cible), minimum,
                debut: depart, fin: debut - 1, vaMaxTeste} : null;
        }
        // Les bornes ne sont pas cumulées indistinctement : une sonde reproduite
        // n'est pas la même preuve qu'une continuité de l'armée importante.
        static selection(historique, liens, successives) {
            const rc = new Map(historique.evenements.map(e => [e.id, e]));
            const relations = new Map(liens.map(l => [JSON.stringify([l.avant, l.apres]), l]));
            const groupes = new Map(), bornesDatees = [];
            const importante = e => ['armee_importante_observee', 'armee_importante_partielle'].includes(e.qualificationEnvoi);
            const sonde = e => ['sonde_possible', 'sonde_probable'].includes(e.qualificationEnvoi);
            for (const [i, g] of successives.entries()) for (const [j, t] of g.transitions.entries()) {
                if (t.minimum === null || t.minimum === 0) continue;
                const a = rc.get(t.avant), b = rc.get(t.apres), l = relations.get(JSON.stringify([t.avant, t.apres]));
                const categorie = l.changementPhase ? 'changement_phase' : importante(a) && importante(b) ? 'armees_importantes' : sonde(a) || sonde(b) ? 'sonde_possible' : 'autre';
                const cle = JSON.stringify([a.phase, b.phase, categorie]);
                if (!groupes.has(cle)) groupes.set(cle, {phaseAvant: a.phase, phaseApres: b.phase, categorie, observations: []});
                // Toutes les métriques d'un point proviennent de la même variante.
                // Le nombre de familles ou une fraction minimale de FDF ne sont pas imposés.
                const avantIndices = groupes.get(cle).observations.length;
                for (const [k, v] of l.variantes.entries()) {
                    const indices = [{...v.identiques, nature: 'identique'}, ...v.xpCommunes.filter(x => x.verificationEC?.statut !== 'incompatible_modele_XP').map(x => ({...x, nature: x.verificationEC?.statut ?? 'non_evaluable'}))];
                    for (const x of indices) {
                        if (!x.effectif || !b.effectif || !b.fdf) continue;
                        const survivantes = Commun.somme(a.survivantes) + v.correction;
                        if (survivantes <= 0) continue;
                        groupes.get(cle).observations.push({groupe: i, transition: j, variante: k, familles: x.familles,
                            nature: x.nature, minimum: t.minimum, effectifReconnu: x.effectif,
                            partAvant: x.effectif / survivantes, partApres: x.effectif / b.effectif, partFDFApres: x.fdf / b.fdf});
                    }
                }
                if (categorie === 'armees_importantes' && groupes.get(cle).observations.length > avantIndices) {
                    bornesDatees.push({date: b.intervalleDate[1], minimum: t.minimum, groupe: i, transition: j});
                }
            }
            bornesDatees.sort((a,b) => a.date - b.date);
            let maximum = 0;
            const progression = bornesDatees.filter(x => {
                if (x.minimum <= maximum) return false;
                maximum = x.minimum;
                return true;
            });
            const axes = ['minimum', 'effectifReconnu', 'partAvant', 'partApres', 'partFDFApres'];
            const domine = (a, b) => axes.every(k => a[k] >= b[k]) && axes.some(k => a[k] > b[k]);
            const syntheses = [...groupes.values()].map(({observations, ...g}) => {
                // Front de Pareto : aucune pondération ni sélection forcée d'un niveau.
                // Ne pas effacer les observations datées : ce front est une aide à la lecture.
                const front = [];
                const uniques = new Set();
                for (const o of observations) {
                    const cle = JSON.stringify([o.groupe, o.transition, o.nature, o.familles, ...axes.map(k => o[k])]);
                    if (uniques.has(cle)) continue;
                    uniques.add(cle);
                    if (front.some(x => domine(x, o))) continue;
                    for (let k = front.length - 1; k >= 0; k--) if (domine(o, front[k])) front.splice(k, 1);
                    front.push(o);
                }
                const minimum = front.length ? Math.max(...front.map(x => x.minimum)) : null;
                return {...g, minimumConditionnel: minimum, front, nombreCouplesEnvois: new Set(observations.map(o => o.groupe)).size};
            });
            return {successives: syntheses, progressionConditionnelle: progression,
                statut: 'hypotheses_non_consolidees'};
        }
        static analyser(historique, liens) {
            const suites = HistoriqueArmees.suitesCombat(historique);
            const successives = this.successives(historique, liens, suites);
            const bilan = {
                suitesCombat: [...suites].map(([avant, apres]) => ({avant, apres})),
                selection: this.selection(historique, liens, successives),
                domaine: [0, Commun.VA_MAX],
                nombreEnvois: this.mouvements(historique).length,
                successives,
                transitionsCompositions: PerformancesHistorique.mesurer('continuitesDisponibilite', () => this.transitionsCompositions(historique, suites)),
                nonEvaluables: historique.mouvements.incertains.length
            };
            historique.continuites = PerformancesHistorique.mesurer('continuitesDisponibilite', () => ContinuitesArmees.analyser(historique, bilan, suites));
            return bilan;
        }
    }

    // Axe 4 : distinguer la compatibilité des compositions, la disponibilité
    // temporelle et l'hypothèse de reconstruction après une destruction.
    class ContinuitesArmees {
        static trajetEntreCompositions(a, b) {
            const calcul = CalculVASocle.minimum(a,b);
            if (calcul || !SoclePhysique.retourLoge(a) || b.camp !== 'def' || !CalculVASocle.distanceValide(a)) return calcul;
            // Pour une défense après une attaque en Loge, les survivantes doivent
            // au moins pouvoir revenir. Même sans délai supplémentaire de rappel,
            // une durée insuffisante exclut leur réutilisation dans le domaine.
            const disponibleMs = b.intervalleDate[1] - a.intervalleDate[0];
            const max = CalculVASocle.plafondBase(b, 'VA', Commun.VA_MAX);
            let va = 0;
            while (va <= max && CalculTempsTrajet.tempsDepuisDistance(va,a.distance) * 1000 > disponibleMs) va++;
            return {minimum: va <= max ? va : null, horsDomaine: va > max, vaMaxTeste: max,
                disponibleMs, rappel: true};
        }
        static transitions(historique, bilan) {
            const parId = new Map(historique.evenements.map(e => [e.id, e]));
            return bilan.transitionsCompositions.map(t => {
                const a = parId.get(t.avant), b = parId.get(t.apres);
                const calcul = this.trajetEntreCompositions(a, b);
                const impossible = a.detruite || !!calcul?.horsDomaine;
                const historiqueMax = impossible ? 0 : t.maximum;
                const directMax = impossible ? 0 : t.maximumDirect;
                return {avant: a.id, apres: b.id, maximumCompositionHistorique: t.maximum,
                    maximumCompositionDirect: t.maximumDirect, maximumReutilisableDansDomaine: historiqueMax,
                    maximumDirectDansDomaine: directMax, minimumVAConditionnel: calcul?.minimum ?? null,
                    statutTrajet: a.detruite ? 'troupes_detruites' : calcul?.horsDomaine ? 'trajet_impossible_dans_domaine' :
                        calcul ? 'trajet_possible_dans_domaine' : 'trajet_non_evaluable',
                    statut: impossible ? 'reutilisation_impossible_dans_domaine' : historiqueMax === 0 ? 'composition_incompatible' :
                        historiqueMax === b.effectif ? 'inclusion_possible_non_prouvee' : 'recouvrement_partiel_possible_non_prouve',
                    preuveReutilisation: false};
            });
        }
        static groupesPhysiques(historique, suites) {
            const parId = new Map(historique.evenements.map(e => [e.id, e]));
            const internes = new Set(suites.values());
            return historique.envois.map(g => {
                const es = g.rapports.map(id => parId.get(id)).filter(e => CalculVASocle.valide(e) && e.camp === 'att');
                const combats = es.filter(e => e.exploitable && e.initiales);
                const chaines = combats.filter(e => !internes.has(e.id)).map(e => {
                    const rapports = [e.id];
                    while (suites.has(rapports.at(-1))) rapports.push(suites.get(rapports.at(-1)));
                    return {entree: e.id, sortie: rapports.at(-1), rapports,
                        statut: rapports.length > 1 ? 'invasion_presumee' : 'combat_isole_ou_envoi_indetermine'};
                });
                const vols = es.filter(e => e.nature === 'vol' && e.effectifMinimumVol > 0);
                const minimumVol = Math.max(0, ...vols.map(e => e.effectifMinimumVol));
                const maximumRC = Math.max(0, ...combats.map(e => e.effectif));
                return {envoiTemporel: g.id, chaines, vols: vols.map(e => ({rc: e.id, minimum: e.effectifMinimumVol,
                    prises: e.bornesVol?.parPrise ?? []})), minimumVol, maximumRC,
                    borneMinimum: Math.max(minimumVol, maximumRC),
                    surplusVolParRapportAuPlusGrandRC: Math.max(0, minimumVol - maximumRC),
                    identiteArmeeDemontree: false, statut: 'groupe_temporel_pas_preuve_envoi_unique'};
            }).filter(g => g.chaines.length || g.vols.length);
        }
        static trajetsPrudents(historique, entrees) {
            const rcParEnvoi = new Map();
            for (const e of historique.evenements) if (CalculVASocle.valide(e) && e.camp === 'att' && e.exploitable && e.envoi) {
                if (!rcParEnvoi.has(e.envoi)) rcParEnvoi.set(e.envoi, []);
                rcParEnvoi.get(e.envoi).push(e);
            }
            return entrees.flatMap(e => {
                const associes = e.nature === 'vol' ? (rcParEnvoi.get(e.envoi) ?? []).filter(r => r.date === e.date) : [];
                // Même observation affichée, mais RC et vol peuvent désigner le
                // même combat. Élargir seulement l'intervalle de preuve de trajet.
                // Ne modifier ni les dates de réception ni la datation du vol.
                const intervalle = [Math.min(e.intervalleDate[0], ...associes.map(r => r.intervalleDate[0])),
                    Math.max(e.intervalleDate[1], ...associes.map(r => r.intervalleDate[1]))];
                const t = CalculVASocle.trajetCertainEffectif({...e, intervalleDate: intervalle});
                return t ? [{...t, intervalleArriveePrudent: intervalle, rapportsAssocies: associes.map(r => r.id)}] : [];
            });
        }
        static preuveReserve(d, trajets) {
            // Les trajets couvrant toute la minute réelle du combat imposent des
            // troupes distinctes survivant à cette destruction. Ne pas additionner
            // des minima de même cible ou de même groupe temporel.
            const [lo, hi] = d.intervalleDate;
            const distincts = trajets.filter(t => t.envoi !== (d.envoi ?? d.id) &&
                (d.camp === 'def' || t.cible !== Commun.norm(d.cible)) && t.debut <= lo && hi <= t.fin);
            const parCible = new Map(), parEnvoi = new Set();
            for (const t of distincts.sort((a,b) => b.minimum - a.minimum)) {
                if (parCible.has(t.cible) || parEnvoi.has(t.envoi)) continue;
                parCible.set(t.cible, t); parEnvoi.add(t.envoi);
            }
            const references = [...parCible.values()].map(t => ({rc: t.rc, minimum: t.minimum, intervalleTrajetCertain: [t.debut,t.fin],
                intervalleArriveePrudent: t.intervalleArriveePrudent ?? null, rapportsAssocies: t.rapportsAssocies ?? []}));
            return {minimum: Commun.somme(references.map(t => t.minimum)), references};
        }
        static cibleReconstruction(b) {
            const affiche = CalculVASocle.minimumEffectifEvenement(b);
            // Même prudence sur les effectifs fractionnaires que le moteur TDP.
            const composition = b.initiales ? b.initiales.map(n => Math.max(0, n - 1)) : null;
            const minimum = composition ? Commun.somme(composition) : affiche;
            if (!affiche) return null;
            // La production depuis zéro doit être disponible au départ, pas à l'arrivée.
            // Utiliser le départ le plus tardif au plafond VA ; sans distance, la
            // borne permissive reste l'arrivée. Une durée négative impose zéro ponte.
            const trajetMs = b.camp === 'att' && CalculVASocle.distanceValide(b) ?
                CalculTempsTrajet.tempsDepuisDistance(CalculVASocle.plafondBase(b, 'VA', Commun.VA_MAX), b.distance) * 1000 : 0;
            const limite = b.intervalleDate[1] - trajetMs;
            // Une composition peut exiger plus de temps que des JSN ; permettre
            // toute évolution XP et retenir le coût minimum de chaque famille.
            const tempsBaseMinimum = composition ? CalculTDPSocle.coutMinimum(composition.map(() => 0), composition).tempsBase : null;
            const tdpMax = CalculVASocle.plafondBase(b, 'TDP', Commun.TDP_MAX);
            const tempsMinimumMs = tempsBaseMinimum === null ? null : tempsBaseMinimum * Math.pow(0.9, tdpMax) * 1000;
            return {minimum, affiche, composition: !!composition, limite, trajetMs, tempsMinimumMs, tdpMax};
        }
        static reconstruction(d, b, cache = null) {
            if (d.intervalleDate[1] >= b.intervalleDate[0]) return null;
            if (cache && !cache.has(b)) cache.set(b, this.cibleReconstruction(b));
            const cible = cache ? cache.get(b) : this.cibleReconstruction(b);
            if (!cible) return null;
            const {minimum, affiche, composition, limite, trajetMs, tempsMinimumMs, tdpMax} = cible;
            const dureeMaxMs = Math.max(0, limite - d.intervalleDate[0]);
            const productionMax = CalculVASocle.capaciteProductionMax(dureeMaxMs, tdpMax);
            const deficit = Math.max(0, minimum - productionMax);
            return {rc: b.id, nature: b.nature, minimum, effectifObserve: affiche, prudenceEffectifsFractionnaires: composition, limiteDisponibilite: limite, trajetDeduit: trajetMs > 0,
                dureeMaxMs, productionMax, tdpMaxTeste: tdpMax, deficitEffectifSiPonteSeule: deficit,
                tempsMinimumCompositionMs: tempsMinimumMs,
                incompatiblePonteSeule: deficit > 0 || (tempsMinimumMs !== null && tempsMinimumMs > dureeMaxMs),
                hypothese: 'reconstruction_depuis_zero_par_ponte_seule_dans_domaine_TDP_VA', preuveReserve: false};
        }
        static analyser(historique, bilan, suites) {
            const parId = new Map(historique.evenements.map(e => [e.id, e]));
            const internes = new Set(suites.values());
            const valides = historique.evenements.filter(e => CalculVASocle.valide(e) && CalculVASocle.minimumEffectifEvenement(e) > 0);
            const entrees = valides.filter(e => !internes.has(e.id)).sort((a,b) => a.intervalleDate[0] - b.intervalleDate[0] || a.id.localeCompare(b.id));
            const trajets = this.trajetsPrudents(historique, entrees);
            const destructions = [], phases = [], cacheCibles = new Map();
            const candidates = historique.destructions.filter(d => d.candidate || d.confirmee)
                .map(d => parId.get(d.rc)).sort((a,b) => a.intervalleDate[0] - b.intervalleDate[0]);
            for (const d of historique.destructions) {
                const e = parId.get(d.rc);
                if (!e?.intervalleDate || !e.detruite || !CalculVASocle.valide(e)) continue;
                const reserve = this.preuveReserve(e, trajets);
                const ancienneBorne = d.effectifAutresTroupesMinimum ?? 0;
                const minimumReserve = reserve.minimum;
                const prochain = candidates.find(c => c.intervalleDate[0] > e.intervalleDate[1]);
                // Pour une hypothèse de phase, s'arrêter à la rupture candidate suivante.
                // Pour les autres destructions, le même audit reste borné à la prochaine phase candidate.
                const suivantes = entrees.filter(b => b.intervalleDate[0] > e.intervalleDate[1] &&
                    (!prochain || b.id === prochain.id || b.intervalleDate[1] < prochain.intervalleDate[0]) && (!e.envoi || b.envoi !== e.envoi));
                const observations = PerformancesHistorique.mesurer('reconstructionPhases', () => suivantes.map(b => this.reconstruction(e,b,cacheCibles)).filter(Boolean));
                const incompatibles = observations.filter(o => o.incompatiblePonteSeule);
                const plusFort = incompatibles.reduce((m,o) => !m || o.deficitEffectifSiPonteSeule > m.deficitEffectifSiPonteSeule ? o : m, null);
                const premier = observations[0] ?? null;
                const synthese = {rc: e.id, destructionEngagees: true, candidateArmeePrincipale: !!d.candidate,
                    confirmeeManuellement: !!d.confirmee, effectifReserveMinimumDansDomaine: minimumReserve,
                    reserveEnTrajet: reserve, ancienneBorneNonRevalidee: ancienneBorne, destructionGlobaleExclueDansDomaine: minimumReserve > 0,
                    statut: minimumReserve > 0 ? 'destruction_globale_exclue_dans_domaine' : incompatibles.length ?
                        'reconstruction_depuis_zero_incompatible_avec_ponte_seule' : 'destruction_globale_non_demontree',
                    nombreObservationsApres: observations.length, nombreIncompatiblesPonteSeule: incompatibles.length,
                    premiereObservation: premier, premiereIncompatible: incompatibles[0] ?? null, deficitMaximum: plusFort,
                    preuveArmeeComplete: false};
                destructions.push(synthese);
                d.auditContinuite = synthese;
                d.destructionGlobaleExclueDansDomaine = synthese.destructionGlobaleExclueDansDomaine;
                d.effectifAutresTroupesMinimum = minimumReserve;
                if (d.candidate || d.confirmee) {
                    phases.push({rupture: e.id, prochaineRupture: prochain?.id ?? null,
                        statut: d.confirmee ? 'phase_confirmee_manuellement' : 'phase_principale_presumee',
                        // Jamais remettre automatiquement l'effectif global à zéro.
                        effectifInitialGlobalMinimum: minimumReserve, reconstructionDepuisZeroDemontree: false,
                        nombreObservations: observations.length, observations,
                        maximumEffectifObserve: Math.max(0, ...observations.map(o => o.effectifObserve)),
                        maximumFDFObserve: Math.max(0, ...suivantes.map(b => b.fdf ?? 0))});
                }
            }
            return {version: 1, domaineVA: [0, Commun.VA_MAX], domaineTDP: [0, Commun.TDP_MAX],
                groupesPhysiques: this.groupesPhysiques(historique, suites), transitions: this.transitions(historique,bilan),
                destructions, phasesReconstruction: phases, statut: 'contraintes_et_hypotheses_sans_classement'};
        }
    }

    // Bornes de production issues exclusivement des compositions et des dates du socle.
    // Une borne de pool fermé n'est pas un niveau TDP établi : une réserve non observée
    // (y compris après destruction de l'armée principale) peut expliquer le déficit.
    class CalculTDPSocle {
        static COUTS_FAMILLES = HistoriqueArmees.FAMILLES.map(indices => Math.min(...indices.filter(i => !HistoriqueArmees.NON_PONDABLES.includes(i)).map(i => Commun.UNITES.TEMPS[i])));
        static minimum(tempsBase, dureeMax, maximum = Commun.TDP_MAX) {
            if (!Number.isFinite(tempsBase) || tempsBase < 0 || !Number.isFinite(dureeMax) || dureeMax < 0) return null;
            if (!Number.isFinite(maximum)) {
                for (let n = 0; n <= maximum; n++) if (tempsBase * Math.pow(0.9, n) <= dureeMax) return n;
                return null;
            }
            let gauche = 0, droite = Math.floor(maximum) + 1;
            while (gauche < droite) {
                const n = Math.floor((gauche + droite) / 2);
                if (tempsBase * Math.pow(0.9, n) <= dureeMax) droite = n;
                else gauche = n + 1;
            }
            return gauche <= maximum ? gauche : null;
        }
        static coutMinimum(a, b) {
            // Autoriser toute progression XP au sein de la famille et toute perte intermédiaire.
            // Les nouvelles unités sont évaluées au coût pondable le moins élevé de leur famille.
            // C'est une borne permissive, pas une reconstruction de la composition réellement pondue.
            const x = HistoriqueArmees.chevauchementFamilles(a, b);
            let tempsBase = 0;
            const familles = x.familles.map(f => {
                const cout = this.COUTS_FAMILLES[f.index];
                const temps = f.nouvellesNecessaires * cout;
                tempsBase += temps;
                return {...f, coutUnitaireMinimum: cout, tempsBaseMinimum: temps};
            });
            return {tempsBase, nouvellesNecessaires: x.nouvellesNecessaires, reutilisablesMaximum: x.maximum, familles};
        }
        static variants(a) {
            // Une destruction réelle ne laisse aucune unité réutilisable de cet envoi.
            return a.detruite ? [{correction: 0, apresXP: a.survivantes}] : HistoriqueArmees.variantes(a).filter(v => v.apresXP);
        }
        static comparer(a, b, lien = null, origine = []) {
            if (!CalculVASocle.valide(a) || !CalculVASocle.valide(b) || !a.exploitable || !a.survivantes ||
                a.intervalleDate[1] >= b.intervalleDate[0] || (a.envoi && a.envoi === b.envoi)) return null;
            const vol = b.nature === 'vol';
            if (vol ? b.camp !== 'att' || !Number.isSafeInteger(b.effectifMinimumVol) || b.effectifMinimumVol <= 0 : !b.exploitable || !b.initiales) return null;
            const dureeMax = (b.intervalleDate[1] - a.intervalleDate[0]) / 1000;
            const coutUnitaireMinimum = CalculVASocle.COUT_MIN;
            const ciblePrudente = vol ? null : b.initiales.map(n => Math.max(0, n - 1));
            const variantes = this.variants(a).map(v => {
                const r = vol ? {nouvellesNecessaires: Math.max(0, b.effectifMinimumVol - Commun.somme(v.apresXP)),
                    reutilisablesMaximum: Math.min(b.effectifMinimumVol, Commun.somme(v.apresXP)), familles: null} : this.coutMinimum(v.apresXP, ciblePrudente);
                return {...r, correction: v.correction, tempsBase: vol ? r.nouvellesNecessaires * coutUnitaireMinimum : r.tempsBase};
            });
            if (!variantes.length) return null;
            const meilleure = variantes.reduce((m, v) => v.tempsBase < m.tempsBase ? v : m);
            const minimum = this.minimum(meilleure.tempsBase, dureeMax);
            const poolFermeContredit = a.indicesQualification?.armeePartielleDemontree === true;
            const reconnaissance = Math.max(0, ...(lien?.variantes ?? []).flatMap(v => [v.identiques?.effectif ?? 0,
                ...v.xpCommunes.filter(x => x.verificationEC?.statut === 'compatible_modele_XP').map(x => x.effectif)]));
            const statut = poolFermeContredit ? 'pool_ferme_contredit_dans_domaine_VA' : minimum === null ? 'hors_domaine_sous_hypothese' :
                minimum === 0 ? 'pas_de_minimum_positif' : 'minimum_conditionnel';
            return {avant: a.id, apres: b.id, envoiAvant: a.envoi, envoiApres: b.envoi, origine, natureApres: b.nature,
                date: b.intervalleDate[1] + 1, intervalleAvant: a.intervalleDate.slice(), intervalleApres: b.intervalleDate.slice(), dureeMax,
                minimum, statut, poolFermeContredit, destructionEngagees: !!a.detruite,
                effectifApresMinimum: vol ? b.effectifMinimumVol : Commun.somme(ciblePrudente), effectifApresAffiche: vol ? null : b.effectif,
                reconnaissanceCompatibleMaximum: reconnaissance,
                productionMinimum: meilleure, variantes, independanteAncienTDP: true, independanteQualificationSonde: true,
                hypothese: 'aucune_reserve_hors_survivantes_source_et_ponte_integrale_apres_combat_source',
                preuveTDP: false, tempsTrajetDeduit: false, effectifsFractionnairesPrudents: !vol};
        }
        static modeleDirect(a, b, observation, evenements) {
            // Réutiliser la recherche historique des temps HB indépendants de l'EC.
            // Ne pas substituer une approximation des taux XP à sa recherche fractionnaire.
            if (b.nature === 'vol' || a.detruite || !a.combat?.survivantesAdverses || a.combat.survivantesAdverses.some(n => n > 0)) return null;
            const P = ProductionFractionnaire;
            const att = a.camp === 'att';
            const rc = {a: att ? a.initiales : a.combat.initialesAdverses, d: att ? a.combat.initialesAdverses : a.initiales,
                finAtt: att ? a.survivantes : a.combat.survivantesAdverses, finDef: att ? a.combat.survivantesAdverses : a.survivantes,
                defense: !att, apresXP: a.xpDocumentee ? a.apresXP : null};
            const cible = att ? {a: b.initiales} : {d: b.initiales};
            const bases = P.basePonte(rc, cible, a.camp);
            if (bases === null) return {statut: 'recherche_incomplete'};
            const segments = P.segmentsDepuisBases(bases);
            if (!segments.length) return {statut: 'incompatible_modele_direct'};
            const [lo, hi] = P.limitesSegments(segments);
            const minimum = this.minimum(lo, observation.dureeMax);
            // Le modèle historique de ponte complète n'est envisagé que chez soi, au même lieu.
            // Les vols et RC intercalés du socle sont des interférences possibles ; aucune hypothèse de temps plein si présents.
            const chezSoi = a.camp === 'def' && b.camp === 'def' && a.lieu === b.lieu;
            const interferences = chezSoi ? evenements.filter(e => e.id !== a.id && e.id !== b.id && CalculVASocle.valide(e) &&
                e.intervalleDate[0] <= b.intervalleDate[1] && e.intervalleDate[1] >= a.intervalleDate[0] &&
                (e.nature === 'vol' ? e.camp === 'att' : e.exploitable)).map(e => e.id) : [];
            const eligiblePonteComplete = chezSoi && !interferences.length && !observation.poolFermeContredit && lo > 0;
            const dureeMin = (b.intervalleDate[0] - a.intervalleDate[1]) / 1000;
            const centre = (dureeMin + observation.dureeMax) / 2, demi = (observation.dureeMax - dureeMin) / 2;
            const tdpPonteComplete = [], tdpPrecis = [];
            if (eligiblePonteComplete) for (let n = 0; n <= Commun.TDP_MAX; n++) {
                const facteur = Math.pow(0.9, n);
                if (!(hi * facteur - centre < -demi || lo * facteur - centre > demi) &&
                    segments.some(s => P.segmentCompatible(s, facteur, centre, demi))) tdpPonteComplete.push(n);
                // Critère de précision historique : tous les temps HB possibles à 1 s du temps observé.
                if (Math.max(Math.abs(lo * facteur - centre), Math.abs(hi * facteur - centre)) <= 1) tdpPrecis.push(n);
            }
            const tdpUniques = tdpPonteComplete.length === 1 &&
                lo * Math.pow(0.9, tdpPonteComplete[0]) >= dureeMin && hi * Math.pow(0.9, tdpPonteComplete[0]) <= observation.dureeMax ? tdpPonteComplete.slice() : [];
            return {statut: minimum === null ? 'hors_domaine_modele_direct' : 'compatible_modele_direct', minimum,
                tempsBaseMin: lo, tempsBaseMax: hi, nombreSegments: segments.length,
                dureeMin, dureeMax: observation.dureeMax, eligiblePonteComplete, interferences, tdpPonteComplete, tdpPrecis, tdpUniques,
                hypothese: 'XP_du_combat_source_et_production_sans_pertes_ni_mouvements_intermediaires',
                preuveTDP: false};
        }
        static corroborations(observations) {
            // Une observation temporelle par paire d'envois. Les variantes d'un même envoi
            // restent des alternatives, pas des confirmations indépendantes.
            const groupes = new Map();
            for (const o of observations) {
                if (!o.modeleDirect?.eligiblePonteComplete || !o.envoiAvant || !o.envoiApres) continue;
                const cle = JSON.stringify([o.envoiAvant, o.envoiApres]);
                if (!groupes.has(cle)) groupes.set(cle, []);
                groupes.get(cle).push(o);
            }
            const uniques = liste => [...new Set(liste)].sort((a, b) => a - b);
            const preuves = [...groupes.values()].map(g => {
                const niveaux = uniques(g.flatMap(o => o.modeleDirect.tdpPonteComplete));
                const precis = niveaux.filter(n => g.every(o => o.modeleDirect.tdpPrecis.includes(n)));
                const unique = niveaux.filter(n => niveaux.length === 1 && g.every(o => o.modeleDirect.tdpUniques.includes(n)));
                return {envois: [g[0].envoiAvant, g[0].envoiApres], rapports: g.map(o => [o.avant, o.apres]), niveaux, precis, unique,
                    debut: Math.min(...g.map(o => o.intervalleAvant[0])), fin: Math.max(...g.map(o => o.intervalleApres[1])), date: Math.max(...g.map(o => o.date))};
            });
            const independantes = (a, b) => a !== b && !a.envois.some(e => b.envois.includes(e)) && (a.fin < b.debut || b.fin < a.debut);
            const niveaux = [];
            for (let n = 0; n <= Commun.TDP_MAX; n++) {
                const precis = preuves.filter(p => p.precis.includes(n)), unique = preuves.filter(p => p.unique.includes(n));
                if (!precis.length && !unique.length) continue;
                const couples = precis.flatMap(a => unique.filter(b => independantes(a, b)).map(b => ({a, b, date: Math.max(a.date, b.date)})));
                couples.sort((a, b) => a.date - b.date);
                const premier = couples[0];
                niveaux.push({tdp: n, nombrePrecises: precis.length, nombreUniques: unique.length, corrobore: !!premier,
                    datePremiereCorroboration: premier?.date ?? null, preuvesPremiereCorroboration: premier ? [premier.a.rapports, premier.b.rapports] : [],
                    envoisPremiereCorroboration: premier ? [...premier.a.envois, ...premier.b.envois] : [],
                    statut: premier ? 'hypothese_ponte_complete_corroboree' : 'hypothese_ponte_complete_isolee'});
            }
            return {preuves, niveaux, statut: 'sans_consolidation_historique_automatique'};
        }
        static analyser(historique, liens = [], suites = HistoriqueArmees.suitesCombat(historique)) {
            const intermediaires = new Set(suites.keys()), nonInitiaux = new Set(suites.values());
            const combats = historique.evenements.filter(e => e.exploitable && CalculVASocle.valide(e) && e.survivantes);
            const terminaux = combats.filter(e => !intermediaires.has(e.id));
            const cibles = historique.evenements.filter(e => CalculVASocle.valide(e) && !nonInitiaux.has(e.id) &&
                (e.nature === 'vol' ? e.camp === 'att' && e.effectifMinimumVol > 0 : e.exploitable && e.initiales));
            const parId = new Map(terminaux.map(e => [e.id, e]));
            const parCible = new Map(cibles.map(e => [e.id, e]));
            const paires = new Map();
            const ajouter = (a, b, origine, lien = null) => {
                if (!a || !b || a.intervalleDate[1] >= b.intervalleDate[0] || (a.envoi && a.envoi === b.envoi)) return;
                const cle = JSON.stringify([a.id, b.id]);
                if (!paires.has(cle)) paires.set(cle, {a, b, origine: [], lien: null});
                const p = paires.get(cle);
                if (!p.origine.includes(origine)) p.origine.push(origine);
                if (lien) p.lien = lien;
            };
            // Précédent terminal strictement antérieur, hors même envoi. Ne pas imposer un ordre dans une minute.
            for (const b of cibles) {
                const avant = terminaux.filter(a => a.intervalleDate[1] < b.intervalleDate[0] && (!a.envoi || a.envoi !== b.envoi));
                const date = Math.max(-Infinity, ...avant.map(a => a.intervalleDate[0]));
                for (const a of avant) if (a.intervalleDate[0] === date) ajouter(a, b, 'precedent_terminal');
            }
            // Les rapprochements déjà disponibles complètent les transitions, sans supposer la continuité certaine.
            for (const l of liens) ajouter(parId.get(l.avant), parCible.get(l.apres), 'rapprochement_composition', l);
            const observations = [...paires.values()].flatMap(p => {
                const o = this.comparer(p.a, p.b, p.lien, p.origine);
                if (!o) return [];
                o.modeleDirect = PerformancesHistorique.mesurer('modeleFractionnairePonte', () => this.modeleDirect(p.a, p.b, o, historique.evenements));
                return [o];
            }).sort((a, b) => a.date - b.date || a.avant.localeCompare(b.avant));
            const conditionnelles = observations.filter(o => o.statut === 'minimum_conditionnel');
            return {domaine: [0, Commun.TDP_MAX], observations, corroborations: this.corroborations(observations), nombreConditionnelles: conditionnelles.length,
                nombreConfirmees: 0, minimumConfirme: null, statut: 'bornes_conditionnelles_non_consolidees',
                nombreSourcesIntermediairesExclues: intermediaires.size, nombreCiblesIntermediairesExclues: nonInitiaux.size};
        }
    }

    // Axe 5 : qualification après le calcul des contraintes, sans rétroaction
    // vers le classement VA/TDP ou transformation d'une hypothèse en preuve.
    class QualificationArmeesSocle {
        static analyser(historique, tdp) {
            const valides = historique.evenements.filter(e => CalculVASocle.valide(e) && CalculVASocle.minimumEffectifEvenement(e) > 0);
            const combats = valides.filter(e => e.exploitable && e.initiales && e.fdf > 0);
            const parId = new Map(valides.map(e => [e.id, e]));
            const continuites = historique.continuites;
            const groupes = new Map(continuites.groupesPhysiques.map(g => [g.envoiTemporel, g]));
            const internes = new Set(continuites.groupesPhysiques.flatMap(g => g.chaines.flatMap(c => c.rapports.slice(1))));
            const trajets = ContinuitesArmees.trajetsPrudents(historique, valides.filter(e => !internes.has(e.id)));
            const ruptures = continuites.phasesReconstruction.map(p => parId.get(p.rupture)).filter(Boolean);
            const partSonde = historique.parametresExperimentaux?.envois?.partSonde ?? 0.001;
            const tempsSondeMax = historique.parametresExperimentaux?.envois?.tempsSondeMax ?? Commun.SECONDES_MINUTE;
            const partImportante = 0.9; // seuil d’importance déjà employé dans qualifierEnvois
            const attMin = Math.min(...Commun.UNITES.ATT);
            const qualifications = [];
            for (const e of combats) {
                const reserve = ContinuitesArmees.preuveReserve(e, trajets);
                const fdfAutres = Commun.somme(reserve.references.map(r => {
                    const a = parId.get(r.rc);
                    return a?.nature === 'vol' ? r.minimum * attMin : a?.fdf ?? r.minimum * attMin;
                }));
                // Le maximum d'une phase présumée n'est pas le stock global.
                // Ne pas extrapoler une armée ancienne à une reconstruction.
                const rupture = ruptures.filter(r => r.intervalleDate[1] < e.intervalleDate[0])
                    .reduce((a,b) => !a || b.intervalleDate[1] > a.intervalleDate[1] ? b : a, null);
                const local = combats.filter(r => r.phase === e.phase && (!rupture || r.intervalleDate[0] > rupture.intervalleDate[1]));
                const anterieures = local.filter(r => r.intervalleDate[1] < e.intervalleDate[0]);
                const maximum = rs => rs.reduce((a,b) => !a || b.fdf > a.fdf ? b : a, null);
                const avant = maximum(anterieures);
                // Ne pas prendre une observation future au-delà de la prochaine rupture.
                const suivante = ruptures.filter(r => r.intervalleDate[0] > e.intervalleDate[1])
                    .reduce((a,b) => !a || b.intervalleDate[0] < a.intervalleDate[0] ? b : a, null);
                const retro = maximum(local.filter(r => !suivante || r.intervalleDate[0] <= suivante.intervalleDate[1]));
                const borneFDF = e.fdf + fdfAutres;
                const reference = Math.max(avant?.fdf ?? 0, borneFDF);
                const part = e.fdf / reference;
                const referenceEtablie = !!avant || fdfAutres > 0;
                const partRetro = retro ? e.fdf / retro.fdf : null;
                const phasePresumee = rupture ? continuites.phasesReconstruction.find(p => p.rupture === rupture.id) : null;
                const groupe = groupes.get(e.envoi);
                const transitions = continuites.transitions.filter(t => t.avant === e.id || t.apres === e.id);
                const q = {rc: e.id, qualificationAvant: e.qualificationEnvoi, portee: 'composition_RC_pas_envoi_global',
                    phasePresumee: rupture?.id ?? null, statutPhase: phasePresumee?.statut ?? null,
                    minimumReserveSimultanee: reserve.minimum, referencesReserve: reserve.references,
                    effectifGlobalMinimum: e.effectif + reserve.minimum, partEffectifGlobalMaximum: e.effectif / (e.effectif + reserve.minimum),
                    fdfAutresMinimum: fdfAutres, fdfGlobaleMinimum: borneFDF, partFDFGlobaleMaximum: e.fdf / borneFDF,
                    referenceFDF: reference, referenceEtablie, referenceAnterieure: avant?.id ?? null,
                    referenceFDFAnterieure: avant?.fdf ?? null, referenceRetrospective: retro?.id ?? null, partFDFRetrospective: partRetro,
                    partFDFContextuelle: part, partSonde, tempsSondeMax, partImportante,
                    faiblePartContextuelle: referenceEtablie && part <= partSonde,
                    faiblePartRetrospective: !referenceEtablie && partRetro !== null && partRetro <= partSonde,
                    armeePartielleDemontreeDansDomaine: reserve.minimum > 0, armeeCompleteDemontree: false,
                    borneGroupeTemporel: groupe?.borneMinimum ?? null, compositionNeCouvrePasMinimumGroupe: !!groupe && groupe.borneMinimum > e.effectif,
                    continuites: transitions.map(t => ({avant: t.avant, apres: t.apres, statut: t.statut, maximumReutilisableDansDomaine: t.maximumReutilisableDansDomaine})),
                    reconstruction: phasePresumee?.observations.find(o => o.rc === e.id) ?? null,
                    combatIntermediaire: internes.has(e.id), nonPondables: HistoriqueArmees.NON_PONDABLES.some(i => e.initiales[i] > 0),
                    vaPlafond: CalculVASocle.plafondBase(e, 'VA', Commun.VA_MAX), tdpPlafond: CalculVASocle.plafondBase(e, 'TDP', Commun.TDP_MAX), qualificationExperimentale: true};
                q.tempsPonteAuPlafond = q.nonPondables ? null : Commun.tempsPonte(e.initiales, q.tdpPlafond);
                q.ponteRapidePossibleDansDomaine = q.tempsPonteAuPlafond !== null && q.tempsPonteAuPlafond <= tempsSondeMax;
                qualifications.push(q);
                e.qualificationSocle = q;
            }
            // Pour la qualification uniquement, écarter les hypothèses de pool fermé
            // dont la source a des réserves démontrées par l'audit prudent RC/vol.
            const observations = (tdp?.observations ?? []).filter(o => !o.poolFermeContredit && !parId.get(o.avant)?.qualificationSocle?.armeePartielleDemontreeDansDomaine);
            const corroborees = CalculTDPSocle.corroborations(observations).niveaux.filter(o => o.corrobore);
            const minima = (historique.observationsTDP ?? []).filter(o => o.statut === 'minimum_confirme' && o.independanteQualification === true &&
                Number.isSafeInteger(o.date) && Number.isInteger(o.minimum) && o.minimum >= 0 && o.minimum <= Commun.TDP_MAX);
            for (const q of qualifications) {
                const e = parId.get(q.rc);
                const preuve = minima.filter(o => o.date <= e.intervalleDate[0] && o.minimum <= q.tdpPlafond);
                const borne = CalculVASocle.borneBase(e, 'TDP');
                // Le temps de ponte est théorique à la date du RC, pas une preuve de l'heure de production.
                q.tdpBase = borne;
                q.tdpBaseHorsDomaine = !!borne && borne.min > Commun.TDP_MAX;
                q.tdpMinimumConfirme = Math.max(borne && borne.min <= q.tdpPlafond ? borne.min : 0, ...preuve.map(o => o.minimum));
                q.tempsPonteAuMinimumConfirme = q.nonPondables ? null : Commun.tempsPonte(e.initiales, q.tdpMinimumConfirme);
                q.ponteRapideConfirmee = q.tempsPonteAuMinimumConfirme !== null && q.tempsPonteAuMinimumConfirme <= tempsSondeMax;
                q.tdpCorroboresAnterieurs = q.nonPondables ? [] : corroborees.filter(o => o.datePremiereCorroboration <= e.intervalleDate[0] && o.tdp <= q.tdpPlafond &&
                    Commun.tempsPonte(e.initiales, o.tdp) <= tempsSondeMax).map(o => ({tdp: o.tdp, date: o.datePremiereCorroboration, preuves: o.preuvesPremiereCorroboration}));
                q.ponteRapideSousHypotheseCorroboree = q.tdpCorroboresAnterieurs.length > 0;
                // Ne qualifier que la composition initiale d'une attaque, jamais un
                // état intermédiaire d'invasion, ni un minimum de vol inconnu.
                const attaqueInitiale = e.camp === 'att' && !q.combatIntermediaire;
                const importante = q.referenceEtablie ? q.partFDFContextuelle >= partImportante : q.partFDFRetrospective !== null && q.partFDFRetrospective >= partImportante;
                let statut = 'indetermine';
                if (attaqueInitiale && q.faiblePartContextuelle && q.ponteRapideConfirmee) statut = 'sonde_probable';
                else if (attaqueInitiale && q.faiblePartContextuelle && q.ponteRapideSousHypotheseCorroboree) statut = 'sonde_probable_conditionnelle';
                else if (attaqueInitiale && q.faiblePartContextuelle && q.ponteRapidePossibleDansDomaine) statut = 'sonde_possible';
                else if (importante) statut = q.armeePartielleDemontreeDansDomaine ? 'armee_importante_partielle' : 'armee_importante_observee';
                else if (q.armeePartielleDemontreeDansDomaine) statut = 'armee_partielle_observee';
                q.statut = statut;
                q.faiblePartSansPonteRapide = attaqueInitiale && q.faiblePartContextuelle && !q.ponteRapidePossibleDansDomaine;
                q.statutCompletude = q.armeePartielleDemontreeDansDomaine ? 'completude_exclue_dans_domaine' : 'completude_indeterminee';
                // La qualification finale est affichée et exportée, mais le bilan
                // historique VA/TDP calculé en amont reste inchangé à cette étape.
                e.qualificationEnvoi = statut;
            }
            const vols = valides.filter(e => e.nature === 'vol').map(e => {
                const associes = combats.filter(c => c.envoi === e.envoi && c.date === e.date);
                const intervalle = [Math.min(e.intervalleDate[0], ...associes.map(c => c.intervalleDate[0])),
                    Math.max(e.intervalleDate[1], ...associes.map(c => c.intervalleDate[1]))];
                const r = ContinuitesArmees.preuveReserve({...e, intervalleDate: intervalle}, trajets);
                // Une borne de vol ne permet ni de calculer la FDF exacte ni de
                // qualifier une sonde ou l'intégralité d'un envoi.
                return {rc: e.id, minimumVol: e.effectifMinimumVol, minimumAutres: r.minimum, intervallePrudent: intervalle,
                    effectifGlobalMinimum: e.effectifMinimumVol + r.minimum, referencesReserve: r.references,
                    statut: 'composition_inconnue_minimum_seul', armeeCompleteDemontree: false};
            });
            const compte = {};
            for (const q of qualifications) compte[q.statut] = (compte[q.statut] ?? 0) + 1;
            return {version: 1, compte, nombreRC: qualifications.length, vols,
                nombreObservationsTDPExcluesPourQualification: (tdp?.observations ?? []).length - observations.length,
                statut: 'qualification_contextuelle_sans_classement'};
        }
    }

    // Complément du socle : les identifiants temporels restent disponibles pour
    // l'ancien moteur. Les chaînes physiques, bornes et qualifications ci-dessous
    // ne dépendent pas d'une identité supposée à partir d'une minute ou d'un post.
    class SoclePhysique {
        static victoireAttaque(e) {
            return e.camp === 'att' && !e.detruite &&
                ['Attaque gagnée', 'Défense perdue'].includes(e.combat?.issueAuteur);
        }
        static retourLoge(e) {
            return e.lieu === 'Loge' && this.victoireAttaque(e);
        }
        static trajetMs(e, va = Commun.VA_MAX) {
            return CalculVASocle.distanceValide(e) ? CalculTempsTrajet.tempsDepuisDistance(va, e.distance) * 1000 : null;
        }
        static finRetourCertain(e) {
            const debut = e.intervalleDate[0];
            const finDomaine = debut + this.trajetMs(e) - 1;
            const borne = CalculVASocle.borneBase(e, 'VA');
            const plafond = CalculVASocle.plafondBase(e, 'VA', Commun.VA_MAX);
            if (!borne || plafond === Commun.VA_MAX || !e.contraintesBase?.VA?.apres) return finDomaine;
            // Avant le relevé suivant, un rappel est soit non lancé, soit effectué
            // avec une VA au plus égale au niveau observé. Après, pas d'extrapolation.
            const finBase = Math.min(e.contraintesBase.VA.apres.date - 1, debut + this.trajetMs(e, plafond) - 1);
            return Math.max(finDomaine, finBase);
        }
        static chaines(h, es, parId) {
            const suites = HistoriqueArmees.suitesCombat(h);
            for (const [a,b] of suites) if (!this.victoireAttaque(parId.get(a))) suites.delete(a);
            const internes = new Set(suites.values());
            const chaines = [];
            for (const e of es.filter(e => e.exploitable && e.initiales && !internes.has(e.id))) {
                const rapports = [e.id];
                while (suites.has(rapports.at(-1))) rapports.push(suites.get(rapports.at(-1)));
                const fin = parId.get(rapports.at(-1));
                const id = `physique:${e.id}`;
                const c = {id, groupeTemporel: e.envoi ?? null, entree:e.id, sortie:fin.id, rapports,
                    camp:e.camp, cible:Commun.norm(e.cible), lieu:e.lieu,
                    effectif:e.effectif, fdf:e.fdf, detruite:fin.detruite,
                    statut:e.camp==='def'?'composition_defensive_pas_envoi':rapports.length > 1 ? 'invasion_presumee' : 'composition_isolee_envoi_presume',
                    retourLoge:this.retourLoge(fin)};
                chaines.push(c);
                for (const r of rapports) parId.get(r).envoiPhysique = id;
            }
            return {chaines, internes};
        }
        static intervalleVolPrudent(e, es) {
            if(e.nature!=='vol') return e.intervalleDate;
            const associes=es.filter(r=>r.exploitable&&r.camp==='att'&&r.nature!=='vol'&&r.envoi===e.envoi&&r.date===e.date&&Commun.norm(r.cible)===Commun.norm(e.cible));
            return [Math.min(e.intervalleDate[0],...associes.map(r=>r.intervalleDate[0])),Math.max(e.intervalleDate[1],...associes.map(r=>r.intervalleDate[1]))];
        }
        static trajets(h, chaines, es, parId) {
            const ts = [];
            for (const c of chaines) {
                const a = parId.get(c.entree), b = parId.get(c.sortie);
                if (a.camp !== 'att') continue;
                const t = CalculVASocle.trajetCertainEffectif(a);
                if (t) ts.push({...t, physique:c.id, type:'aller_RC', lieu:a.lieu, fdfMinimum:a.fdf});
                if (!this.retourLoge(b) || this.trajetMs(b) === null) continue;
                const variantes = HistoriqueArmees.variantes(b).filter(v => v.apresXP);
                if (!variantes.length) continue;
                const minimum = Math.min(...variantes.map(v => Commun.somme(v.apresXP)));
                const fdfMinimum = Math.min(...variantes.map(v => HistoriqueArmees.fdf(v.apresXP)));
                // Le rappel peut être différé. Même un rappel instantané ne peut
                // rendre les survivantes disponibles avant le trajet le plus court.
                const debut = b.intervalleDate[1]+1;
                const fin = this.finRetourCertain(b);
                if (minimum > 0 && debut <= fin) ts.push({rc:b.id, envoi:b.envoi, physique:c.id, cible:c.cible, lieu:'Loge', minimum,
                    fdfMinimum, debut, fin, type:'indisponibilite_apres_victoire_Loge'});
            }
            for (const e of es.filter(e => e.nature === 'vol')) {
                const t = ContinuitesArmees.trajetsPrudents(h,[e])[0];
                if (t) ts.push({...t, physique:null, type:'aller_vol_minimum_agrege', lieu:null, fdfMinimum:t.minimum*Math.min(...Commun.UNITES.ATT)});
            }
            return ts;
        }
        static distincts(a,b,parId) {
            if (a.physique && a.physique === b.physique) return false;
            if (a.cible !== b.cible) return true;
            // Même cible : ne pas cumuler un vol avec un RC faute d'identité
            // démontrée. Pour deux chaînes de RC, rechercher une impossibilité
            // de continuité plutôt que leur seule proximité temporelle.
            if (!a.physique || !b.physique) return false;
            const ea=parId.get(a.rc), eb=parId.get(b.rc);
            if(a.type==='indisponibilite_apres_victoire_Loge'&&b.type==='aller_RC') return ea.intervalleDate[1]<eb.intervalleDate[0];
            if(b.type==='indisponibilite_apres_victoire_Loge'&&a.type==='aller_RC') return eb.intervalleDate[1]<ea.intervalleDate[0];
            if(a.type!=='aller_RC'||b.type!=='aller_RC') return false;
            if(ea.intervalleDate[1]<eb.intervalleDate[0]&&ea.detruite) return true;
            if(eb.intervalleDate[1]<ea.intervalleDate[0]&&eb.detruite) return true;
            if(ea.date!==eb.date||a.lieu!==b.lieu) return false;
            const possible=(x,y)=>!x.detruite && HistoriqueArmees.variantes(x).some(v=>v.apresXP&&
                Commun.somme(v.apresXP)===y.effectif&&HistoriqueArmees.profilReutilisation(v,y.initiales)?.maximumDirect===y.effectif);
            // En cas d'ambiguïté sur une succession de combats au même lieu,
            // ne pas affirmer deux armées. Deux destructions sont distinctes.
            return !possible(ea,eb)&&!possible(eb,ea);
        }
        static selection(ts, parId) {
            const retenus = [];
            // Borne conservative : sous-ensemble pairwise distinct, jamais une
            // somme de toutes les observations d'une minute. Pas d'optimalité revendiquée.
            for (const t of [...ts].sort((a,b)=>b.minimum-a.minimum || a.rc.localeCompare(b.rc))) {
                if (retenus.every(r=>this.distincts(r,t,parId))) retenus.push(t);
            }
            return retenus;
        }
        static reserve(e, ts, parId) {
            const [lo,hi]=e.intervalleDate;
            const candidat = {rc:e.id, physique:e.envoiPhysique, cible:Commun.norm(e.cible), lieu:e.lieu, type:e.nature==='vol'?'aller_vol_minimum_agrege':'aller_RC'};
            const distincts = ts.filter(t => t.debut<=lo && t.fin>=hi && (!e.envoiPhysique || t.physique!==e.envoiPhysique) &&
                t.rc!==e.id && (e.camp==='def' || this.distincts(candidat,t,parId)));
            // Un vol sans identifiant physique n'est pas assimilé à un autre vol.
            const refs=this.selection(distincts,parId);
            return {minimum:Commun.somme(refs.map(t=>t.minimum)),fdfMinimum:Commun.somme(refs.map(t=>t.fdfMinimum)),references:refs.map(t=>({...t,intervalleTrajetCertain:[t.debut,t.fin]}))};
        }
        static simultaneiteEnvoi(e, ts, parId) {
            const propre=ts.find(t=>t.rc===e.id && t.type.startsWith('aller_'));
            if (!propre) return {minimum:0,fdfMinimum:0,instant:null,references:[]};
            const autres=ts.filter(t=>this.distincts(propre,t,parId) && t.debut<=propre.fin && t.fin>=propre.debut);
            let meilleur={minimum:0,fdfMinimum:0,instant:null,references:[]};
            for (const instant of [propre.debut,...autres.map(t=>Math.max(propre.debut,t.debut))]) {
                const refs=this.selection(autres.filter(t=>t.debut<=instant&&instant<=t.fin),parId);
                const minimum=Commun.somme(refs.map(t=>t.minimum));
                if(minimum>meilleur.minimum) meilleur={minimum,fdfMinimum:Commun.somme(refs.map(t=>t.fdfMinimum)),instant,references:refs};
            }
            return meilleur;
        }
        static disponibilite(a,b) {
            if (a.detruite) return {statut:'troupes_detruites',impossible:true};
            if (a.intervalleDate[1]>=b.intervalleDate[0]) return {statut:'ordre_non_etabli',impossible:false};
            const retour = this.retourLoge(a), aller=b.camp==='att';
            if (!retour && !aller) return {statut:'trajet_non_evaluable',impossible:false};
            if ((retour && this.trajetMs(a)===null)||(aller && this.trajetMs(b)===null)) return {statut:'trajet_non_evaluable',impossible:false};
            const disponible=b.intervalleDate[1]-a.intervalleDate[0];
            const duree=va=>(retour?this.trajetMs(a,va):0)+(aller?this.trajetMs(b,va):0);
            const max=CalculVASocle.plafondBase(b,'VA',Commun.VA_MAX);
            let va=0;
            while (va<=max && duree(va)>disponible) va++;
            return {statut:va>max?'trajet_impossible_dans_domaine':'trajet_possible_dans_domaine',impossible:va>max,
                minimumVAConditionnel:va<=max?va:null, vaMaxTeste:max, disponibleMs:disponible, retourLoge:retour};
        }
        static transitions(chaines,parId) {
            const sorties=chaines.map(c=>parId.get(c.sortie));
            const transitions=[];
            for (const c of chaines) {
                const b=parId.get(c.entree);
                const precedents=sorties.filter(a=>a.envoiPhysique!==c.id && a.intervalleDate[1]<b.intervalleDate[0]);
                const date=Math.max(-Infinity,...precedents.map(a=>a.intervalleDate[1]));
                for (const a of precedents.filter(x=>x.intervalleDate[1]===date)) {
                    const x=CalculVASocle.chevauchementCompositions(a,b);
                    if (!x) continue;
                    const d=this.disponibilite(a,b);
                    const variantes=CalculTDPSocle.variants(a).map(v=>CalculTDPSocle.coutMinimum(d.impossible?b.initiales.map(()=>0):v.apresXP,b.initiales.map(n=>Math.max(0,n-1))));
                    const production=variantes.reduce((m,v)=>!m||v.tempsBase<m.tempsBase?v:m,null);
                    const dureeMaxMs=Math.max(0,b.intervalleDate[1]-a.intervalleDate[0]-(b.camp==='att'?(this.trajetMs(b,CalculVASocle.plafondBase(b,'VA',Commun.VA_MAX))??0):0));
                    transitions.push({avant:a.id,apres:b.id,physiqueAvant:a.envoiPhysique,physiqueApres:c.id,
                        maximumDirect:d.impossible?0:x.maximumDirect,maximumHistorique:d.impossible?0:x.maximum,
                        disponibilite:d,preuveReutilisation:false,
                        productionConditionnelle:production?{...production,dureeMaxMs,
                            tdpMaxTeste:CalculVASocle.plafondBase(b,'TDP',Commun.TDP_MAX),
                            compatiblePonteSeule:production.tempsBase*Math.pow(0.9,CalculVASocle.plafondBase(b,'TDP',Commun.TDP_MAX))*1000<=dureeMaxMs,
                            hypothese:'aucune_reserve_hors_troupes_reutilisables',preuvePonte:false}:null});
                }
            }
            return transitions;
        }
        static transitionsVols(chaines, es, parId) {
            const vols=es.filter(e=>e.nature==='vol').map(e=>({...e,intervalleDate:this.intervalleVolPrudent(e,es)}));
            const sorties=chaines.map(c=>parId.get(c.sortie));
            const entrees=chaines.map(c=>parId.get(c.entree));
            const transitions=new Map();
            const ajouter=(a,b)=>{
                if(!a||!b||a.id===b.id||a.intervalleDate[1]>=b.intervalleDate[0]) return;
                const cle=JSON.stringify([a.id,b.id]);
                if(transitions.has(cle)) return;
                const d=this.disponibilite(a,b);
                const avantVol=a.nature==='vol',apresVol=b.nature==='vol';
                const minimumDestination=CalculVASocle.minimumEffectifEvenement(b);
                const survivantes=avantVol?null:CalculVASocle.survivantesMax(a);
                const plafondSource=d.impossible?0:survivantes;
                const complement=plafondSource===null?null:Math.max(0,minimumDestination-plafondSource);
                transitions.set(cle,{avant:a.id,apres:b.id,physiqueAvant:a.envoiPhysique,physiqueApres:b.envoiPhysique,
                    intervalleAvant:a.intervalleDate,intervalleApres:b.intervalleDate,minimumSource:CalculVASocle.minimumEffectifEvenement(a),
                    minimumDestination,sourceMinimumSeul:avantVol,destinationMinimumSeul:apresVol,
                    plafondReutilisationSource:plafondSource,complementMinimumSiPoolFerme:complement,
                    disponibilite:d,preuveReutilisation:false});
            };
            const plusProches=(liste,v,avant)=>{
                const admissibles=liste.filter(e=>e.id!==v.id&&(avant?e.intervalleDate[1]<v.intervalleDate[0]:v.intervalleDate[1]<e.intervalleDate[0]));
                if(!admissibles.length) return [];
                const bord=avant?Math.max(...admissibles.map(e=>e.intervalleDate[1])):Math.min(...admissibles.map(e=>e.intervalleDate[0]));
                return admissibles.filter(e=>(avant?e.intervalleDate[1]:e.intervalleDate[0])===bord);
            };
            for(const v of vols) {
                for(const a of [...plusProches(sorties,v,true),...plusProches(vols,v,true)]) ajouter(a,v);
                for(const b of [...plusProches(entrees,v,false),...plusProches(vols,v,false)]) ajouter(v,b);
            }
            return [...transitions.values()];
        }
        static phases(chaines,parId,ruptures, reserves, simultanes, destructions, transitions, cache = {liens: new Map(), pertes: new Map()}) {
            const groupes=new Map(), phasesParRC = new Map();
            const phaseDe = e => {
                if (!phasesParRC.has(e.id)) phasesParRC.set(e.id, ruptures.filter(r => r.intervalleDate[1] < e.intervalleDate[0]).at(-1)?.id ?? null);
                return phasesParRC.get(e.id);
            };
            for (const c of chaines) {
                const e=parId.get(c.entree), cle=JSON.stringify([e.phase,phaseDe(e)]);
                if (!groupes.has(cle)) groupes.set(cle,[]);
                groupes.get(cle).push(c);
            }
            const resultats=[], totales=new Map(), ref=new Map();
            const parSortie=new Map(chaines.map(c=>[c.sortie,c]));
            const adj=new Map();
            const liens=[];
            for (const t of transitions) {
                const a=parId.get(t.avant),b=parId.get(t.apres), c=parSortie.get(a.id);
                if (!c || a.detruite || t.disponibilite.impossible || t.maximumDirect!==b.effectif ||
                    reserves.get(c.entree)?.minimum || reserves.get(b.id)?.minimum || simultanes.get(c.entree)?.minimum || simultanes.get(b.id)?.minimum || phaseDe(a)!==phaseDe(b) || a.phase!==b.phase) continue;
                // Une seule évolution XP, conservation intégrale des survivantes,
                // et composition exacte ou compatible avec un taux XP commun.
                if (!cache.liens.has(t)) cache.liens.set(t, HistoriqueArmees.variantes(a).some(v => v.apresXP && Commun.somme(v.apresXP) === b.effectif &&
                    (HistoriqueArmees.egales(v.apresXP, b.initiales) || v.xp === 'non_documentee' &&
                    HistoriqueArmees.comparaisonComposition(v.apresXP, b.initiales).xpCommunes.some(x => x.effectif === b.effectif))));
                if (cache.liens.get(t)) liens.push({avant:c.entree,apres:b.id,sortie:a.id});
            }
            // Un lien concurrent ne propage pas une hypothèse d'armée totale.
            const sorties = new Map(), entrees = new Map();
            for (const l of liens) {
                sorties.set(l.avant, (sorties.get(l.avant) ?? 0) + 1);
                entrees.set(l.apres, (entrees.get(l.apres) ?? 0) + 1);
            }
            for (const l of liens.filter(l => sorties.get(l.avant) === 1 && entrees.get(l.apres) === 1)) {
                for (const [a,b] of [[l.avant,l.apres],[l.apres,l.avant]]) {
                    if (!adj.has(a)) adj.set(a,[]);
                    adj.get(a).push(b);
                }
            }
            for (const [cle,cs] of groupes) {
                cs.sort((a,b)=>parId.get(a.entree).intervalleDate[0]-parId.get(b.entree).intervalleDate[0] || a.id.localeCompare(b.id));
                const maximumRC=cs.flatMap(c=>c.rapports).map(id=>parId.get(id)).reduce((a,b)=>!a||b.fdf>a.fdf?b:a,null);
                const maximum=maximumRC.fdf;
                const ancres=cs.filter(c=>c.rapports.some(id=>parId.get(id).fdf===maximum) && !c.rapports.some(id=>reserves.get(id)?.minimum) && !simultanes.get(c.entree)?.minimum);
                const ensemble=new Set(cs.map(c=>c.entree));
                const file=ancres.map(c=>({id:c.entree,ancre:c.entree}));
                for (let i=0;i<file.length;i++) {
                    const x=file[i];
                    if (totales.has(x.id)||!ensemble.has(x.id)||reserves.get(x.id)?.minimum||simultanes.get(x.id)?.minimum) continue;
                    const c=cs.find(c=>c.entree===x.id);
                    if (c.rapports.some(id=>reserves.get(id)?.minimum)) continue;
                    const d=destructions.find(d=>d.rc===c.sortie);
                    if (d?.destructionGlobaleExclueDansDomaine) continue;
                    totales.set(x.id,{ancre:x.ancre,origine:x.id===x.ancre?'maximum_FDF_phase':'continuite_integrale_directe_compatible',
                        statut:d?.incompatiblePonteSeule?'armee_principale_presumee_zero_ponte_contredit':'armee_totale_presumee',preuve:false});
                    for (const b of adj.get(x.id)??[]) if (!totales.has(b)) file.push({id:b,ancre:x.ancre});
                }
                // Bilan conditionnel, pas un stock connu. Au sein d'une minute
                // l'ordre est inconnu : observations d'abord, puis les pertes
                // distinctes documentées. Le bilan ne crée aucune unité et ne
                // transforme pas un apport non expliqué en preuve de ponte.
                let stock=0, maximumAnterieur=0, source=null, origine=null, avant=null, pertes=0, gains=0;
                let details=null;
                const minutes=new Map();
                for(const c of cs) for(const id of c.rapports) {
                    const e=parId.get(id);
                    if(!minutes.has(e.date)) minutes.set(e.date,[]);
                    minutes.get(e.date).push(e);
                }
                const bilans=[];
                for(const [,es] of [...minutes].sort((a,b)=>a[0]-b[0])) {
                    for(const e of es) {
                        const r=reserves.get(e.id),sim=simultanes.get(e.id);
                        const valeur=Math.max(stock,e.fdf+(r?.fdfMinimum??0),e.fdf+(sim?.fdfMinimum??0));
                        ref.set(e.id,{valeur,referenceAnterieure:source,stockPresumeAnterieur:stock,
                            maximumFDFAnterieur:maximumAnterieur,origine,dateReference:avant,
                            pertesFDFEstimees:pertes,gainXPCredite:gains,dernierBilan:details,
                            referenceEtablie:stock>0||!!r?.minimum||!!sim?.minimum,
                            phasePresumee:JSON.parse(cle)[1],maximumFDFPhase:maximum,maximumRCPhase:maximumRC.id,preuveStockGlobal:false,
                            hypothese:'pertes_documentees_non_compensees_XP_non_documentee_non_creditee'});
                    }
                    const borneObservee=Math.max(...es.map(e=>e.fdf+(reserves.get(e.id)?.fdfMinimum??0)));
                    const apport=Math.max(0,borneObservee-stock);
                    const stockAvant=Math.max(stock,borneObservee);
                    const rapportsPertes=[];
                    let perdu=0, gain=0, gainPossible=0;
                    for(const e of es) {
                        if (!cache.pertes.has(e)) {
                            const perte = Math.max(0, e.fdf - e.fdfSurvivantes);
                            let xp = 0, xpPossible = 0;
                            if (!e.detruite) {
                                const nominale = HistoriqueArmees.variantes(e).find(v => v.apresXP && v.correction === 0);
                                if (nominale?.xp === 'documentee') xp = Math.max(0, HistoriqueArmees.fdf(nominale.apresXP) - e.fdfSurvivantes);
                                else if (nominale) xpPossible = Math.max(0, Commun.somme(nominale.apresXP.map((n, k) =>
                                    n * Math.max(0, (Commun.UNITES.ATT[Commun.UNITES.EVOLUTION[k]] ?? 0) - Commun.UNITES.ATT[k]))));
                            }
                            cache.pertes.set(e, {perte, xp, xpPossible});
                        }
                        const {perte, xp, xpPossible} = cache.pertes.get(e);
                        perdu+=perte;gain+=xp;gainPossible+=xpPossible;
                        if(perte||xp||xpPossible) rapportsPertes.push({rc:e.id,perteFDF:perte,gainXPDocumente:xp,gainXPDirectPossible:xpPossible});
                    }
                    const stockApres=Math.max(0,stockAvant-perdu+gain);
                    const bilan={date:es[0].date,rapports:es.map(e=>e.id),stockAvantObserveConditionnel:stockAvant,
                        borneFDFObservee:borneObservee,apportFDFNonAttribue:apport,pertesFDF:perdu,gainXPDocumente:gain,
                        gainXPDirectPossibleNonCredite:gainPossible,stockApresConditionnel:stockApres,
                        deficitSousHypothese:Math.max(0,perdu-gain-stockAvant),rapportsPertes,preuveStockGlobal:false};
                    bilans.push(bilan);
                    if(stockApres!==stock||perdu||gain) {
                        source=es.reduce((a,b)=>b.fdf>a.fdf?b:a).id;
                        avant=Math.max(...es.map(e=>e.intervalleDate[1]));
                        pertes=perdu;gains=gain;details=bilan;
                        origine=stockApres<stockAvant?'bilan_pertes_XP_hypothese_stock':apport?'apport_observe_non_attribue':'bilan_XP_hypothese_stock';
                    }
                    stock=stockApres;
                    maximumAnterieur=Math.max(maximumAnterieur,...es.map(e=>e.fdf));
                }
                resultats.push({phase:JSON.parse(cle),maximumFDF:maximum,ancres:ancres.map(c=>c.entree),
                    totalPresume:cs.filter(c=>totales.has(c.entree)).map(c=>c.entree),bilans});
            }
            return {phases:resultats,totales,ref,liens};
        }
        static analyser(h,tdp) {
            const es=h.evenements.filter(e=>CalculVASocle.valide(e) && CalculVASocle.minimumEffectifEvenement(e)>0);
            const parId=new Map(es.map(e=>[e.id,e]));
            for (const e of h.evenements) {
                e.groupeTemporel=e.envoi??null;e.envoiPhysique=null;
                e.observationTemporelle=e.intervalleDate&&e.attaquant&&e.cible?JSON.stringify([Commun.norm(e.attaquant),Commun.norm(e.cible),e.date]):null;
            }
            const {chaines,internes}=this.chaines(h,es,parId);
            const chronoDisponibilite = PerformancesHistorique.debut('continuitesDisponibilite');
            const ts=this.trajets(h,chaines,es,parId);
            const reserves=new Map(es.filter(e=>e.exploitable).map(e=>[e.id,this.reserve(e,ts,parId)]));
            const simultanes=new Map(chaines.filter(c=>c.camp==='att').map(c=>[c.entree,this.simultaneiteEnvoi(parId.get(c.entree),ts,parId)]));
            const transitions=this.transitions(chaines,parId);
            const ruptures=h.continuites.phasesReconstruction.map(p=>parId.get(p.rupture)).filter(Boolean).sort((a,b)=>a.date-b.date);
            const rupturesOrigine=new Map(ruptures.map(e=>[e.id,'rupture_candidate_anterieure']));
            const transitionsVols=this.transitionsVols(chaines,es,parId);
            PerformancesHistorique.fin(chronoDisponibilite);
            const entrees=[...chaines.map(c=>parId.get(c.entree)),...es.filter(e=>e.nature==='vol').map(e=>({...e,intervalleDate:this.intervalleVolPrudent(e,es)}))].sort((a,b)=>a.intervalleDate[0]-b.intervalleDate[0]);
            // Données stables pendant la recherche des frontières. Invalidation
            // de l'audit d'une destruction uniquement si sa prochaine rupture change.
            const cacheCibles = new Map(), cacheAudits = new Map(), cachePhases = {liens: new Map(), pertes: new Map()};
            const auditer=()=>{
                const reconstructions=[];
                const destructions=h.continuites.destructions.map(d=>{
                    const e=parId.get(d.rc),r=reserves.get(d.rc)??{minimum:0,references:[]};
                    const prochaine=ruptures.find(x=>x.intervalleDate[0]>e.intervalleDate[1]);
                    let audit = cacheAudits.get(e.id);
                    if (!audit || audit.prochaine !== prochaine) {
                        const observations = entrees.filter(b => b.intervalleDate[0] > e.intervalleDate[1] &&
                            (!prochaine || b.id === prochaine.id || b.intervalleDate[1] < prochaine.intervalleDate[0]) &&
                            (!b.envoiPhysique || b.envoiPhysique !== e.envoiPhysique)).map(b => ContinuitesArmees.reconstruction(e, b, cacheCibles)).filter(Boolean);
                        audit = {prochaine, observations, incompatibles: observations.filter(o => o.incompatiblePonteSeule)};
                        cacheAudits.set(e.id, audit);
                    }
                    const {observations, incompatibles} = audit;
                    if(rupturesOrigine.has(e.id)) reconstructions.push({rupture:e.id,prochaineRupture:prochaine?.id??null,
                        statut:rupturesOrigine.get(e.id),effectifInitialGlobalMinimum:r.minimum,reconstructionDepuisZeroDemontree:false,observations});
                    return {rc:d.rc,candidateArmeePrincipale:d.candidateArmeePrincipale||rupturesOrigine.has(e.id),reserve:r,
                        destructionGlobaleExclueDansDomaine:r.minimum>0,incompatiblePonteSeule:incompatibles.length>0,
                        premiereIncompatible:incompatibles[0]??null,nombreObservationsApres:observations.length,nombreIncompatiblesPonteSeule:incompatibles.length,
                        preuveGlobale:false};
                });
                return {reconstructions,destructions};
            };
            let {reconstructions,destructions}=PerformancesHistorique.mesurer('reconstructionPhases', auditer);
            let modele=PerformancesHistorique.mesurer('reconstructionPhases', () => this.phases(chaines,parId,ruptures,reserves,simultanes,destructions,transitions,cachePhases));
            // Nouvelle hypothèse de segmentation : une armée totale présumée
            // détruite, avec observations ultérieures et sans contradiction
            // du scénario de ponte seule. Une phase ne devient jamais certaine.
            // Ajouter au plus une frontière par passe pour éviter de s'appuyer
            // sur une segmentation devenue obsolète. La boucle est bornée par
            // le nombre de destructions distinctes.
            for(let i=0;i<destructions.length;i++) {
                const nouvelles=destructions.filter(d=>!rupturesOrigine.has(d.rc)&&!d.destructionGlobaleExclueDansDomaine&&
                    !d.incompatiblePonteSeule&&d.nombreObservationsApres>0&&
                    modele.totales.get(chaines.find(c=>c.sortie===d.rc)?.entree)?.statut==='armee_totale_presumee');
                if(!nouvelles.length) break;
                nouvelles.sort((a,b)=>parId.get(a.rc).date-parId.get(b.rc).date);
                const d=nouvelles[0];ruptures.push(parId.get(d.rc));ruptures.sort((a,b)=>a.date-b.date);
                rupturesOrigine.set(d.rc,'rupture_totale_presumee_non_contredite');
                ({reconstructions,destructions}=PerformancesHistorique.mesurer('reconstructionPhases', auditer));
                modele=PerformancesHistorique.mesurer('reconstructionPhases', () => this.phases(chaines,parId,ruptures,reserves,simultanes,destructions,transitions,cachePhases));
            }
            const chronoQualification = PerformancesHistorique.debut('qualificationArmees');
            const observations=(tdp?.observations??[]).filter(o=>!o.poolFermeContredit && !reserves.get(o.avant)?.minimum);
            const corroborees=CalculTDPSocle.corroborations(observations).niveaux.filter(o=>o.corrobore);
            const compte={};
            for (const e of es.filter(e=>e.qualificationSocle)) {
                const q=e.qualificationSocle,r=reserves.get(e.id), ref=modele.ref.get(e.id), totale=modele.totales.get(e.id)??null;
                q.qualificationVersion31=q.statut;
                q.envoiPhysique=e.envoiPhysique;q.groupeTemporel=e.groupeTemporel;q.observationTemporelle=e.observationTemporelle;
                q.simultaneiteEnTrajet=simultanes.get(e.id)??null;
                q.envoiPartielEnTrajetDansDomaine=(q.simultaneiteEnTrajet?.minimum??0)>0;
                q.portee='composition_RC_distincte_groupe_temporel';q.combatIntermediaire=internes.has(e.id);
                q.minimumReserveSimultanee=r.minimum;q.referencesReserve=r.references;
                q.effectifGlobalMinimum=e.effectif+r.minimum;q.partEffectifGlobalMaximum=e.effectif/q.effectifGlobalMinimum;
                q.fdfAutresMinimum=r.fdfMinimum;q.fdfGlobaleMinimum=e.fdf+r.fdfMinimum;q.partFDFGlobaleMaximum=e.fdf/q.fdfGlobaleMinimum;
                q.armeePartielleDemontreeDansDomaine=r.minimum>0;
                q.referenceEvolutive=ref??null;
                q.continuites=transitions.filter(t=>t.avant===e.id||t.apres===e.id).map(t=>({avant:t.avant,apres:t.apres,statut:t.disponibilite.statut,maximumReutilisableDansDomaine:t.maximumHistorique}));
                if(ref){q.phasePresumee=ref.phasePresumee;q.statutPhase=rupturesOrigine.get(ref.phasePresumee)??null;q.reconstruction=reconstructions.find(p=>p.rupture===ref.phasePresumee)?.observations.find(o=>o.rc===e.id)??null;}
                if(ref){q.referenceRetrospective=ref.maximumRCPhase;q.partFDFRetrospective=e.fdf/ref.maximumFDFPhase;
                    q.faiblePartRetrospective=!ref.referenceEtablie&&q.partFDFRetrospective<=q.partSonde;
                    q.referenceFDF=ref.valeur;q.referenceEtablie=ref.referenceEtablie;q.referenceAnterieure=ref.referenceAnterieure;q.referenceFDFAnterieure=ref.stockPresumeAnterieur||null;q.partFDFContextuelle=e.fdf/ref.valeur;}
                else {q.referenceFDF=Math.max(q.referenceFDF,q.fdfGlobaleMinimum);q.partFDFContextuelle=e.fdf/q.referenceFDF;}
                q.faiblePartContextuelle=q.referenceEtablie && q.partFDFContextuelle<=q.partSonde;
                q.tdpCorroboresAnterieurs=q.nonPondables?[]:corroborees.filter(o=>o.datePremiereCorroboration<=e.intervalleDate[0] && o.tdp<=q.tdpPlafond && Commun.tempsPonte(e.initiales,o.tdp)<=q.tempsSondeMax).map(o=>({tdp:o.tdp,date:o.datePremiereCorroboration,preuves:o.preuvesPremiereCorroboration}));
                q.ponteRapideSousHypotheseCorroboree=q.tdpCorroboresAnterieurs.length>0;
                q.armeeTotalePresumee=totale;
                q.statutCompletude=r.minimum?'completude_exclue_dans_domaine':totale?.statut??'completude_indeterminee';
                const attaque=e.camp==='att'&&!q.combatIntermediaire;
                const importante=q.referenceEtablie?q.partFDFContextuelle>=q.partImportante:q.partFDFRetrospective!==null&&q.partFDFRetrospective>=q.partImportante;
                const importanteSansBilan=ref?e.fdf/Math.max(ref.maximumFDFAnterieur,e.fdf+r.fdfMinimum,e.fdf+(q.simultaneiteEnTrajet?.fdfMinimum??0))>=q.partImportante:importante;
                q.importanceConditionnelleAuBilan=importante&&!importanteSansBilan;
                let statut='indetermine';
                if(totale && !r.minimum) statut=totale.statut;
                else if(attaque && q.faiblePartContextuelle && q.ponteRapideConfirmee) statut='sonde_probable';
                else if(attaque && q.faiblePartContextuelle && q.ponteRapideSousHypotheseCorroboree) statut='sonde_probable_conditionnelle';
                else if(attaque && q.faiblePartContextuelle && q.ponteRapidePossibleDansDomaine) statut='sonde_possible';
                else if(importante) statut=q.importanceConditionnelleAuBilan?'armee_importante_conditionnelle_bilan':r.minimum?'armee_importante_partielle':'armee_importante_observee';
                else if(r.minimum) statut='armee_partielle_observee';
                q.statut=statut;q.faiblePartSansPonteRapide=attaque&&q.faiblePartContextuelle&&!q.ponteRapidePossibleDansDomaine;
                e.qualificationEnvoi=statut;compte[statut]=(compte[statut]??0)+1;
            }
            for (const c of chaines) {
                const q=parId.get(c.entree).qualificationSocle;
                c.qualificationComposition=q?.statut??'indetermine';
                c.qualification=c.qualificationComposition;
                c.simultaneiteEnTrajet=simultanes.get(c.entree)??null;
                c.envoiPartielEnTrajetDansDomaine=(c.simultaneiteEnTrajet?.minimum??0)>0;
                if(c.envoiPartielEnTrajetDansDomaine&&!c.qualification.startsWith('sonde_')) c.qualification=c.qualification.startsWith('armee_importante')?'envoi_important_partiel':'envoi_partiel_observe';
                c.effectifGlobalMinimumPendantTrajet=c.simultaneiteEnTrajet?.instant!=null?c.effectif+c.simultaneiteEnTrajet.minimum:null;
            }
            PerformancesHistorique.fin(chronoQualification);
            for (const d of destructions) {
                const c=chaines.find(c=>c.sortie===d.rc);
                const totale=modele.totales.get(c?.entree);
                d.armeeTotalePresumeeDetruite=totale?.statut==='armee_totale_presumee'&&!d.destructionGlobaleExclueDansDomaine&&!d.incompatiblePonteSeule;
                d.armeePrincipalePresumeeDetruite=!!totale||d.candidateArmeePrincipale;
                d.statut=d.destructionGlobaleExclueDansDomaine?'destruction_globale_exclue_dans_domaine':d.incompatiblePonteSeule?'zero_ponte_seule_contredit':d.armeeTotalePresumeeDetruite?'destruction_totale_presumee':'destruction_engagees';
            }
            const groupes=h.continuites.groupesPhysiques.map(g=>{
                const cs=chaines.filter(c=>c.camp==='att'&&c.groupeTemporel===g.envoiTemporel);
                const trajets=ts.filter(t=>t.type==='aller_RC'&&cs.some(c=>c.id===t.physique));
                let simultane={minimum:0,instant:null,references:[]};
                for (const instant of trajets.map(t=>t.debut)) {
                    const refs=this.selection(trajets.filter(t=>t.debut<=instant&&instant<=t.fin),parId);
                    const minimum=Commun.somme(refs.map(t=>t.minimum));
                    if(minimum>simultane.minimum) simultane={minimum,instant,references:refs};
                }
                return {groupeTemporel:g.envoiTemporel,chaines:cs.map(c=>c.id),vols:g.vols,
                    minimumVol:g.minimumVol,maximumRC:g.maximumRC,minimumSimultane:simultane,
                    borneMinimum:Math.max(g.minimumVol,g.maximumRC,simultane.minimum),identiteArmeeDemontree:false};
            });
            const chronoQualificationGroupes = PerformancesHistorique.debut('qualificationArmees');
            const groupesParId=new Map(groupes.map(g=>[g.groupeTemporel,g]));
            for(const e of es.filter(e=>e.qualificationSocle)){
                const g=groupesParId.get(e.groupeTemporel);
                e.qualificationSocle.borneGroupeTemporel=g?.borneMinimum??null;
                e.qualificationSocle.compositionNeCouvrePasMinimumGroupe=!!g&&g.borneMinimum>e.effectif;
            }
            PerformancesHistorique.fin(chronoQualificationGroupes);
            const chronoVols = PerformancesHistorique.debut('continuitesDisponibilite');
            const vols=es.filter(e=>e.nature==='vol').map(e=>{
                const propre=ts.find(t=>t.rc===e.id&&t.type==='aller_vol_minimum_agrege');
                const intervalle=propre?.intervalleArriveePrudent??this.intervalleVolPrudent(e,es);
                const r=this.reserve({...e,intervalleDate:intervalle},ts,parId);
                return {rc:e.id,groupeTemporel:e.envoi,observationTemporelle:e.observationTemporelle,minimumVol:e.effectifMinimumVol,
                    minimumAutres:r.minimum,intervallePrudent:intervalle,effectifGlobalMinimum:e.effectifMinimumVol+r.minimum,
                    referencesReserve:r.references,simultaneiteEnTrajet:this.simultaneiteEnvoi(e,ts,parId),
                    statut:'composition_inconnue_minimum_seul',armeeCompleteDemontree:false};
            });
            PerformancesHistorique.fin(chronoVols);
            h.qualifications.vols=vols;
            h.qualifications.compte=compte;h.qualifications.version=2;
            h.qualifications.nombreObservationsTDPExcluesPourQualification=(tdp?.observations??[]).length-observations.length;
            const temp=new Map();
            for(const e of es.filter(e=>e.observationTemporelle)) {
                if(!temp.has(e.observationTemporelle)) temp.set(e.observationTemporelle,{cle:e.observationTemporelle,date:e.date,rapports:[],envoisPhysiques:[],minimumVol:0});
                const g=temp.get(e.observationTemporelle);g.rapports.push(e.id);
                if(e.envoiPhysique&&!g.envoisPhysiques.includes(e.envoiPhysique)) g.envoisPhysiques.push(e.envoiPhysique);
                if(e.nature==='vol') g.minimumVol=Math.max(g.minimumVol,e.effectifMinimumVol);
            }
            // Les anciens bilans de continuité et de mouvements restent disponibles
            // pour comparaison. Le socle physique est la nouvelle source des contraintes.
            return {version:1,domaineVA:[0,Commun.VA_MAX],chaines,groupes,vols,
                trajets:ts,transitions,transitionsVols,observationsTemporelles:[...temp.values()],destructions,reconstructions,phases:modele.phases,liensCompatibles:modele.liens,
                statut:'socle_physique_hypotheses_sans_classement'};
        }
    }
    class ProfilerRC {
        static nomsBase = {variations: 'Versions avec variation', tdc_gain: 'Gains de TdC', tdc_perte: 'Pertes de TdC', trophees: 'Variations de trophées', batiments: 'Variations de bâtiments', technologies: 'Variations de technologies'};
        static contextes = {normal: 'Temps normal', guerre: 'Guerre', indetermine: 'Indéterminé'};
        static matrice() { return Array.from({length: 7}, () => Array(24).fill(0)); }
        static dateParis(date) { return new Intl.DateTimeFormat('sv-SE', {timeZone: 'Europe/Paris', year: 'numeric', month: '2-digit', day: '2-digit'}).format(date); }
        static dateValide(s) { return /^\d{4}-\d{2}-\d{2}$/.test(s) && Number.isFinite(Date.parse(s)) && new Date(s).toISOString().slice(0, 10) === s; }
        static periode(fin, jours) { return new Date(Date.parse(fin) - (jours - 1) * 86400000).toISOString().slice(0, 10); }
        static element(parent, tag, texte = null) {
            const e = document.createElement(tag);
            if (texte !== null) e.textContent = texte;
            parent.append(e);
            return e;
        }
        static bouton(parent, texte, action) {
            const b = this.element(parent, 'button', texte);
            b.type = 'button'; b.className = 'fz-bouton'; b.onclick = action; return b;
        }
        static choix(parent, options) {
            const s = this.element(parent, 'select');
            for (const [v, t] of Object.entries(options)) this.element(s, 'option', t).value = v;
            return s;
        }
        static entree(parent, label, type, valeur) {
            const l = this.element(parent, 'label', label + ' ');
            const e = this.element(l, 'input'); e.type = type; e.value = valeur; return e;
        }
        static top(compteurs, limite = 3) {
            const valeurs = [...compteurs].filter(([, n]) => n > 0);
            const total = valeurs.reduce((s, [, n]) => s + n, 0);
            return valeurs.sort((a, b) => b[1] - a[1] || String(a[0]).localeCompare(String(b[0]))).slice(0, limite).map(([nom, n]) => `${nom} : ${n} (${(100 * n / total).toFixed(1).replace('.', ',')} %)`);
        }
        static tranches(heures) {
            return Array.from({length: 12}, (_, i) => [`${String(i * 2).padStart(2, '0')}h–${String((i * 2 + 2) % 24).padStart(2, '0')}h`, heures[i * 2] + heures[i * 2 + 1]]);
        }
        static proportion(n, total) {
            return total > 0 ? `${(100 * n / total).toFixed(1).replace('.', ',')} % (${n})` : `— (${n})`;
        }
        static vaDocumentees(pseudo, chronologieSource) {
            const identite = Commun.norm(pseudo), parJour = new Map(), jour = t => Math.floor(t / 86400000);
            for (const p of chronologieSource || []) {
                if (!identite || p?.remplacePar != null || !Number.isSafeInteger(p?.publication)) continue;
                const lignes = (p.lignes || []).map(l => Commun.norm(l)).filter(Boolean);
                const fiche = lignes[0] === identite || lignes[0]?.replace(/^\[([^\]]+)\]\([^)]*\)$/, '$1') === identite;
                if (!fiche && Commun.norm(p.auteur) !== identite) continue;
                let date = p.publication;
                const dateFiche = lignes.find(l => /^date\s*:\s*\S/.test(l));
                if (dateFiche) {
                    const m = dateFiche.match(/^date\s*:\s*(\d{1,2})[/.](\d{1,2})[/.](\d{2}|\d{4})(?:\s+(?:a\s+)?\d{1,2}[h:]\d{2})?$/);
                    if (!m) continue;
                    const annee = Number(m[3]) + (m[3].length === 2 ? 2000 : 0), mois = Number(m[2]), j = Number(m[1]);
                    date = Date.UTC(annee, mois - 1, j);
                    const d = new Date(date);
                    if (d.getUTCFullYear() !== annee || d.getUTCMonth() + 1 !== mois || d.getUTCDate() !== j || date > p.publication) continue;
                }
                for (const ligne of lignes) {
                    const m = ligne.match(/^(?:va|vitesse d[' ]attaque)\s*[:=]?\s*(\d{1,2})$/);
                    if (!m) continue;
                    const niveau = Number(m[1]);
                    if (!parJour.has(jour(date))) parJour.set(jour(date), new Set());
                    parJour.get(jour(date)).add(niveau);
                }
            }
            return [...parJour].sort((a, b) => a[0] - b[0]).map(([j, ns]) => ({jour: j, niveaux: [...ns]}));
        }
        static vaApplicable(date, declarations) {
            if (date === null) return null;
            const j = Math.floor(date / 86400000), avant = declarations.filter(d => d.jour <= j).at(-1), apres = declarations.find(d => d.jour >= j);
            if (!avant || !apres || avant.niveaux.length !== 1 || apres.niveaux.length !== 1 || avant.niveaux[0] !== apres.niveaux[0]) return null;
            return avant.niveaux[0];
        }
        static regrouperSequences(evenements) {
            const parents = evenements.map((_, i) => i), racine = i => { while (parents[i] !== i) { parents[i] = parents[parents[i]]; i = parents[i]; } return i; };
            const lier = (i, j) => { const a = racine(i), b = racine(j); if (a !== b) parents[b] = a; };
            const physiques = new Map();
            evenements.forEach((e, i) => {
                if (!e.physique || !e.cleCible) return;
                const k = JSON.stringify([e.physique, e.cleCible]);
                if (physiques.has(k)) lier(i, physiques.get(k)); else physiques.set(k, i);
            });
            const comparer = (champ, max, compatible) => {
                const dates = evenements.map((e, i) => ({e, i})).filter(x => x.e[champ] !== null).sort((a, b) => a.e[champ] - b.e[champ]);
                for (let i = 0; i < dates.length; i++) {
                    const a = dates[i];
                    for (let j = i + 1; j < dates.length && dates[j].e[champ] - a.e[champ] <= max; j++) {
                        const b = dates[j];
                        if (compatible(a.e, b.e, b.e[champ] - a.e[champ])) lier(a.i, b.i);
                    }
                }
            };
            const memeCible = (a, b) => !!a.cleCible && a.cleCible === b.cleCible;
            const ciblesConnues = (a, b) => !!a.cleCible && !!b.cleCible;
            comparer('depart', 120000, (a, b, ecart) => memeCible(a, b) || ciblesConnues(a, b) && ecart <= 60000);
            comparer('arrivee', 120000, (a, b, ecart) => {
                const connus = a.depart !== null && b.depart !== null;
                if (memeCible(a, b)) return !connus;
                if (!ciblesConnues(a, b) || ecart > 60000 || a.distance === null || b.distance === null) return false;
                if (connus) return Math.abs(a.trajet - b.trajet) <= 60;
                return Math.abs(a.distance - b.distance) <= 1e-9;
            });
            const groupes = new Map();
            evenements.forEach((e, i) => { const k = racine(i); if (!groupes.has(k)) groupes.set(k, []); groupes.get(k).push(e); });
            return [...groupes.values()];
        }
        static calculer(historique, chronologieSource, rapports = [], niveauxBase = null) {
            const categorie = () => ({total: 0, heures: Array(24).fill(0), matrice: this.matrice(), joursParTranche: Array.from({length: 12}, () => new Set()), sansDate: 0, sansHeure: 0});
            const mode = () => ({categories: {attaque: categorie(), volAtt: categorie()}, cumul: categorie(), exclusives: {attaque: categorie(), volAtt: categorie(), mixte: categorie()}, jours: new Set()});
            const modes = {arrivee: mode(), depart: mode()}, cibles = new Map(), lieux = new Map(), qualifications = new Map(), exclus = [], audit = [], retenus = [];
            const incrementer = (map, cle) => map.set(cle, (map.get(cle) || 0) + 1);
            const declarations = this.vaDocumentees(historique.pseudo, chronologieSource);
            const parNumero = new Map();
            for (const r of rapports.filter(r => !r.volTDC && r.numero != null)) { if (!parNumero.has(r.numero)) parNumero.set(r.numero, []); parNumero.get(r.numero).push(r); }
            const libelles = {indetermine: 'Indéterminée', sonde_probable: 'Sonde probable', sonde_probable_conditionnelle: 'Sonde probable (conditionnelle)', sonde_possible: 'Sonde possible', armee_importante_partielle: 'Armée importante partielle', armee_importante_observee: 'Armée importante observée', armee_importante_conditionnelle_bilan: 'Armée importante (conditionnelle au bilan)', armee_partielle_observee: 'Armée partielle observée', compatible_avec_ponte: 'Compatible avec une ponte', armee_totale_presumee: 'Armée totale présumée', armee_principale_presumee_zero_ponte_contredit: 'Armée principale présumée (ponte seule contredite)'};
            const qualification = e => libelles[e.qualificationEnvoi] || (e.qualificationEnvoi ? `Qualification non reconnue : ${e.qualificationEnvoi}` : 'Indéterminée');
            const valide = t => Number.isSafeInteger(t) && Number.isFinite(new Date(t).getTime());
            const heureSeule = (e, type) => {
                if (type === 'attaque') {
                    const hs = [...new Set((parNumero.get(e.numero) || []).map(r => r.heureRC).filter(n => Number.isSafeInteger(n) && n >= 0 && n < 86400000))];
                    return hs.length === 1 ? Math.floor(((hs[0] - 60000 + 86400000) % 86400000) / 3600000) : null;
                }
                const hs = [...new Set((e.provenanceTDC?.mentions || []).filter(m => !m.conflitDate && !m.rattachementAmbigu && (!m.rattacheAuDetail || m.forme === 'detail')).map(m => { const h = String(m.heure || '').match(/^([01]?\d|2[0-3])h([0-5]\d)$/); return h ? Number(h[1]) * 60 + Number(h[2]) : null; }).filter(n => n !== null))];
                return hs.length === 1 ? Math.floor(hs[0] / 60) : null;
            };
            const identite = Commun.norm(historique.pseudo || '');
            for (const [index, e] of (historique.evenements || []).entries()) {
                const type = e.nature === 'vol' ? 'volAtt' : e.nature;
                const motif = e.camp !== 'att' ? 'Non offensif' : identite && e.attaquant && Commun.norm(e.attaquant) !== identite ? 'Attaquant différent du joueur' : e.repostDe ? 'Republication' : e.volRattacheA ? 'Vol rattaché à une autre observation' : e.conflitAttribution ? 'Conflit d’attribution' : e.anomalies?.includes('occupation') ? 'Occupation' : !['attaque', 'volAtt'].includes(type) ? 'Nature hors périmètre' : null;
                const ref = {index, id: e.id ?? null, numero: e.numero ?? null, nature: e.nature, cible: e.cible ?? null, envoi: e.envoi ?? null, envoiPhysique: e.envoiPhysique ?? null, dateSource: e.date ?? null, intervalle: e.intervalleDate ?? null, dateEstimee: !!e.dateEstimee, lieu: e.lieu ?? null, qualification: e.qualificationEnvoi ?? null};
                if (motif) { exclus.push({...ref, motif}); continue; }
                const it = e.intervalleDate, intervalleValide = !e.dateEstimee && Array.isArray(it) && valide(it[0]) && valide(it[1]) && it[0] <= it[1];
                const arrivee = intervalleValide && Math.floor(it[0] / 60000) === Math.floor(it[1] / 60000) ? it[0] : null;
                const heure = arrivee !== null ? new Date(arrivee).getUTCHours() : intervalleValide ? null : heureSeule(e, type);
                const k = Commun.norm(e.cible || ''), cleCible = k && !['vous', 'adversaire'].includes(k) ? k : null;
                const distance = Number.isFinite(e.distance) && e.distance >= 0 ? e.distance : null;
                let va = this.vaApplicable(arrivee, declarations), trajet = null, depart = null, vaSource = null;
                const relevesVA = niveauxBase?.parType?.VA;
                const baseExacte = arrivee !== null ? VerificationEvolutions.departAvecVAExacte(relevesVA, it, distance) : null;
                if (baseExacte) {
                    va = baseExacte.va; trajet = baseExacte.trajet; depart = baseExacte.depart; vaSource = 'base_exacte';
                }
                if (!baseExacte && va !== null && distance !== null) {
                    const t = CalculTempsTrajet.tempsDepuisDistance(va, distance), d = arrivee - t * 1000;
                    if (Number.isFinite(t) && t >= 0 && valide(d) && this.vaApplicable(d, declarations) === va && VerificationEvolutions.candidatCompatible(relevesVA, va, d, it[1] - t * 1000)) { trajet = t; depart = d; vaSource = 'forum'; }
                }
                const lieu = ({tdc: 'Terrain de chasse', 'terrain de chasse': 'Terrain de chasse', dome: 'Fourmilière', fourmiliere: 'Fourmilière', loge: 'Loge impériale', 'loge imperiale': 'Loge impériale'})[Commun.norm(e.lieu || '')];
                retenus.push({...ref, type, cleCible, arrivee, heure, distance, va: depart === null ? null : va, vaSource, trajet, depart, physique: type === 'attaque' ? e.envoiPhysique || null : null, lieuNormalise: lieu || null, qualificationNormalisee: type === 'attaque' ? qualification(e) : null});
            }
            const ajouter = (r, date, heure, jours) => {
                r.total++;
                if (heure !== null) r.heures[heure]++; else r.sansHeure++;
                if (date === null) r.sansDate++;
                else { const d = new Date(date), j = d.toISOString().slice(0, 10); jours.add(j); r.matrice[(d.getUTCDay() + 6) % 7][heure]++; r.joursParTranche[Math.floor(heure / 2)].add(j); }
            };
            const premier = (es, champ) => es.filter(e => e[champ] !== null).sort((a, b) => a[champ] - b[champ])[0]?.[champ] ?? null;
            const point = (es, champ) => {
                const date = premier(es, champ);
                const heures = [...new Set(es.map(e => e.heure).filter(h => h !== null))];
                return {date, heure: date !== null ? new Date(date).getUTCHours() : champ === 'arrivee' && heures.length === 1 ? heures[0] : null};
            };
            let ciblesInconnues = 0, envoisMixtes = 0;
            for (const sources of this.regrouperSequences(retenus)) {
                const types = [...new Set(sources.map(e => e.type))], mixtes = types.length === 2;
                if (mixtes) envoisMixtes++;
                const parCible = new Map();
                for (const e of sources) if (e.cleCible) { if (!parCible.has(e.cleCible)) parCible.set(e.cleCible, {nom: e.cible, types: new Set()}); parCible.get(e.cleCible).types.add(e.type); }
                if (sources.some(e => !e.cleCible)) ciblesInconnues++;
                for (const [k, c] of parCible) { const v = cibles.get(k) || {nom: c.nom, attaque: 0, volAtt: 0, total: 0}; v.total++; for (const type of c.types) v[type]++; cibles.set(k, v); }
                const attaques = sources.filter(e => e.type === 'attaque'), ls = [...new Set(attaques.map(e => e.lieuNormalise).filter(Boolean))], qs = [...new Set(attaques.map(e => e.qualificationNormalisee))];
                if (attaques.length) { for (const l of ls.length ? ls : ['Indéterminé']) incrementer(lieux, l); incrementer(qualifications, qs.length === 1 ? qs[0] : 'Qualifications multiples'); }
                const temps = {};
                for (const champ of ['arrivee', 'depart']) {
                    const m = modes[champ], es = champ === 'depart' ? sources.filter(e => e.depart !== null) : sources;
                    if (!es.length) continue;
                    const p = point(es, champ), ts = [...new Set(es.map(e => e.type))];
                    ajouter(m.cumul, p.date, p.heure, m.jours);
                    ajouter(m.exclusives[ts.length === 2 ? 'mixte' : ts[0]], p.date, p.heure, m.jours);
                    for (const type of ts) { const q = point(es.filter(e => e.type === type), champ); ajouter(m.categories[type], q.date, q.heure, m.jours); }
                    temps[champ] = {...p, types: ts, couverture: es.length, dateLisible: p.date === null ? null : new Date(p.date).toISOString().slice(0, 19)};
                }
                audit.push({types, cibles: [...parCible.values()].map(c => ({nom: c.nom, types: [...c.types]})), temps, lieux: ls, qualifications: qs, sources});
            }
            for (const m of Object.values(modes)) {
                for (const r of [...Object.values(m.categories), m.cumul, ...Object.values(m.exclusives)]) r.joursParTranche = r.joursParTranche.map(s => s.size);
                const dates = [...m.jours].sort(); m.jours = dates.length; m.debut = dates[0] || null; m.fin = dates.at(-1) || null;
            }
            const bilan = {...modes.arrivee, modes, cibles: [...cibles.values()].sort((a, b) => b.total - a.total || a.nom.localeCompare(b.nom)), ciblesInconnues, lieux: [...lieux].sort((a, b) => b[1] - a[1]), qualifications: [...qualifications].sort((a, b) => b[1] - a[1]), audit, exclus, envoisMixtes, declarations, multiCibles: audit.filter(g => g.cibles.length > 1).length, sansDistance: retenus.filter(e => e.distance === null).length, departsPartiels: audit.filter(g => g.temps.depart && g.temps.depart.couverture < g.sources.length).length};
            this.verifierBilan(bilan, (historique.evenements || []).length);
            return bilan;
        }
        static verifierBilan(b, totalSource) {
            const somme = a => a.reduce((s, n) => s + n, 0), verif = (ok, motif) => { if (!ok) throw new Error('Profiler : incohérence — ' + motif); };
            const indices = [...b.exclus, ...b.audit.flatMap(g => g.sources)].map(e => e.index);
            verif(indices.length === totalSource && new Set(indices).size === totalSource, 'couverture des événements sources');
            verif(b.cumul.total === b.audit.length && b.categories.attaque.total + b.categories.volAtt.total - b.envoisMixtes === b.cumul.total, 'cumul unique');
            for (const [champ, m] of Object.entries(b.modes)) {
                const gs = b.audit.filter(g => g.temps[champ]);
                verif(m.cumul.total === gs.length, 'total du mode ' + champ);
                for (const k of ['attaque', 'volAtt']) verif(m.categories[k].total === gs.filter(g => g.temps[champ].types.includes(k)).length, 'catégorie ' + k);
                for (const r of [...Object.values(m.categories), m.cumul, ...Object.values(m.exclusives)]) {
                    verif(somme(r.heures) + r.sansHeure === r.total, 'total horaire');
                    verif(somme(r.matrice.flat()) + r.sansDate === r.total, 'total daté');
                    for (let h = 0; h < 24; h++) verif(somme(r.matrice.map(j => j[h])) <= r.heures[h], 'matrice horaire');
                    for (let i = 0; i < 12; i++) verif(r.joursParTranche[i] <= r.heures[i * 2] + r.heures[i * 2 + 1], 'jours distincts');
                }
                verif(somme(Object.values(m.exclusives).map(r => r.total)) === m.cumul.total, 'partition exclusive');
                for (let h = 0; h < 24; h++) {
                    verif(somme(Object.values(m.exclusives).map(r => r.heures[h])) === m.cumul.heures[h], 'cumul horaire');
                    for (let j = 0; j < 7; j++) verif(somme(Object.values(m.exclusives).map(r => r.matrice[j][h])) === m.cumul.matrice[j][h], 'cumul hebdomadaire');
                }
            }
            verif(somme(b.cibles.map(c => c.total)) === somme(b.audit.map(g => g.cibles.length)), 'cibles multiples');
            verif(b.cibles.every(c => c.total <= b.cumul.total && c.attaque <= c.total && c.volAtt <= c.total && c.total <= c.attaque + c.volAtt), 'détail des cibles');
            verif(somme(b.qualifications.map(([, n]) => n)) === b.categories.attaque.total, 'qualifications');
            verif(b.lieux.every(([, n]) => n <= b.categories.attaque.total), 'lieux');
        }
        static seriesOffensives(bilan) {
            return {...bilan.categories, cumul: bilan.cumul};
        }
        static lignesHoraires(r) {
            const tranches = this.tranches(r.heures).map(([label, n], i) => ({label, n, jours: r.joursParTranche[i]}));
            const total = tranches.reduce((s, t) => s + t.n, 0);
            return tranches.filter(t => t.n).sort((a, b) => b.n - a.n || b.jours - a.jours).slice(0, 3).map(t => `${t.label} : ${this.proportion(t.n, total)} · ${t.jours} j distinct(s) datés`);
        }
        static lignesJours(r) {
            const valeurs = ['Lundi', 'Mardi', 'Mercredi', 'Jeudi', 'Vendredi', 'Samedi', 'Dimanche'].map((j, i) => [j, r.matrice[i].reduce((s, n) => s + n, 0)]);
            const total = valeurs.reduce((s, [, n]) => s + n, 0);
            return valeurs.filter(([, n]) => n > 0).sort((a, b) => b[1] - a[1]).slice(0, 3).map(([j, n]) => `${j} : ${this.proportion(n, total)}`);
        }

        static copie(parent, texte, libelle = 'Copier le bilan Profiler (BBCode)') {
            const barre = this.element(parent, 'div'); barre.className = 'fz-actions rc-hors-copie';
            const champ = this.element(parent, 'textarea'); champ.className = 'fz-saisie rc-hors-copie'; champ.readOnly = true; champ.rows = 7; champ.style.width = '100%'; champ.value = texte;
            const b = this.bouton(barre, libelle, async () => {
                try { await navigator.clipboard.writeText(champ.value); b.textContent = 'Bilan copié'; }
                catch (_) { champ.focus(); champ.select(); b.textContent = 'Ctrl+C pour copier'; }
            });
        }
        static cartesSequences(bilan, mode) {
            const m = bilan.modes[mode], cartes = [];
            const noms = {attaque: mode === 'depart' ? 'Lancements offensifs' : 'Arrivées offensives', volAtt: mode === 'depart' ? 'Lancements de vols de TdC' : 'Vols de TdC effectués', cumul: 'Actions offensives cumulées'};
            for (const [k, r] of Object.entries(this.seriesOffensives(m))) {
                if (!r.total) continue;
                const lignes = this.lignesHoraires(r);
                if (r.sansHeure) lignes.push(`${r.sansHeure} sans heure`);
                if (r.sansDate) lignes.push(`${r.sansDate} sans date complète`);
                cartes.push([`${noms[k]} : ${r.total}`, lignes]);
            }
            const cibles = bilan.cibles.slice(0, 3).map(c => `${c.nom} : ${this.proportion(c.total, bilan.cumul.total)} · ${c.attaque} att. / ${c.volAtt} vols`);
            if (cibles.length) cartes.push(['Top 3 cibles offensives (toutes séquences)', cibles]);
            for (const [titre, lignes] of [['Lieux des attaques', bilan.lieux.map(([nom, n]) => `${nom} : ${this.proportion(n, bilan.categories.attaque.total)}`)], ['Qualification des attaques', bilan.qualifications.map(([nom, n]) => `${nom} : ${this.proportion(n, bilan.categories.attaque.total)}`)], ['Jours privilégiés (observations datées)', this.lignesJours(m.cumul)]]) if (lignes.length) cartes.push([titre, lignes]);
            return cartes;
        }
        static notesSequences(bilan, mode) {
            const m = bilan.modes[mode], notes = [];
            if (m.debut) notes.push(`Du ${m.debut.split('-').reverse().join('/')} au ${m.fin.split('-').reverse().join('/')} · ${m.jours} j distincts datés.`);
            notes.push(`Départs reconstituables : ${this.proportion(bilan.modes.depart.cumul.total, bilan.cumul.total)} des séquences. ${mode === 'depart' ? 'Horaires de lancement estimés à la minute du RC et au temps de trajet calculé.' : 'Horaires de première arrivée par séquence, sans mélange avec les départs.'}`);
            if (bilan.envoisMixtes) notes.push(`${bilan.envoisMixtes} séquence(s) mixte(s) attaque/vol : une seule dans le cumul.`);
            if (bilan.multiCibles) notes.push(`${bilan.multiCibles} séquence(s) multicibles : chaque cible est créditée ; parts non exclusives.`);
            if (bilan.ciblesInconnues) notes.push(`Séquences avec cible inconnue : ${this.proportion(bilan.ciblesInconnues, bilan.cumul.total)}.`);
            if (bilan.sansDistance) notes.push(`${bilan.sansDistance} événement(s) sans distance ; rapprochement entre cibles différentes impossible sans trajet.`);
            if (bilan.departsPartiels) notes.push(`${bilan.departsPartiels} séquence(s) avec départ seulement partiellement documenté.`);
            notes.push('Horaires sur les observations avec heure connue ; jours sur les observations datées. Cibles, lieux et qualifications sur toutes les séquences ; lieux non exclusifs.');
            return notes;
        }
        static texteLocal(bilan, pseudo, bbcode = false, mode = bilan.modes.depart.cumul.total ? 'depart' : 'arrivee') {
            if (!bilan.cumul.total) return '';
            const safe = s => String(s).replace(/\[/g, '(').replace(/\]/g, ')'), titre = s => bbcode ? `[b]${safe(s)}[/b]` : s;
            const lignes = [titre(`Profiler offensif — ${pseudo}`), mode === 'depart' ? 'Lancements reconstitués' : 'Arrivées observées'];
            for (const [nom, valeurs] of this.cartesSequences(bilan, mode)) lignes.push('', titre(nom), ...valeurs.map(safe));
            lignes.push('', ...this.notesSequences(bilan, mode));
            return lignes.join('\n');
        }
        static afficher(parent, bilan, pseudo) {
            if (!bilan.cumul.total) return;
            this.element(parent, 'h4', `Profiler offensif — ${pseudo}`);
            const controleMode = this.element(parent, 'div'); controleMode.className = 'rc-hors-copie';
            const options = bilan.modes.depart.cumul.total ? {depart: 'Lancements reconstitués', arrivee: 'Arrivées observées'} : {arrivee: 'Arrivées observées'};
            const choixMode = this.choix(controleMode, options); choixMode.value = Object.keys(options)[0];
            const contenu = this.element(parent, 'div');
            const dessinerMode = () => {
                contenu.replaceChildren();
                const mode = choixMode.value, m = bilan.modes[mode], series = this.seriesOffensives(m);
                const grille = this.element(contenu, 'div'); grille.style.cssText = 'display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,200px),1fr));gap:8px';
                for (const [titre, lignes] of this.cartesSequences(bilan, mode)) {
                    const bloc = this.element(grille, 'div'); bloc.style.cssText = 'background:var(--fz-gradient-carte);border:1px solid var(--fz-bordure);border-radius:8px;padding:8px';
                    this.element(bloc, 'strong', titre);
                    for (const l of lignes) this.element(bloc, 'div', l).style.marginTop = '4px';
                }
                const options = Object.fromEntries(Object.entries({cumul: 'Attaques + vols', attaque: 'Attaques', volAtt: 'Vols'}).filter(([k]) => series[k].heures.some(Boolean)));
                if (Object.keys(options).length) {
                    const controle = this.element(contenu, 'div'); controle.style.margin = '10px 0'; controle.className = 'rc-hors-copie';
                    this.element(controle, 'strong', 'Répartition horaire (2 h) ');
                    const choix = this.choix(controle, options); choix.value = Object.keys(options)[0];
                    const graphique = this.element(contenu, 'div'); graphique.className = 'rc-hors-copie';
                    const carteHebdo = this.element(contenu, 'div'); carteHebdo.className = 'rc-hors-copie'; carteHebdo.style.overflowX = 'auto';
                    const couleurs = {attaque: '#a13c30', volAtt: '#65843e', mixte: '#8b65a3'}, libelles = {attaque: 'Attaques', volAtt: 'Vols', mixte: 'Attaque + vol'};
                    const dessiner = () => {
                        graphique.replaceChildren(); carteHebdo.replaceChildren();
                        const r = series[choix.value], tranches = this.tranches(r.heures), totalHoraire = tranches.reduce((s, [, n]) => s + n, 0), max = Math.max(1, ...tranches.map(x => x[1]));
                        const partition = choix.value === 'cumul' ? m.exclusives : {[choix.value]: r};
                        this.element(graphique, 'p', choix.value === 'cumul' ? 'Rouge : attaque seule · Vert : vol seul · Violet : séquence mixte · J : jours distincts datés' : 'J : jours distincts datés').style.fontSize = '12px';
                        tranches.forEach(([heure, n], i) => {
                            const ligne = this.element(graphique, 'div'); ligne.style.cssText = 'display:grid;grid-template-columns:85px 1fr 145px;gap:6px;align-items:center;margin:3px 0;font-size:12px';
                            this.element(ligne, 'span', heure);
                            const fond = this.element(ligne, 'div'); fond.style.cssText = 'display:flex;height:12px;background:var(--fz-carte);border-radius:3px;overflow:hidden';
                            for (const [k, serie] of Object.entries(partition)) {
                                const nb = serie.heures[i * 2] + serie.heures[i * 2 + 1];
                                const barre = this.element(fond, 'div'); barre.style.cssText = `height:12px;flex:0 0 ${100 * nb / max}%;background:${couleurs[k]}`; barre.title = `${libelles[k]} : ${this.proportion(nb, totalHoraire)}`;
                            }
                            this.element(ligne, 'span', `${this.proportion(n, totalHoraire)} · ${r.joursParTranche[i]} J`);
                        });
                        const matrice = r.matrice, pic = Math.max(1, ...matrice.flat()), totalDate = matrice.flat().reduce((s, n) => s + n, 0);
                        if (!totalDate) return;
                        this.element(carteHebdo, 'h5', 'Carte thermique hebdomadaire (observations datées)');
                        const t = this.element(carteHebdo, 'table'); t.style.cssText = 'width:100%;min-width:520px;border-spacing:2px;text-align:center;font-size:10px';
                        const entete = this.element(t, 'tr'); this.element(entete, 'th', '');
                        for (let h = 0; h < 24; h++) this.element(entete, 'th', String(h).padStart(2, '0'));
                        ['Lun', 'Mar', 'Mer', 'Jeu', 'Ven', 'Sam', 'Dim'].forEach((jour, i) => {
                            const tr = this.element(t, 'tr'); this.element(tr, 'th', jour);
                            matrice[i].forEach((n, h) => {
                                const td = this.element(tr, 'td', String(n)); td.style.backgroundColor = `rgba(111,77,21,${0.05 + 0.8 * n / pic})`; td.style.color = n / pic > 0.6 ? '#fff' : '#38240e'; td.title = `${jour} ${h}h : ${this.proportion(n, totalDate)}`;
                            });
                        });
                    };
                    choix.onchange = dessiner; dessiner();
                }
                for (const note of this.notesSequences(bilan, mode)) this.element(contenu, 'p', note);
                this.copie(contenu, this.texteLocal(bilan, pseudo, true, mode));
            };
            choixMode.onchange = dessinerMode; dessinerMode();
            const diagnostic = this.element(parent, 'details'); diagnostic.className = 'rc-hors-copie';
            this.element(diagnostic, 'summary', `Contrôle des calculs : ${bilan.audit.length} séquences, ${bilan.exclus.length} événements exclus`);
            this.bouton(diagnostic, 'Copier le diagnostic Profiler (JSON)', async () => {
                const donnees = JSON.stringify({pseudo, bilan});
                try { await navigator.clipboard.writeText(donnees); }
                catch (_) {
                    const zone = this.element(diagnostic, 'textarea');
                    zone.readOnly = true; zone.rows = 10; zone.style.width = '100%'; zone.value = donnees;
                    zone.focus(); zone.select();
                }
            });
        }
        static installerOnglet() {
            if (MenuAnalyses.modules.has('profiler') || (typeof FzzzProfiler !== 'function' && typeof Configuration === 'undefined')) return;
            const panneau = document.createElement('section'); panneau.id = 'fz-profiler-base'; panneau.hidden = true;
            const corps = this.element(panneau, 'div'); corps.className = 'fz-corps'; corps.style.overflowY = 'auto';
            MenuAnalyses.contenu.append(panneau);
            this.afficherBase(corps);
            MenuAnalyses.enregistrer('profiler', 'Profiler', () => { panneau.hidden = false; });
        }
        static periodes(texte) {
            const resultat = texte.split(/\r?\n/).map(x => x.trim()).filter(Boolean).map(ligne => {
                const [contexte, debut, fin, ...reste] = ligne.split(/\s+/);
                if (!['normal', 'guerre'].includes(contexte) || reste.length || !this.dateValide(debut) || !this.dateValide(fin) || debut > fin) throw new Error('Période manuelle invalide : ' + ligne);
                return {contexte, debut, fin};
            }).sort((a, b) => a.debut.localeCompare(b.debut));
            if (resultat.length > 50 || resultat.some((p, i) => i && p.debut <= resultat[i - 1].fin)) throw new Error('Périodes manuelles superposées ou trop nombreuses.');
            return resultat;
        }
        static afficherBase(parent) {
            this.element(parent, 'h4', 'Profiler — Base personnelle');
            this.element(parent, 'p', 'Consultation indépendante des RC. Aucune requête avant le clic sur Interroger ma base.');
            const barre = this.element(parent, 'div'); barre.style.cssText = 'display:flex;flex-wrap:wrap;gap:8px;align-items:center';
            const serveur = this.choix(barre, {'': 'Serveur…', s1: 'S1', s5: 'S5'});
            const courant = location.hostname.split('.')[0]; serveur.value = ['s1', 's5'].includes(courant) ? courant : '';
            const joueur = this.entree(barre, 'Joueur', 'text', '');
            const liste = this.element(barre, 'datalist'); liste.id = 'fz-profiler-joueurs-base'; joueur.setAttribute('list', liste.id);
            const referentiel = () => ReferentielJoueurs.liste(serveur.value);
            const suggerer = () => {
                liste.replaceChildren(); const q = Commun.norm(joueur.value);
                if (q.length < 2) return;
                for (const j of referentiel().filter(j => Commun.norm(j.pseudo).includes(q)).slice(0, 50)) this.element(liste, 'option').value = j.pseudo;
            };
            joueur.addEventListener('input', suggerer);
            const aujourdhui = this.dateParis(new Date());
            const dates = this.element(parent, 'div'); dates.style.cssText = 'display:flex;gap:8px;flex-wrap:wrap;align-items:center;margin:8px 0';
            const debut = this.entree(dates, 'Du', 'date', this.periode(aujourdhui, 30));
            const fin = this.entree(dates, 'Au', 'date', aujourdhui);
            const duree = this.choix(dates, {'7': '7 jours', '14': '14 jours', '30': '1 mois (30 j)', '60': '60 jours', '90': '90 jours', libre: 'Personnalisée'}); duree.value = '30';
            const ajuster = () => { if (duree.value !== 'libre' && this.dateValide(fin.value)) debut.value = this.periode(fin.value, +duree.value); };
            duree.onchange = ajuster; fin.onchange = ajuster; debut.onchange = () => { duree.value = 'libre'; };
            const detail = this.element(parent, 'details'); this.element(detail, 'summary', 'Qualification manuelle des périodes (facultative)');
            this.element(detail, 'p', 'Une ligne : normal AAAA-MM-JJ AAAA-MM-JJ ou guerre AAAA-MM-JJ AAAA-MM-JJ.');
            const texte = this.element(detail, 'textarea'); texte.rows = 3; texte.style.width = '100%';
            const cle = () => `fz_profiler_periodes:${serveur.value}:${Commun.norm(joueur.value)}`;
            const relire = () => { try { texte.value = localStorage.getItem(cle()) || ''; } catch (_) { texte.value = ''; } };
            const statut = this.element(parent, 'p', 'Sélectionnez un joueur et une période.'); statut.setAttribute('role', 'status');
            const sortie = this.element(parent, 'div');
            serveur.onchange = () => { joueur.value = ''; liste.replaceChildren(); relire(); sortie.replaceChildren(); statut.textContent = 'Sélectionnez un joueur.'; };
            joueur.onchange = relire;
            const commandes = this.element(parent, 'div'); commandes.className = 'fz-actions';
            const lancer = this.bouton(commandes, 'Interroger ma base', async () => {
                sortie.replaceChildren(); lancer.disabled = true;
                try {
                    if (typeof FzzzProfiler !== 'function') throw new Error('Passerelle absente : installez le loader Admin à jour dans Tampermonkey.');
                    if (!serveur.value) throw new Error('Sélectionnez S1 ou S5 (seuls serveurs pris en charge par la route actuelle).');
                    const serveurChoisi = serveur.value, pseudoChoisi = joueur.value;
                    statut.textContent = 'Vérification du référentiel ' + serveurChoisi.toUpperCase() + '…';
                    await ReferentielJoueurs.actualiser(serveurChoisi);
                    if (serveur.value !== serveurChoisi || joueur.value !== pseudoChoisi) throw new Error('Sélection modifiée. Relancez la recherche.');
                    const profil = ReferentielJoueurs.parPseudo(pseudoChoisi, serveurChoisi);
                    if (!profil) throw new Error('Joueur absent du référentiel de ce serveur.');
                    const {id, pseudo: nom} = profil;
                    if (!Number.isSafeInteger(id) || id <= 0) throw new Error('Identifiant du joueur invalide.');
                    if (!this.dateValide(debut.value) || !this.dateValide(fin.value) || debut.value > fin.value || Date.parse(fin.value) - Date.parse(debut.value) >= 90 * 86400000) throw new Error('Période de 1 à 90 jours requise.');
                    const periodes = this.periodes(texte.value); try { localStorage.setItem(cle(), texte.value); } catch (_) {}
                    const p = {serveur: serveur.value, id, debut: debut.value, fin: fin.value, periodes};
                    statut.textContent = `Lecture de votre base : ${p.serveur}, ${nom} (ID ${id}), du ${p.debut} au ${p.fin}…`;
                    const d = await FzzzProfiler(p);
                    if (!d || Number(d.id) !== id || d.serveur !== p.serveur || !d.contextes || !Object.keys(this.contextes).every(c => d.contextes[c]?.matrices && d.contextes[c]?.totaux)) throw new Error('Réponse Profiler invalide.');
                    statut.textContent = `${nom} — ${d.versions} versions distinctes, ${d.snapshots} instantanés. ${d.versions ? '' : 'Aucune donnée trouvée pour ce joueur et cette période.'}`;
                    this.afficherResultatsBase(sortie, d, nom);
                } catch (e) { statut.textContent = 'Profiler : ' + (e.message || e); }
                finally { lancer.disabled = false; }
            });
        }
        static afficherResultatsBase(parent, d, nom) {
            const lignes = [`[b]Profiler — ${nom} (${d.serveur.toUpperCase()})[/b]`, `Du ${d.debut} au ${d.fin} — ${d.versions} versions distinctes, ${d.snapshots} instantanés.`];
            let aDesResultats = false;
            for (const [c, titre] of Object.entries(this.contextes)) {
                const r = d.contextes[c];
                const categories = Object.fromEntries(Object.entries(this.nomsBase).filter(([k]) => r.totaux[k] > 0));
                if (!Object.keys(categories).length) continue;
                aDesResultats = true;
                this.element(parent, 'h4', `${titre} — ${r.jours_documentes} jours documentés`);
                lignes.push('', `[b]${titre} — ${r.jours_documentes} jours documentés[/b]`);
                for (const [k, label] of Object.entries(categories)) {
                    const m = r.matrices[k], n = r.totaux[k] || 0;
                    if (!Array.isArray(m) || m.length !== 7 || m.some(j => !Array.isArray(j) || j.length !== 24 || j.some(v => !Number.isFinite(v) || v < 0))) throw new Error('Matrice invalide : ' + k);
                    const h = Array.from({length: 24}, (_, i) => m.reduce((s, j) => s + j[i], 0));
                    const top = this.top(this.tranches(h));
                    const texte = `${label} : ${n}${top.length ? '\n' + top.join('\n') : ''}`;
                    const bloc = this.element(parent, 'p', texte); bloc.style.whiteSpace = 'pre-line';
                    lignes.push(texte);
                }
                const select = this.choix(parent, categories);
                const cont = this.element(parent, 'div'); cont.style.overflowX = 'auto';
                const carte = () => {
                    cont.replaceChildren(); const m = r.matrices[select.value], max = Math.max(1, ...m.flat());
                    const t = this.element(cont, 'table'); t.style.cssText = 'width:100%;border-spacing:2px;text-align:center;font-size:10px';
                    const entete = this.element(t, 'tr'); this.element(entete, 'th', '');
                    for (let h = 0; h < 24; h++) this.element(entete, 'th', String(h).padStart(2, '0'));
                    ['Lun', 'Mar', 'Mer', 'Jeu', 'Ven', 'Sam', 'Dim'].forEach((jour, i) => {
                        const tr = this.element(t, 'tr'); this.element(tr, 'th', jour);
                        m[i].forEach((n, h) => { const td = this.element(tr, 'td', String(n)); td.style.backgroundColor = `rgba(111,77,21,${0.05 + 0.8 * n / max})`; td.style.color = n / max > 0.6 ? '#fff' : '#38240e'; td.title = `${jour} ${h}h : ${n}`; });
                    });
                };
                select.onchange = carte; carte();
            }
            if (!aDesResultats) return;
            lignes.push('', 'Variations observées, pas heures de connexion. Contextes séparés.');
            this.copie(parent, lignes.join('\n'));
        }
    }

    class VerificationEvolutions {
        static TYPES_BASE = ['A', 'B', 'D', 'L', 'VA', 'TDP', 'VC', 'EC', 'EP'];
        static bornesExactes(releves, debut, fin = debut) {
            if (!releves?.observations?.length || releves.conflits?.length || !Number.isSafeInteger(debut) || !Number.isSafeInteger(fin) || debut > fin) return null;
            const avant = releves.observations.filter(o => o.date + 59999 < debut).at(-1);
            const apres = releves.observations.find(o => o.date > fin);
            if (!avant && !apres) return null;
            return {min: avant?.niveau ?? 0, max: apres?.niveau ?? Infinity, avant: avant ?? null, apres: apres ?? null};
        }
        static candidatCompatible(releves, niveau, debut, fin) {
            const b = this.bornesExactes(releves, debut, fin);
            return !b || niveau >= b.min && niveau <= b.max;
        }
        static departAvecVAExacte(releves, intervalle, distance) {
            if (!Array.isArray(intervalle) || intervalle.length !== 2 || !Number.isFinite(distance) || distance < 0) return null;
            const [debut, fin] = intervalle;
            const borne = this.bornesExactes(releves, debut, fin);
            if (!borne || !Number.isSafeInteger(borne.max) || borne.max > 1000) return null;
            // La VA ne peut pas diminuer. Une observation après l'arrivée borne donc aussi la VA au départ.
            const candidats = [];
            for (let va = 0; va <= borne.max; va++) {
                const trajet = CalculTempsTrajet.tempsDepuisDistance(va, distance);
                if (!Number.isSafeInteger(trajet) || trajet < 0) return null;
                const a = debut - trajet * 1000, b = fin - trajet * 1000;
                if (!this.candidatCompatible(releves, va, a, b)) continue;
                candidats.push({va, trajet, depart: a, bornes: this.bornesExactes(releves, a, b)});
            }
            const c = candidats.length === 1 ? candidats[0] : null;
            return c && c.bornes?.min === c.va && c.bornes?.max === c.va ? c : null;
        }
        static confronterCombats(historique, rapports, niveaux) {
            const parNumero = new Map();
            for (const r of rapports) {
                if (!parNumero.has(r.numero)) parNumero.set(r.numero, []);
                parNumero.get(r.numero).push(r);
            }
            const sources = [];
            for (const e of historique.evenements) {
                if (e.repostDe || e.conflitAttribution || e.dateEstimee || e.anomalies?.includes('date_incoherente') || !['att', 'def'].includes(e.camp) || e.nature === 'vol' || !e.intervalleDate) continue;
                const [debut, fin] = e.intervalleDate;
                if (!Number.isSafeInteger(debut) || debut % 60000 !== 0 || fin !== debut + 59999) continue;
                const rs = (parNumero.get(e.numero) || []).filter(r => !r.volTDC && !r.butin && !r.occupation && r.date?.ms === e.date && Commun.norm(r[e.camp === 'att' ? 'attaquant' : 'cible']) === Commun.norm(historique.pseudo));
                if (rs.length !== 1) continue;
                const source = rs[0].niveauxHistoriques?.[e.camp];
                if (!source) continue;
                const bruts = Object.fromEntries(ConsolidationNiveaux.CONTRAINTES.map(t => [t, source.bruts && Object.hasOwn(source.bruts, t) ? source.bruts[t] : source[t] ?? null]));
                sources.push({id: e.id, numero: e.numero, camp: e.camp, date: debut, intervalle: e.intervalleDate, bruts});
            }
            return ConsolidationNiveaux.consoliderBase(sources, niveaux?.parType);
        }
        static evenementAvecNiveauxBase(e, resultat) {
            if (!resultat) return e;
            // En cas de conflit, conserver les pertes et l'XP documentée, mais pas de projection XP théorique.
            if (resultat.statut !== 'global') return {...e, niveaux: null};
            if (!e.niveaux?.[e.camp]) return e;
            const n = {...e.niveaux[e.camp], ...resultat.valeurs};
            for (const t of ['B', 'D', 'L']) {
                const b = resultat.bornes[t];
                if (n[t] !== null || !b || b.min === 0 && !Number.isFinite(b.max)) continue;
                const max = Math.min(b.max, Commun.NIVEAU_MAX);
                if (max < b.min || !Number.isSafeInteger(max)) return {...e, niveaux: null};
                n[t] = Array.from({length: max - b.min + 1}, (_, i) => b.min + i);
            }
            return {...e, niveaux: {...e.niveaux, [e.camp]: n}};
        }
        static recalculArmees(historique, rapports, niveaux, combatsBase, mesurer = (_, fn) => fn(), rapprochementsInitiaux = null) {
            const h = mesurer('clonageHistorique', () => structuredClone(historique));
            const parCombat = new Map(combatsBase.map(x => [x.id, x]));
            for (const e of h.evenements) {
                if (!CalculVASocle.valide(e)) continue;
                const [debut, fin] = e.intervalleDate;
                e.contraintesBase = {};
                e.niveauxBaseHorsDomaine = [];
                for (const type of ['VA', 'TDP', 'EC']) {
                    const b = this.bornesExactes(niveaux?.parType?.[type], debut, fin);
                    if (b) {
                        e.contraintesBase[type] = b;
                        const max = {VA: Commun.VA_MAX, TDP: Commun.TDP_MAX, EC: Commun.EC_MAX}[type];
                        if (b.min > max) e.niveauxBaseHorsDomaine.push(type);
                    }
                }
                const resultat = parCombat.get(e.id);
                if (resultat) e.niveaux = this.evenementAvecNiveauxBase(e, resultat).niveaux;
            }
            mesurer('envois', () => {
                HistoriqueArmees.qualifierEnvois(h, h.parametresExperimentaux?.envois);
                HistoriqueArmees.documenterArmeesParalleles(h);
            });
            const candidats = rapprochementsInitiaux === null ? mesurer('rapprochements', () => [...HistoriqueArmees.rapprochements(h)]) : mesurer('reutilisationRapprochements', () => structuredClone(rapprochementsInitiaux));
            const liens = mesurer('enrichissementXP', () => HistoriqueArmees.enrichirRelations(h, candidats, CalculXP));
            const va = mesurer('socleVA', () => CalculVASocle.analyser(h, liens));
            const tdp = mesurer('socleTDP', () => CalculTDPSocle.analyser(h, liens, new Map(va.suitesCombat.map(s => [s.avant, s.apres]))));
            h.qualifications = mesurer('qualifications', () => QualificationArmeesSocle.analyser(h, tdp));
            h.soclePhysique = mesurer('soclePhysique', () => SoclePhysique.analyser(h, tdp));
            return {historique: h, rapprochements: liens, vaSocle: va, tdpSocle: tdp};
        }
        static intervallesNiveaux(historique) {
            const dates = historique.evenements.filter(e => !e.dateEstimee && !e.repostDe && !e.conflitAttribution && !e.anomalies?.includes('date_incoherente') && e.intervalleDate?.length === 2 && e.intervalleDate.every(Number.isSafeInteger) && e.intervalleDate[0] <= e.intervalleDate[1]);
            if (!dates.length) return [];
            const debut = Math.min(...dates.map(e => e.intervalleDate[0]));
            const fin = Math.max(...dates.map(e => e.intervalleDate[1]));
            const margeVA = typeof CalculTempsTrajet !== 'undefined' ? CalculTempsTrajet.tempsDepuisDistance(0, Infinity) * 1000 : 0;
            return this.TYPES_BASE.map(type => ({cle: `base:${type}`, type, debut: type === 'VA' ? Math.max(Date.UTC(2000, 0, 1), debut - margeVA) : debut, fin}));
        }
        static dateNiveau(n) {
            const s = String(n);
            if (!/^\d{12}$/.test(s)) throw new Error('Date de niveau invalide en base.');
            const texte = `${s.slice(0, 4)}-${s.slice(4, 6)}-${s.slice(6, 8)}T${s.slice(8, 10)}:${s.slice(10, 12)}:00.000Z`;
            const ms = Date.parse(texte);
            if (!Number.isSafeInteger(ms) || new Date(ms).toISOString() !== texte) throw new Error('Date de niveau invalide en base.');
            return ms;
        }
        static budgetsCertifies(base, intervalles) {
            const parCle = new Map(base.resultats.map(r => [r.cle, r]));
            return intervalles.map(h => {
                const r = parCle.get(h.cle) || {};
                const maximum = Number.isSafeInteger(r.budget_maximal) && r.budget_maximal >= 0 ? r.budget_maximal : null;
                const budgetCertifie = r.budget_certifie === true && maximum !== null && !r.negatives?.length;
                const requis = Number.isSafeInteger(h.avant) && Number.isSafeInteger(h.apres) && h.apres > h.avant ? h.apres - h.avant : null;
                return {cle: h.cle, type: h.type, debut: h.debut, fin: h.fin, budget_scores: r.budget_scores ?? null, budget_maximal: maximum, budget_certifie: budgetCertifie, requis, incompatible: budgetCertifie && requis !== null && requis > maximum};
            });
        }
        static conflitBudgetCertifie(budgets, type, avant, apres, debut, fin) {
            if (!Number.isSafeInteger(avant) || !Number.isSafeInteger(apres) || apres <= avant || !Number.isSafeInteger(debut) || !Number.isSafeInteger(fin) || debut > fin) return null;
            return budgets.find(b => b.budget_certifie && b.type === type && b.debut <= debut && b.fin >= fin && apres - avant > b.budget_maximal) || null;
        }
        static texteBudgetCertifie(b) {
            if (!b?.budget_certifie) return 'Budget de scores non certifié : aucune exclusion sur ce critère.';
            return `Budget maximal certifié : ${b.budget_maximal} point(s)${b.requis === null ? '' : ` · besoin : ${b.requis}${b.incompatible ? ' · évolution exclue par le budget certifié' : ' · évolution non contredite par ce budget'}`}.`;
        }
        static controleStabiliteScores(base, intervalles) {
            const parCle = new Map(base.resultats.map(r => [r.cle, r]));
            const booleen = v => typeof v === 'boolean' ? v : null;
            return intervalles.map(h => {
                const r = parCle.get(h.cle) || {};
                const c = r.couverture_scores;
                const couverture = c && typeof c === 'object' && !Array.isArray(c) ? c : null;
                const observee = booleen(r.stabilite_observee);
                const sousModele = booleen(r.stabilite_niveau_sous_modele);
                const certifiee = couverture?.couverture_instantanes === true && couverture?.identite === 'verifiee';
                const exploitable = certifiee && observee === true && sousModele === true;
                const evolution = Number.isSafeInteger(h.avant) && Number.isSafeInteger(h.apres) && h.apres > h.avant;
                const statut = exploitable ? 'stable_sous_modele' : observee === true ? 'stable_observee' : !couverture || !certifiee ? 'non_evaluable' : 'stabilite_non_etablie';
                return {cle: h.cle, type: h.type, debut: h.debut, fin: h.fin, couverture_instantanes: booleen(couverture?.couverture_instantanes), identite: couverture?.identite ?? null, nb_instantanes: Number.isSafeInteger(couverture?.nb_instantanes) ? couverture.nb_instantanes : null, ecart_max_minutes: Number.isFinite(couverture?.ecart_max_minutes) ? couverture.ecart_max_minutes : null, stabilite_observee: observee, stabilite_niveau_sous_modele: sousModele, statut, evolutionIncompatibleSousModele: evolution && exploitable, exclusionAutomatique: false};
            });
        }
        static texteStabiliteScores(r) {
            const texte = r.statut === 'stable_sous_modele' ? 'Niveau stable sous le modèle autorisé' : r.statut === 'stable_observee' ? 'Score stable observé, stabilité du niveau non démontrée' : r.statut === 'stabilite_non_etablie' ? 'Stabilité du score non établie' : 'Couverture insuffisante ou non renseignée : stabilité non évaluable';
            return `${texte}${r.evolutionIncompatibleSousModele ? ' · évolution incompatible sous ce modèle (diagnostic, sans exclusion automatique)' : ''}${r.nb_instantanes !== null ? ` · ${r.nb_instantanes} instantané(s)` : ''}${r.ecart_max_minutes !== null ? ` · écart maximal ${r.ecart_max_minutes} min` : ''}`;
        }
        static niveauxAveres(base, fenetres, hypotheses) {
            const parCle = new Map(base.resultats.map(r => [r.cle, r]));
            const parType = {};
            const anomalies = [];
            const evolutions = [];
            let nbCertifies = 0, nbNonCertifies = 0;
            for (const f of fenetres) {
                const r = parCle.get(f.cle);
                if (!Array.isArray(r?.niveaux_bruts)) throw new Error('Relevés de niveaux absents de la réponse.');
                const dates = new Map();
                for (const n of [...r.niveaux_bruts, ...(r.niveaux_encadrants || [])]) {
                    const date = this.dateNiveau(n.date_num);
                    if (!Number.isSafeInteger(n.niveau) || n.niveau < 0 || (r.niveaux_bruts.includes(n) && (date + 59999 < f.debut || date > f.fin))) throw new Error('Relevé de niveau invalide ou hors période.');
                    if (!dates.has(date)) dates.set(date, new Map());
                    const ns = dates.get(date);
                    ns.set(n.niveau, ns.get(n.niveau) === true || n.date_certifiee === true);
                }
                const releves = [...dates].sort((a, b) => a[0] - b[0]).flatMap(([date, niveaux]) => [...niveaux].map(([niveau, date_certifiee]) => ({date, niveau, date_certifiee})));
                const observations = releves.filter(o => o.date_certifiee);
                const relevesNonCertifies = releves.filter(o => !o.date_certifiee);
                nbCertifies += observations.length;
                nbNonCertifies += relevesNonCertifies.length;
                const minimumHistorique = releves.length ? Math.max(...releves.map(o => o.niveau)) : null;
                const conflits = [];
                for (let i = 1; i < observations.length; i++) {
                    const a = observations[i - 1], b = observations[i];
                    if (a.date === b.date || a.niveau > b.niveau) conflits.push({avant: a, apres: b});
                }
                if (conflits.length) anomalies.push(`${f.type} : observations exactes incompatibles avec une progression non décroissante.`);
                parType[f.type] = {observations, conflits, relevesNonCertifies, minimumHistorique};
                if (conflits.length) continue;
                const interieures = observations.filter(o => o.date + 59999 >= f.debut && o.date <= f.fin);
                for (let i = 1; i < interieures.length; i++) {
                    const a = interieures[i - 1], b = interieures[i];
                    if (b.niveau > a.niveau) evolutions.push({cle: `averee:${f.type}:${i}`, type: f.type, avant: a.niveau, apres: b.niveau, debut: a.date, fin: b.date + 59999, origines: ['Niveaux exacts en base']});
                }
            }
            const parHypothese = hypotheses.map(h => ({cle: h.cle, ...this.confronterPhase(h.avant, h.debut, h.fin, parType[h.type], h.apres)}));
            return {parType, anomalies, evolutions, parHypothese, nbCertifies, nbNonCertifies, provenanceCertifiee: nbCertifies > 0 && nbNonCertifies === 0, tableDisponible: base.table_niveaux_disponible === true};
        }
        static confronterPhase(avant, debut, fin, releves, apres = avant) {
            if (!releves || releves.conflits.length || !Number.isSafeInteger(debut) || !Number.isSafeInteger(fin) || debut > fin) return {statut: 'non_evaluable', contradictions: []};
            // Conditions nécessaires seulement : une minute datée est un intervalle, pas un instant.
            const contradictions = releves.observations.filter(o => (o.date + 59999 < debut && o.niveau > avant) || (o.date > fin && o.niveau < apres));
            const encadrement = avant === apres && !contradictions.length && releves.observations.some(o => o.niveau === avant && o.date + 59999 <= debut) && releves.observations.some(o => o.niveau === avant && o.date >= fin);
            return {statut: contradictions.length ? 'incompatible_niveaux_exacts' : encadrement ? 'confirme_par_encadrement' : releves.observations.length ? 'non_contredit' : releves.relevesNonCertifies?.length ? 'provenance_non_certifiee' : 'sans_releve', contradictions};
        }
        static confronterVA(niveaux, classementVA) {
            const releves = niveaux.parType.VA;
            const resultats = (classementVA.chronologie?.hypotheses || []).map((h, i) => {
                const phases = (h.phases || []).map((p, j) => {
                    const env = h.enveloppes?.[j];
                    return {va: p.va, ...this.confronterPhase(p.va, env?.debutMin ?? p.debut, env?.finMax ?? p.fin, releves)};
                });
                return {numero: i + 1, nom: phases.map(p => `VA${p.va}?`).join(' → '), phases, incompatible: phases.some(p => p.statut === 'incompatible_niveaux_exacts')};
            });
            return {resultats, conservees: resultats.filter(r => !r.incompatible), exclues: resultats.filter(r => r.incompatible), rechercheComplete: classementVA.chronologie?.complet === true};
        }
        static budgetAvere(niveaux, base, hs = niveaux.evolutions) {
            const ressources = [], besoins = new Map();
            const champs = {A: ['technology_score_diff'], B: ['technology_score_diff'], VA: ['technology_score_diff'], VC: ['technology_score_diff'], EC: ['building_score_diff'], EP: ['building_score_diff'], D: ['building_score_diff'], L: ['building_score_diff'], TDP: ['technology_score_diff', 'building_score_diff']};
            for (const champ of ['technology_score_diff', 'building_score_diff']) {
                let fin = -Infinity;
                for (const v of base.variations.filter(v => v[champ] > 0).sort((a, b) => a.avant - b.avant || a.apres - b.apres)) {
                    if (!Number.isSafeInteger(v[champ]) || v.avant < fin) return {statut: 'non_evaluable', raison: 'Variations invalides ou chevauchantes.'};
                    fin = v.apres;
                    const date = s => typeof s === 'string' ? Date.parse(s.slice(0, 16) + ':00Z') : NaN;
                    const debut = date(v.du), finCivile = date(v.au);
                    if (!Number.isSafeInteger(debut) || !Number.isSafeInteger(finCivile)) return {statut: 'non_evaluable', raison: 'Dates civiles de variation absentes.'};
                    // En cas de retour à l'heure d'hiver, élargir plutôt que perdre une variation.
                    const marge = v.du.slice(16) !== v.au.slice(16) ? 3600000 : 0;
                    ressources.push({id: v.id, champ, capacite: v[champ], debut: Math.min(debut, finCivile) - marge, fin: Math.max(debut, finCivile) + 59999 + marge});
                }
            }
            for (const h of hs) besoins.set(h.cle, ressources.flatMap((r, i) => champs[h.type].includes(r.champ) && r.fin >= h.debut && r.debut <= h.fin ? [i] : []));
            return this.allouerScores(hs, ressources, besoins);
        }
        static fusionnerPassages(niveaux, hypotheses = []) {
            // Un passage n-1 -> n est unique si les niveaux ne diminuent pas.
            const passages = new Map(), conflits = [];
            let operations = 0;
            for (const [origine, hs] of [['base', niveaux.evolutions], ['hypothese', hypotheses]]) {
                for (const h of hs) {
                    if (!this.TYPES_BASE.includes(h.type) || !Number.isSafeInteger(h.avant) || h.avant < 0 || !Number.isSafeInteger(h.apres) || h.apres <= h.avant || !Number.isSafeInteger(h.debut) || !Number.isSafeInteger(h.fin) || h.fin < h.debut || (operations += h.apres - h.avant) > 5000) return {statut: 'non_evaluable', raison: 'Passages invalides ou limite de calcul atteinte.'};
                    for (let n = h.avant + 1; n <= h.apres; n++) {
                        const cle = `${h.type}:${n}`;
                        if (!passages.has(cle)) passages.set(cle, {cle, type: h.type, avant: n - 1, apres: n, debut: h.debut, fin: h.fin, avere: false, hypothese: false, sources: []});
                        const p = passages.get(cle);
                        p.debut = Math.max(p.debut, h.debut);
                        p.fin = Math.min(p.fin, h.fin);
                        p[origine === 'base' ? 'avere' : 'hypothese'] = true;
                        p.sources.push({origine, cle: h.cle});
                    }
                }
            }
            for (const p of passages.values()) {
                const r = niveaux.parType?.[p.type];
                if (r?.conflits?.length) return {statut: 'non_evaluable', raison: `Niveaux exacts contradictoires : ${p.type}.`};
                const observations = r?.observations || [];
                let a = 0, b = observations.length;
                while (a < b) {
                    const m = Math.floor((a + b) / 2);
                    if (observations[m].niveau < p.apres) a = m + 1;
                    else b = m;
                }
                if (a > 0) p.debut = Math.max(p.debut, observations[a - 1].date);
                if (a < observations.length) p.fin = Math.min(p.fin, observations[a].date + 59999);
                if (p.debut > p.fin) conflits.push(p.cle);
            }
            return {statut: conflits.length ? 'conflit_fenetres' : 'ok', passages: [...passages.values()], conflits};
        }
        static DUREES_DEVELOPPEMENT = {
            A: [120, [21, 29], true], B: [120, [21, 29], true],
            VA: [200, [20, 29], true], VC: [200, [20, 29], true],
            D: [400, [21, 29, 36], false], L: [500, [20, 29], false],
            EC: [150, [23, 31], false], EP: [500, [20, 31], false],
            COUVEUSE: [180, [23, 31, 37], false], SOLARIUM: [1000, [19, 27, 34], false],
            TECHNIQUE_PONTE: [120, [21, 29, 36], true]
        };
        static tempsDeveloppement(type, niveau, bonus) {
            const t = Object.hasOwn(this.DUREES_DEVELOPPEMENT, type) ? this.DUREES_DEVELOPPEMENT[type] : null;
            if (!t || !Number.isSafeInteger(niveau) || niveau < 1 || niveau > 500 || !Number.isSafeInteger(bonus) || bonus < 0 || bonus > 500) return null;
            const [base, paliers, recherche] = t;
            let numerateur = BigInt(base), denominateur = 1n, debut = 2;
            let facteur = recherche ? [17n, 10n] : [8n, 5n];
            const coefficients = [[13n, 10n], [6n, 5n], [28n, 25n]];
            const appliquer = n => {
                numerateur *= facteur[0] ** BigInt(n);
                denominateur *= facteur[1] ** BigInt(n);
            };
            for (const [i, seuil] of paliers.entries()) {
                if (niveau < seuil) break;
                appliquer(seuil - debut);
                facteur = coefficients[i];
                debut = seuil;
            }
            appliquer(niveau - debut + 1);
            numerateur *= 9n ** BigInt(bonus);
            denominateur *= 10n ** BigInt(bonus);
            return (2n * numerateur + denominateur) / (2n * denominateur);
        }
        static plafondsDurees(budgets, familles) {
            const fenetres = new Map();
            for (const b of budgets) {
                if (b.budget_certifie !== true || !Number.isSafeInteger(b.budget_maximal) || b.budget_maximal < 0 || !Number.isSafeInteger(b.debut) || !Number.isSafeInteger(b.fin) || b.debut > b.fin) continue;
                const famille = Object.hasOwn(familles, b.type) ? familles[b.type] : null;
                const champs = famille === 'total' ? ['technologie', 'construction'] : [famille];
                const scores = champs.map(c => b.budget_scores?.scores?.[c === 'technologie' ? 'technology_score' : c === 'construction' ? 'building_score' : '']);
                if (!famille || scores.some(s => s?.certifie !== true || !Number.isSafeInteger(s.score_avant) || s.score_avant < 0 || !Number.isSafeInteger(s.score_apres) || s.score_apres < s.score_avant || s.maximum !== s.score_apres - s.score_avant) || scores.reduce((s, v) => s + v.maximum, 0) !== b.budget_maximal) continue;
                const cle = JSON.stringify([b.debut, b.fin]);
                if (!fenetres.has(cle)) fenetres.set(cle, {debut: b.debut, fin: b.fin, technologie: Infinity, construction: Infinity, budgetTechnologie: Infinity, budgetConstruction: Infinity});
                const f = fenetres.get(cle);
                champs.forEach((c, i) => {
                    f[c] = Math.min(f[c], scores[i].score_apres);
                    const k = c === 'technologie' ? 'budgetTechnologie' : 'budgetConstruction';
                    f[k] = Math.min(f[k], scores[i].maximum);
                });
            }
            return [...fenetres.values()];
        }
        static dureesDeveloppement(niveaux, passages, plafonds, memo) {
            const controles = [];
            let partiel = false;
            for (const f of plafonds) {
                const minimums = Object.fromEntries(this.TYPES_BASE.map(t => [t, 0]));
                for (const t of this.TYPES_BASE) {
                    const observations = niveaux.parType?.[t]?.observations || [];
                    let a = 0, b = observations.length;
                    while (a < b) {
                        const milieu = Math.floor((a + b) / 2);
                        if (observations[milieu].date + 59999 <= f.fin) a = milieu + 1;
                        else b = milieu;
                    }
                    const o = observations[a - 1];
                    if (o?.date_certifiee === true) minimums[t] = o.niveau;
                }
                for (const p of passages) {
                    if (p.fin <= f.fin) minimums[p.type] = Math.max(minimums[p.type], p.apres);
                }
                const m = minimums, requis = (n, decalage) => n > 0 ? n + decalage : 0;
                const communication = Math.max(requis(m.EC, 9), requis(m.EP, 2));
                const laboratoire = Math.max(requis(m.A, 1), requis(m.B, 1), requis(m.VA, 2), requis(m.VC, 2), requis(m.D, 1), requis(m.L, 2), communication);
                const resteTech = f.technologie - m.A - m.B - m.VA - m.VC - communication;
                const resteBat = f.construction - m.D - m.L - m.EC - m.EP;
                const resteTotal = Math.floor((resteTech + resteBat - m.TDP) / 2);
                const architecture = Math.min(resteTech, resteBat, resteTotal);
                const salleAnalyse = Math.min(Math.floor(resteBat / 2), resteBat - laboratoire, resteTotal);
                for (const [famille, bonus] of [['technologie', salleAnalyse], ['construction', architecture]]) {
                    const inclus = passages.filter(p => p.debut >= f.debut && p.fin <= f.fin && Object.hasOwn(this.DUREES_DEVELOPPEMENT, p.type) && this.DUREES_DEVELOPPEMENT[p.type][2] === (famille === 'technologie'));
                    if (inclus.length < 2) continue;
                    if (!Number.isSafeInteger(bonus) || bonus < 0 || bonus > 500) { partiel = true; continue; }
                    let somme = 0n, possibleAvant = 0n, valide = true;
                    const premiers = new Map();
                    for (const p of inclus) {
                        if (!premiers.has(p.type) || p.apres < premiers.get(p.type)) premiers.set(p.type, p.apres);
                    }
                    for (const p of inclus) {
                        const cle = JSON.stringify([p.type, p.apres, bonus]);
                        if (!memo.has(cle)) {
                            if (memo.size >= 8192) { valide = false; break; }
                            memo.set(cle, this.tempsDeveloppement(p.type, p.apres, bonus));
                        }
                        const d = memo.get(cle);
                        if (d === null) { valide = false; break; }
                        somme += d;
                        if (p.apres === premiers.get(p.type) && d > possibleAvant) possibleAvant = d;
                    }
                    if (!valide) { partiel = true; continue; }
                    const debut = Math.min(...inclus.map(p => p.debut)), fin = Math.max(...inclus.map(p => p.fin));
                    const disponible = Math.ceil((fin - debut + 1) / 1000), minimum = somme - possibleAvant;
                    const minimumSecondes = minimum <= BigInt(Number.MAX_SAFE_INTEGER) ? Number(minimum) : minimum.toString();
                    controles.push({famille, debut, fin, bonusMaximum: bonus, minimumSecondes, disponibleSecondes: disponible, incompatible: minimum > BigInt(disponible), passages: inclus.map(p => p.cle)});
                }
            }
            return {controles, partiel};
        }
        static fenetresPonte(certificats, plafonds) {
            const fenetres = new Map(), acquerir = (debut, fin) => {
                const cle = JSON.stringify([debut, fin]);
                if (!fenetres.has(cle)) fenetres.set(cle, {debut, fin, technologie: Infinity, construction: Infinity, total: Infinity, scoreTechnologie: Infinity, scoreConstruction: Infinity});
                return fenetres.get(cle);
            };
            for (const b of certificats) {
                const f = acquerir(b.debut, b.fin);
                f[b.famille] = Math.min(f[b.famille], b.maximum);
            }
            for (const p of plafonds) {
                const f = acquerir(p.debut, p.fin);
                f.technologie = Math.min(f.technologie, p.budgetTechnologie);
                f.construction = Math.min(f.construction, p.budgetConstruction);
                f.scoreTechnologie = p.technologie;
                f.scoreConstruction = p.construction;
            }
            return [...fenetres.values()];
        }
        static minimumsPonte(niveaux, passages, fin) {
            const minimums = Object.fromEntries(this.TYPES_BASE.map(t => [t, 0]));
            for (const t of this.TYPES_BASE) {
                const observations = niveaux.parType?.[t]?.observations || [];
                let a = 0, b = observations.length;
                while (a < b) {
                    const milieu = Math.floor((a + b) / 2);
                    if (observations[milieu].date + 59999 <= fin) a = milieu + 1;
                    else b = milieu;
                }
                const o = observations[a - 1];
                if (o?.date_certifiee === true) minimums[t] = o.niveau;
            }
            for (const p of passages) if (p.fin <= fin) minimums[p.type] = Math.max(minimums[p.type], p.apres);
            return minimums;
        }
        static dureeFilePonte(passages, bonus, memo, disponible) {
            if (passages.length < 2) return true;
            if (!Number.isSafeInteger(bonus) || bonus < 0 || bonus > 500) return null;
            let somme = 0n, possibleAvant = 0n;
            const premiers = new Map();
            for (const p of passages) {
                if (!premiers.has(p.type) || p.apres < premiers.get(p.type)) premiers.set(p.type, p.apres);
            }
            for (const p of passages) {
                const cle = JSON.stringify([p.type, p.apres, bonus]);
                if (!memo.has(cle)) {
                    if (memo.size >= 8192) return null;
                    memo.set(cle, this.tempsDeveloppement(p.type, p.apres, bonus));
                }
                const d = memo.get(cle);
                if (d === null) return null;
                somme += d;
                if (p.apres === premiers.get(p.type) && d > possibleAvant) possibleAvant = d;
            }
            return somme - possibleAvant <= BigInt(disponible);
        }
        static contextePonte(niveaux, passages, f, inclus, apres, recherches, constructions) {
            const m = this.minimumsPonte(niveaux, passages, f.fin), requis = (v, d) => v > 0 ? v + d : 0;
            const communication = Math.max(requis(m.EC, 9), requis(m.EP, 2)), archMin = Math.max(requis(m.D, 1), requis(m.L, 2));
            const laboratoire = Math.max(requis(m.A, 1), requis(m.B, 1), requis(m.VA, 2), requis(m.VC, 2), archMin, communication);
            const tech = f.scoreTechnologie - m.A - m.B - m.VA - m.VC - communication;
            const bat = f.scoreConstruction - m.D - m.L - m.EC - m.EP;
            const bonusTotal = Math.floor((tech + bat - Math.max(apres, m.TDP)) / 2);
            const disponible = Math.ceil((Math.max(...inclus.map(p => p.fin)) - Math.min(...inclus.map(p => p.debut)) + 1) / 1000);
            return {apres, tdpMin: m.TDP, archMin, laboratoire, tech, bat, bonusTotal, disponible, recherches, constructions};
        }
        static plafondsCandidatPonte(contexte, finP) {
            const {apres, tdpMin, archMin, laboratoire, tech, bat, bonusTotal} = contexte;
            const labMin = Math.max(laboratoire, finP), resteTech = tech - finP, resteBat = bat - (apres - finP);
            if (resteTech < archMin || resteBat < labMin || resteTech + resteBat - archMin - labMin < Math.max(0, tdpMin - apres)) return null;
            return {architecture: Math.min(resteTech, resteBat, bonusTotal), salle: Math.min(Math.floor(resteBat / 2), resteBat - labMin, bonusTotal)};
        }
        static dureesCandidatPonte(contexte, depart, delta, plafonds, memo) {
            const [p, c, s] = depart, [dp, dc, ds] = delta;
            const r = contexte.recherches.slice(), b = contexte.constructions.slice();
            const ajouter = (file, type, avant, hausse) => {
                for (let j = 1; j <= hausse; j++) file.push({type, apres: avant + j});
            };
            ajouter(r, 'TECHNIQUE_PONTE', p, dp);
            ajouter(b, 'COUVEUSE', c, dc);
            ajouter(b, 'SOLARIUM', s, ds);
            const dr = this.dureeFilePonte(r, plafonds.salle, memo, contexte.disponible);
            const db = this.dureeFilePonte(b, plafonds.architecture, memo, contexte.disponible);
            return dr === false || db === false ? false : dr === null || db === null ? null : true;
        }
        static verifierDifferencesPonte(arcs, n, limite) {
            const distances = Array(n).fill(0);
            for (let i = 0; i < n; i++) {
                let modifie = false;
                for (const [a, b, poids] of arcs) {
                    if (--limite.restants < 0) return null;
                    if (distances[b] <= distances[a] + poids) continue;
                    distances[b] = distances[a] + poids;
                    modifie = true;
                }
                if (!modifie) return true;
            }
            return false;
        }
        static chronologiePonte(niveaux, passages, fenetres, controles, memo, limite) {
            const initial = limite.restants, ancres = [...new Set(controles.flatMap(c => [c.avant, c.apres]))].sort((a, b) => a - b);
            const resultat = (statut, motif, dureesPartielles = false) => ({statut, motif, nbControles: controles.length, nbAncres: ancres.length, operations: initial - limite.restants, dureesPartielles});
            if (controles.some(c => c.statut === 'incompatible')) return resultat('non_evaluable', 'conflit_local');
            if (controles.length < 2) return resultat('non_evaluable', 'moins_de_deux_fenetres');
            const depenser = (n = 1) => (limite.restants -= n) >= 0;
            if (ancres.length > 128 || limite.restants <= 0) return resultat('partiel', 'limite_calcul');
            const indices = new Map(ancres.map((n, i) => [n, i]));
            const contraintes = controles.map(c => ({a: indices.get(c.avant), b: indices.get(c.apres), c, bornes: c.repartitionRestante || c.repartitionBudget}));
            const arcs = [];
            for (let i = 1; i < ancres.length; i++) arcs.push([i - 1, i, ancres[i] - ancres[i - 1]], [i, i - 1, 0]);
            for (const {a, b, bornes} of contraintes) arcs.push([a, b, bornes.technique[1]], [b, a, -bornes.technique[0]]);
            const budgetsCompatibles = this.verifierDifferencesPonte(arcs, ancres.length, limite);
            if (budgetsCompatibles === null) return resultat('partiel', 'limite_calcul');
            if (!budgetsCompatibles) return resultat('incompatible', 'repartitions_budgets_inconciliables');
            const parFenetre = new Map(fenetres.map(f => [JSON.stringify([f.debut, f.fin]), f]));
            for (const r of contraintes) {
                const f = parFenetre.get(JSON.stringify([r.c.debut, r.c.fin]));
                if (!f || !Number.isFinite(f.scoreTechnologie) && !Number.isFinite(f.scoreConstruction)) continue;
                if (!depenser(passages.length)) return resultat('partiel', 'limite_calcul');
                const inclus = passages.filter(p => p.debut >= f.debut && p.fin <= f.fin);
                const recherches = inclus.filter(p => this.DUREES_DEVELOPPEMENT[p.type]?.[2] === true), constructions = inclus.filter(p => this.DUREES_DEVELOPPEMENT[p.type]?.[2] === false);
                r.contexte = this.contextePonte(niveaux, passages, f, inclus, r.c.apres, recherches, constructions);
                r.vecteurs = Array.isArray(r.c.repartitions) ? new Set(r.c.repartitions.map(v => JSON.stringify([v.technique, v.couveuse, v.solarium]))) : null;
            }
            if (!contraintes.some(r => r.contexte)) return resultat('non_contredit', 'budgets_seuls', true);
            if (ancres.at(-1) > 500) return resultat('partiel', 'limite_calcul');
            const origine = ancres.length;
            for (const [i, n] of ancres.entries()) arcs.push([origine, i, n], [i, origine, 0]);
            for (const r of contraintes) {
                if (!r.contexte) continue;
                const {tech, bat, apres, archMin, laboratoire, tdpMin} = r.contexte;
                const resteTotal = tech + bat - Math.max(apres, tdpMin) - archMin;
                const min = Math.max(0, laboratoire + apres - bat), max = Math.min(apres, tech - archMin, resteTotal);
                if (bat < apres || resteTotal < laboratoire || min > max) return resultat('incompatible', 'plafonds_composantes_inconciliables');
                arcs.push([origine, r.b, max], [r.b, origine, -min]);
            }
            const plafondsCompatibles = this.verifierDifferencesPonte(arcs, ancres.length + 1, limite);
            if (plafondsCompatibles === null) return resultat('partiel', 'limite_calcul');
            if (!plafondsCompatibles) return resultat('incompatible', 'plafonds_composantes_inconciliables');
            const actives = ancres.map((_, i) => contraintes.filter(r => r.a < i && i <= r.b));
            const chemin = [];
            const chercher = (i, precedent, partiel) => {
                const hausse = ancres[i] - (i ? ancres[i - 1] : 0);
                for (let p = 0; p <= hausse; p++) {
                    candidatures:
                    for (let c = 0; c <= hausse - p; c++) {
                        if (!depenser()) return null;
                        const actuel = [precedent[0] + p, precedent[1] + c, precedent[2] + hausse - p - c];
                        let incomplet = partiel;
                        for (const r of actives[i]) {
                            if (!depenser()) return null;
                            const debut = chemin[r.a], delta = actuel.map((v, j) => v - debut[j]), restant = ancres[r.b] - ancres[i];
                            const valeurs = {technique: delta[0], couveuse: delta[1], solarium: delta[2], construction: delta[1] + delta[2]};
                            for (const [k, v] of Object.entries(valeurs)) {
                                if (v > r.bornes[k][1] || v + restant < r.bornes[k][0]) continue candidatures;
                            }
                            if (i !== r.b) continue;
                            if (!r.contexte) { incomplet = true; continue; }
                            if (r.vecteurs && !r.vecteurs.has(JSON.stringify(delta))) continue candidatures;
                            const plafonds = this.plafondsCandidatPonte(r.contexte, actuel[0]);
                            if (!plafonds) continue candidatures;
                            if (!depenser(1 + r.c.requis + r.contexte.recherches.length + r.contexte.constructions.length)) return null;
                            const durees = this.dureesCandidatPonte(r.contexte, debut, delta, plafonds, memo);
                            if (durees === false) continue candidatures;
                            incomplet ||= durees === null;
                        }
                        chemin[i] = actuel;
                        if (i === ancres.length - 1) return {incomplet};
                        const suite = chercher(i + 1, actuel, incomplet);
                        if (suite !== false) return suite;
                    }
                }
                return false;
            };
            const temoin = chercher(0, [0, 0, 0], false);
            if (temoin === null) return resultat('partiel', 'limite_calcul');
            if (temoin === false) return resultat('incompatible', 'aucune_trajectoire_commune');
            return resultat('non_contredit', 'trajectoire_non_contredite', temoin.incomplet);
        }
        static repartitionsPonte(niveaux, passages, fenetres, memo, limite) {
            const controles = [];
            let partiel = false;
            for (const f of fenetres) {
                const inclus = passages.filter(p => p.debut >= f.debut && p.fin <= f.fin);
                const ponte = inclus.filter(p => p.type === 'TDP');
                if (!ponte.length) continue;
                const avant = Math.min(...ponte.map(p => p.avant)), apres = Math.max(...ponte.map(p => p.apres));
                const n = apres - avant;
                const recherches = inclus.filter(p => this.DUREES_DEVELOPPEMENT[p.type]?.[2] === true);
                const constructions = inclus.filter(p => this.DUREES_DEVELOPPEMENT[p.type]?.[2] === false);
                const plafondTech = f.technologie - recherches.length, plafondBat = f.construction - constructions.length;
                const minTP = Math.max(0, n - plafondBat), maxTP = Math.min(n, plafondTech);
                const intervalle = {debut: f.debut, fin: f.fin, avant, apres, requis: n, autres: {technologie: recherches.length, construction: constructions.length}};
                if (minTP > maxTP || f.total - recherches.length - constructions.length < n) {
                    controles.push({...intervalle, statut: 'incompatible', motif: 'budget_scores', repartitionBudget: null});
                    continue;
                }
                const budget = {technique: [minTP, maxTP], construction: [n - maxTP, n - minTP], couveuse: [0, n - minTP], solarium: [0, n - minTP]};
                const bilan = {...intervalle, repartitionBudget: budget, repartitionRestante: null, statut: 'non_contredit', nbRepartitions: null, repartitions: null, dureesPartielles: false};
                if (!Number.isFinite(f.scoreTechnologie) && !Number.isFinite(f.scoreConstruction)) {
                    const nb = (maxTP - minTP + 1) * (2 * n - minTP - maxTP + 2) / 2;
                    const repartitions = nb <= 100 ? [] : null;
                    if (repartitions) {
                        for (let dp = minTP; dp <= maxTP; dp++) {
                            for (let dc = 0; dc <= n - dp; dc++) repartitions.push({technique: dp, couveuse: dc, solarium: n - dp - dc});
                        }
                    }
                    controles.push({...bilan, motif: 'budget_seul', repartitionRestante: budget, nbRepartitions: nb, repartitions, dureesPartielles: true});
                    continue;
                }
                if (apres > 500 || limite.restants <= 0) {
                    controles.push({...bilan, statut: 'partiel', motif: 'limite_calcul'});
                    partiel = true;
                    continue;
                }
                const contexte = this.contextePonte(niveaux, passages, f, inclus, apres, recherches, constructions);
                const restantes = {technique: [Infinity, -Infinity], construction: [Infinity, -Infinity], couveuse: [Infinity, -Infinity], solarium: [Infinity, -Infinity]};
                let nb = 0, complete = true, dureesPartielles = false;
                const repartitions = [];
                exploration:
                for (let dp = minTP; dp <= maxTP; dp++) {
                    for (let dc = 0; dc <= n - dp; dc++) {
                        const ds = n - dp - dc;
                        let admissible = false;
                        candidat:
                        for (let p = 0; p <= avant; p++) {
                            const plafonds = this.plafondsCandidatPonte(contexte, p + dp);
                            if (!plafonds) {
                                if (--limite.restants < 0) { complete = false; break exploration; }
                                continue;
                            }
                            for (let c = 0; c <= avant - p; c++) {
                                const s = avant - p - c;
                                limite.restants -= 1 + n + recherches.length + constructions.length;
                                if (limite.restants < 0) { complete = false; break exploration; }
                                const durees = this.dureesCandidatPonte(contexte, [p, c, s], [dp, dc, ds], plafonds, memo);
                                if (durees === false) continue;
                                dureesPartielles ||= durees === null;
                                admissible = true;
                                break candidat;
                            }
                        }
                        if (!admissible) continue;
                        nb++;
                        if (nb <= 100) repartitions.push({technique: dp, couveuse: dc, solarium: ds});
                        for (const [k, v] of Object.entries({technique: dp, construction: dc + ds, couveuse: dc, solarium: ds})) {
                            restantes[k][0] = Math.min(restantes[k][0], v);
                            restantes[k][1] = Math.max(restantes[k][1], v);
                        }
                    }
                }
                if (!complete) {
                    partiel = true;
                    controles.push({...bilan, statut: 'partiel', motif: 'limite_calcul'});
                } else {
                    controles.push({...bilan, statut: nb ? 'non_contredit' : 'incompatible', motif: nb ? undefined : 'aucune_repartition_admissible', nbRepartitions: nb, repartitions: nb <= 100 ? repartitions : null, repartitionRestante: nb ? restantes : null, dureesPartielles});
                }
            }
            return {controles, partiel};
        }
        static contexteBudgetsCertifies(budgets, maximumOperations = 200000, maximumPonte = 100000) {
            const familles = {A: 'technologie', B: 'technologie', VA: 'technologie', VC: 'technologie', D: 'construction', L: 'construction', EC: 'construction', EP: 'construction', TDP: 'total'};
            const fenetres = new Map();
            for (const b of budgets) {
                const famille = Object.hasOwn(familles, b.type) ? familles[b.type] : null;
                if (!famille || b.budget_certifie !== true || !Number.isSafeInteger(b.budget_maximal) || b.budget_maximal < 0 || !Number.isSafeInteger(b.debut) || !Number.isSafeInteger(b.fin) || b.debut > b.fin) continue;
                const cle = JSON.stringify([famille, b.debut, b.fin]);
                const precedent = fenetres.get(cle);
                if (!precedent || b.budget_maximal < precedent.maximum) fenetres.set(cle, {certificat: b.cle, famille, debut: b.debut, fin: b.fin, maximum: b.budget_maximal});
            }
            const plafondsDurees = this.plafondsDurees(budgets, familles);
            for (const p of plafondsDurees) {
                for (const [famille, maximum] of [['technologie', p.budgetTechnologie], ['construction', p.budgetConstruction]]) {
                    if (!Number.isSafeInteger(maximum) || maximum < 0) continue;
                    const cle = JSON.stringify([famille, p.debut, p.fin]), precedent = fenetres.get(cle);
                    if (!precedent || maximum < precedent.maximum) fenetres.set(cle, {certificat: 'score:' + famille, famille, debut: p.debut, fin: p.fin, maximum});
                }
            }
            const certificats = [...fenetres.values()];
            return {familles, certificats, plafondsDurees, fenetresPonte: this.fenetresPonte(certificats, plafondsDurees), memoDurees: new Map(), limitePonte: {restants: maximumPonte}, limiteChronologiePonte: {restants: maximumPonte}, operations: 0, maximumOperations};
        }
        static evaluerBudgetsCertifies(niveaux, hs, contexte) {
            const {familles, certificats, plafondsDurees, fenetresPonte, memoDurees, limitePonte, limiteChronologiePonte, maximumOperations} = contexte;
            if (contexte.operations > maximumOperations) return {statut: 'non_evaluable', raison: 'Limite de calcul atteinte.', deficits: []};
            const fusion = this.fusionnerPassages(niveaux, hs);
            if (fusion.statut !== 'ok') return {statut: fusion.statut, raison: fusion.raison, conflits: fusion.conflits || [], deficits: []};
            const passages = fusion.passages;
            if (!passages.length) return {statut: 'sans_evolution', deficits: [], nbFenetres: 0};
            const contientPonte = passages.some(p => p.type === 'TDP');
            contexte.operations += passages.length * (certificats.length + plafondsDurees.length + (contientPonte ? fenetresPonte.length : 0));
            if (contexte.operations > maximumOperations) return {statut: 'non_evaluable', raison: 'Limite de calcul atteinte.', deficits: []};
            let nbFenetres = 0;
            const deficits = [];
            for (const b of certificats) {
                const inclus = passages.filter(p => p.debut >= b.debut && p.fin <= b.fin && (b.famille === 'total' || familles[p.type] === b.famille));
                if (!inclus.length) continue;
                nbFenetres++;
                if (inclus.length > b.maximum) deficits.push({...b, requis: inclus.length, manque: inclus.length - b.maximum, passages: inclus.map(p => ({cle: p.cle, avere: p.avere, hypothese: p.hypothese}))});
            }
            const durees = this.dureesDeveloppement(niveaux, passages, plafondsDurees, memoDurees);
            const ponte = contientPonte ? this.repartitionsPonte(niveaux, passages, fenetresPonte, memoDurees, limitePonte) : {controles: [], partiel: false};
            if (contientPonte) {
                ponte.chronologie = this.chronologiePonte(niveaux, passages, fenetresPonte, ponte.controles, memoDurees, limiteChronologiePonte);
                ponte.partiel ||= ponte.chronologie.statut === 'partiel';
            }
            const controle = nbFenetres || durees.controles.length || ponte.controles.length;
            return {statut: deficits.length || durees.controles.some(d => d.incompatible) || ponte.controles.some(d => d.statut === 'incompatible') || ponte.chronologie?.statut === 'incompatible' ? 'incompatible' : controle ? 'non_contredit' : 'non_evaluable', raison: controle ? undefined : 'Aucun passage nécessairement couvert.', nbFenetres, deficits, durees, ponte};
        }
        static creerControleTrajectoires(type, niveaux, budgets, baseBilan = null) {
            const bilan = {actif: false, raison: null, examines: 0, caches: 0, exclus: 0, partiel: false, limiteAtteinte: false, operations: 0};
            const inactif = raison => ({bilan: {...bilan, raison}, tester: () => null});
            if (!niveaux || !budgets.length) return inactif('aucun_budget_certifie');
            if (niveaux.anomalies?.length) return inactif('historique_exact_contradictoire');
            const contexte = this.contexteBudgetsCertifies(budgets, 60000, 30000);
            if (!contexte.certificats.length || type === 'VA' && !contexte.certificats.some(b => b.famille !== 'construction') && !contexte.plafondsDurees.length) return inactif('aucun_budget_pertinent');
            const base = baseBilan || this.evaluerBudgetsCertifies(niveaux, [], contexte);
            if (['incompatible', 'conflit_fenetres'].includes(base.statut)) return inactif('preuves_independantes_contradictoires');
            if (base.statut === 'non_evaluable' && base.raison !== 'Aucun passage nécessairement couvert.') return inactif('controle_independant_incomplet');
            const basePartielle = !!(base.durees?.partiel || base.ponte?.partiel);
            bilan.partiel = basePartielle;
            bilan.preuvesIndependantesPartielles = basePartielle;
            bilan.actif = true;
            const cache = new Map(), cleNiveau = type === 'VA' ? 'va' : 'tdp';
            const tester = phases => {
                if (phases.length < 2 || bilan.limiteAtteinte) return null;
                if (phases.some((p, i) => !Number.isSafeInteger(p[cleNiveau]) || p[cleNiveau] < 0 || !Number.isSafeInteger(p.debut) || !Number.isSafeInteger(p.fin) || p.debut > p.fin || i > 0 && (p[cleNiveau] <= phases[i - 1][cleNiveau] || p.debut <= phases[i - 1].fin))) return null;
                const cle = JSON.stringify(phases.map(p => [p[cleNiveau], p.debut, p.fin]));
                if (cache.has(cle)) { bilan.caches++; return cache.get(cle); }
                if (bilan.examines >= 200 || contexte.operations > contexte.maximumOperations) { bilan.partiel = true; bilan.limiteAtteinte = true; return null; }
                const hs = phases.slice(1).map((p, i) => ({cle: `trajectoire:${type}:${i + 1}`, type, avant: phases[i][cleNiveau], apres: p[cleNiveau], debut: phases[i].debut, fin: p.fin, origines: ['Trajectoire testée avec preuves indépendantes']}));
                bilan.examines++;
                const r = this.evaluerBudgetsCertifies(niveaux, hs, contexte);
                bilan.operations = contexte.operations;
                let conflit = null;
                if (r.statut === 'conflit_fenetres') conflit = {motif: 'fenetres_exactes', passages: r.conflits};
                else if (r.statut === 'incompatible') {
                    const d = r.deficits.find(d => d.manque > 0);
                    const temps = r.durees?.controles.find(d => d.incompatible);
                    const ponte = r.ponte?.controles.find(d => d.statut === 'incompatible');
                    if (d) conflit = {motif: 'budget_commun', preuve: d};
                    else if (!basePartielle && temps) conflit = {motif: 'duree_minimale', preuve: temps};
                    else if (!basePartielle && ponte) conflit = {motif: 'repartition_TdP', preuve: ponte};
                    else if (!basePartielle && r.ponte?.chronologie?.statut === 'incompatible') conflit = {motif: 'chronologie_TdP', preuve: r.ponte.chronologie};
                }
                if (conflit) bilan.exclus++;
                if (r.durees?.partiel || r.ponte?.partiel || r.statut === 'non_evaluable' && r.raison !== 'Aucun passage nécessairement couvert.') bilan.partiel = true;
                cache.set(cle, conflit);
                return conflit;
            };
            return {bilan, tester};
        }
        static budgetCommunCertifie(niveaux, hypotheses, budgets, classementVA) {
            const contexte = this.contexteBudgetsCertifies(budgets);
            const {certificats, plafondsDurees} = contexte;
            const resultat = {nbCertificats: certificats.length, statut: 'non_evaluable', averees: null, communes: null, scenarios: [], exclusionAutomatique: false};
            if (!certificats.length) return {...resultat, raison: 'Aucun budget local certifié.'};
            if (niveaux.anomalies?.length) return {...resultat, raison: 'Historique exact contradictoire.'};
            resultat.nbPlafondsDurees = plafondsDurees.length;
            const evaluer = hs => this.evaluerBudgetsCertifies(niveaux, hs, contexte);
            const communes = hypotheses.filter(h => h.type !== 'VA');
            resultat.averees = evaluer([]);
            resultat.communes = communes.length ? evaluer(communes) : resultat.averees;
            const alternatives = classementVA.chronologie?.hypotheses || [];
            resultat.statut = 'ok';
            if (alternatives.length > 500) return {...resultat, statut: 'partiel', raison: 'Trop de trajectoires VA.'};
            for (const [i, h] of alternatives.entries()) {
                const specifiques = hypotheses.filter(x => x.type === 'VA' && x.origines?.includes(`Trajectoire expérimentale VA ${i + 1}`));
                const phases = h.phases || [];
                const nom = phases.map(p => `VA${p.va}?`).join(' → ');
                const bilan = specifiques.length !== Math.max(0, phases.length - 1) ? {statut: 'non_evaluable', raison: 'Transitions VA incomplètes.', deficits: []} : specifiques.length ? evaluer([...communes, ...specifiques]) : resultat.communes;
                resultat.scenarios.push({numero: i + 1, nom, ...bilan});
            }
            if (contexte.operations > contexte.maximumOperations || [resultat.averees, resultat.communes, ...resultat.scenarios].some(s => s?.durees?.partiel || s?.ponte?.partiel) || resultat.scenarios.some(s => s.raison === 'Transitions VA incomplètes.') || alternatives.length && classementVA.chronologie.complet !== true || hypotheses.some(h => h.type === 'VA') && !alternatives.length) resultat.statut = 'partiel';
            return resultat;
        }
        static afficherBudgetCommunCertifie(parent, bilan, el, date) {
            if (!bilan.nbCertificats) return;
            const details = el('details', null, parent);
            el('summary', 'Budget commun certifié', details);
            if (bilan.nbPlafondsDurees === 0) el('div', 'Aucun plafond de score absolu certifié pour les durées.', details);
            const statuts = {incompatible: 'Incompatible avec le budget commun ou les durées', non_contredit: 'Non contredit par les plafonds examinés', sans_evolution: 'Aucune évolution à examiner', non_evaluable: 'Non évaluable', conflit_fenetres: 'Fenêtres contradictoires'};
            const afficher = (nom, r) => {
                if (!r) return;
                el('div', `${nom} : ${statuts[r.statut] || r.statut}${r.raison ? ' · ' + r.raison : ''}`, details);
                for (const d of r.deficits || []) el('div', `${d.famille} · ${date(d.debut)} – ${date(d.fin)} : besoin ${d.requis}, maximum ${d.maximum} · ${d.passages.map(p => p.cle).join(' / ')}`, details);
                if (r.durees?.controles.length) el('div', `Durées : ${r.durees.controles.filter(d => d.incompatible).length} incompatibilité(s) sur ${r.durees.controles.length} contrôle(s).`, details);
                for (const d of (r.durees?.controles || []).filter(d => d.incompatible)) {
                    const formater = s => typeof s === 'number' ? Commun.duree(s, 'complet') : s + ' s';
                    el('div', `${d.famille} · ${date(d.debut)} – ${date(d.fin)} : minimum ${formater(d.minimumSecondes)}, disponible ${formater(d.disponibleSecondes)} · ${d.famille === 'technologie' ? 'Salle d’analyse' : 'Architecture'} ≤ ${d.bonusMaximum} · ${d.passages.join(' / ')}`, details);
                }
                if (r.durees?.partiel) el('div', 'Durées partiellement évaluables : plafonds ou limites de calcul.', details);
                const chronologie = r.ponte?.chronologie;
                if (chronologie?.nbControles >= 2 && chronologie.statut !== 'non_evaluable') {
                    const libelle = chronologie.statut === 'incompatible' ? 'aucune trajectoire commune' : chronologie.statut === 'partiel' ? 'exploration incomplète, aucune exclusion' : chronologie.motif === 'budgets_seuls' ? 'budgets non contradictoires, durées non évaluées' : 'trajectoire non contredite';
                    el('div', `Chronologie TdP (${chronologie.nbControles} fenêtres, ${chronologie.nbAncres} niveaux agrégés) : ${libelle}${chronologie.dureesPartielles && chronologie.motif !== 'budgets_seuls' ? ' · durées partiellement évaluables' : ''}.`, details);
                }
                for (const p of r.ponte?.controles || []) {
                    const titre = `${p.avant === p.apres ? 'TdP ' + p.avant : 'TdP ' + p.avant + ' → ' + p.apres} · ${date(p.debut)} – ${date(p.fin)}`;
                    if (p.statut === 'incompatible') el('div', `${titre} : aucune répartition compatible avec ${p.motif === 'budget_scores' ? 'les budgets' : 'les scores, prérequis minimaux et durées évaluables'}.`, details);
                    else {
                        const v = p.repartitionRestante || p.repartitionBudget;
                        const plage = k => v[k][0] === v[k][1] ? v[k][0] : v[k].join('–');
                        el('div', `${titre} · construction +${plage('construction')} · bornes liées (somme ${p.requis}) : Couveuse +${plage('couveuse')}, Solarium +${plage('solarium')}, Technique de ponte +${plage('technique')}${p.statut === 'partiel' ? ' · recherche partielle, bornes du budget seules' : p.dureesPartielles ? ' · durées partiellement évaluables' : ' · aucune preuve de répartition exacte'}.`, details);
                    }
                }
            };
            afficher('Évolutions avérées seules', bilan.averees);
            afficher('Avérées + hypothèses communes', bilan.communes);
            for (const s of bilan.scenarios) afficher(s.nom || `Trajectoire VA ${s.numero}`, s);
            if (bilan.statut === 'partiel' || bilan.raison) el('div', bilan.raison || 'Contrôle partiel.', details);
            el('div', 'Une incompatibilité commune ne désigne pas le RC ou le candidat erroné. Aucune exclusion automatique à ce titre.', details);
        }
        static auditInstantanes(base) {
            const champs = ['technology_score_diff', 'building_score_diff'];
            const date = p => {
                if (!Number.isSafeInteger(p?.version) || typeof p.date !== 'string' || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}[+-]\d{2}:\d{2}$/.test(p.date)) return null;
                const ms = Date.parse(p.date);
                if (!Number.isSafeInteger(ms) || Number(new Date(ms).toISOString().slice(0, 16).replace(/\D/g, '')) !== p.version) return null;
                return Date.parse(p.date.slice(0, 16) + ':00Z');
            };
            const paires = new Map();
            for (const r of base.resultats) {
                const {avant, apres} = r.encadrement || {};
                const debut = date(avant), fin = date(apres);
                if (debut === null || fin === null || avant.version >= apres.version || debut >= fin || avant.date.slice(16) !== apres.date.slice(16)) continue;
                const cle = `${avant.version}:${apres.version}`;
                const p = {cle, avant, apres, debut, fin, scores: {}};
                const autre = paires.get(cle);
                if (autre) {
                    if (champs.some(c => [avant, apres].some((x, i) => x[c.replace('_diff', '')] !== [autre.avant, autre.apres][i][c.replace('_diff', '')]))) autre.conflit = true;
                    continue;
                }
                for (const c of champs) {
                    const nom = c.replace('_diff', ''), a = avant[nom], b = apres[nom];
                    if (!Number.isSafeInteger(a) || !Number.isSafeInteger(b) || a < 0 || b < a) continue;
                    const vs = base.variations.filter(v => v.apres > avant.version && v.avant < apres.version && v[c] != null && v[c] !== 0);
                    const partielles = vs.some(v => v.avant < avant.version || v.apres > apres.version);
                    let limite = -Infinity;
                    const chevauchement = vs.slice().sort((x, y) => x.avant - y.avant || x.apres - y.apres).some(v => {const chevauche = v.avant < limite; limite = Math.max(limite, v.apres); return chevauche;});
                    if (vs.some(v => v[c] < 0) || chevauchement) continue;
                    const recenses = vs.filter(v => v.avant >= avant.version && v.apres <= apres.version).reduce((n, v) => n + v[c], 0);
                    if (!Number.isSafeInteger(recenses)) continue;
                    p.scores[c] = {delta: b - a, recenses, partielles, statut: recenses > b - a ? 'incoherent' : partielles ? 'partiel' : recenses === b - a ? 'concordant' : 'ecart'};
                }
                paires.set(cle, p);
            }
            return [...paires.values()].filter(p => !p.conflit && Object.keys(p.scores).length);
        }
        static budgetConjoint(niveaux, base, hypotheses, instantanes) {
            if (niveaux.anomalies?.length) return {statut: 'non_evaluable', raison: 'Historique exact contradictoire : budget commun non évaluable.', exclusionAutomatique: false};
            const fusion = this.fusionnerPassages(niveaux, hypotheses);
            if (fusion.statut !== 'ok') return {...fusion, exclusionAutomatique: false};
            const ps = fusion.passages;
            if (ps.length * base.variations.length > 200000) return {statut: 'non_evaluable', raison: 'Volume de passages et de variations trop important pour le budget commun.', exclusionAutomatique: false};
            const budget = this.budgetAvere(niveaux, base, ps);
            const technique = ['A', 'B', 'VA', 'VC'];
            const construction = ['D', 'L', 'EC', 'EP'];
            const bornes = [];
            if (ps.length * instantanes.length <= 200000) for (const p of instantanes) {
                // Ne retenir que les passages nécessairement inclus dans cet encadrement.
                const inclus = ps.filter(h => h.debut > p.debut && h.fin <= p.fin);
                const tech = inclus.filter(h => technique.includes(h.type)).length;
                const bat = inclus.filter(h => construction.includes(h.type)).length;
                const mixte = inclus.filter(h => h.type === 'TDP').length;
                const t = p.scores.technology_score_diff, b = p.scores.building_score_diff;
                const val = s => s && s.statut !== 'incoherent' && !s.partielles;
                const manqueTech = val(t) ? Math.max(0, tech - t.delta) : 0;
                const manqueBat = val(b) ? Math.max(0, bat - b.delta) : 0;
                const manqueTotal = val(t) && val(b) ? Math.max(0, tech + bat + mixte - t.delta - b.delta) : 0;
                if (manqueTech || manqueBat || manqueTotal) bornes.push({cle: p.cle, tech, bat, mixte, manqueTech, manqueBat, manqueTotal, passages: inclus.map(h => h.cle)});
            }
            const averes = ps.filter(h => h.avere).length;
            return {...budget, passages: ps, besoinsAveres: averes, besoinsSupplementaires: ps.length - averes, passagesCommuns: ps.filter(h => h.avere && h.hypothese).length, deficitsInstantanes: bornes, controleInstantanesPartiel: ps.length * instantanes.length > 200000, exclusionAutomatique: false};
        }
        static borneScores(h, resultat, variations, champs) {
            const {avant, apres} = resultat.encadrement || {};
            const civile = p => typeof p?.date === 'string' && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}[+-]\d{2}:\d{2}$/.test(p.date) ? Date.parse(p.date.slice(0, 16) + ':00Z') : NaN;
            if (!Number.isSafeInteger(h.debut) || !Number.isSafeInteger(h.fin) || !Number.isSafeInteger(avant?.version) || !Number.isSafeInteger(apres?.version) || avant.version >= apres.version || !(civile(avant) <= h.debut && civile(apres) >= h.fin)) return null;
            const scores = {};
            for (const champ of champs) {
                const nom = champ.replace('_diff', ''), a = avant[nom], b = apres[nom];
                if (!Number.isSafeInteger(a) || !Number.isSafeInteger(b) || a < 0 || b < a) return null;
                const dedans = variations.filter(v => v.apres > avant.version && v.avant < apres.version);
                if (dedans.some(v => v[champ] < 0)) return null;
                const hausses = dedans.filter(v => v.avant >= avant.version && v.apres <= apres.version).reduce((n, v) => n + Math.max(0, v[champ] || 0), 0);
                if (!Number.isSafeInteger(hausses) || hausses > b - a) return null;
                scores[champ] = {avant: a, apres: b, delta: b - a, haussesRepertoriees: hausses};
            }
            const maximum = Object.values(scores).reduce((n, s) => n + s.delta, 0);
            return {maximum, scores, avant, apres, condition: 'Scores non décroissants sur tout l’encadrement ; +1 point par niveau', certifiee: false};
        }
        static analyserHypothese(h, resultat, variations, ressources, indices, champs, couverture) {
            const requis = h.apres - h.avant;
            const disponibles = indices.reduce((n, i) => n + ressources[i].capacite, 0);
            if (!Number.isSafeInteger(disponibles)) throw new Error('Budget individuel invalide.');
            const borne = this.borneScores(h, resultat, variations, champs);
            const deficit = disponibles < requis;
            const statut = deficit && couverture ? 'deficit_couverture_certifiee' : borne && borne.maximum < requis ? 'deficit_borne_conditionnelle' : deficit ? 'deficit_non_certifie' : 'budget_suffisant';
            return {cle: h.cle, type: h.type, avant: h.avant, apres: h.apres, requis, disponibles, manque: Math.max(0, requis - disponibles), statut, borne, evenements: [...new Set(indices.map(i => ressources[i].id))], preuveNiveau: false};
        }
        static conclusionPropre(budget, individuelles, couverture) {
            if (!individuelles.length) return 'sans_evolution';
            if (budget.statut === 'non_evaluable') return 'non_evaluable';
            if (couverture && budget.manque > 0) return 'deficit_couverture_certifiee';
            if (individuelles.some(h => h.statut === 'deficit_borne_conditionnelle')) return 'deficit_borne_conditionnelle';
            return budget.manque > 0 ? 'deficit_non_certifie' : 'budget_suffisant';
        }
        static texteStatut(statut) {
            return ({budget_suffisant: 'Budget répertorié suffisant, niveau non confirmé', deficit_couverture_certifiee: 'Incompatible sous le modèle +1 et la couverture certifiée', deficit_borne_conditionnelle: 'Incompatible si les scores ne diminuent pas (borne par instantanés)', deficit_non_certifie: 'Hausses répertoriées insuffisantes, période non certifiée', sans_evolution: 'Aucune évolution à vérifier', non_evaluable: 'Non évaluable'})[statut] || 'Non évaluable';
        }
        static selectionVA(scenarios, classementVA) {
            const conservees = [], ecarteesConditionnelles = [];
            for (const s of scenarios.filter(s => s.numero !== null)) {
                const h = classementVA.chronologie?.hypotheses?.[s.numero - 1];
                const ligne = {numero: s.numero, nom: s.nom, vaFinale: h?.phases?.at(-1)?.va ?? null, statut: s.conclusion || 'non_evaluable'};
                if (['deficit_couverture_certifiee', 'deficit_borne_conditionnelle'].includes(ligne.statut)) ecarteesConditionnelles.push(ligne);
                else conservees.push(ligne);
            }
            return {conservees, ecarteesConditionnelles, rechercheComplete: classementVA.chronologie?.complet === true, modeleConditionnel: true, preuveNiveau: false};
        }
        static contraintes(hypotheses, base, classementVA) {
            const champs = {A: ['technology_score_diff'], B: ['technology_score_diff'], VA: ['technology_score_diff'], EC: ['building_score_diff'], EP: ['building_score_diff'], VC: ['technology_score_diff'], D: ['building_score_diff'], L: ['building_score_diff'], TDP: ['technology_score_diff', 'building_score_diff']};
            const parCle = new Map(base.resultats.map(r => [r.cle, r]));
            const parId = new Map();
            for (const v of base.variations) {
                if (parId.has(v.id) || !Number.isSafeInteger(v.avant) || !Number.isSafeInteger(v.apres) || v.avant >= v.apres || Object.values(champs).flat().some(c => v[c] != null && !Number.isSafeInteger(v[c]))) throw new Error('Variation de score invalide ou dupliquée.');
                parId.set(v.id, v);
            }
            if (parCle.size !== base.resultats.length || hypotheses.some(h => !parCle.has(h.cle) || !champs[h.type] || !Number.isSafeInteger(h.apres - h.avant) || h.apres <= h.avant)) throw new Error('Hypothèses ou résultats de base invalides.');
            const avertissements = [];
            if (base.couverture_certifiee !== true) avertissements.push('Couverture historique non certifiée');
            if (base.variations_bornes_invalides) avertissements.push('Variations à bornes invalides');
            if (base.resultats.some(r => r.negatives?.length)) avertissements.push('Baisses de score signalées');
            const ressources = [];
            const index = new Map();
            for (const c of ['technology_score_diff', 'building_score_diff']) {
                const positives = [...parId.values()].filter(v => v[c] > 0).sort((a, b) => a.avant - b.avant || a.apres - b.apres);
                let fin = -Infinity;
                for (const v of positives) {
                    if (v.avant < fin) {
                        avertissements.push(`Intervalles de hausse chevauchants (${c === 'technology_score_diff' ? 'technologie' : 'construction'})`);
                        return {statut: 'non_evaluable', avertissements: [...new Set(avertissements)], scenarios: [], preuveNiveau: false};
                    }
                    fin = Math.max(fin, v.apres);
                    index.set(JSON.stringify([v.id, c]), ressources.length);
                    ressources.push({id: v.id, champ: c, capacite: v[c]});
                }
            }
            const communes = hypotheses.filter(h => h.type !== 'VA');
            const alternatives = classementVA.chronologie?.hypotheses || [];
            const scenarios = alternatives.length ? alternatives.map((h, i) => ({nom: h.phases.map(p => `VA${p.va}?`).join(' → '), numero: i + 1, cles: hypotheses.filter(x => x.type === 'VA' && x.origines.includes(`Trajectoire expérimentale VA ${i + 1}`)).map(x => x.cle), variantes: h.nombreVariantes || 1})) : [{nom: 'Évolutions communes', numero: null, cles: [], variantes: 1}];
            if (alternatives.length && classementVA.chronologie.complet !== true) avertissements.push('Recherche des trajectoires VA incomplète');
            if (alternatives.length) avertissements.push('Seules les trajectoires VA déjà produites par le socle sont évaluées ; les fenêtres peuvent contenir plusieurs variantes.');
            if (hypotheses.some(h => h.type === 'VA' && !scenarios.some(s => s.cles.includes(h.cle)))) throw new Error('Trajectoire VA non identifiée.');
            if (scenarios.length > 500) return {statut: 'non_evaluable', avertissements: [...avertissements, 'Trop de trajectoires VA'], scenarios: [], preuveNiveau: false};
            const besoins = new Map();
            for (const h of hypotheses) {
                const ids = parCle.get(h.cle).variations;
                if (!Array.isArray(ids) || ids.some(id => !parId.has(id))) throw new Error('Variation non référencée.');
                besoins.set(h.cle, [...new Set(ids.flatMap(id => champs[h.type].map(c => index.get(JSON.stringify([id, c]))).filter(i => i !== undefined)))]);
            }
            const couverture = base.couverture_certifiee === true && !base.variations_bornes_invalides && !base.resultats.some(r => r.negatives?.length) && !base.variations.some(v => v.technology_score_diff < 0 || v.building_score_diff < 0);
            const individuelles = hypotheses.map(h => this.analyserHypothese(h, parCle.get(h.cle), base.variations, ressources, besoins.get(h.cle), champs[h.type], couverture));
            const parHypothese = new Map(individuelles.map(h => [h.cle, h]));
            const parType = {};
            for (const type of Object.keys(champs).filter(t => t !== 'VA')) {
                const hs = hypotheses.filter(h => h.type === type);
                if (!hs.length) continue;
                const propre = this.allouerScores(hs, ressources, besoins);
                parType[type] = {propre, conclusion: this.conclusionPropre(propre, hs.map(h => parHypothese.get(h.cle)), couverture)};
            }
            let liens = 0;
            const resultats = [];
            for (const s of scenarios) {
                const hs = [...communes, ...hypotheses.filter(h => s.cles.includes(h.cle))];
                if (s.numero !== null && s.cles.length !== alternatives[s.numero - 1].phases.length - 1) {
                    resultats.push({...s, statut: 'non_evaluable', raison: 'Transitions VA incomplètes'});
                    continue;
                }
                liens += hs.reduce((n, h) => n + besoins.get(h.cle).length, 0);
                if (liens > 200000) return {statut: 'non_evaluable', avertissements: [...avertissements, 'Limite de calcul atteinte'], scenarios: [], preuveNiveau: false};
                const specifiques = s.numero === null ? [] : hypotheses.filter(h => s.cles.includes(h.cle));
                const propre = this.allouerScores(specifiques, ressources, besoins);
                const global = this.allouerScores(hs, ressources, besoins);
                const conclusion = this.conclusionPropre(propre, specifiques.map(h => parHypothese.get(h.cle)), couverture);
                resultats.push({...s, ...global, propre, global, conclusion});
            }
            return {statut: 'conditionnel', modele: 'Un point de score par niveau ; hausses répertoriées exactes selon la convention utilisateur ; autres améliorations non modélisées', variationsRepertorieesExactes: true, couvertureCertifiee: couverture, individuelles, parType, selectionVA: this.selectionVA(resultats, classementVA), avertissements: [...new Set(avertissements)], scenarios: resultats, preuveNiveau: false, exclusionAutomatique: false};
        }
        static allouerScores(hypotheses, ressources, besoins) {
            // Flot maximal : chaque point de score ne peut servir qu'une fois dans un scénario.
            const utilisees = [...new Set(hypotheses.flatMap(h => besoins.get(h.cle)))];
            const indices = new Map(utilisees.map((i, j) => [i, j]));
            const source = 0, premierBesoin = 1, premiereRessource = premierBesoin + hypotheses.length, puits = premiereRessource + utilisees.length;
            const graphe = Array.from({length: puits + 1}, () => []);
            const ajouter = (a, b, capacite) => {
                const arc = {vers: b, inverse: graphe[b].length, capacite, initiale: capacite};
                graphe[a].push(arc);
                graphe[b].push({vers: a, inverse: graphe[a].length - 1, capacite: 0, initiale: 0});
                return arc;
            };
            const arcs = hypotheses.map((h, i) => {
                const n = h.apres - h.avant;
                return {h, entree: ajouter(source, premierBesoin + i, n), liens: besoins.get(h.cle).map(r => ({r, arc: ajouter(premierBesoin + i, premiereRessource + indices.get(r), n)}))};
            });
            utilisees.forEach((r, i) => ajouter(premiereRessource + i, puits, ressources[r].capacite));
            let attribues = 0, iterations = 0, operations = 0;
            const requis = hypotheses.reduce((n, h) => n + h.apres - h.avant, 0);
            if (!Number.isSafeInteger(requis)) throw new Error('Budget de score invalide.');
            while (attribues < requis) {
                if (++iterations > 10000) return {statut: 'non_evaluable', raison: 'Limite de calcul du flot'};
                const precedents = new Int32Array(graphe.length).fill(-1), chemins = new Int32Array(graphe.length);
                const file = [source]; precedents[source] = source;
                for (let k = 0; k < file.length && precedents[puits] < 0; k++) {
                    const u = file[k];
                    for (let j = 0; j < graphe[u].length; j++) {
                        if (++operations > 5000000) return {statut: 'non_evaluable', raison: 'Limite de calcul du flot'};
                        const e = graphe[u][j];
                        if (e.capacite <= 0 || precedents[e.vers] >= 0) continue;
                        precedents[e.vers] = u; chemins[e.vers] = j; file.push(e.vers);
                        if (e.vers === puits) break;
                    }
                }
                if (precedents[puits] < 0) break;
                let n = requis - attribues;
                for (let v = puits; v !== source; v = precedents[v]) n = Math.min(n, graphe[precedents[v]][chemins[v]].capacite);
                for (let v = puits; v !== source; v = precedents[v]) {
                    const e = graphe[precedents[v]][chemins[v]];
                    e.capacite -= n; graphe[v][e.inverse].capacite += n;
                }
                attribues += n;
            }
            return {statut: attribues === requis ? 'budget_suffisant' : 'budget_insuffisant', requis, attribues, manque: requis - attribues, allocation: arcs.map(({h, entree, liens}) => ({cle: h.cle, requis: entree.initiale, attribues: entree.initiale - entree.capacite, points: liens.filter(({arc}) => arc.initiale > arc.capacite).map(({r, arc}) => ({id: ressources[r].id, champ: ressources[r].champ, points: arc.initiale - arc.capacite}))}))};
        }
        static collecter(historique, rapports, va, tdp, ec) {
            const resultat = new Map();
            const ajouter = (type, avant, apres, debut, fin, origine) => {
                if (!Number.isInteger(avant) || !Number.isInteger(apres) || apres <= avant || !Number.isSafeInteger(debut) || !Number.isSafeInteger(fin) || fin < debut) return;
                const cle = JSON.stringify([type, avant, apres, debut, fin]);
                if (!resultat.has(cle)) resultat.set(cle, {type, avant, apres, debut, fin, origines: []});
                const origines = resultat.get(cle).origines;
                if (!origines.includes(origine)) origines.push(origine);
            };
            const niveaux = new Map(['A', 'B', 'D', 'L'].map(t => [t, new Map()]));
            const parNumero = new Map();
            for (const r of rapports) {
                if (!parNumero.has(r.numero)) parNumero.set(r.numero, []);
                parNumero.get(r.numero).push(r);
            }
            for (const e of historique.evenements) {
                if (e.repostDe || e.conflitAttribution || e.dateEstimee || !['attaque', 'defense'].includes(e.nature) || !e.intervalleDate || !['att', 'def'].includes(e.camp)) continue;
                const rs = (parNumero.get(e.numero) || []).filter(r => !r.volTDC && !r.butin && !r.occupation && r.date?.ms === e.date && Commun.norm(r[e.camp === 'att' ? 'attaquant' : 'cible']) === Commun.norm(historique.pseudo));
                if (rs.length !== 1) continue;
                const r = rs[0];
                for (const [type, dates] of niveaux) {
                    const niveau = ConsolidationNiveaux.niveauUnique(r.niveauxHistoriques?.[e.camp], type);
                    if (niveau === null) continue;
                    if (!dates.has(e.date)) dates.set(e.date, {niveaux: new Set(), debut: e.intervalleDate[0], fin: e.intervalleDate[1], refs: new Set()});
                    const p = dates.get(e.date);
                    p.niveaux.add(niveau); p.refs.add(e.numero);
                }
            }
            for (const [type, dates] of niveaux) {
                const points = [...dates].sort((a, b) => a[0] - b[0]);
                let precedent = null;
                for (const [, p] of points) {
                    if (p.niveaux.size !== 1) { precedent = null; continue; }
                    const n = [...p.niveaux][0];
                    if (precedent && n > precedent.n) ajouter(type, precedent.n, n, precedent.debut, p.fin, `RC ${[...precedent.refs].join('/')} → ${[...p.refs].join('/')}`);
                    precedent = {...p, n};
                }
            }
            for (const [i, h] of (va.chronologie?.hypotheses || []).entries()) {
                const phases = h.phases || [];
                for (let j = 1; j < phases.length; j++) {
                    const a = phases[j - 1], b = phases[j];
                    ajouter('VA', a.va, b.va, h.enveloppes?.[j - 1]?.debutMin ?? a.debut, h.enveloppes?.[j]?.finMax ?? b.fin, `Trajectoire expérimentale VA ${i + 1}`);
                }
            }
            const progression = tdp.progression || [];
            for (let i = 1; i < progression.length; i++) {
                const a = progression[i - 1], b = progression[i];
                ajouter('TDP', a.tdp, b.tdp, a.debut, b.fin, 'Ponte complète conditionnelle');
            }
            let precedentEC = null;
            for (const o of ec.observations || []) {
                if (o.conflit) { precedentEC = null; continue; }
                if (!Number.isInteger(o.niveau) || !Number.isSafeInteger(o.date)) continue;
                if (precedentEC && o.niveau > precedentEC.niveau) ajouter('EC', precedentEC.niveau, o.niveau, precedentEC.date - 60000, o.date + 59999, 'XP / rapprochement conditionnel');
                precedentEC = o;
            }
            return [...resultat.values()].sort((a, b) => a.debut - b.debut || a.type.localeCompare(b.type)).map((h, i) => ({...h, cle: String(i + 1)}));
        }
        static joueur(pseudo) {
            const serveur = location.hostname.split('.')[0];
            if (!['s1', 's5'].includes(serveur)) return null;
            const joueur = ReferentielJoueurs.parPseudo(pseudo, serveur);
            return joueur ? {serveur, id: joueur.id, pseudo: joueur.pseudo} : null;
        }
        static scoresExploitables(base, instantanes) {
            return base.couverture_certifiee === true || base.variations.length > 0 || instantanes.length > 0 || base.resultats.some(r => {
                const {avant, apres} = r.encadrement || {};
                return avant && apres && ['technology_score', 'building_score'].some(c => Number.isSafeInteger(avant[c]) && Number.isSafeInteger(apres[c]));
            });
        }
        static diagnosticCompact(hypotheses, base, contraintes) {
            const {recalcul, ...controle} = contraintes;
            const compter = o => Object.fromEntries(Object.entries(o || {}).filter(([, v]) => Array.isArray(v)).map(([k, v]) => [k, v.length]));
            const resume = x => x ? {resume: x.resume, retenus: x.retenus, exclusionsBase: x.exclusionsBase, exclusionsBudget: x.exclusionsBudget || x.chronologie?.exclusionsBudget || [], exclusionsContraintes: x.exclusionsContraintes || x.chronologie?.exclusionsContraintes || [], observations: x.observations?.length} : null;
            const compact = recalcul ? {
                socle: {qualificationsModifiees: recalcul.socle.qualificationsModifiees, niveauxHorsDomaine: recalcul.socle.niveauxHorsDomaine, continuites: compter(recalcul.socle.continuites), physique: compter(recalcul.socle.physique), rapprochements: recalcul.socle.rapprochements.length},
                va: resume(recalcul.va), tdp: resume(recalcul.tdp), ec: recalcul.ec,
                combats: recalcul.combats.map(x => ({id: x.id, numero: x.numero, camp: x.camp, intervalle: x.intervalle, statut: x.statut, libelle: x.libelle, conflits: x.conflits, exactes: x.exactes, bornes: x.bornes, exclusions: Object.fromEntries(Object.entries(x.exclusions || {}).map(([k, v]) => [k, v.length]))})),
                profiler: recalcul.profiler
            } : null;
            return {formatDiagnostic: 'evolutions_synthese_v2', hypotheses, base, contraintes: {...controle, recalcul: compact}};
        }
        static boutonDiagnostic(parent, construire) {
            const b = ProfilerRC.bouton(parent, 'Copier le diagnostic des évolutions (JSON)', async () => {
                try {
                    const texte = JSON.stringify(construire());
                    await navigator.clipboard.writeText(texte);
                    b.textContent = 'Diagnostic copié';
                } catch (_) {
                    const url = URL.createObjectURL(new Blob([JSON.stringify(construire())], {type: 'application/json'}));
                    const a = document.createElement('a');
                    a.href = url;
                    a.download = 'Fzzz-evolutions-diagnostic.json';
                    document.body.append(a);
                    a.click();
                    a.remove();
                    setTimeout(() => URL.revokeObjectURL(url), 30000);
                    b.textContent = 'Diagnostic enregistré';
                }
            });
        }
        static afficher(parent, hypotheses, pseudo, classementVA, classementTDP, actualiser, fenetres = []) {
            const joueur = this.joueur(pseudo);
            const el = (tag, texte, p = parent) => ProfilerRC.element(p, tag, texte);
            const date = ms => Commun.FORMAT_DATE_UTC.format(ms);
            const libelle = h => `${h.type}${h.avant} → ${h.type}${h.apres} · ${date(h.debut)} – ${date(h.fin)}`;
            if (!joueur) { el('p', 'Joueur non identifié dans le référentiel S1/S5.'); return; }
            if (hypotheses.length + fenetres.length > 500) { el('p', 'Plus de 500 intervalles : réduisez le périmètre analysé.'); return; }
            const statut = el('p', 'Vérification informative : les scores ne désignent pas la recherche ou le bâtiment exact.');
            const resultats = el('div', null);
            const bouton = ProfilerRC.bouton(parent, 'Vérifier en base', async () => {
                bouton.disabled = true;
                statut.textContent = 'Lecture de votre base…';
                const debutLecture = performance.now();
                let mutation = false;
                try {
                    const d = await FzzzProfiler({operation: 'evolutions', ...joueur, intervalles: [...hypotheses, ...fenetres].map(({cle, type, debut, fin}) => ({cle, type, debut, fin}))});
                    if (d.operation !== 'evolutions' || d.id !== joueur.id || d.serveur !== joueur.serveur || !Array.isArray(d.resultats) || !Array.isArray(d.variations)) throw new Error('Réponse incompatible : vérifiez la version du serveur.');
                    const parCle = new Map(d.resultats.map(r => [r.cle, r])), variations = new Map(d.variations.map(v => [v.id, v]));
                    if (parCle.size !== hypotheses.length + fenetres.length || d.resultats.length !== parCle.size || [...hypotheses, ...fenetres].some(h => !parCle.has(h.cle))) throw new Error('Réponse incomplète.');
                    const tempsMs = {lectureBase: Math.round(performance.now() - debutLecture)};
                    const debutContraintes = performance.now();
                    const niveaux = this.niveauxAveres(d, fenetres, hypotheses);
                    const instantanes = this.auditInstantanes(d);
                    const scores = this.scoresExploitables(d, instantanes);
                    const raison = 'Aucun budget de scores calculable pour ces périodes (variations et bornes de scores insuffisantes).';
                    const contraintes = scores ? this.contraintes(hypotheses, {...d, resultats: d.resultats.filter(r => !r.cle.startsWith('base:'))}, classementVA) : {statut: 'non_evaluable', avertissements: [raison], individuelles: [], parType: {}, scenarios: [], preuveNiveau: false, couvertureCertifiee: false};
                    contraintes.tempsMs = tempsMs;
                    contraintes.niveauxAveres = niveaux;
                    contraintes.stabiliteScores = this.controleStabiliteScores(d, [...hypotheses, ...fenetres]);
                    contraintes.budgetsCertifies = this.budgetsCertifies(d, [...hypotheses, ...fenetres]);
                    contraintes.budgetCommunCertifie = this.budgetCommunCertifie(niveaux, hypotheses, contraintes.budgetsCertifies, classementVA);
                    contraintes.hypothesesExcluesBudget = hypotheses.filter(h => this.conflitBudgetCertifie(contraintes.budgetsCertifies, h.type, h.avant, h.apres, h.debut, h.fin)).map(h => ({cle: h.cle, certificat: this.conflitBudgetCertifie(contraintes.budgetsCertifies, h.type, h.avant, h.apres, h.debut, h.fin).cle}));
                    contraintes.selectionNiveauxVA = this.confronterVA(niveaux, classementVA);
                    contraintes.auditInstantanes = instantanes;
                    contraintes.budgetAvere = scores ? this.budgetConjoint(niveaux, d, [], instantanes) : {statut: 'non_evaluable', raison, exclusionAutomatique: false};
                    for (const s of contraintes.scenarios) {
                        if (s.numero === null || !s.propre) continue;
                        const hs = hypotheses.filter(h => s.cles.includes(h.cle));
                        s.budgetAvecAveres = this.budgetConjoint(niveaux, d, hs, contraintes.auditInstantanes);
                    }
                    for (const h of hypotheses.filter(h => h.type !== 'VA')) {
                        const i = contraintes.individuelles?.find(i => i.cle === h.cle);
                        if (i) i.budgetAvecAveres = this.budgetConjoint(niveaux, d, [h], contraintes.auditInstantanes);
                    }
                    contraintes.exclusionAutomatique = contraintes.hypothesesExcluesBudget.length > 0;
                    tempsMs.contraintes = Math.round(performance.now() - debutContraintes);
                    resultats.replaceChildren();
                    const usages = new Map();
                    for (const r of d.resultats.filter(r => !r.cle.startsWith('base:'))) for (const id of r.variations) { if (!usages.has(id)) usages.set(id, new Set()); usages.get(id).add(hypotheses.find(h => h.cle === r.cle).type); }
                    statut.textContent = `${niveaux.nbCertifies} date(s) certifiée(s), ${niveaux.nbNonCertifies} non certifiée(s) · ${contraintes.budgetsCertifies.filter(b => b.budget_certifie).length} budget(s) certifié(s) localement · lecture seule.` + (d.variations_bornes_invalides ? ` · ${d.variations_bornes_invalides} variation(s) sans bornes valides exclue(s).` : '');
                    const global = el('div', null, resultats); global.className = 'fz-carte';
                    const blocBase = el('div', null, resultats); blocBase.className = 'fz-carte';
                    el('strong', 'Niveaux enregistrés en base', blocBase);
                    if (niveaux.nbNonCertifies) el('div', 'Relevés non certifiés : niveaux atteints historiquement, sans borne temporelle stricte. Seules les dates certifiées sont utilisées dans les contraintes.', blocBase);
                    if (!niveaux.tableDisponible) el('div', 'Table des niveaux indisponible.', blocBase);
                    for (const [type, r] of Object.entries(niveaux.parType)) {
                        const releves = [...r.observations, ...r.relevesNonCertifies].sort((a, b) => a.date - b.date);
                        if (!releves.length) continue;
                        const details = el('details', null, blocBase);
                        el('summary', `${type}${r.minimumHistorique} · ${r.observations.length} date(s) certifiée(s), ${r.relevesNonCertifies.length} non certifiée(s)`, details);
                        for (const o of releves) el('div', `${date(o.date)} : ${type}${o.niveau}${o.date_certifiee ? ' (date certifiée)' : ' (date non certifiée)'}`, details);
                    }
                    if (!Object.values(niveaux.parType).some(r => r.observations.length || r.relevesNonCertifies.length)) el('div', 'Aucun niveau enregistré dans la période.', blocBase);
                    for (const a of niveaux.anomalies) el('div', a, blocBase);
                    for (const h of niveaux.evolutions) el('div', `${libelle(h)} · ${h.apres - h.avant} point(s) nécessaire(s)`, blocBase);
                    const ba = contraintes.budgetAvere;
                    const texteBudget = b => b.statut === 'conflit_fenetres' ? `Fenêtres contradictoires : ${b.conflits.join(', ')}` : b.statut === 'non_evaluable' ? b.raison : `${b.attribues}/${b.requis} point(s) répertorié(s) attribuable(s)${b.manque ? ` · manque ${b.manque}` : ''}`;
                    const detailBudget = (b, parent) => {
                        if (!b) return;
                        el('div', texteBudget(b), parent);
                        if (b.deficitsInstantanes?.length) el('div', `${b.deficitsInstantanes.length} encadrement(s) avec déficit conditionnel selon les scores des instantanés.`, parent);
                        if (b.controleInstantanesPartiel) el('div', 'Contrôle des instantanés limité par le volume.', parent);
                    };
                    if (ba.requis || ['non_evaluable', 'conflit_fenetres'].includes(ba.statut)) {
                        el('strong', 'Évolutions avérées seules (modèle +1)', blocBase);
                        detailBudget(ba, blocBase);
                    }
                    if (contraintes.auditInstantanes.length) {
                        const audit = el('details', null, blocBase);
                        const scores = contraintes.auditInstantanes.flatMap(p => Object.values(p.scores));
                        el('summary', `Contrôle des instantanés : ${scores.filter(s => s.statut === 'concordant').length}/${scores.length} budget(s) concordant(s)`, audit);
                        for (const p of contraintes.auditInstantanes) for (const [champ, x] of Object.entries(p.scores)) el('div', `${p.avant.date} → ${p.apres.date} · ${champ === 'technology_score_diff' ? 'Technologie' : 'Construction'} : +${x.delta} entre instantanés, +${x.recenses} répertorié(s) · ${x.statut}`, audit);
                        el('div', 'Une concordance locale ne certifie pas la couverture générale des données.', audit);
                    }
                    const sv = contraintes.selectionNiveauxVA;
                    if (sv.resultats.length && niveaux.parType.VA?.observations.length) {
                        el('div', `${sv.conservees.length}/${sv.resultats.length} trajectoire(s) VA non contredite(s) par les niveaux exacts`, blocBase);
                        for (const s of sv.conservees) for (const p of s.phases.filter(p => p.statut === 'confirme_par_encadrement')) el('div', `${s.nom} : phase VA${p.va} confirmée par encadrement`, blocBase);
                        for (const s of sv.exclues) {
                            el('div', `${s.nom} : incompatible avec les niveaux exacts`, blocBase);
                            for (const p of s.phases) for (const o of p.contradictions) el('div', `${date(o.date)} : VA${o.niveau} contredit VA${p.va}?`, blocBase);
                        }
                    }
                    el('strong', scores ? 'Trajectoires VA et budget commun conditionnel' : 'Budget commun des variations non évaluable', global);
                    const stabilite = new Map(contraintes.stabiliteScores.map(r => [r.cle, r]));
                    const budgets = new Map(contraintes.budgetsCertifies.map(r => [r.cle, r]));
                    const exclusBudget = new Map(contraintes.hypothesesExcluesBudget.map(r => [r.cle, r.certificat]));
                    const couverture = el('details', null, global);
                    el('summary', 'Couverture et stabilité des scores', couverture);
                    for (const f of fenetres) {
                        const r = stabilite.get(f.cle);
                        if (r) el('div', `${f.type} : ${this.texteStabiliteScores(r)} · ${this.texteBudgetCertifie(budgets.get(f.cle))}`, couverture);
                    }
                    this.afficherBudgetCommunCertifie(global, contraintes.budgetCommunCertifie, el, date);
                    if (scores) el('div', 'Variations enregistrées considérées exactes. Modèle : +1 point par niveau. Les évolutions déduites ne sont pas des obligations indépendamment avérées.', global);
                    for (const avertissement of contraintes.avertissements) el('div', avertissement, global);
                    const formatBudget = b => b.statut === 'non_evaluable' ? b.raison : `${b.attribues}/${b.requis} point(s) attribuable(s)${b.manque ? ` · manque ${b.manque}` : ''}`;
                    for (const s of contraintes.scenarios) {
                        if (!s.propre) { el('div', `${s.nom} : ${s.raison}`, global); continue; }
                        if (s.numero !== null) {
                            el('strong', s.nom, global);
                            el('div', `VA seule : ${formatBudget(s.propre)}${s.propre.statut !== 'non_evaluable' ? ` · ${s.propre.requis} point(s) nécessaire(s)` : ''}`, global);
                            el('div', this.texteStatut(s.conclusion), global);
                            if (s.budgetAvecAveres) {
                                const b = s.budgetAvecAveres;
                                el('div', `VA candidate + évolutions avérées (VA comprise)${Number.isSafeInteger(b.besoinsAveres) ? ` : ${b.besoinsAveres} point(s) avéré(s) + ${b.besoinsSupplementaires} supplémentaire(s) · ${b.passagesCommuns} passage(s) commun(s)` : ''}`, global);
                                detailBudget(b, global);
                            }
                        }
                        const details = el('details', null, global);
                        el('summary', `Si toutes les évolutions du scénario sont réelles : ${formatBudget(s.global)}`, details);
                        for (const a of s.global.allocation || []) {
                            const h = hypotheses.find(h => h.cle === a.cle);
                            el('div', `${h.type}${h.avant} → ${h.type}${h.apres} : ${a.requis} point(s) nécessaire(s) · ${a.attribues} attribuable(s)`, details);
                        }
                        el('div', 'Une insuffisance commune ne permet pas de désigner l’hypothèse erronée.', details);
                    }
                    if (contraintes.selectionVA?.ecarteesConditionnelles.length) {
                        const selection = contraintes.selectionVA;
                        el('div', `Trajectoires non écartées sous les hypothèses du modèle : ${selection.conservees.map(s => s.nom).join(' / ') || 'aucune parmi les trajectoires examinées'}`, global);
                        el('div', `Trajectoires en déficit sous contraintes : ${selection.ecarteesConditionnelles.map(s => s.nom).join(' / ')}`, global);
                    }
                    if (contraintes.parType?.TDP) {
                        const tdp = contraintes.parType.TDP;
                        el('strong', 'Progression TdP seule', global);
                        el('div', formatBudget(tdp.propre), global);
                        el('div', this.texteStatut(tdp.conclusion), global);
                    }
                    const individuelles = new Map((contraintes.individuelles || []).map(h => [h.cle, h]));
                    for (const h of hypotheses) {
                        const r = parCle.get(h.cle);
                        const bloc = el('div', null, resultats); bloc.className = 'fz-carte';
                        el('strong', libelle(h), bloc);
                        el('div', h.origines.join(' · '), bloc);
                        const controle = stabilite.get(h.cle);
                        if (controle) el('div', this.texteStabiliteScores(controle), bloc);
                        el('div', this.texteBudgetCertifie(budgets.get(h.cle)), bloc);
                        if (exclusBudget.has(h.cle) && !budgets.get(h.cle)?.incompatible) el('div', `Évolution exclue par le budget certifié de la fenêtre ${exclusBudget.get(h.cle)}.`, bloc);
                        const confrontation = niveaux.parHypothese.find(x => x.cle === h.cle);
                        if (confrontation?.contradictions.length) {
                            el('div', 'Hypothèse contredite par un niveau exact (progression non décroissante).', bloc);
                            for (const o of confrontation.contradictions) el('div', `${date(o.date)} : ${h.type}${o.niveau}`, bloc);
                        }
                        const i = individuelles.get(h.cle);
                        if (i) {
                            el('div', `${i.requis} point(s) nécessaire(s) · ${i.disponibles} point(s) répertorié(s) dans les intervalles candidats`, bloc);
                            el('div', this.texteStatut(i.statut), bloc);
                            if (i.borne) el('div', `Maximum conditionnel selon les instantanés encadrants : ${i.borne.maximum} point(s), si les scores ne diminuent pas.`, bloc);
                            if (i.budgetAvecAveres) {
                                const b = i.budgetAvecAveres;
                                el('div', `Avec les évolutions avérées${Number.isSafeInteger(b.besoinsSupplementaires) ? ` : ${b.besoinsSupplementaires} point(s) supplémentaire(s)` : ''}`, bloc);
                                detailBudget(b, bloc);
                            }
                        }
                        el('div', r.variations.length ? `${r.variations.length} variation(s) de score compatible(s) dans la fenêtre` : 'Aucune hausse répertoriée dans cette fenêtre (ne prouve pas une absence d’évolution).', bloc);
                        for (const id of r.variations) {
                            const v = variations.get(id);
                            if (!v) throw new Error('Variation absente de la réponse.');
                            const valeurs = [[v.technology_score_diff, 'Technologie'], [v.building_score_diff, 'Construction']].filter(([n]) => n).map(([n, t]) => `${t} ${n > 0 ? '+' : ''}${n}`);
                            el('div', `${v.du} → ${v.au} : ${valeurs.join(' · ')}${usages.get(id)?.size > 1 ? ' · événement partagé entre plusieurs niveaux' : ''}`, bloc);
                        }
                        if (r.negatives.length) el('div', 'Attention : baisse(s) de score dans cette fenêtre.', bloc);
                        if (r.encadrement) {
                            const {avant, apres} = r.encadrement;
                            if (avant && apres) el('div', `Instantanés encadrants : ${avant.date} → ${apres.date} · Technologie ${avant.technology_score} → ${apres.technology_score} · Construction ${avant.building_score} → ${apres.building_score}`, bloc);
                        }
                        if (r.niveaux_bruts.length) {
                            const details = el('details', null, bloc);
                            el('summary', 'Niveaux enregistrés dans la fenêtre', details);
                            for (const n of r.niveaux_bruts) el('div', `${n.date_num} : ${h.type}${n.niveau} (${n.date_certifiee === true ? 'date certifiée' : 'date non certifiée'})`, details);
                        }
                    }
                    mutation = true;
                    classementVA.verificationBase = contraintes;
                    classementTDP.verificationBase = contraintes;
                    const debutRecalcul = performance.now();
                    statut.textContent = 'Recalcul du socle historique…';
                    await new Promise(resolve => setTimeout(resolve, 0));
                    actualiser(contraintes);
                    tempsMs.recalculTotal = Math.round(performance.now() - debutRecalcul);
                    statut.textContent = `Vérification terminée · ${niveaux.nbCertifies} date(s) certifiée(s) · ${contraintes.budgetsCertifies.filter(b => b.budget_certifie).length} budget(s) certifié(s) localement.`;
                    el('div', Object.entries(tempsMs).map(([k, v]) => `${k} : ${v} ms`).join(' · '), resultats);
                    this.boutonDiagnostic(resultats, () => this.diagnosticCompact(hypotheses, d, contraintes));
                } catch (e) {
                    if (mutation) { delete classementVA.verificationBase; delete classementTDP.verificationBase; actualiser(null); resultats.replaceChildren(); }
                    statut.textContent = `Vérification impossible : ${e.message}`;
                    console.error('[Fzzz] VerificationEvolutions', e);
                }
                finally { bouton.disabled = false; }
            });
        }
    }

    class SyntheseHistorique {
        static afficherNiveauxSynthese(destination, niveaux) {
            const ligne = destination.querySelector('#rc-synthese-niveaux');
            if (!ligne) return;
            for (const [type, valeur] of Object.entries(niveaux)) {
                const champ = ligne.querySelector('#rc-synthese-' + type);
                if (!champ) continue;
                const texte = valeur?.trim() || '';
                champ.textContent = /^(?:TDP|VA|EC)\?$/.test(texte) ? '' : texte;
                if (!champ.textContent) champ.removeAttribute('title');
            }
            ligne.hidden = !ligne.textContent.trim();
        }
        static observationsEC(rc, rapports, rapprochements) {
            const datesValides = rc.filter(e =>
                !e.dateEstimee &&
                !e.anomalies?.includes('date_incoherente') &&
                Array.isArray(e.intervalleDate) &&
                e.intervalleDate.length === 2 &&
                e.intervalleDate.every(Number.isFinite) &&
                e.intervalleDate[0] <= e.intervalleDate[1]
            );
            const parId = new Map(datesValides.map(e => [e.id, e]));
            const parNumero = new Map(rapports.map(r => [r.numero, r]));
            const groupes = new Map();
            const valides = valeurs => [...new Set(valeurs)].filter(n =>
                Number.isInteger(n) && n >= 0 && n <= Commun.EC_MAX
            ).sort((a, b) => a - b);
            const ajouter = (e, niveaux, reference) => {
                if (!niveaux.length) return;
                const cle = e.observationTemporelle || e.id;
                if (!groupes.has(cle)) {
                    groupes.set(cle, {
                        date: e.date,
                        observations: []
                    });
                }
                groupes.get(cle).observations.push({
                    source: e.id,
                    numero: e.numero,
                    niveaux,
                    ...reference
                });
            };
            // EC provenant des transformations XP documentées.
            for (const e of datesValides) {
                const r = parNumero.get(e.numero);
                if (
                    !r?.ecHistorique?.length ||
                    r.ecObservation ||
                    !e.xpDocumentee ||
                    e.anomalies?.some(a => a.startsWith('xp_')) ||
                    (r.defense ? 'def' : 'att') !== e.camp ||
                    !HistoriqueArmees.egales(
                        r.defense ? r.d : r.a,
                        e.initiales
                    ) ||
                    !HistoriqueArmees.egales(
                        r.defense ? r.a : r.d,
                        e.combat?.initialesAdverses
                    )
                ) continue;
                const niveaux = valides(
                    Array.from({length: Commun.EC_MAX + 1}, (_, n) => n)
                        .filter(n => r.ecHistorique.some(i =>
                            n >= i.min && n <= (i.max ?? Infinity)
                        ))
                );
                ajouter(e, niveaux, {
                    origine: 'xp_documentee',
                    cible: null,
                    corrections: []
                });
            }
            // EC provenant des rapprochements d'armées.
            for (const l of rapprochements) {
                const a = parId.get(l.avant);
                const b = parId.get(l.apres);
                if (
                    !a ||
                    !b ||
                    a.detruite ||
                    a.date >= b.date ||
                    l.conflitAttribution ||
                    a.pseudo !== b.pseudo ||
                    (a.envoi && a.envoi === b.envoi)
                ) continue;
                const niveaux = new Set();
                const corrections = new Set();
                for (const v of l.variantes) {
                    for (const x of v.xpCommunes) {
                        if (
                            x.verificationEC?.statut !== 'compatible_modele_XP' ||
                            !(x.intervalle?.min?.[0] > 0) ||
                            !x.verificationEC.ec?.length
                        ) continue;
                        for (const n of x.verificationEC.ec) {
                            niveaux.add(n);
                        }
                        corrections.add(v.correction);
                    }
                }
                ajouter(a, valides([...niveaux]), {
                    origine: 'rapprochement',
                    cible: b.id,
                    numeroCible: b.numero,
                    corrections: [...corrections].sort((a, b) => a - b)
                });
            }
            // Une seule observation par groupe temporel.
            return [...groupes.values()].map(g => {
                const uniques = valides(
                    g.observations
                        .filter(o => o.niveaux.length === 1)
                        .map(o => o.niveaux[0])
                );
                const niveau =
                    uniques.length === 1 &&
                    g.observations.every(o => o.niveaux.includes(uniques[0]))
                        ? uniques[0]
                        : null;
                return {
                    ...g,
                    niveau,
                    conflit: uniques.length > 0 && niveau === null
                };
            }).sort((a, b) => a.date - b.date);
        }
        static estimationEC(observations, date = Infinity, source = null) {
            const retenues = observations.filter(o =>
                o.date < date ||
                (
                    o.date === date &&
                    o.observations.some(x => x.source === source)
                )
            );
            const uniques = retenues.filter(o => o.niveau !== null);
            if (retenues.some(o => o.conflit) || !uniques.length) {
                return null;
            }
            // Vérification de la progression chronologique de l'EC.
            for (let i = 1; i < uniques.length; i++) {
                const a = uniques[i - 1];
                const b = uniques[i];
                if (
                    b.niveau < a.niveau ||
                    (a.date === b.date && a.niveau !== b.niveau)
                ) return null;
            }
            const derniere = uniques[uniques.length - 1];
            return {
                niveau: derniere.niveau,
                date: derniere.date,
                sources: uniques
                    .filter(o => o.niveau === derniere.niveau)
                    .flatMap(o =>
                        o.observations.filter(x => x.niveaux.length === 1)
                    ),
                groupes: uniques.filter(o =>
                    o.niveau === derniere.niveau
                ).length
            };
        }
        static tauxXPProjection(e, ec) {
            const att = e.niveaux?.att;
            const def = e.niveaux?.def;
            if (!att?.A?.length || !def?.A?.length) {
                return null;
            }
            const extremes = a => [...new Set([
                Math.min(...a),
                Math.max(...a)
            ])];
            let min = Infinity;
            let max = -Infinity;
            for (const aa of extremes(att.A)) {
                for (const ad of extremes(def.A)) {
                    const local = {
                        ...e,
                        niveaux: {
                            att: {...att, A: [aa]},
                            def: {...def, A: [ad]}
                        }
                    };
                    const bases = HistoriqueArmees.basesXPLocales(
                        local,
                        CalculXP
                    )?.valeurs;
                    if (!bases?.length) return null;
                    for (const base of [bases[0], bases[bases.length - 1]]) {
                        const taux = CalculXP.taux(base, ec);
                        if (taux === null || !Number.isFinite(taux)) {
                            return null;
                        }
                        min = Math.min(min, taux);
                        max = Math.max(max, taux);
                    }
                }
            }
            return Number.isFinite(min) && Number.isFinite(max)
                ? {min, max}
                : null;
        }
        static bilanTroupesApresCombat(e, observations, relevesEC = null) {
            const survivantes = HistoriqueArmees.composition(e.survivantes);
            if (!survivantes) return null;
            if (!survivantes.some(n => n > 0)) {
                return [{
                    titre: 'Après combat',
                    libelle: 'Troupes après combat',
                    unites: survivantes
                }];
            }
            const anomalieXP = e.anomalies?.some(a => a.startsWith('xp_'));
            const documentee = e.xpDocumentee && !anomalieXP
                ? HistoriqueArmees.variantes(e).find(v =>
                    v.correction === 0 && v.xp === 'documentee'
                )
                : null;
            if (
                documentee &&
                HistoriqueArmees.composition(documentee.apresXP)
            ) {
                return [{
                    titre: 'Après XP documentée',
                    libelle: 'Troupes après XP documentée',
                    unites: documentee.apresXP
                }];
            }
            const lignes = [{
                titre: 'Avant XP',
                libelle: 'Troupes après pertes, avant XP',
                unites: survivantes
            }];
            if (e.xpDocumentee || anomalieXP) return lignes;
            const adverses = HistoriqueArmees.composition(
                e.combat?.survivantesAdverses
            );
            if (!adverses || adverses.some(n => n > 0)) {
                return lignes;
            }
            const dateValide = !e.dateEstimee && !e.anomalies?.includes('date_incoherente') && e.intervalleDate?.length === 2;
            const bornesEC = dateValide ? VerificationEvolutions.bornesExactes(relevesEC, ...e.intervalleDate) : null;
            let estimation = dateValide ? this.estimationEC(observations, e.date, e.id) : null;
            if (bornesEC && bornesEC.min === bornesEC.max) estimation = {niveau: bornesEC.min, date: e.date, exacteBase: true};
            else if (bornesEC && estimation && (estimation.niveau < bornesEC.min || estimation.niveau > bornesEC.max)) estimation = null;
            if (!estimation) return lignes;
            const taux = this.tauxXPProjection(e, estimation.niveau);
            if (!taux) return lignes;
            const appliquer = t => {
                const unites = survivantes.slice();
                Commun.UNITES.EVOLUTION.forEach((dest, i) => {
                    if (dest < 0) return;
                    const q = Math.floor(survivantes[i] * t);
                    unites[i] -= q;
                    unites[dest] += q;
                });
                return HistoriqueArmees.composition(unites);
            };
            const bas = appliquer(taux.min);
            const haut = appliquer(taux.max);
            if (!bas || !haut) return lignes;
            const hypothese =
                estimation.exacteBase ? `EC${estimation.niveau} confirmé par la base à la période du RC` :
                `hypothèse EC${estimation.niveau}${estimation.date < e.date ? ' inchangé' : ''}`;
            const titre =
                `Troupes après XP estimée (${hypothese}, ` +
                `${CalculXP.afficherTaux(taux)})`;
            if (
                HistoriqueArmees.egales(bas, survivantes) &&
                HistoriqueArmees.egales(haut, survivantes)
            ) {
                lignes[0].titre = 'Après XP estimée';
                lignes[0].libelle =
                    `Aucune évolution XP entière estimée ` +
                    `(${hypothese}, ${CalculXP.afficherTaux(taux)})`;
            } else if (HistoriqueArmees.egales(bas, haut)) {
                lignes.push({
                    titre: 'Après XP estimée',
                    libelle: titre,
                    unites: bas
                });
            } else {
                lignes.push({
                    titre: 'Après XP estimée — taux minimal',
                    libelle: `${titre} — taux minimal`,
                    unites: bas
                });
                lignes.push({
                    titre: 'Après XP estimée — taux maximal',
                    libelle: 'Troupes après XP estimée — taux maximal',
                    unites: haut
                });
            }
            return lignes;
        }
        static syntheseHistorique(destination, historique, rapports, rapprochements, relevesEC = null, combatsBase = []) {
            const rc = historique.evenements.filter(e =>
                e.exploitable &&
                !e.repostDe &&
                !e.conflitAttribution &&
                (e.camp === 'att' || e.camp === 'def') &&
                e.nature !== 'vol' &&
                e.intervalleDate &&
                Number.isFinite(e.date) &&
                Array.isArray(e.initiales)
            );
            const observationsBrutes = this.observationsEC( rc, rapports, rapprochements );
            const parId = new Map(rc.map(e => [e.id, e]));
            const exclusionsBase = [];
            const observations = relevesEC ? observationsBrutes.map(g => {
                const obs = g.observations.map(o => {
                    const e = parId.get(o.source);
                    if (!e?.intervalleDate) return o;
                    const niveaux = o.niveaux.filter(n => VerificationEvolutions.candidatCompatible(relevesEC, n, ...e.intervalleDate));
                    for (const n of o.niveaux.filter(n => !niveaux.includes(n))) exclusionsBase.push({numero: o.numero, source: o.source, ec: n});
                    return {...o, niveaux};
                });
                const conflit = g.conflit || obs.some(o => !o.niveaux.length) || g.niveau !== null && obs.some(o => !o.niveaux.includes(g.niveau));
                return {...g, observations: obs, conflit, niveau: conflit ? null : g.niveau};
            }) : observationsBrutes;
            const estimation = this.estimationEC(observations);
            const champEC = destination.querySelector('#rc-synthese-ec');
            if (champEC) {
                champEC.textContent = ' EC?';
                champEC.removeAttribute('title');
                if (estimation) {
                    const ancienne = rc.some(e => e.date > estimation.date );
                    champEC.textContent = ` EC${ancienne ? '≥' : ''}${estimation.niveau}?`;
                    champEC.title =
                        `EC conditionnel ; ${estimation.groupes} observation(s) temporelle(s). ` +
                        estimation.sources.map(o =>
                            `RC ${o.numero}` +
                            `${o.numeroCible != null ? ` → ${o.numeroCible}` : ''}` +
                            (
                                o.corrections.length &&
                                !o.corrections.includes(0)
                                    ? ' (correction ±1 nécessaire)'
                                    : ''
                            )
                        ).join(' / ') +
                        '. Continuité hypothétique pour les rapprochements ; ' +
                        'pas de preuve du niveau actuel.';
                } else if (observations.length) {
                    const documents = observations.flatMap(g =>
                        g.observations
                            .filter(o => o.origine === 'xp_documentee')
                            .map(o => ({...o, date: g.date}))
                    );
                    if (
                        !observations.some(o => o.conflit || o.niveau !== null) &&
                        documents.length
                    ) {
                        const dateEC = Math.max(...documents.map(o => o.date));
                        const min = Math.min( ...documents
                                .filter(o => o.date === dateEC)
                                .flatMap(o => o.niveaux)
                        );
                        if (min > 0) {
                            champEC.textContent = ` EC≥${min}?`;
                            champEC.title =
                                'Borne historique issue de l’XP documentée ; ' +
                                'niveau exact indéterminé.';
                        }
                    }
                    if (champEC.textContent === ' EC?') {
                        champEC.title =
                            'Indices EC non uniques ou contradictoires ; ' +
                            'aucune estimation retenue.';
                    }
                }
            }
            const bilanEC = {
                resume: champEC?.textContent.trim() || 'EC?',
                justification: champEC?.title || 'Indices insuffisants.',
                observations,
                exclusionsBase,
                estimation,
                projection: []
            };
            this.afficherNiveauxSynthese(destination, {ec: bilanEC.resume});
            this.syntheseTroupes(destination, historique, rc, observations, bilanEC, relevesEC, combatsBase);
            return bilanEC;
        }
        static syntheseTroupes(destination, historique, rc, observations, bilanEC, relevesEC = null, combatsBase = []) {
            const parCombatBase = new Map(combatsBase.map(x => [x.id, x]));
            const entete = destination.querySelector('#rc-synthese-armee');
            const champ = destination.querySelector('#rc-synthese-troupes');
            if (!entete || !champ) return;
            const dateValide = e =>
                !e.dateEstimee &&
                !e.anomalies?.includes('date_incoherente') &&
                Number.isFinite(e.date) &&
                Array.isArray(e.intervalleDate) &&
                e.intervalleDate.length === 2 &&
                e.intervalleDate.every(Number.isFinite) &&
                e.intervalleDate[0] <= e.intervalleDate[1];
            const dates = rc.filter(dateValide);
            const parId = new Map(dates.map(e => [e.id, e]));
            const finEnvoi = new Map();
            for (const c of historique.soclePhysique?.chaines ?? []) {
                const fin = parId.get(c.sortie);
                if (!fin || !c.rapports.every(id => parId.has(id))) continue;
                for (const id of c.rapports) { finEnvoi.set(id, fin); }
            }
            const etatsFinaux = es => [...new Map(es.map(e => {
                const fin = finEnvoi.get(e.id) ?? e;
                return [fin.id, fin];
            })).values()];
            const dernieres = es => {
                const debut = Math.max(...es.map(e => e.intervalleDate[0]));
                return es.filter(e => e.intervalleDate[1] >= debut );
            };
            const totales = dernieres(etatsFinaux(dates.filter(e =>
                e.qualificationSocle?.armeeTotalePresumee?.statut ===
                    'armee_totale_presumee'
            )));
            const recentes = dernieres(etatsFinaux(dates));
            const esc = Commun.echapper;
            const ref = e =>
                `${AffichageRC.lienRC(e)} — ${esc(e.dateTexte)}`;
            const lignes = [];
            const ligne = (texte, separation = false) => {
                lignes.push( `<div${separation ? ' style="margin-top: 8px"' : ''}>${texte}</div>` );
            };
            const titre = (libelle, es) => {
                if (!es.length) {
                    return `<strong>${libelle}</strong> : indéterminée.`;
                }
                if (es.length > 1) {
                    return `<strong>${libelle}</strong> : ordre indéterminé entre ${es.map(ref).join(' / ')}.`;
                }
                return `<strong>${libelle}</strong> — ${ref(es[0])}`;
            };
            const afficherComposition = e => {
                if (e.detruite) {
                    ligne('Armée engagée détruite.');
                    return;
                }
                const bilan = this.bilanTroupesApresCombat( VerificationEvolutions.evenementAvecNiveauxBase(e, parCombatBase.get(e.id)), observations, relevesEC );
                if (!bilan) { ligne('Troupes après combat : indéterminées.'); return; }
                bilanEC.projection.push(...bilan
                    .filter(l => l.titre.startsWith('Après XP estimée') )
                    .map(l => `RC ${e.numero} — ${l.libelle}` )
                );
                const affichage =
                    bilan.length === 2 &&
                    bilan[1].titre === 'Après XP estimée'
                        ? [bilan[1]]
                        : bilan;
                for (const {titre, unites} of affichage) {
                    const composition = unites.flatMap((n, i) =>
                        n > 0
                            ? [
                                `${Commun.fmt(n)} ${esc(
                                    n === 1
                                        ? Commun.NOMS[i]
                                        : Commun.NOMS_PLURIELS[i]
                                )}`
                            ]
                            : []
                    ).join(', ');
                    ligne(`${esc(titre)} :`);
                    ligne( `Troupes : ${composition || 'Aucune troupe survivante'}.` );
                }
            };
            entete.innerHTML = titre( 'Dernière armée totale présumée', totales );
            if (totales.length === 1) {
                afficherComposition(totales[0]);
            }
            const idsTotales = new Set( totales.map(e => e.id) );
            const distinctes = recentes.filter(e => !idsTotales.has(e.id) );
            const posterieures = distinctes.filter(e =>
                totales.every(t => e.intervalleDate[0] > t.intervalleDate[1] )
            );
            if (
                posterieures.length &&
                posterieures.length === recentes.length
            ) {
                ligne( titre('Dernières troupes observées', recentes), true );
                if (recentes.length === 1) { afficherComposition(recentes[0]); }
            } else if (distinctes.length) {
                ligne(
                    `Ordre chronologique indéterminé : ${recentes.map(ref).join(' / ')}.`,
                    true
                );
            }
            const finRC = Math.max( ...dates.map(e => e.intervalleDate[1]) );
            const intervallesVols = new Map(
                (historique.soclePhysique?.vols ?? []).map(v =>
                    [v.rc, v.intervallePrudent]
                )
            );
            const vols = dernieres(historique.evenements
                .filter(e =>
                    e.nature === 'vol' &&
                    e.camp === 'att' &&
                    !e.repostDe &&
                    !e.conflitAttribution &&
                    Number.isSafeInteger(e.effectifMinimumVol) &&
                    e.effectifMinimumVol > 0
                )
                .map(e => ({
                    ...e,
                    intervalleDate:
                        intervallesVols.get(e.id) ?? e.intervalleDate
                }))
                .filter(e => dateValide(e) && e.intervalleDate[0] > finRC )
            );
            for (const e of vols) {
                const libelle = vols.length === 1
                    ? 'Dernier vol observé'
                    : 'Vol récent observé';
                ligne(
                    `<strong>${libelle}</strong> — ${esc(e.dateTexte)} : au moins ` +
                    `${Commun.fmt(e.effectifMinimumVol)} unités envoyées ; composition inconnue.`,
                    true
                );
            }
            champ.innerHTML = lignes.join('\n');
        }
        static async installer(destination, pseudo, rapports, chronologieSource = [], erreursExtraction = [], annoterRC = () => {}) {
            if (!pseudo) return;
            await ReferentielJoueurs.assurer();
            if (!destination.isConnected) return;
            // Identifiant d'instantané : l'URL AJAX du forum seule ne distingue pas les sujets.
            let empreinte = 14695981039346656037n;
            const texte = JSON.stringify(rapports.map(r => [r.numero, r.titre, r.attaquant, r.cible, r.date?.ms, r.a, r.d, r.quantitesTDC]));
            for (let i = 0; i < texte.length; i++) empreinte = BigInt.asUintN(64, (empreinte ^ BigInt(texte.charCodeAt(i))) * 1099511628211n);
            const source = location.pathname + location.search + '#rc-' + empreinte.toString(16);
            const lots = [{source, rapports}];
            const distance = r => {
                const a = ReferentielJoueurs.obtenir(r.attaquant), b = ReferentielJoueurs.obtenir(r.cible);
                return a && b ? CalculTempsTrajet.distance(a, b) : null;
            };
            const element = (tag, texte, parent) => {
                const e = document.createElement(tag);
                if (texte !== null) e.textContent = texte;
                if (parent) parent.append(e);
                return e;
            };
            const bloc = element('section', null);
            bloc.className = 'rc-historique-armees';
            const admin = IntegrationAdmin.historique?.creer(element, bloc);
            const statut = element('p', 'Calcul VA/TDP à partir du socle historique…', bloc);
            statut.className = 'rc-statut-calcul';
            const contenu = element('div', null, bloc);
            const ancre = destination.querySelector('#rc-resultats-va');
            if (ancre) ancre.before(bloc); else destination.prepend(bloc);
            const alerter = texte => {
                bloc.insertBefore(statut, contenu);
                statut.textContent = texte;
            };
            const confirmations = new Set(), exclusions = new Set(), originalsConfirmes = new Set();
            admin?.configurer(confirmations, exclusions, originalsConfirmes, alerter, statut);
            const dateTexte = ms => Number.isFinite(ms) ? Commun.FORMAT_DATE_UTC.format(ms) : '—';
            const fmt = Commun.fmt.bind(Commun);
            const calculer = () => {
                admin?.temps("debut");
                const historique = HistoriqueArmees.construire(pseudo, lots, {distance, rupturesConfirmees: [...confirmations], rupturesExclues: [...exclusions],
                    repostsConfirmes: [...originalsConfirmes].map(originalId => ({originalId}))});
                const historiqueInitial = structuredClone(historique);
                admin?.temps("finHistorique");
                const candidats = [...HistoriqueArmees.rapprochements(historique)];
                admin?.temps("finRapprochements");
                const rapprochements = PerformancesHistorique.mesurer('transformationsXP', () => HistoriqueArmees.enrichirRelations(historique, candidats, CalculXP));
                admin?.temps("finXP");
                const vaSocle = CalculVASocle.analyser(historique, rapprochements);
                admin?.temps("finVA");
                const tdpSocle = PerformancesHistorique.mesurer('observationsTDP', () => CalculTDPSocle.analyser(historique, rapprochements, new Map(vaSocle.suitesCombat.map(s => [s.avant, s.apres]))));
                historique.qualifications = PerformancesHistorique.mesurer('qualificationArmees', () => QualificationArmeesSocle.analyser(historique, tdpSocle));
                historique.soclePhysique = PerformancesHistorique.mesurer('soclePhysique', () => SoclePhysique.analyser(historique, tdpSocle));
                admin?.temps("finTDP");
                const classementVA = ClassementVASocle.analyser(historique, rapprochements, vaSocle);
                admin?.temps("finClassementVA");
                const classementTDP = ClassementTDPSocle.analyser(historique, tdpSocle);
                admin?.temps("finClassementTDP");
                admin?.temps("finCalcul");
                admin?.resultats({historique, rapprochements, vaSocle, tdpSocle, classementVA, classementTDP, chronologieSource, erreursExtraction});
                statut.remove();
                contenu.replaceChildren();
                this.afficherNiveauxSynthese(destination, {va: classementVA.resume, tdp: classementTDP.resume});
                let bilanEC = this.syntheseHistorique( destination, historique, rapports, rapprochements );
                const parEvenement = new Map(historique.evenements.map(e => [e.id, e]));
                if (destination.querySelector('.rc-synthese-cible')) {
                    const copies = historique.evenements.filter(e => e.repostDe && e.nature !== 'vol');
                    const copiesIds = new Set(copies.map(e => e.id));
                    const originaux = new Set(copies.map(e => e.repostDe));
                    const identiques = historique.evenements.filter(e => e.doublonsSignales?.length && !copiesIds.has(e.id) && !originaux.has(e.id));
                    const alerte = destination.querySelector('#rc-alerte-doublons');
                    if (alerte) alerte.textContent = [
                        copies.length ? `${copies.length} ${copies.length === 1 ? 'republication exclue' : 'republications exclues'} du socle` : '',
                        identiques.length ? `${identiques.length} RC identiques conservés (même combat non démontré)` : ''
                    ].filter(Boolean).join(' · ');
                    for (const e of historique.evenements) {
                        if (e.nature === 'vol') continue;
                        const libelle = copiesIds.has(e.id) ? 'Republication exclue du socle : ' :
                            originaux.has(e.id) ? 'RC original republié : ' : 'RC identiques conservés (même combat non démontré) : ';
                        annoterRC(e.numero, 'doublon', libelle);
                    }
                }
                // Les données détaillées et les alternatives sont conservées dans l’export JSON.
                for (const e of historique.evenements) {
                    if (e.nature === 'vol' || !e.camp || !e.intervalleDate) continue;
                    const indices = classementVA.observations.filter(o => o.rapports.includes(e.id)).flatMap(o => o.candidats.map(c => c.va));
                    const niveaux = [...new Set(indices)].sort((a,b) => a-b);
                    annoterRC(e.numero, e.camp, niveaux.length ? `VA compatibles (hypothèses de départ) : ${niveaux.join(' / ')}` : '');
                }
                const refs = ids => ids.map(id => {
                    const e = parEvenement.get(id);
                    return e ? `${e.nature === 'vol' ? 'Vol' : 'RC ' + e.numero} — ${e.dateTexte ?? 'date inconnue'} — ${e.cible}` : id;
                }).join(' / ');
                const dateObservation = o => Math.max(...o.rapports.map(id => parEvenement.get(id)?.date ?? -Infinity));
                const rubrique = (titre, resume, classes, construire) => {
                    const panneau = element('details', null, contenu);
                    panneau.className = `fz-detail${classes ? ' ' + classes : ''}`;
                    const summary = element('summary', null, panneau);
                    element('strong', titre, summary);
                    if (resume) summary.append(document.createTextNode(` — ${resume}`));
                    const interieur = element('div', null, panneau);
                    interieur.className = 'fz-interieur';
                    AffichageRC.differer(panneau, construire);
                    return panneau;
                };
                let vaActif = classementVA, tdpActif = classementTDP;
                const vues = new Map();
                const vue = (titre, resume, classes, construire) => {
                    const panneau = rubrique(titre, resume, classes, construire);
                    vues.set(panneau, construire);
                    return panneau;
                };
                const rafraichir = (panneau, resume) => {
                    const summary = panneau.firstElementChild;
                    const titre = summary.firstElementChild;
                    summary.replaceChildren(titre, document.createTextNode(` — ${resume}`));
                    AffichageRC.corps(panneau).replaceChildren();
                    AffichageRC.differer(panneau, vues.get(panneau));
                    AffichageRC.synchroniser(panneau);
                };
                const panneauVA = vue('Bilan VA', vaActif.resume, 'rc-bilan-cible', detailsVA => {
                    const retenus = vaActif.classement.filter(r => vaActif.retenus.includes(r.score.va));
                    const lignes = retenus.flatMap(r => {
                        const obs = r.preuves.map(p => vaActif.observations[p.id]);
                        const types = new Map();
                        for (const o of obs) {
                            const type = o.nature ? o.nature.replaceAll('vol', 'Vol').replace(' → ', ' / ') : o.type;
                            types.set(type, (types.get(type) || 0) + 1);
                        }
                        const derniere = [...obs].sort((a, b) => dateObservation(b) - dateObservation(a))[0];
                        const prefixe = retenus.length > 1 ? `VA${r.score.va}? — ` : '';
                        return [[prefixe + 'Observations indépendantes', fmt(r.score.n)],
                            [prefixe + 'Principales justifications', [...types].map(([type, n]) => `${type} : ${fmt(n)}`).join(' · ')],
                            [prefixe + 'Dernière observation', derniere ? refs(derniere.rapports) : '—']];
                    });
                    AffichageRC.resume(detailsVA, vaActif.resume, [
                        ['Qualification', vaActif.conflits.length ? 'Conflit chronologique conditionnel' : retenus.length ? 'Estimation expérimentale, non démontrée' : 'Corroborations insuffisantes'], ...(lignes.length ? lignes : [['Observations indépendantes', '—'], ['Principales justifications', '—'], ['Dernière observation', '—']])]);
                    admin?.va(detailsVA, vaActif, tdpActif, refs, fmt, pseudo);
                });
                const panneauTDP = vue('Bilan TDP', tdpActif.resume, 'rc-bilan-cible', detailsTDP => {
                    const estimation = tdpActif.estimation;
                    const niveau = tdpActif.niveaux.find(n => n.tdp === (tdpActif.minimumConditionnel ?? estimation?.tdp));
                    const observations = estimation ? [tdpActif.preuves[estimation.preuve]] : niveau?.independantes.map(id => tdpActif.preuves[id]) || [];
                    const derniere = [...observations].sort((a, b) => b.date - a.date)[0];
                    AffichageRC.resume(detailsTDP, tdpActif.resume, [
                        ['Qualification', tdpActif.conflits.length ? 'Progression conditionnelle contestée' : estimation ? 'Estimation unique non corroborée' : niveau ? 'Hypothèse de ponte complète corroborée, non démontrée' : 'Indices insuffisants'],
                        ['Observations indépendantes', estimation ? '1 (non corroborée)' : niveau ? `${fmt(observations.length)}${tdpActif.conflits.length ? ` (TDP${niveau.tdp}?, contesté)` : ''}` : '—'],
                        ['Principales justifications', estimation ? 'Un seul TDP compatible avec l’hypothèse de ponte complète pour cette observation' : niveau ? 'Observations précises et uniques de ponte complète, indépendantes' : '—'],
                        ['Dernière observation', derniere ? derniere.rapports.map(refs).join(' · ') : '—']]);
                    admin?.tdp(detailsTDP, estimation, tdpActif, observations, refs, dateTexte);
                const blocEC = element('div', null, detailsTDP);
                element('h5', bilanEC.resume, blocEC);
                element('p', bilanEC.justification, blocEC);
                const documentsEC = bilanEC.observations.flatMap(g =>
                    g.observations
                        .filter(o => o.origine === 'xp_documentee')
                        .map(o => ({...o, date: g.date}))
                );
                const dateEC = Math.max(...documentsEC.map(o => o.date));
                const sourcesEC = bilanEC.estimation?.sources ?? (
                    bilanEC.resume.startsWith('EC≥')
                        ? documentsEC.filter(o => o.date === dateEC)
                        : []
                );
                for (const o of sourcesEC) {
                    const reference = refs(
                        [o.source, o.cible].filter(Boolean)
                    );
                    const origine = o.origine === 'xp_documentee'
                        ? 'XP documentée'
                        : 'Rapprochement d’armées';
                    element(
                        'p',
                        `${origine} — ${reference} — ` +
                        `EC compatible(s) : ${o.niveaux.join(' / ')}`,
                        blocEC
                    );
                }
                for (const justification of bilanEC.projection) {
                    element('p', justification, blocEC);
                }
                    admin?.ec(blocEC, bilanEC, refs);
                });
                let bilanProfiler = ProfilerRC.calculer(historique, chronologieSource, rapports);
                const profilerBrut = bilanProfiler;
                let panneauProfiler, appliquee = false;
                let historiqueActif = historique, rapprochementsActifs = rapprochements;
                let panneauxSocle = [];
                if (typeof FzzzProfiler === 'function') {
                    const hypotheses = VerificationEvolutions.collecter(historique, rapports, classementVA, classementTDP, bilanEC);
                    const fenetres = VerificationEvolutions.intervallesNiveaux(historique);
                    if (fenetres.length) rubrique('Vérification des évolutions', `${hypotheses.length} hypothèse(s)`, 'rc-bilan-cible', details => {
                        VerificationEvolutions.afficher(details, hypotheses, pseudo, classementVA, classementTDP, contraintes => {
                            if (!bloc.isConnected || !contenu.contains(panneauVA) || !panneauProfiler || !contenu.contains(panneauProfiler) || !contraintes && !appliquee) return;
                            for (const zone of details.querySelectorAll('[data-recalcul-base]')) zone.remove();
                            const niveaux = contraintes?.niveauxAveres;
                            const valides = t => {
                                const r = niveaux?.parType?.[t];
                                return r?.observations?.length && !r.conflits.length ? r : null;
                            };
                            const rv = valides('VA'), rt = valides('TDP'), re = valides('EC');
                            const budgets = contraintes?.budgetsCertifies?.filter(b => b.budget_certifie) || [];
                            const controleVA = VerificationEvolutions.creerControleTrajectoires('VA', niveaux, budgets, contraintes?.budgetCommunCertifie?.averees);
                            const controleTDP = VerificationEvolutions.creerControleTrajectoires('TDP', niveaux, budgets, contraintes?.budgetCommunCertifie?.averees);
                            if (contraintes) contraintes.controleTrajectoires = {va: controleVA.bilan, tdp: controleTDP.bilan};
                            const mesurer = (nom, fn) => {
                                const debut = performance.now();
                                try { return fn(); }
                                finally { if (contraintes?.tempsMs) contraintes.tempsMs[nom] = Math.round(performance.now() - debut); }
                            };
                            const combatsBase = contraintes ? mesurer('consolidationABDL', () => VerificationEvolutions.confronterCombats(historiqueInitial, rapports, niveaux)) : [];
                            const actif = contraintes && ['A', 'B', 'D', 'L', 'VA', 'TDP', 'EC'].some(t => valides(t)) ? PerformancesHistorique.executer(() => VerificationEvolutions.recalculArmees(historiqueInitial, rapports, niveaux, combatsBase, mesurer, rapprochements)) : {historique, rapprochements, vaSocle, tdpSocle};
                            historiqueActif = actif.historique; rapprochementsActifs = actif.rapprochements;
                            appliquee = !!contraintes;
                            const v = contraintes && (historiqueActif !== historique || rv || budgets.some(b => b.type === 'VA') || controleVA.bilan.actif) ? mesurer('classementVA', () => ClassementVASocle.analyser(historiqueActif, rapprochementsActifs, actif.vaSocle, rv, budgets, controleVA)) : classementVA;
                            const t = contraintes && (historiqueActif !== historique || rt || budgets.some(b => b.type === 'TDP') || controleTDP.bilan.actif) ? mesurer('classementTDP', () => ClassementTDPSocle.analyser(historiqueActif, actif.tdpSocle, rt, budgets, controleTDP)) : classementTDP;
                            if (contraintes) contraintes.exclusionAutomatique ||= controleVA.bilan.exclus > 0 || controleTDP.bilan.exclus > 0;
                            const p = contraintes && (historiqueActif !== historique || rv) ? mesurer('profiler', () => ProfilerRC.calculer(historiqueActif, chronologieSource, rapports, niveaux)) : profilerBrut;
                            bilanEC = mesurer('synthese', () => this.syntheseHistorique(destination, historiqueActif, rapports, rapprochementsActifs, re, combatsBase));
                            const debutRendu = performance.now();
                            admin?.actualiserSocle?.({...actif, classementVA: v, classementTDP: t});
                            for (const panneau of panneauxSocle) panneau.remove();
                            panneauxSocle = [];
                            admin?.socle((...args) => {const panneau = rubrique(...args); panneauxSocle.push(panneau); return panneau;}, historiqueActif, rapprochementsActifs, fmt, dateTexte, true);
                            if (contraintes) {
                                const bruts = new Map(historique.evenements.map(e => [e.id, e.qualificationEnvoi]));
                                const qualificationsModifiees = historiqueActif.evenements.filter(e => bruts.get(e.id) !== e.qualificationEnvoi).map(e => ({rc: e.id, avant: bruts.get(e.id), apres: e.qualificationEnvoi}));
                                contraintes.recalcul = {socle: {qualificationsModifiees, niveauxHorsDomaine: historiqueActif.evenements.filter(e => e.niveauxBaseHorsDomaine?.length).map(e => ({rc: e.id, types: e.niveauxBaseHorsDomaine})), continuites: historiqueActif.continuites, physique: historiqueActif.soclePhysique, rapprochements: rapprochementsActifs}, va: v === classementVA ? null : v, tdp: t === classementTDP ? null : t, ec: {exclusions: bilanEC.exclusionsBase, projection: bilanEC.projection}, combats: combatsBase, profiler: {sequences: p.cumul.total, lancements: p.modes.depart.cumul.total, sourcesVA: p.audit.flatMap(g => g.sources).filter(e => e.vaSource === 'base_exacte').map(e => ({numero: e.numero, va: e.va, depart: e.depart, cible: e.cible}))}};
                            }
                            const parCombatBase = new Map(combatsBase.map(x => [`${x.numero}:${x.camp}`, x]));
                            for (const e of historique.evenements) {
                                if (!['att', 'def'].includes(e.camp) || e.nature === 'vol') continue;
                                const x = parCombatBase.get(`${e.numero}:${e.camp}`);
                                annoterRC(e.numero, `base-${e.camp}`, x ? `Consolidation avec la base : ${x.libelle || 'aucun niveau déterminable'}${x.statut === 'rc_exclu' ? ' · RC incompatible avec les relevés exacts, exclu de la consolidation' : x.statut === 'local_seulement' ? ' · cohérence globale impossible, résultat local uniquement' : ''}` : '');
                            }
                            vaActif = v; tdpActif = t; bilanProfiler = p; appliquee = !!contraintes;
                            const libelle = (type, calcul) => {
                                const r = valides(type), dernier = r?.observations.at(-1);
                                return `${calcul.resume}${dernier ? ` · ${type}${dernier.niveau} en base au ${dateTexte(dernier.date)}` : ''}${calcul.exclusionsBase?.length ? ` · ${calcul.exclusionsBase.length} candidat(s) exclu(s) par les niveaux exacts` : ''}`;
                            };
                            rafraichir(panneauVA, libelle('VA', v));
                            rafraichir(panneauTDP, libelle('TDP', t));
                            rafraichir(panneauProfiler, `${p.cumul.total} observation(s) · toutes dates${p.modes.depart.cumul.total ? ` · ${p.modes.depart.cumul.total} lancement(s) reconstitué(s)` : ''}`);
                            this.afficherNiveauxSynthese(destination, {va: v.resume, tdp: t.resume});
                            for (const e of historique.evenements) {
                                if (e.nature === 'vol' || !e.camp || !e.intervalleDate) continue;
                                const ns = [...new Set(v.observations.filter(o => o.rapports.includes(e.id)).flatMap(o => o.candidats.map(c => c.va)))].sort((a,b) => a-b);
                                annoterRC(e.numero, e.camp, ns.length ? `VA compatibles (${rv ? 'niveaux exacts en base pris en compte' : 'hypothèses de départ'}) : ${ns.join(' / ')}` : '');
                            }
                            if (contraintes) {
                                const zone = element('div', null, details);
                                zone.className = 'fz-carte';
                                zone.dataset.recalculBase = '';
                                element('strong', niveaux?.nbCertifies ? 'Recalcul avec les niveaux datés' : 'Contrôle des niveaux enregistrés', zone);
                                element('div', historiqueActif === historique ? 'Aucun ancrage temporel exploitable : socle initial conservé.' : `Rapprochements et socle physique recalculés · ${contraintes.recalcul.socle.qualificationsModifiees.length} qualification(s) modifiée(s).`, zone);
                                if (contraintes.recalcul.socle.niveauxHorsDomaine.length) element('div', 'Niveaux exacts hors domaine configuré : conclusions conditionnelles, vérifiez NIVEAU_MAX.', zone);
                                element('div', libelle('VA', v), zone);
                                element('div', libelle('TDP', t), zone);
                                if (v.chronologie?.exclusionsBudget?.length) element('div', `VA : ${v.chronologie.exclusionsBudget.length} transition(s) incompatibles avec un budget certifié (diagnostic limité à 500).`, zone);
                                if (t.exclusionsBudget?.length) element('div', `TdP : ${t.exclusionsBudget.length} transition(s) en conflit avec un budget certifié ; les preuves brutes sont conservées.`, zone);
                                for (const [type, controle] of [['VA', controleVA.bilan], ['TdP', controleTDP.bilan]]) {
                                    if (controle.actif) element('div', `${type} : ${controle.examines} branche(s) contrôlée(s) avec preuves indépendantes, ${controle.exclus} incompatibilité(s)${controle.partiel ? ' · contrôle limité ou partiel' : ''}. Les indices bruts sont conservés.`, zone);
                                    else if (['preuves_independantes_contradictoires', 'controle_independant_incomplet', 'historique_exact_contradictoire'].includes(controle.raison)) element('div', `${type} : filtrage conjoint suspendu (preuves indépendantes contradictoires ou contrôle incomplet).`, zone);
                                }
                                if (re) element('div', `EC : ${bilanEC.exclusionsBase.length} candidat(s) exclu(s) ; EC exact utilisée dans les projections lorsque le RC est encadré.`, zone);
                                element('div', `Profiler : ${p.modes.depart.cumul.total} lancement(s) reconstitué(s), dont ${contraintes.recalcul.profiler.sourcesVA.length} événement(s) avec VA exacte en base.`, zone);
                                const c = contraintes.recalcul.combats;
                                if (c.length) {
                                    const menu = element('details', null, zone);
                                    const exclus = c.filter(x => x.statut === 'rc_exclu').length;
                                    const locaux = c.filter(x => x.statut === 'local_seulement').length;
                                    element('summary', `A/B/D/L : ${c.length} RC confronté(s) · ${exclus} exclu(s) · ${locaux ? 'conflit global, résultats locaux' : 'consolidation globale compatible'}`, menu);
                                    for (const x of c) element('div', `RC ${x.numero} : ${x.libelle || 'aucun niveau déterminable'}${x.conflits.length ? ` · ${x.conflits.join(', ')}` : x.statut === 'local_seulement' ? ' · résultat local uniquement' : ''}`, menu);
                                }
                            }
                            if (contraintes?.tempsMs) contraintes.tempsMs.rendu = Math.round(performance.now() - debutRendu);
                        }, fenetres);
                    });
                }
                panneauProfiler = vue('Profiler', `${bilanProfiler.cumul.total} observation(s) · toutes dates`, 'rc-bilan-cible', detailsProfiler => {
                    ProfilerRC.afficher(detailsProfiler, bilanProfiler, pseudo);
                });
                admin?.socle((...args) => {const panneau = rubrique(...args); panneauxSocle.push(panneau); return panneau;}, historiqueActif, rapprochementsActifs, fmt, dateTexte);
            };
            const executer = () => new Promise(resolve => {
                bloc.dataset.calculEnCours = '';
                admin?.avant();
                const boutonCopie = destination.querySelector('#rc-copier-bilan');
                if (boutonCopie) boutonCopie.disabled = true;
                alerter('Calcul de l’historique…');
                setTimeout(() => {
                    try { if (bloc.isConnected) PerformancesHistorique.executer(calculer); }
                    catch (e) {
                        alerter(`Erreur historique : ${e.message}`);
                        if (bloc.isConnected) {
                            this.afficherNiveauxSynthese(destination, {va: '', tdp: '', ec: ''});
                            const troupes = destination.querySelector('#rc-synthese-troupes');
                            const armee = destination.querySelector('#rc-synthese-armee');
                            if (armee) { armee.textContent = 'Dernière armée totale présumée : indéterminée.'; }
                            if (troupes) { troupes.textContent = ''; }
                        }
                        console.error('HistoriqueArmees', e);
                    }
                    finally {
                        delete bloc.dataset.calculEnCours;
                        admin?.apres();
                        if (boutonCopie?.isConnected && !destination.querySelector('[data-calcul-en-cours]')) boutonCopie.disabled = false;
                        resolve();
                    }
                }, 0);
            });
            admin?.lier(executer, pseudo);
            return executer();
        }
    }

    class AffichageRC {
        static lienRC(r) {
            if (r.volTDC) return 'Vol de TdC';
            return `<a href="#rc-combat-${r.numero}" class="rc-lien-combat" data-numero="${r.numero}">RC ${r.numero}</a>`;
        }
        static referenceCourteRC(r) {
            const esc = Commun.echapper;
            if (!r) return 'Référence indisponible';
            const nom = r.volTDC || r.numero < 0 ? `Vol de TdC chez ${esc(r.cible || '—')}` : this.lienRC(r);
            return `${nom} (${esc(r.date?.texte || 'date inconnue')}${r.dateEstimee ? ' *' : ''})`;
        }
        static referenceRC(r) {
            const esc = Commun.echapper;
            return `${this.lienRC(r)} — ${esc(r.auteur || '—')} [${esc(r.dateAuteur?.texte || '—')}]<br>${esc(r.date?.texte || '—')}${r.dateEstimee ? ' *' : ''}`;
        }
        static contenus = new WeakMap();
        static MODES = IntegrationAdmin.modes;
        static CLE_MODE = 'fz_rc_mode_affichage';
        static lireMode() {
            try {
                const mode = localStorage.getItem(this.CLE_MODE);
                if (this.MODES.includes(mode)) return mode;
            } catch (e) { /* stockage indisponible */ }
            return 'standard';
        }
        static definirMode(destination, mode) {
            if (!this.MODES.includes(mode) || destination.dataset.mode === mode) return;
            for (const menu of destination.querySelectorAll('details[open]')) if (destination.contains(menu)) this.fermer(menu);
            destination.dataset.mode = mode;
            destination.closest('#rc-corps').scrollTop = 0;
            try { localStorage.setItem(this.CLE_MODE, mode); } catch (e) { console.warn('Mode non persisté', e); }
        }
        static resume(parent, niveau, lignes) {
            const dl = document.createElement('dl');
            dl.className = 'rc-resume-bilan rc-hors-copie';
            for (const [nom, valeur] of [['Niveau retenu', niveau], ...lignes]) {
                const dt = document.createElement('dt'), dd = document.createElement('dd');
                dt.textContent = nom; dd.textContent = valeur;
                dl.append(dt, dd);
            }
            parent.prepend(dl);
            return dl;
        }
        static tableau(parent, entetes, lignes) {
            const table = document.createElement('table');
            const entete = table.createTHead().insertRow();
            for (const nom of entetes) {
                const th = document.createElement('th'); th.textContent = nom; entete.append(th);
            }
            const corps = table.createTBody();
            for (const valeurs of lignes) {
                const ligne = corps.insertRow();
                for (const valeur of valeurs) ligne.insertCell().textContent = valeur;
            }
            parent.append(table);
        }
        static corps(menu) {
            return menu.querySelector(':scope > .fz-interieur, :scope > .rc-interieur');
        }
        static differer(menu, construire) {
            const corps = this.corps(menu);
            const reserve = document.createElement('div');
            this.contenus.set(corps, {construire, reserve});
        }
        static preparer(corps) {
            const etat = this.contenus.get(corps);
            if (!etat) return;
            if (etat.construire) {
                etat.construire(etat.reserve);
                this.adapterTableaux(etat.reserve);
                etat.construire = null;
            }
        }
        static adapterTableaux(racine) {
            for (const tableau of racine.querySelectorAll('table')) {
                const lignes = [...tableau.rows];
                const entete = lignes.find(l => [...l.cells].every(c => c.tagName === 'TH'));
                if (!entete || !entete.cells.length || lignes.some(l => l.cells.length !== entete.cells.length || [...l.cells].some(c => c.colSpan !== 1 || c.rowSpan !== 1))) continue;
                tableau.classList.add('rc-table-adaptative');
                tableau.setAttribute('role', 'table');
                entete.classList.add('rc-table-entete');
                for (const groupe of tableau.querySelectorAll('thead, tbody, tfoot')) groupe.setAttribute('role', 'rowgroup');
                for (const ligne of lignes) {
                    ligne.setAttribute('role', 'row');
                    for (const [i, cellule] of [...ligne.cells].entries()) {
                        cellule.setAttribute('role', ligne === entete ? 'columnheader' : 'cell');
                        if (ligne !== entete) cellule.dataset.colonne = entete.cells[i].textContent.trim();
                    }
                }
            }
        }
        static synchroniser(menu) {
            const corps = this.corps(menu);
            const etat = this.contenus.get(corps);
            if (!etat) return;
            if (menu.open) {
                this.preparer(corps);
                corps.append(...etat.reserve.childNodes);
            } else if (!etat.construire) {
                etat.reserve.append(...corps.childNodes);
            }
        }
        static fermer(menu) {
            // Fermer d'abord les descendants encore attachés, avant leur mise en réserve.
            for (const enfant of [...menu.querySelectorAll('details[open]')].reverse()) {
                enfant.open = false;
                this.synchroniser(enfant);
            }
            menu.open = false;
            this.synchroniser(menu);
        }
        static ouvrir(menu, destination) {
            if (!menu || !destination.contains(menu)) return;
            const parent = menu.parentElement.closest('details');
            // Le parent logique est le menu englobant, même à travers plusieurs div.
            if (parent && !parent.open) this.ouvrir(parent, destination);
            for (const autre of destination.querySelectorAll('details[open]')) {
                if (autre !== menu && autre.parentElement?.closest('details') === parent && destination.contains(autre)) {
                    this.fermer(autre);
                }
            }
            menu.open = true;
            this.synchroniser(menu);
        }
        static positionner(menu, decalage = 8, focus = false) {
            const corps = menu.closest('#rc-corps');
            const titre = menu.firstElementChild;
            if (!corps || !titre || !titre.getClientRects().length) return;
            if (focus) titre.focus({preventScroll: true});
            const cadre = corps.getBoundingClientRect();
            const haut = titre.getBoundingClientRect().top;
            const marge = Math.max(0, Math.min(decalage, corps.clientHeight - titre.offsetHeight));
            corps.scrollTop = Math.max(0, Math.min(corps.scrollHeight - corps.clientHeight,
                corps.scrollTop + haut - cadre.top - corps.clientTop - marge));
        }
        static copierComplet(noeud) {
            const copie = noeud.cloneNode(false);
            const etat = this.contenus.get(noeud);
            if (etat) this.preparer(noeud);
            const enfants = etat && !noeud.childNodes.length ? etat.reserve.childNodes : noeud.childNodes;
            for (const enfant of enfants) copie.appendChild(this.copierComplet(enfant));
            return copie;
        }
        static installer(destination) {
            // Un clic (souris, toucher ou activation clavier) = une seule transition.
            // Les notifications toggle sont asynchrones : elles ne commandent plus le rendu.
            destination.addEventListener('click', e => {
                const titre = e.target.closest('summary');
                const menu = titre?.parentElement;
                if (!menu || menu.tagName !== 'DETAILS' || titre !== menu.firstElementChild ||
                    e.target.closest('a, button, input, select, textarea, label')) return;
                e.preventDefault();
                e.stopPropagation();
                const corps = destination.closest('#rc-corps');
                const decalage = titre.getBoundingClientRect().top - corps.getBoundingClientRect().top - corps.clientTop;
                if (menu.open) this.fermer(menu);
                else this.ouvrir(menu, destination);
                // Garder le titre au même endroit si possible, y compris si un menu situé
                // au-dessus vient de perdre plusieurs milliers de pixels de hauteur.
                this.positionner(menu, decalage, true);
            }, true);
        }
    }

    class CalculRC {
        static decouper(texte) {
            const s = Commun.nettoyer(texte)
                .replace(/(?:\bcopy\s*)?\[Afficher les options\]/gi, '')
                .replace(/\b(?:Modifier|Effacer|Non[\s-]*lu|Fourmizzz|ourmizzz)\b/gi, '')
                .replace(/(?:Fourmizzz|ourmizzz)(?=\d)/gi, '')
                .replace(/^\s*copy\s*$/gim, '')
                .replace(/\bVous ataquez\b/gi, 'Vous attaquez')
                .split('\n').map(l => l.trim()).filter(Boolean).join('\n');
            const titreRE = /(?:Vous attaquez\s+(?:la|le|l['’])\s+|[\w.-]+\s+attaque\s+(?:votre|une de vos colonies)|R[ée]bellion\s+(?:r[ée]ussie|[ée]chou[ée]e)\s+contre\s+)/i;
            const departs = [...s.matchAll(/Troupes en attaque\s*:/gi)].map(m => {
                const avant = s.slice(0, m.index);
                const ligne = avant.trimEnd().split('\n').at(-1) || '';
                const hCollee = /(?:^|\s)(?:[01]?\d|2[0-3])h[0-5]\d(?=[\p{L}_.-])/u.exec(ligne);
                const debutTitre = hCollee ? hCollee.index + hCollee[0].length : 0;
                const titre = titreRE.exec(ligne.slice(debutTitre));
                const debutLigne = avant.lastIndexOf(ligne);
                return {debut: titre ? debutLigne + debutTitre + titre.index : m.index, debutLigne: titre ? debutLigne : m.index};
            });
            const blocs = [];
            for (let i = 0; i < departs.length; i++) {
                const {debut, debutLigne} = departs[i];
                const fin = departs[i + 1]?.debutLigne ?? s.length;
                const bloc = s.slice(debut, fin);
                if (!/Troupes en d[eé]fense\s*:/i.test(bloc)) continue;
                const prefixe = s.slice(debutLigne, debut).trim();
                const precedentes = s.slice(0, debutLigne).trimEnd().split('\n');
                const precedente = precedentes.at(-1) || '';
                const entete = prefixe || precedente;
                const h = entete.match(/(\d{1,2})\s*[h:]\s*(\d{2})(?!\d)/);
                let date = Commun.lireDate(entete);
                const avant = prefixe ? precedente : precedentes.at(-2) || '';
                const suffixe = avant.match(/(\d{1,2}[/.]\d{1,2}[/.]\d{2,4})\s*$/);
                if (!date && h && suffixe) date = Commun.lireDate(`${suffixe[1]} ${h[0]}`);
                const horaire = h && (prefixe || /^(?:(?:hier|aujourd[’']hui)\s+)?(?:[\d/.]+\s*(?:à\s*)?)?\d{1,2}[h:]\d{2}$/i.test(entete) || date);
                blocs.push({texte: bloc, date, heureRC: horaire && +h[1] < 24 && +h[2] < 60 ? (+h[1] * 60 + +h[2]) * 60000 : null,
                    relatifRC: /\bhier\b/i.test(entete) ? -1 : /aujourd[’']hui/i.test(entete) ? 0 : null});
            }
            return blocs;
        }
        static decouperForum(texte) {
            const formatJourCourt = new Intl.DateTimeFormat('fr-FR', {day:'numeric', month:'short', year:'numeric'});
            const formatJour = new Intl.DateTimeFormat('fr-FR');
            const formatHeure = new Intl.DateTimeFormat('fr-FR', {hour:'2-digit', minute:'2-digit'});
            return SourceDonnees.contenusForum(texte).flatMap(p => {
                const d = p.date;
                const date = d ? {ms: SourceDonnees.dateCivile(d), texte: `${formatJourCourt.format(d)} à ${formatHeure.format(d).replace(':', 'h')}`} : null;
                const blocs = CalculRC.decouper(p.lines.join('\n'));
                const datePost = blocs.length && p.datePost ? {ms: SourceDonnees.dateCivile(p.datePost), texte: `${formatJour.format(p.datePost)} à ${formatHeure.format(p.datePost)}`} : null;
                return blocs.map(b => {
                    if (!b.date && date && Number.isSafeInteger(b.heureRC)) {
                        b.date = SourceDonnees.dateDepuisPublication(date.ms, b.heureRC, b.relatifRC);
                        if (b.date) b.provenanceDateRC = {origine: b.relatifRC != null ? 'date_relative_auteur' : 'jour_publication_selon_heure', references: [date.ms]};
                    } else if (b.date) { b.provenanceDateRC = {origine: 'date_explicite', references: []}; }
                    return {...b, auteurPost: p.authorPost, auteur: p.author, dateAuteur: date,
                        datePublicationPost: datePost ? {...datePost} : null,
                        date: b.date, dateEstimee: !b.date};
                });
            });
        }
        static analyserBloc(bloc, numero) {
            const titre = bloc.split(/\n|Troupes en attaque\s*:/i)[0].trim().replace(/\s+/g, ' ');
            const defense = /^([\w.-]+)\s+attaque\s+(?:votre|une de vos colonies)/i.test(titre);
            const attaquant = defense ? (titre.match(/^([\w.-]+)\s+attaque/i)?.[1] || 'Adversaire') : 'Vous';
            const cible = defense ? 'Vous' : (titre.match(/\b(?:de|contre)\s+([^,:.\n]+(?:\.[\w-]+)?)/i)?.[1]?.trim().replace(/^chasse\s+de\s+/i, '') || 'Adversaire');
            const lieu = /loge imp[eé]riale/i.test(titre) ? 'Loge impériale' : /fourmili[eè]re/i.test(titre) ? 'Fourmilière' : 'Terrain de chasse';
            const occupation = /arm[eé]e d.occupation est d[eé]j[aà] pr[eé]sente/i.test(titre);
            const aTxt = bloc.match(/Troupes en attaque\s*:\s*([^\n]*?)\.(?=\s|\n|$)/i)?.[1];
            const dTxt = bloc.match(/Troupes en d[eé]fense\s*:\s*([^\n]*?)\.(?=\s|\n|$)/i)?.[1];
            if (!aTxt || !dTxt) throw new Error('Composition initiale absente ou incomplète');
            const a = Commun.armee(aTxt); const d = Commun.armee(dTxt);
            if (a.inconnues.length || d.inconnues.length) throw new Error('Unités non reconnues : ' + [...a.inconnues, ...d.inconnues].join(', '));
            const tours = [];
            const lignes = bloc.split('\n').map((x) => x.trim()).filter(Boolean);
            const reDeg = /(?:Vous infligez|(?:L['’])?ennemie? inflige)\s*([\d ]+)\s*\(\s*\+\s*([\d ]+)\s*\)\s*d[eé]g[aâ]ts[^\n]*?\bet\s+(?:en\s+)?tue(?:z)?\s*([\d ]+)/i;
            for (const ligne of lignes) { const m = ligne.match(reDeg); if (!m) continue; const nous = /^Vous infligez/i.test(ligne); const camp = nous ? (defense ? 'def' : 'att') : (defense ? 'att' : 'def'); tours.push({camp, base: Commun.nombre(m[1]), bonus: Commun.nombre(m[2]), pertes: Commun.nombre(m[3])}); }
            if (!tours.length) throw new Error(/\bd[eé]g[aâ]ts\b/i.test(bloc) ? 'Dégâts mentionnés, aucun tour reconnu' : 'Tours de combat absents du texte');
            const pertesAtt = Commun.somme(tours.filter((t) => t.camp === 'def').map((t) => t.pertes));
            const pertesDef = Commun.somme(tours.filter((t) => t.camp === 'att').map((t) => t.pertes));
            const finAtt = Commun.retirerPerte(a.unites, pertesAtt);
            const finDef = Commun.retirerPerte(d.unites, pertesDef);
            const xp = [], xpBrute = [];
            const apresXP = defense ? finDef.unites.slice() : finAtt.unites.slice();
            const reXP = /-\s*([\d ]+)\s+([^\n]+?)\s+sont devenues?\s+des?\s+([^\n.]+)/gi;
            for (const m of bloc.matchAll(reXP)) { const source = Commun.indexUnite(m[2].trim()); const dest = Commun.indexUnite(m[3].trim()); const quantite = Commun.nombre(m[1]); xpBrute.push({ligne: m[0], sourceLibelle: m[2].trim(), destLibelle: m[3].trim(), source, dest, quantite}); if (source >= 0 && dest >= 0) { const applique = Math.min(quantite, apresXP[source]); apresXP[source] -= applique; apresXP[dest] += applique; xp.push({source, dest, quantite, applique}); } }
            const armes = {att: null, def: null};
            const attElimine = Commun.somme(finAtt.unites) === 0;
            const defElimine = Commun.somme(finDef.unites) === 0;
            const issue = attElimine ? (defense ? 'Défense gagnée' : 'Attaque perdue') : defElimine ? (defense ? 'Défense perdue' : 'Attaque gagnée') : 'Issue indéterminée';
            const rapport = {numero, titre, attaquant, cible, lieu, occupation, defense, a: a.unites, d: d.unites, finAtt: finAtt.unites, finDef: finDef.unites, pertesAtt, pertesDef, exces: finAtt.excedent + finDef.excedent, apresXP, xp, xpBrute, tours, armes, issue};
            rapport.defenses = {};
            for (const camp of ['att', 'def']) ConsolidationNiveaux.observation(rapport, camp);
            rapport.tauxXP = /gagnée/i.test(issue) ? CalculXP.tauxObserve(defense ? finDef.unites : finAtt.unites, xp) : null;
            return rapport;
        }
        static caracteristiquesArmee(r, defenses, camp, unites, bouclierImpose = null) {
            const armes = r.armes[camp];
            const protection = defenses[camp];
            const solutions = protection.fragile ? [] : protection.lieu;
            const solutionsCompatibles = bouclierImpose !== null ? solutions.filter(s => s[0] === bouclierImpose) : solutions;
            const solutionRetenue = solutionsCompatibles.length === 1 ? solutionsCompatibles[0] : null;
            const bouclier = protection.bouclier ?? bouclierImpose ?? solutionRetenue?.[0] ?? null;
            const niveauLieu = camp === 'def' ? solutionRetenue?.[1] ?? null : null;
            const lieu = Commun.lieuCourt(r.lieu);
            const nomLieu = camp === 'def' && ['Dôme', 'Loge'].includes(lieu) ? lieu : null;
            const attaqueBase = Commun.sommeStat(unites, Commun.UNITES.ATT);
            const vieBase = Commun.sommeStat(unites, Commun.UNITES.VIE);
            const defenseBase = Commun.sommeStat(unites, Commun.UNITES.DEF);
            const attaque = Commun.appliquerNiveau(attaqueBase, armes);
            const defense = Commun.appliquerNiveau(defenseBase, armes);
            const vie = Commun.appliquerProtection(vieBase, bouclier);
            const idLieu = nomLieu === 'Dôme' ? 1 : nomLieu === 'Loge' ? 2 : 0;
            const vieLieu = idLieu && niveauLieu !== null ? Commun.appliquerProtection(vieBase, bouclier, idLieu, niveauLieu) : null;
            return {armes, bouclier, niveauLieu, nomLieu, attaqueBase, vieBase, defenseBase, attaque, vie, vieLieu, defense};
        }
        static armeeApresCombat(r, camp) { if (camp === (r.defense ? 'def' : 'att')) return r.apresXP; return camp === 'att' ? r.finAtt : r.finDef; }
        static attribuerPertes(r, cible) {
            const att = Commun.norm(r.attaquant) === Commun.norm(cible);
            const def = Commun.norm(r.cible) === Commun.norm(cible);
            if (!att && !def) return {retenu: false, allies: 0, cible: 0};
            if (r.occupation && def) return {retenu: true, allies: r.pertesAtt + (r.occupationCamp === 'allie' ? r.pertesDef : 0), cible: 0};
            if (r.occupation && att) return {retenu: true, allies: r.occupationCamp === 'allie' ? r.pertesDef : 0, cible: r.pertesAtt};
            return {retenu: true, allies: att ? r.pertesDef : r.pertesAtt, cible: att ? r.pertesAtt : r.pertesDef};
        }
        static bilanCible(rapports, cible) {
            const donnees = [];
            for (const r of rapports) {
                const camp = Commun.norm(r.attaquant) === Commun.norm(cible) ? 'att' : Commun.norm(r.cible) === Commun.norm(cible) ? 'def' : null;
                if (!camp || (camp === 'def' && r.occupation)) continue;
                const defenses = r.defenses;
                const unites = CalculRC.armeeApresCombat(r, camp);
                const niveaux = r.niveauxHistoriques[camp];
                donnees.push({r, camp, defenses, unites, niveaux});
            }
            donnees.sort((a, b) => (b.r.date?.ms ?? 0) - (a.r.date?.ms ?? 0) || b.r.numero - a.r.numero);
            const unique = valeurs => valeurs?.length === 1 ? valeurs[0] : null;
            const bilanNiveau = type => {
                const valides = donnees.filter(d => !d.niveaux.contradiction);
                const sources = valides.filter(d => unique(d.niveaux[type]) !== null);
                const niveau = sources.length ? Math.max(...sources.map(d => unique(d.niveaux[type]))) : null;
                const minimum = Math.max(0, ...valides.map(d => Math.max(d.niveaux.bornes[type].min, d.niveaux[type]?.length ? Math.min(...d.niveaux[type]) : 0)));
                return { niveau: niveau !== null && niveau >= minimum ? niveau : null, minimum, sources: valides.filter(d => unique(d.niveaux[type]) === niveau && niveau !== null) };
            };
            const bilanA = bilanNiveau('A');
            const bilanB = bilanNiveau('B');
            const bilanD = bilanNiveau('D');
            const bilanL = bilanNiveau('L');
            const armes = bilanA.niveau;
            const bouclier = bilanB.niveau;
            const dome = bilanD.niveau;
            const loge = bilanL.niveau;
            const origineB = 'Consolidation chronologique';
            const sourcesNiveaux = { A: bilanA.sources, B: bilanB.sources, D: bilanD.sources, L: bilanL.sources };
            for (const d of donnees) {
                const n = d.niveaux;
                const armesHistoriques = n.contradiction ? null : unique(n.A);
                const bouclierHistorique = n.contradiction ? null : unique(n.B);
                const defensesHistoriques = { ...d.defenses, [d.camp]: { ...d.defenses[d.camp], fragile: false, bouclier: bouclierHistorique, lieu: n.contradiction ? [] : n.BD ?? n.BL ?? [] } };
                const rapportHistorique = { ...d.r, armes: {...d.r.armes, [d.camp]: armesHistoriques} };
                d.stats = CalculRC.caracteristiquesArmee(rapportHistorique, defensesHistoriques, d.camp, d.unites, bouclierHistorique);
                d.observation = [ n.contradiction ? 'Contradiction chronologique' : '', n.rejets?.length ? `Incompatible : ${n.rejets.join(' ; ')}` : '', d.defenses[d.camp].observation ].filter(Boolean).join(' — ');
            }
            let armeeFDF = null;
            let armeeVie = null;
            for (const d of donnees) { if (Commun.somme(d.unites) <= 0) continue; d.attaqueBase = d.stats.attaqueBase; d.vieBase = d.stats.vieBase; if (!armeeFDF || d.attaqueBase > armeeFDF.attaqueBase) armeeFDF = d; if (!armeeVie || d.vieBase > armeeVie.vieBase) armeeVie = d; }
            return { donnees, rapports, origineB, sourcesNiveaux, armes, bouclier, dome, loge, armeeFDF, armeeVie, osd: armeeVie ? Commun.seuilOS(armeeVie.vieBase, Commun.appliquerProtection(armeeVie.vieBase, bouclier ?? bilanB.minimum, 1, dome ?? bilanD.minimum)) : null, osl: armeeVie ? Commun.seuilOS(armeeVie.vieBase, Commun.appliquerProtection(armeeVie.vieBase, bouclier ?? bilanB.minimum, 2, loge ?? bilanL.minimum)) : null, fdf: armeeFDF ? Commun.appliquerNiveau(armeeFDF.attaqueBase, armes ?? bilanA.minimum) : null, minimums: { A: bilanA.minimum, B: bilanB.minimum, D: bilanD.minimum, L: bilanL.minimum }, osdMinimum: bouclier === null || dome === null, oslMinimum: bouclier === null || loge === null, fdfMinimum: armes === null };
        }
        static detecterDoublons(rapports) {
            const groupes = new Map();
            for (const r of rapports) {
                r.doublons = [];
                if (!Number.isFinite(r.date?.ms) || r.dateEstimee) continue;
                const cle = JSON.stringify([ Commun.norm(r.attaquant), Commun.norm(r.cible), Commun.norm(r.lieu), r.date.ms, r.occupation, r.a, r.d, r.tours.map(t => [t.camp, t.base, t.bonus, t.pertes]) ]);
                if (!groupes.has(cle)) groupes.set(cle, []);
                groupes.get(cle).push(r);
            }
            for (const groupe of groupes.values()) { if (groupe.length < 2) continue; for (const r of groupe) r.doublons = groupe.filter(a => a !== r).map(a => a.numero); }
        }
        static analyserBlocs(blocs) {
            const rapports = [], erreurs = [];
            blocs.forEach((b, i) => {
                try {
                    const r = CalculRC.analyserBloc(b.texte, i + 1);
                    const auteur = b.auteur || 'Vous';
                    if (r.defense) r.cible = auteur; else r.attaquant = auteur;
                    rapports.push({...r, date: b.date, dateEstimee: !!b.dateEstimee, dateAuteur: b.dateAuteur, datePublicationPost: b.datePublicationPost, heureRC: b.heureRC, relatifRC: b.relatifRC, provenanceDateRC: b.provenanceDateRC, auteurPost: b.auteurPost || '', auteur});
                } catch (e) { erreurs.push({numero: i + 1, auteur: b.auteur || 'Auteur inconnu', dateRC: b.date?.texte ?? null, datePost: b.dateAuteur?.texte ?? null, motif: e.message, texte: b.texte}); }
            });
            return {rapports, erreurs};
        }
    }

    class AnalyseRC {
        static pseudoSynthese(cible, rapports) {
            const canonique = ReferentielJoueurs.parPseudo(cible)?.pseudo;
            if (canonique) return canonique;
            const cle = Commun.norm(cible);
            return rapports.flatMap(r => [r.attaquant, r.cible]).find(p => p && Commun.norm(p) === cle) || cible;
        }
        static preuvesDatees(preuves, maximum = 2) {
            if (!preuves.length) return '';
            const triees = [...preuves].sort((a, b) => b.ms - a.ms);
            const exemples = triees.length > maximum ? [triees[0], triees.at(-1)] : triees;
            return `<div class="rc-preuves-exemples">${exemples.map(p => `<div>${p.html}</div>`).join('')}</div>${triees.length > maximum ? `<details class="rc-preuves"><summary>Voir les ${triees.length} références datées</summary>${triees.map(p => `<div>${p.html}</div>`).join('')}</details>` : ''}`;
        }
        static init() {
            InterfaceGraphique.init(); const estMessagerie = SourceDonnees.estMessagerie; const NOMS = Commun.NOMS; const fmt = Commun.fmt; const somme = Commun.somme; const echapper = Commun.echapper;
            const secondes = s => Commun.duree(s);
            function afficherArmesRC(r, camp) { const n = r.niveauxHistoriques?.[camp]; return `<b${ConsolidationNiveaux.classeNiveau(n, 'A')}>${n ? ConsolidationNiveaux.afficher(n, 'A') : r.armes[camp] ?? 'Non déterminable'}</b>`; }
            function afficherDefense(d) { if (d.fragile) return `<span>${echapper(d.observation)}</span>`; if (d.bouclier !== null) return `Bouclier <b>${fmt(d.bouclier)}</b>`; if (d.lieu.length) return `Bouclier / niveau du lieu : <b>${d.lieu.map(c => c.join('/')).join(' · ')}</b>`; return `<span>Non déterminable — ${echapper(d.observation || 'Données insuffisantes')}</span>`; }
            function bilanUnites(r) { const lignes = []; for (let i = 0; i < NOMS.length; i++) { const avA = r.a[i], avD = r.d[i], apA = r.defense ? r.finAtt[i] : r.apresXP[i]; const apD = r.defense ? r.apresXP[i] : r.finDef[i]; if (!avA && !avD && !apA && !apD) continue; lignes.push(`<tr><td>${echapper(NOMS[i])}</td><td>${fmt(avA)}</td><td>${fmt(apA)}</td><td>${fmt(avD)}</td><td>${fmt(apD)}</td></tr>`); } return `<table><thead><tr><th>Unité</th><th>Att. avant</th><th>Att. après XP</th><th>Déf. avant</th><th>Déf. après XP</th></tr></thead><tbody>${lignes.join('')}</tbody></table>`; }
            function afficherArmeeRestante(r, defenses, camp = null) {
                if (camp === null) { if (r.issue === 'Issue indéterminée') return afficherArmeeRestante(r, defenses, 'att') + afficherArmeeRestante(r, defenses, 'def'); const victoireJoueur = /gagnée/i.test(r.issue); camp = (victoireJoueur ? !r.defense : r.defense) ? 'att' : 'def'; }
                const unites = CalculRC.armeeApresCombat(r, camp);
                const libelle = camp === 'att' ? 'Troupes en attaque' : 'Troupes en défense';
                const elements = unites.flatMap((quantite, i) => quantite > 0 ? [`${fmt(quantite)} ${echapper(quantite === 1 ? NOMS[i] : Commun.NOMS_PLURIELS[i])}`] : []);
                const {armes, bouclier, niveauLieu, nomLieu, attaque, vie, vieLieu, defense} = CalculRC.caracteristiquesArmee(r, defenses, camp, unites);
                const incertain = (valeur, niveau) => niveau === null ? `${fmt(valeur)} <small>(sans bonus non déterminé)</small>` : fmt(valeur);
                return `<div class="rc-armee-restante"> <div><b>${libelle} :</b> ${elements.length ? elements.join(', ') : 'Aucune troupe survivante'}.</div> <div><b>Armes :</b> ${Number.isFinite(armes) ? fmt(armes) : 'Non déterminable'}</div> ${Number.isFinite(bouclier) ? `<div><b>Bouclier :</b> ${fmt(bouclier)}</div>` : ''} ${nomLieu && niveauLieu !== null ? `<div><b>${nomLieu} :</b> ${fmt(niveauLieu)}</div>` : ''} <div><b>Attaque :</b> ${incertain(attaque, Number.isFinite(armes) ? armes : null)}</div> <div><b>Vie :</b> ${fmt(vie)}</div> ${nomLieu && niveauLieu !== null ? `<div><b>Vie en ${nomLieu} :</b> ${fmt(vieLieu)}</div>` : ''} <div><b>Défense :</b> ${incertain(defense, Number.isFinite(armes) ? armes : null)}</div> </div>`;
            }
            function afficherResultats(blocs, texteSource = '') {
                const {rapports, erreurs} = CalculRC.analyserBlocs(blocs);
                afficherRapports(rapports, erreurs, texteSource);
            }
            function texteErreur(e) { return `RC ${e.numero} — ${e.auteur} — Réception : ${e.dateRC ?? 'inconnue'}${e.datePost ? ` (post : ${e.datePost})` : ''} : ${e.motif}`; }
            function cibleForum() {
                const titre = document.querySelector('#forum > h2')?.textContent || '';
                return titre.replace(/^(?:\s|\[[^\]\r\n]*\]|[\p{Extended_Pictographic}\p{Emoji_Presentation}\u200D\uFE0E\uFE0F])+/u, '')
                    .match(/^[^\s\[\]()]+/u)?.[0] || '';
            }
            function syntheseLevels(b, details = false) {
                const synthese = details === 'synthese';
                const dates = b.donnees.filter(d => !d.r.dateEstimee && Number.isFinite(d.r.date?.ms) );
                if (!dates.length) return synthese ? '' : details === 'resume' ? {niveau: 'A? B? D? L?', motif: 'Aucun RC daté', dernier: null} : details ? '<p>Aucun RC daté.</p>' : 'A? B? D? L?';
                const ms = Math.max(...dates.map(d => d.r.date.ms));
                const derniers = dates.filter(d => d.r.date.ms === ms && !d.niveaux.contradiction );
                if (!derniers.length) return synthese ? '' : details === 'resume' ? {niveau: 'A? B? D? L? !', motif: 'Contradiction au dernier RC daté', dernier: null} : details ? '<p>Contradiction au dernier RC daté.</p>' : 'A? B? D? L? !';
                const score = d => Number(!!d.niveaux.BD?.length) + Number(!!d.niveaux.BL?.length);
                const dernier = [...derniers].sort((a, b) => score(b) - score(a) || b.r.numero - a.r.numero )[0];
                const n = dernier.niveaux;
                const trier = v => [...new Set(v || [])].sort((a, b) => a - b);
                const unique = type => ConsolidationNiveaux.niveauUnique(n, type);
                const couples = [n.BD, n.BL].filter(v => v?.length);
                const candidatsB = trier(n.B?.length ? n.B : couples[0]?.map(c => c[0]))
                    .filter(v => couples.every(c => c.some(p => p[0] === v)));
                const referenceA = unique('A') ?? b.armes;
                const choixB = candidatsB.length === 1 ? candidatsB[0] : Number.isFinite(referenceA) && candidatsB.length ? [...candidatsB].sort((a, b) => Math.abs(a - referenceA) - Math.abs(b - referenceA) || a - b )[0] : null;
                const conditionnel = choixB !== null && candidatsB.length > 1;
                const format = (type, valeurs = n[type], hypothese = false) => {
                    const v = trier(valeurs);
                    const certain = unique(type);
                    if (certain !== null && (!v.length || v.length === 1 && v[0] === certain)) { return `<span class="rc-niveau-compatible">${type}${certain}</span>`; }
                    if (v.length === 1) { return hypothese ? `${type}${v[0]}?` : `<span class="rc-niveau-compatible">${type}${v[0]}</span>`; }
                    if (v.length > 1) { const texte = v.every((x, i) => i === 0 || x === v[i - 1] + 1) ? `${v[0]}–${v.at(-1)}` : v.join('/'); return `${type}${texte}${hypothese ? '?' : ''}`; }
                    const {min, max} = n.bornes[type];
                    return Number.isFinite(max) ? min > 0 ? `${type}${min}–${max}` : `${type}≤${max}` : min > 0 ? `${type}≥${min}` : `${type}?`;
                };
                const lieu = (type, paires) => choixB !== null && paires?.length ? format(type, paires.filter(c => c[0] === choixB).map(c => c[1]), conditionnel) : format(type);
                if (details === true) {
                    const ref = d => AffichageRC.referenceCourteRC(d.r);
                    const tries = dates.filter(d => !d.niveaux.contradiction)
                        .sort((a, b) => b.r.date.ms - a.r.date.ms || b.r.numero - a.r.numero);
                    const couplesTexte = p => p?.length ? p.map(([x, y]) => `${x}/${y}`).join(' · ') : '—';
                    const mesure = (d, type) => {
                        const x = d.niveaux;
                        const brut = x.bruts?.[type];
                        const relations = type === 'B' ? ['BD', 'BL'] : type === 'D' ? ['BD'] : type === 'L' ? ['BL'] : [];
                        if (brut?.length && !x.rejets?.length) { return `${type} brut : ${trier(brut).join('/')}`; }
                        for (const rel of relations) { if (x[rel]?.length && x.bruts?.[rel]?.length) { return `couples ${rel[0]}/${rel[1]} après consolidation : ${couplesTexte(x[rel])}`; } }
                        return '';
                    };
                    const histoire = type => {
                        const groupes = new Map();
                        for (const d of tries) {
                            const v = ConsolidationNiveaux.niveauUnique(d.niveaux, type);
                            if (v === null) continue;
                            const preuve = mesure(d, type);
                            const precedent = groupes.get(v);
                            if (!precedent || (!precedent.preuve && preuve)) groupes.set(v, {d, preuve});
                        }
                        return [...groupes].map(([v, {d, preuve}]) => ({
                            ms: d.r.date.ms,
                            html: `${type}${v} — ${ref(d)} · ${echapper(preuve || 'niveau issu de la consolidation historique')}`
                        }));
                    };
                    const lignes = ['A', 'B', 'D', 'L'].map(type => {
                        const paires = type === 'D' ? n.BD : type === 'L' ? n.BL : null;
                        const texte = type === 'B' && choixB !== null ? format('B', [choixB], conditionnel) : lieu(type, paires);
                        let motif = `Compatibles : ${ConsolidationNiveaux.afficher(n, type)}`;
                        if (type === 'B' && conditionnel) { motif += ` ; B${choixB} choisi car le plus proche de A${referenceA} (affichage uniquement)`; }
                        if (paires?.length) { motif += ` ; couples B/${type} : ${couplesTexte(paires)}`; if (choixB !== null) motif += ` ; valeurs associées à B${choixB}`;
                        } else if (type === 'D' || type === 'L') { motif += ' ; aucun couple contemporain retenu pour ce lieu'; }
                        const brut = mesure(dernier, type);
                        const h = histoire(type);
                        const preuves = h.filter(p => p.ms !== dernier.r.date.ms);
                        return `<div><b>${texte}</b> — ${echapper(motif)} · ${ref(dernier)}${brut ? ' · ' + echapper(brut) : ''}${preuves.length ? AnalyseRC.preuvesDatees(preuves) : ''}</div>`;
                    });
                    return `<div class="rc-historique-niveau"><b>Origine des niveaux retenus</b>${lignes.join('')}</div>`;
                }
                const niveaux = [format('A'), choixB === null ? format('B') : format('B', [choixB], conditionnel), lieu('D', n.BD), lieu('L', n.BL)];
                const niveau = (synthese ? niveaux.filter(v => !/^[ABDL]\?$/.test(v)) : niveaux).join(' ');
                if (details === 'resume') return {niveau, dernier, motif: conditionnel ? `B${choixB}? retenu pour l’affichage car le plus proche de A${referenceA} ; D/L associés aux couples compatibles` : 'Consolidation chronologique des niveaux et des couples B/D et B/L'};
                return niveau;
            }
            function afficherRapports(rapports, erreurs = [], texteSource = '') {
                ConsolidationNiveaux.consolider(rapports);
                CalculXP.consoliderEC(rapports);
                const pseudo = Commun.norm(cibleForum());
                const destination = document.getElementById('rc-resultats');
                delete destination.dataset.attente;
                if (!rapports.length) { destination.innerHTML = `<p class="rc-alerte">Aucun combat exploitable. ${echapper(erreurs.map(texteErreur).join(' ; ') || 'Ouvrez un message contenant un rapport complet ou collez son texte.')}</p>`; afficherSaisie(true); return; }
                CalculRC.detecterDoublons(rapports);
                const cible = cibleForum();
                const pertes = cible ? rapports.map(r => CalculRC.attribuerPertes(r, cible)) : [];
                const retenus = cible ? rapports.filter((_, i) => pertes[i].retenu) : rapports;
                const total = champ => somme(rapports.map(r => r[champ]));
                const pertesAllies = somme(pertes.map(p => p.allies));
                const pertesCible = somme(pertes.map(p => p.cible));
                const html = [`<div class="fz-cartes rc-bilan">
                    <div class="fz-carte"><span>Combats</span><strong>${retenus.length} / ${rapports.length}</strong></div>
                    <div class="fz-carte"><span>${cible ? 'Pertes alliées' : 'Pertes attaquants'}</span><strong>${fmt(cible ? pertesAllies : total('pertesAtt'))}</strong></div>
                    <div class="fz-carte"><span>${cible ? 'Pertes cible' : 'Pertes défenseurs'}</span><strong>${fmt(cible ? pertesCible : total('pertesDef'))}</strong></div>
                </div>`];
                const nbDoublons = rapports.filter(r => r.doublons.length).length;
                html.push(`<div class="rc-actions-bilan">
                    <span id="rc-alerte-doublons" class="rc-alerte">${nbDoublons ? `${nbDoublons} RC identiques à examiner.` : ''}</span>
                    <div class="rc-actions-boutons"><button type="button" class="fz-bouton" id="rc-copier-bilan">Copier le bilan</button><button type="button" class="fz-bouton" id="rc-aide" aria-label="Aide sur les sigles et les niveaux">? Aide</button></div>
                </div>`);
                const b = cible ? CalculRC.bilanCible(retenus, cible) : null;
                if (b) {
                    html.push(`<div class="rc-synthese-cible">
                        <div><strong id="rc-synthese-pseudo">${echapper(AnalyseRC.pseudoSynthese(cible, rapports))}</strong> ${syntheseLevels(b, 'synthese')}</div>
                        <div id="rc-synthese-niveaux" hidden><span id="rc-synthese-tdp"></span> <span id="rc-synthese-va"></span> <span id="rc-synthese-ec"></span></div>
                        <div>
                            <div id="rc-synthese-armee"><strong>Dernière armée totale présumée</strong> : indéterminée.</div>
                            <div>Maxima historiques estimés : OSD ${Commun.fmtCourt(b.osd)} / OSL ${Commun.fmtCourt(b.osl)} / FDF ${Commun.fmtCourt(b.fdf)}</div>
                            <div id="rc-synthese-troupes"></div>
                        </div>
                    </div>`);
                    html.push(InterfaceGraphique.details('Bilan Levels', syntheseLevels(b), '', '', 'rc-bilan-cible'));
                }
                html.push('<div id="rc-resultats-va"></div>');
                html.push(InterfaceGraphique.details('Rapports de combat', `${rapports.length} RC`, '', 'rc-liste-combats'));
                if (erreurs.length) html.push(InterfaceGraphique.details('RC non exploités', `${erreurs.length} RC`, `<div class="fz-alerte">${erreurs.map(e => `<div>${echapper(texteErreur(e))}</div>`).join('')}</div>`, 'rc-erreurs-extraction'));
                destination.dataset.attente = '';
                destination.innerHTML = `<p class="rc-attente-bilan" role="status">Calcul de l’historique…</p>${html.join('')}`;
                destination.querySelector('.rc-actions-boutons').append(boutonParametres);
                document.getElementById('rc-corps').scrollTop = 0;
                const annotations = new Map(), fiches = new Map();
                const appliquerAnnotation = (corps, champ, valeur) => { const ligne = corps.querySelector(champ === 'doublon' ? '.rc-doublon' : `.rc-va-date[data-camp="${champ}"]`); if (!ligne) return; if (champ === 'doublon') ligne.firstChild.textContent = valeur; else { ligne.textContent = valeur; ligne.hidden = !valeur; } };
                const annoterRC = (numero, champ, valeur) => {
                    if (!annotations.has(numero)) annotations.set(numero, new Map());
                    annotations.get(numero).set(champ, valeur);
                    const corps = fiches.get(numero);
                    if (corps) { const etat = AffichageRC.contenus.get(corps); appliquerAnnotation(corps, champ, valeur); if (etat) appliquerAnnotation(etat.reserve, champ, valeur); }
                };
                const levels = destination.querySelector('.rc-bilan-cible');
                if (levels) AffichageRC.differer(levels, corps => {
                    IntegrationAdmin.interface?.detail(corps, b, fmt, somme, echapper, syntheseLevels);
                    const {niveau, dernier, motif} = syntheseLevels(b, 'resume');
                    const observations = b.donnees.filter(d => !d.r.dateEstimee && Number.isFinite(d.r.date?.ms) && !d.niveaux.contradiction);
                    const dernieres = [ ['A', ['A']], ['B', ['B', 'BD', 'BL']], ['D', ['BD']], ['L', ['BL']]
                    ].map(([type, contraintes]) => [type, observations.find(d => contraintes.some(cle => {
                        const n = d.niveaux;
                        const brut = n.bruts?.[cle];
                        const domaine = (Commun.NIVEAU_MAX + 1) ** cle.length;
                        return brut?.length > 0 && brut.length < domaine && n[cle]?.length > 0 &&
                            !n.rejets?.some(rejet => rejet.startsWith(`${cle} :`));
                    }))]);
                    const groupes = new Map();
                    for (const [type, d] of dernieres) { if (!groupes.has(d)) groupes.set(d, []); groupes.get(d).push(type); }
                    const lignes = [...groupes].map(([d, types]) => {
                        const couples = types.filter(type => type === 'D' || type === 'L');
                        const noms = types.filter(type => type !== 'B' || !couples.length)
                            .map(type => couples.includes(type) && types.includes('B') ? `B/${type}` : type);
                        return [`Dernière observation ${noms.join(', ')}`, 'Aucune observation exploitable'];
                    });
                    const resume = AffichageRC.resume(corps, '', [ ['Qualification', dernier ? 'Niveaux compatibles à la date du RC' : 'Indéterminé'], ['Principales justifications', `${b.rapports.length} RC retenus · ${motif}`], ...lignes]);
                    const valeurs = resume.querySelectorAll('dd');
                    valeurs[0].innerHTML = niveau;
                    for (const [i, [d, types]] of [...groupes].entries()) {
                        if (!d) continue;
                        const n = d.niveaux;
                        const couples = types.filter(type => type === 'D' || type === 'L');
                        const texte = types.filter(type => type !== 'B' || !couples.length).map(type => {
                            if (couples.includes(type)) { return `B/${type} : ${n[`B${type}`].map(p => p.join('/')).join(' ou ')}`; }
                            return `${type} ${ConsolidationNiveaux.afficher(n, type)}`;
                        }).join(' · ');
                        valeurs[i + 3].innerHTML = `${echapper(texte)} (compatibles à cette date) · ${AffichageRC.referenceCourteRC(d.r)}`;
                    }
                });
                const listeRC = destination.querySelector('#rc-liste-combats');
                AffichageRC.differer(listeRC, liste => {
                    liste.innerHTML = rapports.map(r => {
                        const couleur = /gagnée/i.test(r.issue) ? 'fz-succes' : /perdue/i.test(r.issue) ? 'fz-echec' : 'fz-neutre';
                        const lieuCourt = Commun.lieuCourt(r.lieu);
                        const issueCourte = {'Attaque perdue': 'Défaite', 'Défense perdue': 'Défaite', 'Attaque gagnée': 'Victoire', 'Défense gagnée': 'Victoire'}[r.issue] || r.issue;
                        return `<details id="rc-combat-${r.numero}" class="rc-combat fz-detail ${couleur}"> <summary> <strong>${echapper(issueCourte)}</strong> : ${echapper(r.attaquant)} → ${echapper(r.cible)} (${echapper(lieuCourt)}) ${r.dateAuteur?.texte ? `<span class="rc-date-auteur">[${echapper(r.dateAuteur.texte)}]</span>` : ''} </summary> <div class="rc-interieur"></div></details>`;
                    }).join('');
                    for (const [i, menu] of [...liste.children].entries()) {
                        const r = rapports[i];
                        fiches.set(r.numero, AffichageRC.corps(menu));
                        AffichageRC.differer(menu, corps => {
                            const nA = somme(r.a), nD = somme(r.d);
                            const defenses = r.defenses;
                            const hofA = Commun.tempsPonte(r.a) - Commun.tempsPonte(r.finAtt);
                            const hofD = Commun.tempsPonte(r.d) - Commun.tempsPonte(r.finDef);
                            corps.innerHTML = ` <p data-rc-mode="hors-diagnostic">Auteur : ${echapper(r.auteur)}</p>${IntegrationAdmin.interface?.auteur(r, echapper) ?? ''}
                        ${r.occupation ? `<p data-rc-mode="hors-diagnostic">Armée d’occupation : ${r.occupationCamp === 'allie' ? 'Allié' : 'Non allié'}</p>${IntegrationAdmin.interface?.occupation(r) ?? ''}` : ''}
                        ${cible && !CalculRC.attribuerPertes(r, cible).retenu ? '<p class="rc-alerte">RC hors sujet — exclu du bilan.</p>' : ''}
                        ${r.dateEstimee ? '<p class="rc-alerte">Date ou heure de réception du RC inconnue.</p>' : ''}
                        ${r.doublons.length ? `<p class="rc-alerte rc-doublon">RC identiques à examiner : ${r.doublons.map(numero => AffichageRC.lienRC({numero})).join(' · ')}</p>` : ''}
                        <div class="rc-chiffres"><div><small>Attaquants initiaux</small><b>${fmt(nA)}</b><small>Pertes : ${fmt(r.pertesAtt)} (${nA ? (r.pertesAtt * 100 / nA).toFixed(2) : 0} %)</small></div> <div><small>Défenseurs initiaux</small><b>${fmt(nD)}</b><small>Pertes : ${fmt(r.pertesDef)} (${nD ? (r.pertesDef * 100 / nD).toFixed(2) : 0} %)</small></div></div> <p>Survivants : attaquant <b>${fmt(somme(r.finAtt))}</b> · défenseur <b>${fmt(somme(r.finDef))}</b></p> <div class="rc-niveaux"> <section class="rc-niveau-camp rc-camp-att"> <h4>Niveaux de l’attaquant — ${echapper(r.attaquant)}</h4> <p>Armes : ${afficherArmesRC(r, 'att')}</p> <p>${afficherDefense(defenses.att)}</p> <p class="rc-va-date" data-camp="att" hidden></p> <p class="rc-va-date" data-camp="base-att" hidden></p> </section> <section class="rc-niveau-camp rc-camp-def"> <h4>Niveaux du défenseur — ${echapper(r.cible)}</h4> <p>Armes : ${afficherArmesRC(r, 'def')}</p> <p>${afficherDefense(defenses.def)}</p> <p>Lieu : <b>${echapper(r.lieu)}</b></p> <p class="rc-va-date" data-camp="def" hidden></p> <p class="rc-va-date" data-camp="base-def" hidden></p> </section> </div> <p>HoF (TDP 0) : attaquant <b>${secondes(hofA)}</b> · défenseur <b>${secondes(hofD)}</b></p> ${r.exces ? `<p class="rc-alerte">Attention : ${fmt(r.exces)} pertes dépassent les effectifs initiaux.</p>` : ''} ${bilanUnites(r)} ${r.xp.length ? `<p><b>XP (${CalculXP.afficherTaux(r.tauxXP)}) :</b> ${r.xp.map((x) => `${fmt(x.quantite)} ${echapper(NOMS[x.source])} → ${echapper(NOMS[x.dest])}${x.applique !== x.quantite ? ' (quantité à vérifier)' : ''}`).join(' ; ')}</p>` : ''} ${afficherArmeeRestante(r, defenses)} <details><summary>Détail des tours (${Math.ceil(r.tours.length / 2)})</summary><table><thead><tr><th>Camp infligeant</th><th>Dégâts</th><th>Bonus</th><th>Unités tuées</th></tr></thead><tbody>${r.tours.map((t) => `<tr><td>${t.camp === 'att' ? 'Attaquant' : 'Défenseur'}</td><td>${fmt(t.base)}</td><td>${fmt(t.bonus)}</td><td>${fmt(t.pertes)}</td></tr>`).join('')}</tbody></table></details>`;
                            for (const [champ, valeur] of annotations.get(r.numero) || []) appliquerAnnotation(corps, champ, valeur);
                            IntegrationAdmin.interface?.corrections(corps, r, afficherRapports, rapports, erreurs);
                        });
                    }
                });
                destination.querySelector('#rc-aide')?.addEventListener('click', () => document.getElementById('rc-aide-dialog').showModal());
                const copierBilan = destination.querySelector('#rc-copier-bilan');
                if (copierBilan) copierBilan.onclick = async () => {
                    const blocs = destination.querySelectorAll('.rc-bilan, .rc-synthese-cible, .rc-bilan-cible');
                    const texte = [...blocs].map(bloc => {
                        const copie = AffichageRC.copierComplet(bloc);
                        copie.querySelectorAll('details').forEach(d => d.open = true);
                        if (copie.tagName === 'DETAILS') copie.open = true;
                        copie.querySelectorAll('table').forEach(tableau => {
                            const lignes = [...tableau.rows].map(ligne => [...ligne.cells].map(cellule => cellule.textContent.trim()).join('\t'));
                            const contenu = document.createElement('pre');
                            contenu.textContent = lignes.join('\n');
                            tableau.replaceWith(contenu);
                        });
                        copie.querySelectorAll('button, .rc-statut-calcul, .rc-hors-copie, #rc-synthese-niveaux[hidden]').forEach(b => b.remove());
                        return copie.textContent.trim().replace(/\n[ \t]+/g, '\n');
                    }).join('\n\n');
                    try {
                        await navigator.clipboard.writeText(texte);
                        copierBilan.textContent = 'Bilan copié';
                    } catch (e) {
                        console.error('Copie du bilan :', e);
                        copierBilan.textContent = 'Échec de la copie';
                    }
                };
                destination.onclick = e => {
                    const lien = e.target.closest('.rc-lien-combat');
                    if (!lien) return;
                    e.preventDefault();
                    AffichageRC.ouvrir(listeRC, destination);
                    const combat = destination.querySelector(`#rc-combat-${lien.dataset.numero}`);
                    if (!combat) return;
                    AffichageRC.ouvrir(combat, destination);
                    AffichageRC.positionner(combat, 8, true);
                };
                const texteForum = texteSource;
                const contenus = SourceDonnees.preparerHistorique(SourceDonnees.preparerForum(texteForum));
                const vols = SourceDonnees.volsHistoriqueForum(texteForum, contenus);
                const chronologieSource = contenus.map(p => p.chronologieSource);
                const joueurs = pseudo ? [pseudo] : [...new Set(rapports.filter(r => !r.occupation && !r.dateEstimee && Number.isFinite(r.date?.ms))
                    .map(r => Commun.norm(r.attaquant)).filter(p => p && !['vous', 'adversaire'].includes(p)))];
                const analyses = [];
                const pseudoSynthese = destination.querySelector('#rc-synthese-pseudo');
                for (const joueur of joueurs) {
                    const concerne = r => Commun.norm(r.attaquant) === joueur || Commun.norm(r.cible) === joueur;
                    const lot = [...SourceDonnees.reconstruireDatesRC(pseudo ? rapports : rapports.filter(concerne)), ...vols.filter(concerne)];
                    analyses.push(SyntheseHistorique.installer(destination, joueur, lot, chronologieSource, erreurs, annoterRC));
                }
                if (analyses.length) {
                    analysesVAEnCours++;
                    document.getElementById('rc-parametres').disabled = true;
                    if (copierBilan) copierBilan.disabled = true;
                    Promise.allSettled(analyses).finally(() => {
                        if (pseudoSynthese?.isConnected) pseudoSynthese.textContent = AnalyseRC.pseudoSynthese(cible, rapports);
                        analysesVAEnCours--;
                        document.getElementById('rc-parametres').disabled = analysesVAEnCours > 0;
                        if (copierBilan?.isConnected) { copierBilan.disabled = false; delete destination.dataset.attente; }
                    });
                } else delete destination.dataset.attente;
                afficherSaisie(false);
            }
            let analysesVAEnCours = 0;
            function afficherSaisie(visible, vider = false) { if (visible) { actualiserBoutonPage(); document.getElementById('rc-actions').append(boutonParametres); } const saisie = document.getElementById('rc-saisie'); const texte = document.getElementById('rc-texte'); const actions = document.getElementById('rc-actions-resultats'); const resultats = document.getElementById('rc-resultats'); saisie.hidden = !visible; actions.hidden = visible; if (vider) { texte.value = ''; resultats.innerHTML = ''; delete resultats.dataset.attente; } if (visible) document.getElementById('rc-corps').scrollTop = 0; }
            function actualiserBoutonPage() { const bouton = document.getElementById('rc-page'); if (bouton) bouton.hidden = !SourceDonnees.pageDisponible; }
            function ouvrir() { actualiserBoutonPage(); document.getElementById('rc-panneau').hidden = false; document.getElementById('rc-corps').focus({preventScroll: true}); }
            const style = document.createElement('style');
            style.textContent = `
                #rc-resultats[data-attente] > :not(.rc-attente-bilan),
                #rc-resultats:not([data-attente]) > .rc-attente-bilan { display: none !important; }
                #rc-resultats[data-mode="standard"] [data-rc-mode="detail"],
                #rc-resultats:not([data-mode="diagnostic"]) [data-rc-mode="diagnostic"],
                #rc-resultats[data-mode="diagnostic"] [data-rc-mode="hors-diagnostic"] { display: none !important; }
                #rc-panneau .rc-resume-bilan { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 2fr); gap: 5px 10px; margin: 6px 0; }
                #rc-panneau .rc-resume-bilan dt { color: var(--fz-texte-secondaire); font-weight: bold; }
                #rc-panneau .rc-resume-bilan dd { margin: 0; overflow-wrap: anywhere; min-width: 0; }
                #rc-panneau #rc-parametres-dialog input[type="radio"] { width: auto; }
                #rc-panneau #rc-parametres-dialog fieldset { margin: 8px 0; }
                #rc-panneau #rc-parametres-dialog fieldset label { display: block; margin: 5px 0; }
                #rc-panneau .rc-actions-bilan { display: flex; align-items: center; justify-content: space-between; gap: 8px; margin: 6px 0; }
                #rc-panneau .rc-actions-boutons { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
                #rc-panneau .rc-alerte { color: var(--fz-alerte); }
                #rc-panneau .rc-armee-restante { padding: var(--fz-padding); background: var(--fz-carte); border-radius: var(--fz-rayon-carte); line-height: 1.6; overflow-wrap: anywhere; }
                #rc-panneau .rc-bilan { grid-template-columns: repeat(3, minmax(0, 1fr)); }
                #rc-panneau { min-width: 0; }
                #rc-corps { flex: 1 1 0; min-width: 0; min-height: 0; overflow: auto; overscroll-behavior: contain; overflow-anchor: none; scroll-behavior: auto !important; touch-action: pan-x pan-y pinch-zoom; }
                #rc-panneau details, #rc-panneau summary { position: static; float: none; clear: both; min-width: 0; }
                #rc-panneau details { display: block; }
                #rc-panneau details > summary { display: list-item; }
                #rc-panneau details:not([open]) > :not(summary) { display: none !important; }
                #rc-panneau #rc-resultats { min-width: 0; overflow-wrap: anywhere; }
                #rc-panneau .fz-detail { overflow: visible; }
                #rc-panneau .fz-interieur, #rc-panneau .fz-table-scroll { overflow: visible; min-width: 0; }
                #rc-panneau th, #rc-panneau td { white-space: normal; overflow-wrap: anywhere; }
                #rc-panneau select { max-width: 100%; }
                #rc-panneau .rc-actions-bilan { flex-wrap: wrap; }
                #rc-panneau .rc-camp-att { border-left: 4px solid var(--fz-echec); }
                #rc-panneau .rc-camp-def { border-left: 4px solid var(--fz-succes); }
                #rc-panneau .rc-chiffres { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: var(--fz-espacement); }
                #rc-panneau .rc-chiffres > div { display: flex; flex-direction: column; gap: 4px; padding: var(--fz-padding); background: var(--fz-carte); border-radius: var(--fz-rayon-carte); }
                #rc-panneau .rc-chiffres b { font-size: var(--fz-taille-16); }
                #rc-panneau .rc-date-auteur { margin-left: 8px; font-size: 0.85em; opacity: 0.85; }
                #rc-panneau .rc-lien-combat { color: inherit; font-weight: 700; text-decoration: underline; cursor: pointer; }
                #rc-panneau .rc-interieur { padding: 10px; background: var(--fz-fond); min-width: 0; }
                #rc-panneau .rc-interieur > details { margin-top: 10px; }
                #rc-panneau .rc-niveau-camp { padding: var(--fz-padding); border-radius: var(--fz-rayon-carte); background: var(--fz-carte); }
                #rc-panneau .rc-niveau-camp h4 { margin: 0 0 6px; color: var(--fz-texte); font-size: var(--fz-taille-14); }
                #rc-panneau .rc-niveau-camp p { margin: 4px 0; }
                #rc-panneau .rc-niveau-compatible { color: #176b32; font-weight: 700; }
                #rc-panneau .rc-stat-max { font-weight: 700; }
                #rc-panneau .rc-historique-niveau { margin: 6px 0; padding: 6px 8px; border-left: 2px solid var(--fz-succes); background: var(--fz-carte); white-space: normal; }
                #rc-panneau .rc-preuves-exemples, #rc-panneau .rc-preuves { margin-top: 4px; white-space: normal; }
                #rc-panneau #rc-parametres { min-width: 36px; font-size: 18px; }
                #rc-panneau dialog { color: var(--fz-texte); background: var(--fz-fond); border: 1px solid var(--fz-texte-secondaire); border-radius: 8px; padding: 16px; max-width: min(520px, 85vw); max-height: 85vh; overflow: auto; }
                #rc-panneau dialog::backdrop { background: rgba(0,0,0,.55); }
                #rc-panneau dialog p { white-space: normal; margin: 6px 0; }
                #rc-panneau dialog input { width: 90px; padding: 5px; }
                #rc-panneau dialog .fz-actions { margin-top: 10px; }
                #rc-panneau .rc-niveaux { display: flex; flex-direction: column; gap: var(--fz-espacement); margin: 10px 0; }
                #rc-synthese-troupes { overflow-wrap: anywhere; }
                #rc-panneau .rc-synthese-cible { display: flex; flex-direction: column; gap: 8px; margin: 8px 0; padding: var(--fz-padding); background: var(--fz-carte); border-radius: var(--fz-rayon-carte); font-size: var(--fz-taille-14); }
                #rc-panneau #rc-actions-resultats { margin-top: 12px; margin-bottom: 0; }
                #rc-panneau #rc-copier-bilan { flex-shrink: 0; }
                @media (max-width: 800px) {
                    #rc-panneau .rc-table-adaptative,
                    #rc-panneau .rc-table-adaptative tbody { display: block; }
                    #rc-panneau .rc-table-adaptative { position: relative; }
                    #rc-panneau .rc-table-adaptative .rc-table-entete { position: absolute; width: 1px; height: 1px; padding: 0; margin: -1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }
                    #rc-panneau .rc-table-adaptative tr:not(.rc-table-entete) { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 2px 6px; margin: 6px 0; padding: 6px; background: var(--fz-gradient-carte); border: 1px solid var(--fz-bordure); border-radius: var(--fz-rayon-carte); }
                    #rc-panneau .rc-table-adaptative td { display: block; min-width: 0; text-align: left; border: 0; padding: 3px; }
                    #rc-panneau .rc-table-adaptative td::before { content: attr(data-colonne); display: block; color: var(--fz-texte-secondaire); font-size: .85em; }
                    #rc-panneau .rc-table-adaptative td:first-child,
                    #rc-panneau .rc-table-adaptative td[data-colonne="Observation"],
                    #rc-panneau .rc-table-adaptative td[data-colonne="RC décisifs"],
                    #rc-panneau .rc-table-adaptative td[data-colonne="RC en accord"] { grid-column: 1 / -1; }
                }
                @media (max-width: 650px) { #rc-panneau .rc-chiffres { grid-template-columns: 1fr; } #rc-panneau .rc-bilan { grid-template-columns: repeat(auto-fit, minmax(min(100%, 130px), 1fr)); } #rc-panneau .fz-interieur, #rc-panneau .rc-interieur { padding: 6px; } }
            `;
            document.head.append(style);
            MenuAnalyses.enregistrer('rc', 'Analyse RC', ouvrir, () => afficherSaisie(true, true));
            ProfilerRC.installerOnglet();
            const panneau = document.createElement('section');
            panneau.id = 'rc-panneau';
            panneau.hidden = true;
            panneau.innerHTML = ` <div id="rc-corps" class="fz-corps" tabindex="0" role="region" aria-label="Analyse RC"> <div id="rc-saisie"> <div id="rc-actions" class="fz-actions"> <button class="fz-bouton" id="rc-page">Analyser la page</button> <button type="button" class="fz-bouton" id="rc-parametres" title="Paramètres de calcul et d’affichage" aria-label="Paramètres de calcul et d’affichage">⚙</button> <button class="fz-bouton" id="rc-coller">Analyser le texte collé</button> </div> <textarea id="rc-texte" class="fz-saisie" placeholder="Collez ici un ou plusieurs rapports de combat complets…"> </textarea> ${estMessagerie ? ` <p class="fz-note"> Messagerie : ouvrez les conversations à analyser. Tous les rapports de combat visibles dans ces conversations seront récupérés, même si une conversation contient plusieurs combats. </p> ` : ''} </div> <div id="rc-resultats"></div> <div id="rc-actions-resultats" class="fz-actions" hidden> <button class="fz-bouton" id="rc-modifier"> Modifier la saisie </button> <button class="fz-bouton" id="rc-nouveau"> Nouvelle analyse </button> </div> </div> `;
            panneau.insertAdjacentHTML('beforeend', `
                <dialog id="rc-aide-dialog" aria-labelledby="rc-aide-titre">
                    <button type="button" class="fz-croix-fermeture" aria-label="Fermer" title="Fermer">×</button>
                    <h3 id="rc-aide-titre">Aide — Analyse RC</h3>
                    <p><b>RC</b> : rapport de combat · <b>TdC</b> : terrain de chasse.</p>
                    <p><b>A</b> : armes · <b>B</b> : bouclier · <b>D</b> : Dôme · <b>L</b> : Loge.</p>
                    <p><b>TDP</b> : temps de ponte (niveau total) · <b>VA</b> : vitesse d’attaque · <b>EC</b> : étable à cochenilles (bonus XP) · <b>XP</b> : expérience.</p>
                    <p><b>OSD / OSL</b> : seuil de one-shot dans le Dôme / la Loge · <b>FDF</b> : force de frappe · <b>HoF</b> : temps de ponte à TDP0.</p>
                    <p><b class="rc-niveau-compatible">25 en vert</b> : niveau unique compatible à la date du RC, selon les données et le modèle ; pas nécessairement le niveau actuel.</p>
                    <p><b>≥25</b> : au moins 25 · <b>≤25</b> : au plus 25 · <b>25–28</b> : intervalle · <b>25/28</b> : candidats distincts · <b>?</b> : inconnu ou estimation conditionnelle (ex. VA31?, TDP≥110?) · <b>!</b> : contradiction · <b>—</b> : non déterminable ou non applicable.</p>
                    <p><b>B/D, B/L</b> : couples compatibles, à lire ensemble. À bonus défensif égal, si B augmente, D ou L diminue dans les couples possibles ; cela ne signifie pas que les niveaux réels régressent.</p>
                    <p><b>*</b> : date ou heure de réception du RC inconnue. Les dates TDP/VA identifient les observations, pas la date d’un changement de niveau. Une estimation probable n’est pas une preuve certaine.</p>
                </dialog>
                <dialog id="rc-parametres-dialog" aria-labelledby="rc-parametres-titre">
                    <button type="button" class="fz-croix-fermeture" aria-label="Fermer" title="Fermer">×</button>
                    <h3 id="rc-parametres-titre">Paramètres de calcul et d’affichage</h3>
                    <form id="rc-parametres-form">
                        ${IntegrationAdmin.interface?.parametres() ?? ''}
                        <p><label for="rc-niveau-max">NIVEAU_MAX</label> <input type="number" id="rc-niveau-max" min="10" max="100" step="1" required></p>
                        <p>Valeur par défaut : ${Commun.NIVEAU_MAX_DEFAUT}. Ce paramètre détermine les domaines de recherche (notamment VA, TDP et EC), pas un niveau établi. Une valeur élevée peut ralentir fortement l’analyse.</p>
                        <p>La modification s’applique à la prochaine analyse ; les résultats précédents seront effacés.</p>
                        <p id="rc-parametres-apercu"></p>
                        <div class="fz-actions"><button type="submit" class="fz-bouton">Enregistrer</button><button type="button" class="fz-bouton" id="rc-parametres-reset">Valeur par défaut</button><button type="button" class="fz-bouton" id="rc-parametres-annuler">Annuler</button></div>
                    </form>
                </dialog>`);
            MenuAnalyses.contenu.append(panneau);
            const destination = panneau.querySelector('#rc-resultats');
            destination.dataset.mode = AffichageRC.lireMode();
            AffichageRC.installer(destination);
            const boutonParametres = panneau.querySelector('#rc-parametres');
            const dialogueParametres = panneau.querySelector('#rc-parametres-dialog');
            for (const dialogue of panneau.querySelectorAll('dialog')) InterfaceGraphique.fermetureDialogue(dialogue);
            const champNiveau = panneau.querySelector('#rc-niveau-max');
            const actualiserApercu = () => {
                const n = champNiveau.valueAsNumber;
                panneau.querySelector('#rc-parametres-apercu').textContent = Commun.niveauMaxValide(n) ? `VA max. ${n - 3} · TDP max. ${3 * n} · EC max. ${Math.max(0, n - 10)}` : 'Saisissez un entier de 10 à 100 (limites de sécurité du calcul).';
            };
            boutonParametres.onclick = () => { champNiveau.value = Commun.NIVEAU_MAX; IntegrationAdmin.interface?.ouvrir(panneau, destination); actualiserApercu(); dialogueParametres.showModal(); };
            champNiveau.addEventListener('input', actualiserApercu);
            panneau.querySelector('#rc-parametres-reset').onclick = () => { champNiveau.value = Commun.NIVEAU_MAX_DEFAUT; IntegrationAdmin.interface?.reset(panneau); actualiserApercu(); };
            panneau.querySelector('#rc-parametres-annuler').onclick = () => dialogueParametres.close();
            panneau.querySelector('#rc-parametres-form').onsubmit = e => {
                e.preventDefault();
                const n = champNiveau.valueAsNumber;
                if (!Commun.niveauMaxValide(n) || analysesVAEnCours > 0 || destination.querySelector('[data-calcul-en-cours]')) return;
                IntegrationAdmin.interface?.enregistrer(destination, panneau);
                if (n !== Commun.NIVEAU_MAX) {
                    Commun.NIVEAU_MAX = n;
                    try { localStorage.setItem(Commun.NIVEAU_MAX_CLE, String(n)); } catch (e) { console.warn('Paramètre non persisté', e); }
                    panneau.querySelector('#rc-resultats').replaceChildren();
                    afficherSaisie(true);
                }
                dialogueParametres.close();
            };
            document.getElementById('rc-modifier').onclick = () => { afficherSaisie(true); };
            document.getElementById('rc-nouveau').onclick = () => { afficherSaisie(true, true); };
            document.getElementById('rc-texte').value = '';
            actualiserBoutonPage();
            document.getElementById('rc-coller').onclick = () => { const texte = document.getElementById('rc-texte').value; const blocs = CalculRC.decouperForum(texte); afficherResultats(blocs.length ? blocs : CalculRC.decouper(texte), texte); };
            document.getElementById('rc-page').onclick = () => { actualiserBoutonPage(); if (!SourceDonnees.pageDisponible) return; const texte = SourceDonnees.page(); document.getElementById('rc-texte').value = texte; afficherResultats(SourceDonnees.estForum ? CalculRC.decouperForum(texte) : CalculRC.decouper(texte), texte); };
        }
    }

    class BilanTdC {
        static init() {
            if (!SourceDonnees.estForum) return;
            if (!Commun.pseudo) return;
            InterfaceGraphique.init();
            const parseNum = Commun.nombre;
            function parsePosts(text, now) {
                const posts = SourceDonnees.contenusForum(text, now).map(p => ({...p, entries: [], notes: []}));
                posts.forEach(function (p) {
                    var sumB = [], sumV = [], rawB = [], rawV = [];
                    p.lines.forEach(function (l) {
                        var m;
                        if ((m = l.match(/Butin chez\s+([^\s:]+)\s*:\s*([\d ]+)\s*cm/i))) sumB.push({ type: 'butin', target: m[1], amount: parseNum(m[2]) });
                        else if ((m = l.match(/Vol par\s+([^\s:]+)\s*:\s*([\d ]+)\s*cm/i))) sumV.push({ type: 'vol', target: m[1], amount: parseNum(m[2]) });
                        else if ((m = l.match(/fourmis\s+ont\s+conquis\s+([\d\s\u00a0\u202f]+)\s*cm(?:²|2)?(?:.*?Ces terres appartenaient à\s+([^\s.]+))?/i))) { rawB.push({ type: 'butin', target: m[2] || '', amount: parseNum(m[1]) }); }
                        else if ((m = l.match(/(\S+)\s+vous a pris\s+([\d ]+)\s*cm/i))) rawV.push({ type: 'vol', target: m[1], amount: parseNum(m[2]) });
                    });
                    function pick(sum, raw, label) {
                        if (!sum.length) return raw;
                        if (!raw.length) return sum;
                        const parJoueur = entries => {
                            const resultats = new Map();
                            for (const e of entries) {
                                const cle = Commun.norm(e.target);
                                if (!cle) return null;
                                resultats.set( cle, (resultats.get(cle) || 0) + e.amount );
                            }
                            return resultats;
                        };
                        const a = parJoueur(sum);
                        const b = parJoueur(raw);
                        if ( a && b && a.size === b.size && [...a].every(([pseudo, total]) => b.get(pseudo) === total)
                        ) {
                            p.notes.push({ warn: false, text: 'Détail retenu : ' + raw.length + ' flood(s), mêmes montants par joueur.' });
                            return raw;
                        }
                        p.notes.push({ warn: true, text: 'Le détail ne correspond pas au récapitulatif pour le ' + label + '. Le récapitulatif est retenu.' });
                        return sum;
                    }
                    p.entries = pick(sumB, rawB, 'butin').concat(pick(sumV, rawV, 'vol'));
                    if (p.entries.length && p.lines.some(function (l) { return /^Moi(\s|,|$)/.test(l) || /Participants \(messages/i.test(l); })) {
                        p.entries = [];
                        p.notes.push({ warn: false, text: 'Message privé collé dans le post : ignoré (les floods sont déjà dans leurs posts d\u2019origine).' });
                    }
                });
                return posts.filter(function (p) { return p.entries.length || p.lines.length; });
            }
            function construireAuteurs(posts) { const membres = new Map(); const partage = posts.some((p) => p.tagPost); for (const p of posts) { const cle = Commun.norm(p.authorPost || p.author); if (!cle) continue; const tag = partage ? p.tagPost : Commun.alliance; if (!tag) continue; const precedent = membres.get(cle); if (precedent && precedent !== tag) membres.set(cle, null); else if (!membres.has(cle)) membres.set(cle, tag); } if (Commun.pseudo && Commun.alliance) { membres.set(Commun.norm(Commun.pseudo), Commun.alliance); } return membres; }
            function compute(posts, excluded, nous) {
                const players = {}, targets = {}, allis = {};
                const t = {butin: 0, vol: 0, net: 0, floods: 0, nButin: 0, nVol: 0, ignored: 0, used: 0, internes: 0, nInternes: 0, horsAlliance: 0};
                const allianceDe = (pseudo) => { const cle = Commun.norm(pseudo); return corrections.has(cle) ? corrections.get(cle) : auteurs.get(cle); };
                posts.forEach((p, i) => {
                    if (!p.entries.length) { t.ignored++; return; }
                    if (excluded.has(i)) return;
                    t.used++;
                    const allianceAuteur = allianceDe(p.author) || p.tag || (forumPartage ? null : nous);
                    for (const e of p.entries) {
                        const allianceCible = allianceDe(e.target);
                        const gagnant = e.type === 'butin' ? allianceAuteur : allianceCible;
                        const perdant = e.type === 'butin' ? allianceCible : allianceAuteur;
                        if (gagnant === nous && perdant === nous) { t.internes += e.amount; t.nInternes++; continue; }
                        if (gagnant && perdant && gagnant !== nous && perdant !== nous) { t.horsAlliance++; continue; }
                        let eff;
                        if (gagnant === nous) eff = 'butin';
                        else if (perdant === nous) eff = 'vol';
                        else if (gagnant && gagnant !== nous) eff = 'vol';
                        else if (perdant && perdant !== nous) eff = 'butin';
                        else continue;
                        const pk = Commun.norm(p.author), tk = Commun.norm(e.target);
                        const P = players[pk] || (players[pk] = {name: p.author, tag: allianceAuteur || '', butin: 0, vol: 0, n: 0});
                        const T = targets[tk] || (targets[tk] = {name: e.target, butin: 0, vol: 0, n: 0});
                        const ak = allianceAuteur || '';
                        const A = allis[ak] || (allis[ak] = {tag: ak, butin: 0, vol: 0, n: 0});
                        [P, T, A].forEach((o) => { o[eff] += e.amount; o.n++; });
                        t[eff] += e.amount;
                        t.floods++;
                        if (eff === 'butin') t.nButin++; else t.nVol++;
                    }
                });
                const list = (o) => Object.values(o).map((v) => { v.net = v.butin - v.vol; return v; }).sort((a, b) => b.net - a.net);
                t.net = t.butin - t.vol;
                return {players: list(players), targets: list(targets), alliances: list(allis), totals: t, nous};
            }
            var excluded = new Set(), posts = [], last = null;
            let auteurs = new Map(), corrections = new Map(), forumPartage = false;
            var fmt = function (n) { return n.toLocaleString('fr-FR'); };
            function signed(n) { return n === 0 ? '0' : (n > 0 ? '+' : '−') + fmt(Math.abs(n)); }
            const esc = Commun.echapper;
            var css = `
                #tdc-panel .tdc-body { display: flex; flex-direction: column; gap: 8px; }
                #tdc-panel h3 { margin: 0 0 6px; font-size: var(--fz-taille-14); color: var(--fz-texte); }
                #tdc-panel .tdc-topic { text-align: center; font-weight: 700; font-size: var(--fz-taille-14); overflow-wrap: anywhere; margin-bottom: 4px; }
                #tdc-panel .tdc-tiles { grid-template-columns: repeat(3, minmax(0, 1fr)); margin-bottom: 0; }
                #tdc-panel .tdc-tile { min-width: 0; gap: 5px; }
                #tdc-panel .tdc-k { font-size: var(--fz-taille-13); font-weight: 600; }
                #tdc-panel .tdc-n { font-size: var(--fz-taille-18); font-weight: 700; font-variant-numeric: tabular-nums; overflow-wrap: anywhere; max-width: 100%; }
                #tdc-panel .tdc-u { font-size: var(--fz-taille-12); }
                #tdc-panel .tdc-internes { text-align: center; font-size: var(--fz-taille-12); color: var(--fz-texte-secondaire); }
                #tdc-panel .tdc-scroll { overflow-x: auto; }
                #tdc-panel .tdc-exclusion { text-align: center; font-style: italic; }
                #tdc-panel .tdc-summary-copy { min-height: 28px; }
                #tdc-panel .tdc-copy-detail { float: right; padding: 3px 8px; margin-left: 10px; font-size: var(--fz-taille-12); }
                #tdc-panel table { font-variant-numeric: tabular-nums; }
                #tdc-panel th,
                #tdc-panel td { background: none; color: inherit; }
                #tdc-panel th { color: var(--fz-texte-secondaire); }
                #tdc-panel .b { color: #305e20; }
                #tdc-panel .v { color: var(--fz-alerte); }
                #tdc-panel tfoot td { font-weight: 700; border-top: 2px solid var(--fz-bordure); }
                #tdc-panel .tdc-post { display: flex; gap: var(--fz-espacement); align-items: flex-start; padding: 8px; border-bottom: 1px solid var(--fz-bordure); }
                #tdc-panel .tdc-post.off { opacity: .5; }
                #tdc-panel .tdc-note,
                #tdc-panel .tdc-muted { font-size: var(--fz-taille-12); color: var(--fz-texte-secondaire); }
                #tdc-panel .tdc-note.warn { color: var(--fz-alerte); }
                #tdc-panel .tdc-phrase { font-weight: 700; font-size: var(--fz-taille-14); text-align: center; padding: var(--fz-padding); background: var(--fz-gradient-carte); border-radius: var(--fz-rayon-carte); box-shadow: var(--fz-ombre-relief); }
                #tdc-panel .tdc-sub { font-size: var(--fz-taille-11); color: var(--fz-texte-secondaire); font-weight: 400; }
                #tdc-panel .tdc-interieur { padding: var(--fz-padding); background: var(--fz-fond); overflow-x: auto; }
                #tdc-panel .fz-detail { margin: 0; flex-shrink: 0; }
                #tdc-panel select { font: inherit; font-size: var(--fz-taille-13); margin-left: 5px; padding: 5px 8px; background: var(--fz-saisie); color: var(--fz-texte); border: 1px solid var(--fz-bordure); border-radius: var(--fz-rayon-bouton); box-shadow: var(--fz-ombre-creuse); }
                #tdc-panel input[type="checkbox"] { accent-color: var(--fz-succes); }
                #tdc-panel .tdc-actions { padding: 10px; margin: 0; flex-shrink: 0; }
                @media (max-width: 650px) { #tdc-panel .tdc-n { font-size: var(--fz-taille-13); } #tdc-panel .tdc-k, #tdc-panel .tdc-u { font-size: var(--fz-taille-11); } }
            `;
            var st = document.createElement('style');
            st.textContent = css;
            document.head.appendChild(st);
            var nous = '', groups = [], openState = {};
            var CLE_NOUS = 'fz_bilantdc_nous';
            function lireNous() { try { return localStorage.getItem(CLE_NOUS); } catch (e) { return null; } }
            function ecrireNous(v) { try { localStorage.setItem(CLE_NOUS, v); } catch (e) {} }
            function etiquette(tag) { return tag || 'Sans tag'; }
            function draw() {
                var body = document.getElementById('tdc-body');
                [].forEach.call(body.querySelectorAll('details'), function (d) { openState[d.getAttribute('data-k')] = d.open; });
                last = compute(posts, excluded, nous);
                var t = last.totals, multi = groups.length > 1;
                function table(list, label, nameFn) {
                    if (!list.length) return '<p class="tdc-muted">Aucune donnée.</p>';
                    var tn = 0, tf = 0;
                    var rows = list.map(function (r) { tn += r.net; tf += r.n; return '<tr><td>' + nameFn(r) + '<div class="tdc-sub"><span class="b">' + signed(r.butin) + '</span> · <span class="v">' + signed(-r.vol) + '</span></div></td>' + '<td class="' + (r.net < 0 ? 'v' : 'b') + '"><strong>' + signed(r.net) + '</strong></td><td>' + r.n + '</td></tr>'; }).join('');
                    return '<div class="tdc-scroll"><table><thead><tr><th>' + label + '</th><th>Net</th><th>Floods</th></tr></thead><tbody>' + rows +
                        '</tbody><tfoot><tr><td>Total</td><td class="' + (tn < 0 ? 'v' : 'b') + '">' + signed(tn) + '</td><td>' + tf + '</td></tr></tfoot></table></div>';
                }
                function det(k, titre, contenu, idCopie = '', libelleCopie = '') {
                    return `
                        <details class="fz-detail" data-k="${k}"${openState[k] ? ' open' : ''}>
                            <summary${idCopie ? ' class="tdc-summary-copy"' : ''}>
                                ${titre}
                                ${idCopie ? `<button type="button" class="fz-bouton tdc-copy-detail" id="${idCopie}">${libelleCopie}</button>` : ''}
                            </summary>
                            <div class="tdc-interieur">${contenu}</div>
                        </details>
                    `;
                }
                var select = multi ? '<div class="tdc-nous">Notre alliance : <select id="tdc-nous">' + groups.map(function (g) {
                return '<option value="' + esc(g) + '"' + (g === nous ? ' selected' : '') + '>' + esc(etiquette(g)) + '</option>';
                }).join('') + '</select><div class="tdc-note">Le sens des mouvements est déterminé par les alliances des joueurs identifiés.</div></div>' : '';
                const choixInconnus = (p) => {
                    const dejaVus = new Set();
                    return p.entries.map((e) => {
                        const cle = Commun.norm(e.target);
                        if (!cle || auteurs.has(cle) || dejaVus.has(cle)) return '';
                        dejaVus.add(cle);
                        const valeur = corrections.get(cle) || '';
                        return '<div class="tdc-note">Alliance de ' + esc(e.target) +
                            ' (non identifié parmi les auteurs) : <select class="tdc-affiliation" data-pseudo="' + esc(e.target) + '">' +
                            '<option value=""' + (!valeur ? ' selected' : '') + '>Inconnue</option>' +
                            '<option value="nous"' + (valeur === nous ? ' selected' : '') + '>Notre alliance</option>' +
                            '<option value="autre"' + (valeur === '__autre__' ? ' selected' : '') + '>Autre alliance</option>' +
                            '</select></div>';
                    }).join('');
                };
                var list = posts.length ? posts.map(function (p, i) {
                var ok = p.entries.length > 0, on = ok && !excluded.has(i);
                var what = ok ? p.entries.map(function (e) {
                    return '<span class="' + (e.type === 'butin' ? 'b' : 'v') + '">' + (e.type === 'butin' ? '+' : '−') + fmt(e.amount) + ' · ' + esc(e.target) + '</span>';
                }).join(' &nbsp; ') : '<span class="tdc-muted">rien de reconnu, ignoré</span>';
                var notes = p.notes.map(function (n) { return '<div class="tdc-note' + (n.warn ? ' warn' : '') + '">' + esc(n.text) + '</div>'; }).join('');
                return '<div class="tdc-post' + (on ? '' : ' off') + '"><input type="checkbox" data-i="' + i + '" id="tdc-ck' + i + '" ' + (on ? 'checked' : '') + (ok ? '' : ' disabled') + '>' +
                    '<label for="tdc-ck' + i + '"><strong>' + esc(p.author) + '</strong>' + (p.tag ? ' <span class="tdc-sub">' + esc(p.tag) + '</span>' : '') + ' ' + what + notes + choixInconnus(p) + '</label></div>';
                }).join('') : '<p class="tdc-muted">Aucun post trouvé sur cette page. Ouvrez une section du forum, puis cliquez sur Actualiser.</p>';
                var autres = groups.filter(function (g) { return g !== nous; });
                var nomNous = etiquette(nous), nomAutres = autres.map(etiquette).join(', ') || 'les autres';
                var phrase = '';
                if (multi) phrase = t.net < 0 ? nomAutres + (autres.length > 1 ? ' doivent' : ' doit') + ' rendre à ' + nomNous + ' : ' + fmt(-t.net) + ' cm²'
                    : (t.net > 0 ? nomNous + ' doit rendre à ' + nomAutres + ' : ' + fmt(t.net) + ' cm²' : 'Comptes à l\u2019équilibre');
                var camps = multi ? '<div><h3>Récupéré par camp</h3><div class="tdc-scroll"><table><thead><tr><th>Camp</th><th>Récupéré</th><th>Floods</th></tr></thead><tbody>' +
                    '<tr><td>' + esc(nomNous) + ' <span class="tdc-sub">(nous)</span></td><td class="b"><strong>' + signed(t.butin) + '</strong></td><td>' + t.nButin + '</td></tr>' +
                    '<tr><td>' + esc(nomAutres) + '</td><td class="v"><strong>' + signed(-t.vol) + '</strong></td><td>' + t.nVol + '</td></tr>' +
                    '</tbody><tfoot><tr><td>Bilan</td><td class="' + (t.net < 0 ? 'v' : 'b') + '">' + signed(t.net) + '</td><td>' + t.floods + '</td></tr></tfoot></table></div></div>' : '';
                const titreTopic = document.querySelector('#forum > h2') ?.textContent.trim() || '';
                const couleurBilan = t.net < 0 ? 'v' : t.net > 0 ? 'b' : '';
                body.innerHTML = `
                    <div class="tdc-topic"> Bilan du Topic : ${esc(titreTopic)} </div>
                    <div class="fz-cartes tdc-tiles">
                        <div class="fz-carte tdc-tile fz-succes"> <div class="tdc-k">Terrain pris</div> <div class="tdc-n">${signed(t.butin)}</div> <div class="tdc-u"> ${t.nButin} flood${t.nButin > 1 ? 's' : ''} </div> </div>
                        <div class="fz-carte tdc-tile fz-echec"> <div class="tdc-k">Terrain perdu</div> <div class="tdc-n">${signed(-t.vol)}</div> <div class="tdc-u"> ${t.nVol} flood${t.nVol > 1 ? 's' : ''} </div> </div>
                        <div class="fz-carte tdc-tile"> <div class="tdc-k">Bilan net</div> <div class="tdc-n ${couleurBilan}"> ${signed(t.net)} </div> <div class="tdc-u"> ${t.floods} flood${t.floods > 1 ? 's' : ''} </div> </div>
                    </div>
                    <div class="tdc-note tdc-exclusion">
                        Attention : tous les RC d'un post contenant une conversation privée copiée sont ignorés (ligne commençant par « Moi » ou contenant « Participants (messages »).
                    </div>
                    ${t.nInternes > 0 ? ` <div class="tdc-internes"> Internes exclus : ${t.nInternes} (${fmt(t.internes)} cm²) </div> ` : ''}
                    ` + (phrase ? '<div class="tdc-phrase">' + esc(phrase) + '</div>' : '') + select + camps +
                    det(
                        'joueurs',
                        'Par auteur du post',
                        '<p class="tdc-note">Le membre qui a écrit le post (ex. Guitube).</p>' +
                        table(last.players, 'Auteur', function (r) {
                            return esc(r.name) + (multi ? ' <span class="tdc-sub">' + esc(etiquette(r.tag)) + '</span>' : '');
                        }),
                        'tdc-copy-auteurs',
                        'Copier par auteur'
                    ) +
                    det(
                        'cibles',
                        'Par joueur cité dans le post',
                        '<p class="tdc-note">Le joueur nommé après « Butin chez » ou « Vol par » (ex. mydolle).</p>' +
                        table(last.targets, 'Joueur cité', function (r) {
                            return esc(r.name);
                        }),
                        'tdc-copy-cibles',
                        'Copier par joueur'
                    ) +
                    det('posts', 'Posts lus (' + t.used + ', ' + t.ignored + ' ignoré' + (t.ignored > 1 ? 's' : '') + ')', '<p class="tdc-note">Décochez un post pour l’exclure du bilan.</p>' + list);
            }
            function refresh(texte) { excluded = new Set(); posts = parsePosts(texte, new Date()); corrections = new Map(); forumPartage = posts.some((p) => !!p.tagPost); auteurs = construireAuteurs(posts); var s = {}; posts.forEach(function (p) { if (p.entries.length) s[p.tagPost] = true; }); groups = Object.keys(s); var st = lireNous(); nous = Commun.alliance || ((st !== null && st.startsWith('t:')) ? st.slice(2) : ''); draw(); }
            function copyText(txt, btn, label) {
                function done() { btn.textContent = 'Copié'; setTimeout(function () { btn.textContent = label; }, 1800); }
                function legacy() {
                var ta = document.createElement('textarea');
                ta.value = txt; ta.style.position = 'fixed'; ta.style.opacity = '0';
                document.body.appendChild(ta); ta.select();
                try { document.execCommand('copy'); done(); } catch (e) { btn.textContent = 'Copie impossible'; }
                document.body.removeChild(ta);
                }
                try { navigator.clipboard.writeText(txt).then(done, legacy); } catch (e) { legacy(); }
            }
            function copyTable() {
                if (!last) return;
                const t = last.totals;
                const lignes = [];
                const floods = n => `${n} flood${n > 1 ? 's' : ''}`;
                const formatCourt = n => {
                    const valeur = Math.abs(n);
                    const signe = n > 0 ? '+' : n < 0 ? '-' : '';
                    const unites = [ [1e12, 'T'], [1e9, 'G'], [1e6, 'M'] ];
                    for (const [seuil, unite] of unites) {
                        if (valeur >= seuil) {
                            return signe + (valeur / seuil).toLocaleString('fr-FR', {
                                maximumFractionDigits: 2
                            }) + ' ' + unite;
                        }
                    }
                    return `${signe}${fmt(valeur)} cm²`;
                };
                const couleur = t.net > 0 ? '#008000' : '#FF0000';
                lignes.push('[center][color=#F54927][b]Bilan des prises de TdC[/b][/color][/center]');
                if (t.butin > 0) {
                    lignes.push(`Notre alliance a récupéré [b]${fmt(t.butin)} cm²[/b] en ${floods(t.nButin)}.`);
                    lignes.push('');
                }
                if (t.vol > 0) {
                    lignes.push(`Nos adversaires ont récupéré [b]${fmt(t.vol)} cm²[/b] en ${floods(t.nVol)}.`);
                    lignes.push('');
                }
                if (t.net !== 0) {
                    const nature = t.net > 0 ? 'bénéfice' : 'déficit';
                    lignes.push(`Cela représente donc un ${nature} de [color=${couleur}][b]${fmt(Math.abs(t.net))} cm²[/b][/color] pour notre alliance.`);
                    lignes.push(`[center][color=${couleur}][b]Bilan : ${formatCourt(t.net)}[/b][/color][/center]`);
                } else if (t.butin > 0 || t.vol > 0) {
                    lignes.push('[center][b]Bilan équilibré[/b][/center]');
                } else {
                    lignes.push('Aucune prise de TdC comptabilisée.');
                }
                copyText(lignes.join('\n'), document.getElementById('tdc-copy'), 'Copier Bilan');
            }
            function copyDetail(parAuteur, bouton) {
                if (!last) return;
                const t = last.totals;
                const liste = parAuteur ? last.players : last.targets;
                const titre = parAuteur
                    ? 'Bilan des prises de TdC par auteur du post'
                    : 'Bilan des prises de TdC par joueur cité';
                const libelle = parAuteur ? 'Copier par auteur' : 'Copier par joueur';
                const floods = n => `${n} flood${n > 1 ? 's' : ''}`;
                const bilanColore = n => {
                    if (n === 0) return '[b]Bilan équilibré[/b]';
                    const couleur = n > 0 ? '#008000' : '#FF0000';
                    return `[color=${couleur}][b]${signed(n)} cm²[/b][/color]`;
                };
                const lignes = [ `[center][color=#F54927][b]${titre}[/b][/color][/center]`];
                for (const r of liste) {
                    if (r.butin === 0 && r.vol === 0) continue;
                    const nom = r.name || 'Joueur non identifié';
                    const alliance = parAuteur && r.tag ? ` [${r.tag}]` : '';
                    if (parAuteur) {
                        lignes.push(`[b]${nom}${alliance}[/b]`);
                        if (r.butin > 0) { lignes.push(`Terrain pris : ${fmt(r.butin)} cm²`); }
                        if (r.vol > 0) { lignes.push(`Terrain perdu : ${fmt(r.vol)} cm²`); }
                        lignes.push(`Bilan : ${bilanColore(r.net)} (${floods(r.n)})`);
                    } else { lignes.push(`[b]${nom}[/b] : ${bilanColore(r.net)} (${floods(r.n)})`); }
                    lignes.push('');
                }
                if (t.butin === 0 && t.vol === 0) { lignes.push('Aucune prise de TdC comptabilisée.');
                } else { lignes.push(`[center][b]Bilan total :[/b] ${bilanColore(t.net)} (${floods(t.floods)})[/center]`); }
                copyText(lignes.join('\n'), bouton, libelle);
            }
            function openPanel() {
                var p = document.getElementById('tdc-panel');
                if (!p) {
                    p = document.createElement('div');
                    p.id = 'tdc-panel';
                    p.innerHTML = ` <div id="tdc-body" class="fz-corps tdc-body"></div> <div class="fz-actions tdc-actions"> <button class="fz-bouton" id="tdc-refresh">Actualiser</button> <button class="fz-bouton" id="tdc-copy">Copier Bilan</button> </div> `;
                    MenuAnalyses.contenu.appendChild(p);
                    document.getElementById('tdc-refresh').onclick = () => refresh(SourceDonnees.texteForum());
                    document.getElementById('tdc-copy').onclick = copyTable;
                    document.getElementById('tdc-body').addEventListener('click', function (e) {
                        const bouton = e.target.closest('.tdc-copy-detail');
                        if (!bouton) return;
                        e.preventDefault();
                        e.stopPropagation();
                        if (bouton.id === 'tdc-copy-auteurs') { copyDetail(true, bouton);
                        } else if (bouton.id === 'tdc-copy-cibles') { copyDetail(false, bouton); }
                    });
                    document.getElementById('tdc-body').addEventListener('change', function (e) {
                    if (e.target.id === 'tdc-nous') { nous = e.target.value; ecrireNous('t:' + nous); draw(); return; }
                    if (e.target.matches('.tdc-affiliation')) { const cle = Commun.norm(e.target.dataset.pseudo); if (e.target.value === 'nous') corrections.set(cle, nous); else if (e.target.value === 'autre') corrections.set(cle, '__autre__'); else corrections.delete(cle); draw(); return; }
                    var i = e.target.getAttribute && e.target.getAttribute('data-i');
                    if (i === null || i === undefined) return; if (e.target.checked) excluded.delete(+i); else excluded.add(+i); draw();
                });
                }
                p.hidden = false;
                if (!last) refresh(SourceDonnees.texteForum());
            }
            MenuAnalyses.enregistrer('tdc', 'Bilan TdC', openPanel, () => { last = null; posts = []; excluded = new Set(); corrections = new Map(); const corps = document.getElementById('tdc-body'); if (corps) corps.innerHTML = ''; });
        }
    }

    class DonneesJoueur {
        static CACHE_KEY = 'fz_donnees_joueur'; static CACHE_MS = 60 * 60 * 1000; static POSITION_MS = 7 * 24 * 60 * 60 * 1000; static PROFIL_MS = 60 * 60 * 1000; static requetes = new Map();
        static lireCache() {
            try {
                const cache = JSON.parse(localStorage.getItem(this.CACHE_KEY));
                if (cache && cache.pseudo === Commun.pseudo) {
                    if (cache.versionNiveaux !== 2) {
                        delete cache.construction;
                        delete cache.laboratoire;
                        cache.versionNiveaux = 2;
                    }
                    return cache;
                }
            } catch (e) {}
            return {pseudo: Commun.pseudo, versionNiveaux: 2};
        }
        static enregistrer(champ, valeur) {
            const cache = this.lireCache();
            cache[champ] = {t: Date.now(), valeur};
            this.sauvegarderCache(cache);
            return valeur;
        }
        static valide(entree, duree = this.CACHE_MS) { return entree && Number.isFinite(entree.t) && Date.now() - entree.t >= 0 && Date.now() - entree.t < duree; }
        static sauvegarderCache(cache) {
            if (cache.profils) {
                for (const [cle, entree] of Object.entries(cache.profils)) {
                    if (!this.valide(entree, this.PROFIL_MS)) delete cache.profils[cle];
                }
            }
            try {
                localStorage.setItem(this.CACHE_KEY, JSON.stringify(cache));
            } catch (e) {}
        }
        static niveaux(doc, indices = [], url = '') {
            const lignes = [...doc.querySelectorAll('.ligneAmelioration')];
            if (!lignes.length) return null;
            const valeurs = lignes.map(ligne => {
                const texte = ligne.querySelector('.niveau_amelioration')?.textContent.trim() || '';
                const m = texte.match(/^(?:niveau\s*:?\s*)?\(?\s*(\d+)\s*\)?$/i);
                return m && Number.isSafeInteger(Number(m[1])) ? Number(m[1]) : null;
            });
            if (indices.length && !this.niveauxValides(valeurs, indices)) throw new Error('Niveaux incomplets : ' + url);
            return valeurs.some(n => n !== null) ? valeurs : null;
        }
        static niveauxValides(valeurs, indices = []) {
            return Array.isArray(valeurs) && valeurs.some(n => Number.isSafeInteger(n) && n >= 0) && indices.every(i => Number.isSafeInteger(valeurs[i]) && valeurs[i] >= 0);
        }
        static position(doc) { const liens = [...doc.querySelectorAll("a[href*='carte2.php']")]; const texte = liens.map((a) => a.textContent + ' ' + a.getAttribute('href')).join(' '); const m = texte.match(/x\s*=\s*(-?\d+)\D+?y\s*=\s*(-?\d+)/i) || (doc.body?.textContent || '').match(/x\s*=\s*(-?\d+)\s*et\s*y\s*=\s*(-?\d+)/i); return m ? {x: Number(m[1]), y: Number(m[2])} : null; }
        static profilDepuisDocument(doc, reference = null) {
            const coords = this.position(doc) ?? (reference ? {x: reference.x, y: reference.y} : null);
            if (!coords) return null;
            const lignes = doc.querySelectorAll('.tableau_score tr');
            const cellule = lignes[1]?.querySelectorAll('td')[1];
            const terrain = cellule ? Commun.terrain(cellule.textContent) : null;
            const commerce = doc.querySelector("a[href^='commerce.php?ID=']");
            const id = Number(commerce?.getAttribute('href')?.match(/\d+/)?.[0] || reference?.id || 0);
            if (reference && id && id !== reference.id) throw new Error('ID différent du référentiel.');
            return {...coords, terrain, id: Number.isSafeInteger(id) && id > 0 ? id : null};
        }
        static cleProfil(pseudo) { return Commun.norm(pseudo); }
        static enregistrerProfil(pseudo, profil) {
            if (!pseudo || !profil) return;
            const cle = this.cleProfil(pseudo);
            const cache = this.lireCache();
            const t = Date.now();
            cache.profils ??= {};
            cache.profils[cle] = {t, valeur: profil};
            if (cle === this.cleProfil(Commun.pseudo)) {
                cache.position = {t, valeur: {x: profil.x, y: profil.y}};
            }
            this.sauvegarderCache(cache);
        }
        static recupererDocument(cle, chemin, extracteur, options = {}) {
            if (this.requetes.has(cle)) return this.requetes.get(cle);
            const requete = fetch(chemin, {credentials: 'same-origin', ...options})
                .then(r => {
                    if (!r.ok) throw new Error('HTTP ' + r.status + ' : ' + chemin);
                    return r.text();
                })
                .then(html => extracteur(new DOMParser().parseFromString(html, 'text/html'), html))
                .finally(() => this.requetes.delete(cle));
            this.requetes.set(cle, requete);
            return requete;
        }
        static profil(pseudo, {terrainRequis = false, reference = null} = {}) {
            const cle = this.cleProfil(pseudo);
            const entree = this.lireCache().profils?.[cle];
            if (this.valide(entree, this.PROFIL_MS) && (!terrainRequis || Number.isSafeInteger(entree.valeur?.terrain) && entree.valeur.terrain > 0)) return Promise.resolve(entree.valeur);
            return this.recupererDocument('profil:' + cle + (terrainRequis ? ':terrain' : ''), '/Membre.php?Pseudo=' + encodeURIComponent(pseudo), (doc, html) => {
                if (html.includes('Aucun joueurs avec le pseudo')) throw new Error('profil');
                const profil = this.profilDepuisDocument(doc, reference);
                if (!profil || terrainRequis && (!Number.isSafeInteger(profil.terrain) || profil.terrain <= 0)) throw new Error('Profil ou TdC introuvable.');
                this.enregistrerProfil(pseudo, profil);
                return profil;
            });
        }
        static async profilAttaque(pseudo) {
            await ReferentielJoueurs.assurer();
            const reference = ReferentielJoueurs.obtenir(pseudo);
            const profil = await this.profil(pseudo, {terrainRequis: true, reference});
            if (reference && profil.id && reference.id !== Number(profil.id)) throw new Error('ID différent du référentiel.');
            return {...profil, id: profil.id ?? reference?.id ?? null};
        }
        static lirePage(champ, chemin, extracteur) {
            const cache = this.lireCache()[champ];
            if (this.valide(cache, champ === 'position' ? this.POSITION_MS : this.CACHE_MS)) return Promise.resolve(cache.valeur);
            return this.recupererDocument(champ, chemin, doc => {
                const valeur = extracteur.call(this, doc);
                if (!valeur) throw new Error('Données introuvables : ' + chemin);
                return this.enregistrer(champ, valeur);
            });
        }
        static lireNiveauxPage(champ, indices = [], force = false) {
            const chemin = '/' + champ + '.php';
            const cache = this.lireCache()[champ];
            if (!force && this.valide(cache) && this.niveauxValides(cache.valeur, indices)) return Promise.resolve(cache.valeur);
            const cle = 'niveaux:' + champ;
            return this.recupererDocument(cle, chemin, doc => {
                const valeurs = this.niveaux(doc, [], chemin);
                if (!valeurs) throw new Error('Données introuvables : ' + chemin);
                return this.enregistrer(champ, valeurs);
            }, {cache: 'no-store'}).then(valeurs => {
                if (!this.niveauxValides(valeurs, indices)) throw new Error('Niveaux incomplets : ' + chemin);
                return valeurs;
            });
        }
        static construction(indices = [], force = false) { return this.lireNiveauxPage('construction', indices, force); }
        static laboratoire(indices = [], force = false) { return this.lireNiveauxPage('laboratoire', indices, force); }
        static async lireNiveaux({force = false, indicesConstr = [], indicesRech = []} = {}) {
            const [constr, rech] = await Promise.all([this.construction(indicesConstr, force), this.laboratoire(indicesRech, force)]);
            return {constr, rech};
        }
        static async coordonnees(pseudo = Commun.pseudo) { await ReferentielJoueurs.assurer(); const joueur = ReferentielJoueurs.obtenir(pseudo); if (joueur) return {x: joueur.x, y: joueur.y}; if (pseudo === Commun.pseudo) return this.lirePage('position', '/Membre.php?Pseudo=' + encodeURIComponent(pseudo), this.position); const profil = await this.profil(pseudo); return {x: profil.x, y: profil.y}; }
        static releverNiveaux(champ, doc = document) {
            const niveaux = this.niveaux(doc);
            if (niveaux && this.niveauxValides(niveaux)) this.enregistrer(champ, niveaux);
        }
        static releverProfil(pseudo, doc = document) {
            const profil = this.profilDepuisDocument(doc);
            if (profil && pseudo) this.enregistrerProfil(pseudo, profil);
        }
        static async documentJeu(url) {
            const reponse = await fetch(url, {credentials: 'same-origin', cache: 'no-store'});
            if (!reponse.ok) throw new Error('HTTP ' + reponse.status + ' : ' + url);
            return new DOMParser().parseFromString(await reponse.text(), 'text/html');
        }
        static lireMaPosition(pseudo = Commun.pseudo) {
            return DonneesJoueur.coordonnees(pseudo).catch(function() {
                try {
                    const ancien = JSON.parse(localStorage.getItem('fz_chasseurs_moi'));
                    if (ancien && ancien.pseudo === pseudo && Number.isFinite(ancien.x) && Number.isFinite(ancien.y))
                        return DonneesJoueur.enregistrer('position', {x: ancien.x, y: ancien.y});
                } catch (e) {}
                try {
                    const ancien = JSON.parse(localStorage.getItem('outiiil_joueur'));
                    if (ancien && Number.isFinite(ancien.x) && Number.isFinite(ancien.y))
                        return DonneesJoueur.enregistrer('position', {x: ancien.x, y: ancien.y});
                } catch (e) {}
                const saisie = prompt('Chasseurs : position introuvable. Entrez x,y :');
                const m = saisie && saisie.match(/^\s*(-?\d+)\s*[,;\s]+\s*(-?\d+)\s*$/);
                if (!m) throw new Error('profil');
                return DonneesJoueur.enregistrer('position', {x: Number(m[1]), y: Number(m[2])});
            });
        }
        static async lireVAConnue(pseudo) {
            let erreurBase = null;
            if (location.hostname === 's1.fourmizzz.fr' && typeof FzzzNiveauVA === 'function') {
                try {
                    const resultat = await FzzzNiveauVA({pseudo});
                    if (resultat?.source === 'DB' && Number.isSafeInteger(resultat.va) && resultat.va >= 0 && resultat.va <= 1000) {
                        return {niveau: resultat.va, source: 'base'};
                    }
                    if (resultat?.source !== 'défaut' || resultat.va !== null) throw new Error('Réponse VA invalide.');
                } catch (e) {
                    erreurBase = e;
                }
            }
            if (pseudo.toLowerCase() === Commun.pseudo.toLowerCase()) {
                try {
                    const niveaux = await this.laboratoire([6]);
                    if (Number.isSafeInteger(niveaux[6]) && niveaux[6] >= 0 && niveaux[6] <= 1000) return {niveau: niveaux[6], source: 'laboratoire'};
                } catch (e) {}
            }
            if (erreurBase) throw erreurBase;
            return null;
        }
        static async infosTrajet() { const [coords, niveaux] = await Promise.all([ DonneesJoueur.coordonnees(), DonneesJoueur.laboratoire([6]) ]); const niveau = niveaux[6]; if (!coords || !Number.isSafeInteger(niveau) || niveau < 0) throw new Error('infos introuvables'); return {x: coords.x, y: coords.y, niveau}; }
    }

    class DonneesArmee {
        static nom(ligne) {
            return ligne.cells[0]?.querySelector('.pas_sur_telephone')?.textContent || ligne.cells[0]?.textContent;
        }
        static tableGarnisons(doc, strict) {
            const tables = [...doc.querySelectorAll('table.simulateur, .simulateur table')];
            const titre = tables.find(t => [...t.querySelectorAll('h3')].some(h => Commun.norm(h.textContent).includes('troupes en garnison')));
            if (titre || strict) return titre ?? null;
            const candidates = tables.filter(table => {
                const indices = this.lignes(table).map(tr => Commun.indexUnite(this.nom(tr))).filter(i => i >= 0);
                return indices.length === Commun.NOMS.length && new Set(indices).size === Commun.NOMS.length;
            });
            return candidates.length === 1 ? candidates[0] : null;
        }
        static lignes(table) {
            return [...table.querySelectorAll('tr[align="center"]')].filter(tr => tr.closest('table') === table);
        }
        static effectif(texte) {
            const s = texte.trim();
            return s ? Commun.entierTexte(s) : 0;
        }
        static lireLigne(ligne) {
            const cellules = [...ligne.cells].slice(1);
            const colonnes = cellules.flatMap(td => Array(td.colSpan || 1).fill(td));
            let repartition = null, valeurs;
            if (colonnes.length === 9) {
                const centres = [1, 4, 7].map(i => colonnes[i]);
                const centresDistincts = new Set(centres).size === 3 || centres.every(td => this.effectif(td.textContent) === 0);
                const autres = cellules.filter(td => !centres.includes(td) && td.textContent.trim());
                const nombresOmis = autres.some(td => Commun.entierTexte(td.textContent) !== null);
                if (centresDistincts && !nombresOmis) {
                    repartition = centres.map(td => this.effectif(td.textContent));
                    valeurs = repartition;
                }
            } else if (cellules.length === 3) {
                repartition = cellules.map(td => this.effectif(td.textContent));
                valeurs = repartition;
            }
            if (!valeurs) {
                const textes = cellules.map(td => td.textContent.trim()).filter(Boolean);
                if (!cellules.length || textes.length > 3) return null;
                valeurs = textes.map(t => this.effectif(t));
            }
            if (valeurs.some(n => !Number.isSafeInteger(n) || n < 0)) return null;
            const total = Commun.somme(valeurs);
            return Number.isSafeInteger(total) ? {total, repartition} : null;
        }
        static extraire(doc, strict = false) {
            const erreur = message => {
                if (strict) throw new Error(message);
                return null;
            };
            const table = this.tableGarnisons(doc, strict);
            if (!table) return erreur('Table des troupes en garnison introuvable ou ambiguë.');
            const n = Commun.NOMS.length;
            const effectifs = Array(n).fill(null), tdc = Array(n).fill(null), dome = Array(n).fill(null), loge = Array(n).fill(null), rows = [];
            for (const ligne of this.lignes(table)) {
                const nom = this.nom(ligne);
                const i = Commun.indexUnite(nom);
                if (i < 0) continue;
                if (effectifs[i] !== null) return erreur('Troupe en double : ' + nom);
                const resultat = this.lireLigne(ligne);
                if (!resultat) return erreur('Garnisons non reconnues pour ' + nom);
                effectifs[i] = resultat.total;
                if (resultat.repartition) [tdc[i], dome[i], loge[i]] = resultat.repartition;
                rows.push(ligne);
            }
            if (effectifs.some(n => n === null)) return erreur('Armée incomplète : les 14 types doivent être reconnus.');
            return {rows, tdc, dome, loge, effectifs};
        }
        static statistiques(doc) {
            const donnees = this.extraire(doc);
            if (!donnees || [donnees.tdc, donnees.dome, donnees.loge].some(a => a.some(n => n === null))) return null;
            return donnees;
        }
        static garnisons(doc, strict = false) {
            return this.extraire(doc, strict)?.effectifs ?? null;
        }
        static lireGarnisonsActuelles() {
            return DonneesJoueur.recupererDocument('chasse:armee', '/Armee.php', doc => this.garnisons(doc, true), {cache: 'no-store'});
        }
    }

    class DonneesAlliance {
        static pseudoLien(lien) {
            try {
                const url = new URL(lien.getAttribute('href'), location.href);
                return url.origin === location.origin && url.pathname.toLowerCase() === '/membre.php' ? url.searchParams.get('Pseudo') : null;
            } catch (e) {
                return null;
            }
        }
        static *lignes(table) {
            for (const tr of table.querySelectorAll('tr')) {
                const lien = [...tr.querySelectorAll('a[href]')].find(a => this.pseudoLien(a));
                const cellule = lien?.closest('td');
                if (cellule) yield {tr, lien, cellule, pseudo: this.pseudoLien(lien)};
            }
        }
        static indexColonne(cellule) {
            return Array.from(cellule.parentElement.cells).slice(0, cellule.cellIndex).reduce((n, td) => n + (td.colSpan || 1), 0);
        }
        static colonne(tr, index) {
            let debut = 0;
            for (const cellule of tr.cells) {
                const fin = debut + (cellule.colSpan || 1);
                if (index >= debut && index < fin) return cellule;
                debut = fin;
            }
            return null;
        }
        static *lignesTerrains(table) {
            if (!table) return;
            const entete = table.querySelector('#headTerrain');
            let indexTerrain = entete ? this.indexColonne(entete) : -1;
            if (indexTerrain < 0) {
                for (const tr of table.querySelectorAll('tr')) {
                    if ([...tr.querySelectorAll('a[href]')].some(a => this.pseudoLien(a))) break;
                    for (const cellule of tr.cells) {
                        if (/^(?:terrain(?: de chasse)?|tdc)(?:\s*\(.*\))?$/i.test(cellule.textContent.trim())) indexTerrain = this.indexColonne(cellule);
                    }
                    if (indexTerrain >= 0) break;
                }
            }
            const nbColonnes = Array.from(table.rows[0]?.cells || []).reduce((n, td) => n + (td.colSpan || 1), 0);
            for (const ligne of this.lignes(table)) {
                const {tr, cellule} = ligne;
                const celluleTerrain = indexTerrain >= 0 ? this.colonne(tr, indexTerrain) : tr.cells[cellule.cellIndex === 3 ? (nbColonnes >= 11 ? 5 : 4) : cellule.cellIndex + 2] ?? null;
                yield {...ligne, celluleTerrain, tdc: celluleTerrain ? Commun.terrain(celluleTerrain.textContent) : null};
            }
        }
        static membres(table) {
            const joueurs = [];
            for (const {pseudo, tdc, lien} of this.lignesTerrains(table)) {
                const id = ReferentielJoueurs.obtenir(pseudo)?.id;
                if (tdc > 0) joueurs.push({pseudo, tdc, id, lien: lien.href});
            }
            return joueurs;
        }
        static terrains(root) {
            const map = new Map();
            const table = root.querySelector('#tabMembresAlliance');
            if (!table) throw new Error('Tableau des membres introuvable.');
            for (const {pseudo, celluleTerrain, tdc} of this.lignesTerrains(table)) {
                if (!celluleTerrain) throw new Error('Colonne TdC introuvable pour ' + pseudo + '.');
                if (tdc === null) throw new Error('TdC illisible pour ' + pseudo + '.');
                map.set(ChaineTdc.clePseudo(pseudo), tdc);
            }
            if (!map.size) throw new Error('Aucun TdC lisible dans le tableau des membres.');
            return map;
        }
        static async attendreTerrains(root, delai = 10000) {
            const debut = Date.now();
            let erreur;
            while (Date.now() - debut < delai) {
                try {
                    return this.terrains(root);
                } catch (e) {
                    erreur = e;
                }
                await new Promise(resolve => setTimeout(resolve, 150));
            }
            throw new Error('Page Membres : ' + (erreur?.message || 'tableau non chargé.'));
        }
    }

    class CalculArmee {
        static niveauxPonte(construction, recherche) {
            return [construction?.[3], construction?.[4], recherche?.[0]];
        }
        static niveauPonte(construction, recherche, strict = true) {
            const niveaux = this.niveauxPonte(construction, recherche);
            if (strict && !niveaux.every(n => Number.isSafeInteger(n) && n >= 0)) return null;
            return Commun.somme(niveaux.map(n => strict ? n : n || 0));
        }
        static sommeUnites(unites) {
            return unites.reduce((acc, v) => acc + Math.ceil(v), 0);
        }
        static consommation(unites, lieu) {
            return Commun.sommeStat(unites, Commun.UNITES.COUT) * 0.05 * lieu;
        }
    }

    class PageArmee {
        static init() {
            Routeur.initialiser(this, () => this.ajouterStatistiques());
            if (typeof ComparateurPonte !== 'undefined') Routeur.initialiser(ComparateurPonte, () => ComparateurPonte.releverArmee());
        }
        static ajouterStatistiques() {
            if (location.hostname !== 's1.fourmizzz.fr') return;
            if (!Commun.pseudo || !/\/armee\.php$/i.test(location.pathname)) return;
            const formater = Commun.fmt;
            const sommeStat = Commun.sommeStat;
            const sommeUnites = CalculArmee.sommeUnites.bind(CalculArmee);
            const tempsPonte = Commun.tempsPonte.bind(Commun);
            const consommation = CalculArmee.consommation.bind(CalculArmee);
            const vieTotale = Commun.vieTotale.bind(Commun);
            const statTotale = Commun.statTotale.bind(Commun);
            const dureeCourte = s => Commun.duree(s, true);
            const lireNiveaux = DonneesJoueur.lireNiveaux.bind(DonneesJoueur);
            const VIE_UNITE = Commun.UNITES.VIE;
            const ATT_UNITE = Commun.UNITES.ATT;
            const DEF_UNITE = Commun.UNITES.DEF;
            const IMG_VIE    = "<img src='images/icone/icone_coeur.gif' height='18' width='18' style='vertical-align:middle'>";
            const IMG_POMME  = "<img src='images/icone/icone_pomme.gif' alt='Nourriture' title='Consommation Journalière' height='18' style='vertical-align:middle'>";
            const IMG_ATT_A  = "<img src='images/icone/icone_degat_attaque.gif' alt='Dégâts en attaque :' title='Dégâts en attaque :' height='18' style='vertical-align:middle'>";
            const IMG_DEF_A  = "<img src='images/icone/icone_degat_defense.gif' alt='Dégâts en défense :' title='Dégâts en défense :' height='18' style='vertical-align:middle'>";
            const donnees = DonneesArmee.statistiques(document);
            if (!donnees || document.getElementById('fz_statsArmee')) return;
            const {rows, tdc, dome, loge} = donnees;
            var h3 = document.querySelector("h3");
            if (h3 && !h3.getAttribute("data-fz-total")){
                h3.setAttribute("data-fz-total", "1");
                h3.appendChild(document.createTextNode(" (" + formater(sommeUnites(tdc) + sommeUnites(dome) + sommeUnites(loge)) + ")"));
            }
            const estPlus = Commun.comptePlus;
            var texte = (document.querySelector(".simulateur") || document.body).textContent;
            var mD = texte.match(/D[ôo]me\s*\((\d+)\)/i), mL = texte.match(/Loge\s*\((\d+)\)/i);
            var nivDome = mD ? parseInt(mD[1], 10) : null, nivLoge = mL ? parseInt(mL[1], 10) : null;
            lireNiveaux({indicesConstr: [3, 4], indicesRech: [0, 1, 2]}).then(function(n){
                if (document.getElementById("fz_statsArmee")) return;
                var bouclier = n.rech[1], armes = n.rech[2], tdp = CalculArmee.niveauPonte(n.constr, n.rech);
                var dernier = rows[rows.length - 1];
                function ligne(html, cache){
                    var tr = document.createElement("tr");
                    tr.setAttribute("align", "center");
                    tr.className = "fz_statsArmee";
                    if (cache) tr.style.display = "none";
                    tr.innerHTML = html;
                    dernier.parentNode.insertBefore(tr, dernier.nextSibling);
                    dernier = tr;
                    return tr;
                }
                function bloc(titre, img, calcAB, calcHB){
                    var ab = ligne("<td>" + titre + " (AB)</td>" + [0, 1, 2].map(function(l){ return "<td colspan=3>" + img + " " + formater(calcAB(l)) + "</td>"; }).join(""));
                    var hb = ligne("<td>" + titre + " (HB)</td>" + [0, 1, 2].map(function(l){ return "<td colspan=3>" + img + " " + formater(calcHB(l)) + "</td>"; }).join(""), true);
                    [ab, hb].forEach(function(tr){ tr.style.cursor = "pointer"; tr.addEventListener("click", function(){
                        ab.style.display = ab.style.display == "none" ? "" : "none";
                        hb.style.display = hb.style.display == "none" ? "" : "none";
                    }); });
                }
                var arm = [tdc, dome, loge], niv = [0, nivDome, nivLoge];
                if (!estPlus && !Commun.estToolzzz) {
                    bloc("Vie", IMG_VIE, function(l){ return l > 0 && niv[l] === null ? NaN : vieTotale(arm[l], bouclier, l, niv[l]); }, function(l){ return sommeStat(arm[l], VIE_UNITE); });
                    bloc("Dégâts en Attaque", IMG_ATT_A, function(l){ return statTotale(arm[l], ATT_UNITE, armes); }, function(l){ return sommeStat(arm[l], ATT_UNITE); });
                    bloc("Dégâts en Défense", IMG_DEF_A, function(l){ return statTotale(arm[l], DEF_UNITE, armes); }, function(l){ return sommeStat(arm[l], DEF_UNITE); });
                    ligne("<td>Consommation Journalière</td>" + [0, 1, 2].map(function(l){ return "<td colspan=3>" + IMG_POMME + " " + formater(consommation(arm[l], l + 1)) + "</td>"; }).join(""));
                }
                var tous = tdc.map(function(v, i){ return v + dome[i] + loge[i]; });
                var tr = ligne("<td colspan=10>Temps <span style='font-weight:bold' title='Hall Of Fame'>HOF : " + dureeCourte(tempsPonte(tous, 0))
                    + "</span>, Temps relatif : <span style='font-weight:bold'>" + dureeCourte(tempsPonte(tous, tdp)) + "</span></td>");
                tr.id = "fz_statsArmee";
                tr.removeAttribute("align");
            }).catch(function(e){ console.error("PageArmee : stats armée", e); });
        }
    }

    class CalculFlood {
        static SECONDE_CIBLE = 58.500;
        static MOIS_FR = ["janv.", "févr.", "mars", "avr.", "mai", "juin", "juil.", "août", "sept.", "oct.", "nov.", "déc."];
        static pad2(n){ return (n < 10 ? "0" : "") + n; }
        static dateCourte(d, secondes){ return d.getDate() + " " + this.MOIS_FR[d.getMonth()] + " à " + this.pad2(d.getHours()) + "h" + this.pad2(d.getMinutes()) + (secondes ? "m" + this.pad2(d.getSeconds()) + "s" : ""); }
        static dateRC(sec){ var d = new Date(Date.now() + sec * 1000 + 60000); d.setSeconds(0, 0); return this.dateCourte(d, false); }
        static tempsTrajet(vitesseAttaque, a, b) { return CalculTempsTrajet.tempsDepuisDistance(vitesseAttaque, CalculTempsTrajet.distance(a, b)); }
        static attenteSynchro(trajet) {
            const seconde = ((Date.now() + trajet * 1000) % 60000) / 1000;
            const attente = (this.SECONDE_CIBLE - seconde + 60) % 60;
            return attente === 0 ? 60 : attente;
        }
        static simulerFlood(unites, tdcAtt, tdcCible, methode, attaques, tdcUniforme, reste, indSupp) {
            const entier = n => Number.isSafeInteger(n) && n >= 0;
            const total = Commun.somme(unites);
            if (!unites.every(entier) || !entier(total) || !entier(tdcAtt) || !entier(tdcCible) || !Number.isSafeInteger(tdcAtt + tdcCible) || tdcAtt <= 0 || tdcCible <= 0 || !entier(reste) || !attaques.every(entier) || !entier(tdcUniforme) || ![0, 1, 2, 3].includes(Number(methode))) return [0];
            const floods = [0];
            const d = {att: tdcAtt, cible: tdcCible, unite: total, reste};
            const portee = () => Commun.attaqueAutorisee(d.att, d.cible);
            const poser = n => {
                if (!entier(n) || !n || !d.reste || !portee()) return 0;
                const effectif = Math.min(d.unite, n);
                if (!effectif) return 0;
                const prise = Math.min(effectif, Commun.priseMax(d.cible));
                d.att += prise;
                d.cible -= prise;
                d.unite -= effectif;
                d.reste--;
                return effectif;
            };
            floods[0] = poser(attaques[0] ?? 0);
            const places = d.reste;
            methode = Number(methode);
            if (methode === 0) {
                for (let i = 1; i < attaques.length && i <= places; i++) floods.push(poser(attaques[i]));
            } else if (methode === 1) {
                while (d.unite > 0 && d.reste > 0 && portee()) {
                    const maximum = Math.min(d.unite, Commun.priseMax(d.cible));
                    if (!maximum) break;
                    const limite = d.reste > 1 ? Commun.priseMaxRestantAPortee(d.att, d.cible) : maximum;
                    const effectif = poser(limite > 0 ? Math.min(maximum, limite) : maximum);
                    if (!effectif) break;
                    floods.push(effectif);
                }
            } else {
                for (let i = 0; i < places; i++) floods.push(poser(methode === 2 ? tdcUniforme : Commun.priseMax(d.cible)));
            }
            if (indSupp > 0 && floods[indSupp] > 0 && d.unite > 0) {
                floods[indSupp] += d.unite;
                let modifie;
                do {
                    modifie = false;
                    let a = tdcAtt, b = tdcCible;
                    for (let i = 0; i < floods.length; i++) {
                        if (!floods[i]) continue;
                        if (!Commun.attaqueAutorisee(a, b)) {
                            if (i <= indSupp) return [0];
                            floods[indSupp] += floods[i];
                            floods[i] = 0;
                            modifie = true;
                            continue;
                        }
                        const prise = Math.min(floods[i], Commun.priseMax(b));
                        a += prise;
                        b -= prise;
                    }
                } while (modifie);
            }
            return floods;
        }
        static verifierPlan(unites, floods, tdcAtt, tdcCible, places) {
            const entier = n => Number.isSafeInteger(n) && n >= 0;
            if (!unites.every(entier) || !floods.every(entier) || !entier(tdcAtt) || !entier(tdcCible) || !tdcAtt || !tdcCible || !Number.isSafeInteger(tdcAtt + tdcCible) || !entier(places)) throw new Error('Données de lancement invalides.');
            const n = floods.filter(Boolean).length;
            if (!n || n > places) throw new Error('Nombre d’attaques invalide.');
            let a = tdcAtt, b = tdcCible;
            for (const effectif of floods) {
                if (!effectif) continue;
                if (!Commun.attaqueAutorisee(a, b)) throw new Error('Une attaque est hors de portée.');
                const prise = Math.min(effectif, Commun.priseMax(b));
                a += prise;
                b -= prise;
            }
            return this.repartirFlood(unites, floods);
        }
        static repartirFlood(unites, floods) {
            const entier = n => Number.isSafeInteger(n) && n >= 0;
            if (unites.length > Commun.NOMS.length || !unites.every(entier) || !floods.every(entier) || !Number.isSafeInteger(Commun.somme(unites)) || !Number.isSafeInteger(Commun.somme(floods)) || Commun.somme(floods) > Commun.somme(unites)) throw new Error('Répartition impossible : effectifs insuffisants ou invalides.');
            const dispo = unites.slice();
            return floods.map(effectif => {
                let reste = effectif;
                return Array.from({length: Commun.NOMS.length}, (_, i) => {
                    const n = Math.min(reste, dispo[i] ?? 0);
                    reste -= n;
                    dispo[i] = (dispo[i] ?? 0) - n;
                    return n;
                });
            });
        }
        static cibles(joueurs, attaquant) {
            return joueurs.filter(j => j.pseudo.toLowerCase() !== attaquant.pseudo.toLowerCase() && Commun.attaqueAutorisee(attaquant.tdc, j.tdc));
        }
        static simuler(attaquant, cible) {
            if (!Commun.attaqueAutorisee(attaquant.tdc, cible.tdc)) return [];
            return this.simulerFlood([cible.tdc], attaquant.tdc, cible.tdc, 1, [0], 0, 100, -1).slice(1).filter(n => n > 0);
        }
    }

    class Multiflood {
        static init() {
            if (!document.getElementById("formulaireChoixArmee")) return;
            const MOI = Commun.pseudo;
            const METHODE_FLOOD_DEFAUT = 1;
            const UNITE_SONDE = 1;
            const NOMS_METHODE = ["Manuelle", "Optimisée", "Uniforme", "Dégressive"];
            const ORDRE_POST = Commun.ORDRE_POST;
            const formater = Commun.fmt;
            const dateCourte = CalculFlood.dateCourte.bind(CalculFlood);
            const dateRC = CalculFlood.dateRC.bind(CalculFlood);
            const dureeComplete = s => Commun.duree(s, 'complet');
            const tempsTrajet = CalculFlood.tempsTrajet.bind(CalculFlood);
            const attenteSynchro = CalculFlood.attenteSynchro.bind(CalculFlood);
            const attaqueAutorisee = Commun.attaqueAutorisee.bind(Commun);
            const simulerFlood = CalculFlood.simulerFlood.bind(CalculFlood);
            const lireMaPosition = DonneesJoueur.lireMaPosition.bind(DonneesJoueur, MOI);
            function pageAttaquer(){
                function erreur(msg){ console.error("Chasseurs : page attaque -", msg); var d = document.createElement("div"); d.style.cssText = "color:#a94442;background:#f2dede;font:12px Arial,sans-serif;padding:4px 8px;margin:4px;text-align:center"; d.textContent = "Chasseurs (flood) : " + msg; var c = document.getElementById("centre") || document.body; c.insertBefore(d, c.firstChild); }
                if (document.getElementById("o_btnSynchro") || document.getElementById("o_prepaFlood") || document.getElementById("fz_prepaFlood")){ if (!document.getElementById("fz_prepaFlood")) erreur("Outiiil est actif sur cette page : désactivez-le pour utiliser le lanceur de ce script."); return; }
                var tab = document.getElementById("tabChoixArmee"), form = document.getElementById("formulaireChoixArmee");
                var champCible = document.querySelector("input[name=pseudoCible]");
                var btn = document.querySelector("input[name='ChoixArmee']");
                var simulateur = document.querySelector(".simulateur");
                var manque = [!tab && "#tabChoixArmee", !form && "#formulaireChoixArmee", !champCible && "pseudoCible", !btn && "bouton ChoixArmee", !simulateur && ".simulateur"].filter(Boolean);
                if (manque.length){ erreur("éléments introuvables : " + manque.join(", ")); return; }
                var pseudoCible = champCible.value;
                var champUnite = function(i){ return document.getElementById("unite" + i); };
                function lireArmee() {
                    return ORDRE_POST.map(p => {
                        const el = champUnite(p);
                        return el?.validity?.badInput ? null : el && el.value.trim() ? Commun.entierTexte(el.value) : 0;
                    });
                }
                var enRoute = (document.getElementById("centre") || document.body).textContent.split(/- Vous allez attaquer|- Des renforts arrivent/g).length;
                Promise.all([
                    DonneesJoueur.laboratoire([6]),
                    lireMaPosition().catch(function(){ throw "position de votre compte introuvable (profil)"; }),
                    DonneesJoueur.profilAttaque(pseudoCible).catch(function(){ throw "profil de la cible introuvable (" + pseudoCible + ")"; })
                ]).then(function(r){
                    if (document.getElementById("o_prepaFlood") || document.getElementById("o_btnSynchro") || document.getElementById("fz_prepaFlood")){ erreur("Outiiil est actif sur cette page : désactivez-le pour utiliser le lanceur de ce script."); return; }
                    construireAttaque(r[0][6], r[1], r[2], pseudoCible, lireArmee, champUnite, btn, form, simulateur, enRoute);
                }).catch(function(e){ erreur(typeof e == "string" ? e : "erreur " + (e && e.message || e)); });
            }
            function construireAttaque(va, moi, cible, pseudoCible, lireArmee, champUnite, btn, form, simulateur, enRoute){
                const nbAttaque = Math.max(0, va + 2 - enRoute);
                const trajet = tempsTrajet(va, moi, cible);
                const mienTdc = Commun.terrain(document.getElementById("quantite_tdc")?.textContent);
                const idCible = Number(new URLSearchParams(location.search).get("Attaquer") || cible.id);
                if (!Number.isSafeInteger(idCible) || idCible <= 0 || (cible.id && Number(cible.id) !== idCible) || !Number.isSafeInteger(mienTdc) || mienTdc <= 0 || !Number.isSafeInteger(cible.terrain) || cible.terrain <= 0 || !Number.isFinite(trajet)) throw new Error("Données de la cible ou du joueur incomplètes.");
                var methodeInit = METHODE_FLOOD_DEFAUT; var st = document.createElement("style");
                st.textContent = "#fz_btnSynchro,#fz_btnLancer{display:inline-block}#fz_btnLancer{float:right}"
                    + ".fz_btn{cursor:pointer;font-size:1.1em;padding:6px 20px;border:1px solid transparent;transition:box-shadow .5s ease-in-out}.fz_btn:hover{box-shadow:inset 0 0 10px 0 #aba}"
                    + ".fz_ok{color:#3c763d;background:#dff0d8;border-color:#94c58b}.fz_ko{color:#a94442;background:#f2dede;border-color:#d79a9a}.fz_info{color:#31708f;background:#d9edf7;border-color:#83bbd3}"
                    + "#fz_synchro{margin-top:10px}#fz_sonder{margin-left:10px}"
                    + "#fz_simulationFlood{width:100%;border-collapse:collapse}#fz_simulationFlood tr{height:22px}#fz_simulationFlood input,#fz_simulationFlood select{max-width:100%;box-sizing:border-box}"
                    + "#fz_simulationFlood input[type=number]{width:100%;min-width:0}.fz_lien{text-decoration:underline;cursor:pointer}"
                    + "#fz_simulationFlood tr.fz_vert td{color:green!important}#fz_simulationFlood tr.fz_rouge td{color:#c5130f!important}"
                    + "#fz_msgFlood{font-size:.9em;color:#a94442;min-height:1em}";
                document.head.appendChild(st);
                var parent = btn.parentNode;
                if (parent && /^(P|CENTER|DIV)$/.test(parent.tagName) && parent !== form && parent.querySelectorAll("input[type=text],textarea,select").length == 0){ while(parent.firstChild) parent.parentNode.insertBefore(parent.firstChild, parent); parent.parentNode.removeChild(parent); }
                var wrapLancer = document.createElement("div");
                wrapLancer.id = "fz_btnLancer";
                btn.parentNode.insertBefore(wrapLancer, btn);
                wrapLancer.appendChild(btn);
                var wrapSynchro = document.createElement("div");
                wrapSynchro.id = "fz_btnSynchro";
                wrapSynchro.innerHTML = '<button id="fz_synchro" type="button" class="fz_btn fz_info">Synchroniser</button><button id="fz_sonder" type="button" class="fz_btn fz_ko">Sonder</button>';
                wrapLancer.parentNode.insertBefore(wrapSynchro, wrapLancer);
                var retour = document.createElement("p");
                retour.className = "centre reduce ligne_paire";
                retour.style.textAlign = "center";
                retour.innerHTML = 'Votre armée rentrera le <span id="fz_retourArmee" class="gras" style="font-weight:bold"></span> (RC : <span id="fz_retourArmeeRC" class="gras" style="font-weight:bold"></span>).';
                wrapLancer.parentNode.insertBefore(retour, wrapLancer.nextSibling);
                let enCours = false;
                let synchroEnCours = false;
                let controlesBloques = [];
                function bloquer() {
                    controlesBloques = [...new Set([btn, ...form.querySelectorAll("input, select, button, textarea"), ...document.querySelectorAll("#fz_prepaFlood input, #fz_prepaFlood select, #fz_prepaFlood button, #fz_btnSynchro button")])].map(el => [el, el.disabled]);
                    controlesBloques.forEach(([el]) => { el.disabled = true; });
                }
                function debloquer() {
                    controlesBloques.forEach(([el, disabled]) => { el.disabled = disabled; });
                    controlesBloques = [];
                }
                form.addEventListener("submit", e => {
                    if (enCours || synchroEnCours) e.preventDefault();
                }, true);
                const minuterie = setInterval(() => {
                    if (!retour.isConnected) { clearInterval(minuterie); return; }
                    majRetour();
                }, 1000);
                function majRetour() {
                    retour.querySelector("#fz_retourArmee").textContent = dateCourte(new Date(Date.now() + trajet * 1000), true);
                    retour.querySelector("#fz_retourArmeeRC").textContent = dateRC(trajet);
                }
                majRetour();
                function lancerSynchro(attente) {
                    if (synchroEnCours || enCours || nbAttaque <= 0 || !Number.isFinite(attente)) return;
                    synchroEnCours = true;
                    bloquer();
                    const panneau = form.querySelectorAll("fieldset")[1] || form;
                    const p = document.createElement("p");
                    p.style.textAlign = "center";
                    p.innerHTML = "Synchronisation en cours, veuillez attendre : <span id='fz_decSync'></span>.";
                    panneau.appendChild(p);
                    const fin = Date.now() + attente * 1000;
                    const tick = () => {
                        if (!p.isConnected || !form.isConnected) {
                            synchroEnCours = false;
                            debloquer();
                            return;
                        }
                        const reste = fin - Date.now();
                        p.querySelector("#fz_decSync").textContent = dureeComplete(Math.max(0, Math.ceil(reste / 1000)));
                        if (reste > 0) setTimeout(tick, Math.min(1000, reste));
                        else {
                            synchroEnCours = false;
                            debloquer();
                            p.remove();
                            if (form.isConnected && !btn.disabled) btn.click();
                        }
                    };
                    tick();
                }
                document.getElementById("fz_synchro").addEventListener("click", e => {
                    e.preventDefault();
                    if (enCours || synchroEnCours) return;
                    lancerSynchro(attenteSynchro(trajet));
                });
                document.getElementById("fz_sonder").addEventListener("click", e => {
                    e.preventDefault();
                    if (enCours || synchroEnCours || nbAttaque <= 0) return;
                    const armee = lireArmee();
                    if (armee.some(n => n === null) || Commun.somme(armee) < UNITE_SONDE) return;
                    const lieu = document.getElementById("lieu");
                    if (lieu) lieu.value = 3;
                    const premiere = armee.findIndex(n => n >= UNITE_SONDE);
                    ORDRE_POST.forEach((post, i) => {
                        const el = champUnite(post);
                        if (el) el.value = i === premiere ? UNITE_SONDE : 0;
                    });
                    lancerSynchro(attenteSynchro(trajet));
                });
                var opts = NOMS_METHODE.map(function(n, i){ return "<option value='" + i + "'" + (i == methodeInit ? " selected" : "") + ">" + n + "</option>"; }).join("");
                var fs = document.createElement("fieldset");
                fs.id = "fz_prepaFlood";
                fs.style.textAlign = "center";
                fs.innerHTML = "<legend id='fz_toggleFlood' style='cursor:pointer;user-select:none'>"
                    + "<span class='titre'><span id='fz_flecheFlood'>▶</span> Lanceur de Flood</span></legend>"
                    + "<table id='fz_simulationFlood' cellspacing=0>"
                    + "<tr class='gras' style='font-weight:bold'><td>Etape</td><td>Troupes</td><td>Supp.*</td><td>Mon Terrain</td><td id='fz_nomCible'></td></tr>"
                    + "<tr><td><select id='fz_methodeFlood'>" + opts + "</select></td><td colspan='2'></td>"
                    +   "<td><input type='number' min='0' step='1' inputmode='numeric' id='fz_floodTDCA' value='" + mienTdc + "'/></td>"
                    +   "<td><input type='number' min='0' step='1' inputmode='numeric' id='fz_floodTDCB' value='" + cible.terrain + "'/></td></tr>"
                    + "<tr><td>Antisonde (<span id='fz_pourcent0'>0</span>%)</td><td><input type='number' min='0' step='1' inputmode='numeric' id='fz_floodAntiSonde' value='0'/></td><td></td>"
                    +   "<td id='fz_a0'>" + formater(mienTdc) + "</td><td id='fz_b0'>" + formater(cible.terrain) + "</td></tr>"
                    + "<tr class='gras reduce'><td colspan='3'></td><td><span id='fz_supprimeAttaque' class='fz_lien'>Supprimer une attaque</span></td><td><span id='fz_ajouteAttaque' class='fz_lien'>Ajouter une attaque</span></td></tr>"
                    + "</table>"
                    + "<button id='fz_lanceFlood' type='button' class='fz_btn fz_ok' style='margin-top:15px'>Flooder</button>"
                    + "<p class='reduce' style='text-align:left;font-size:.9em'>* : place les unités restantes sur l'attaque selectionnée.</p>"
                    + "<div id='fz_msgFlood'></div>";
                simulateur.appendChild(fs);
                var contenuFlood = document.createElement("div");
                contenuFlood.id = "fz_contenuFlood";
                contenuFlood.style.display = "none";
                Array.from(fs.children).forEach(function(el) { if (el.tagName !== "LEGEND") { contenuFlood.appendChild(el); } });
                fs.appendChild(contenuFlood);
                document.getElementById("fz_toggleFlood").addEventListener("click", function() { var ouvert = contenuFlood.style.display !== "none"; contenuFlood.style.display = ouvert ? "none" : ""; document.getElementById("fz_flecheFlood").textContent = ouvert ? "▶" : "▼"; });
                document.getElementById("fz_nomCible").textContent = pseudoCible + " (" + dureeComplete(trajet) + ")";
                var table = document.getElementById("fz_simulationFlood");
                const champ = id => document.getElementById(id);
                const nbLignesAttaque = () => table.querySelectorAll("input[id^='fz_attaque']").length;
                const zebre = () => [...table.rows].forEach((tr, i) => tr.classList.toggle("ligne_paire", i % 2 === 0));
                const message = (texte, erreur = false) => {
                    champ("fz_msgFlood").textContent = texte;
                    champ("fz_msgFlood").style.color = erreur ? "#a94442" : "";
                };
                function val(id) {
                    const el = champ(id);
                    if (!el) return 0;
                    if (el.validity?.badInput) return null;
                    return el.value.trim() ? Commun.entierTexte(el.value) : 0;
                }
                const methode = () => Number(champ("fz_methodeFlood").value);
                let etat = null;
                function placesRegulieres() {
                    const anti = val("fz_floodAntiSonde");
                    return Math.max(0, nbAttaque - (anti > 0 ? 1 : 0));
                }
                function ajouterAttaque(sansSimulation = false) {
                    if (enCours || synchroEnCours) return false;
                    const n = nbLignesAttaque() + 1;
                    if (n > placesRegulieres()) {
                        message("Aucune place d’attaque supplémentaire.", true);
                        return false;
                    }
                    const tr = table.insertRow(table.rows.length - 1);
                    tr.innerHTML = "<td>Attaque " + n + " (<span id='fz_pourcent" + n + "'>0</span>%)</td>" + "<td><input type='number' min='0' step='1' inputmode='numeric' value='0' id='fz_attaque" + n + "'/></td>" + "<td><input type='checkbox' id='fz_suppAttaque" + n + "' name='fz_suppAttaque'/></td>" + "<td>" + formater(mienTdc) + "</td><td>" + formater(cible.terrain) + "</td>";
                    zebre();
                    champ("fz_attaque" + n).addEventListener("input", () => preparer());
                    champ("fz_suppAttaque" + n).addEventListener("change", e => {
                        table.querySelectorAll("input[name='fz_suppAttaque']").forEach(c => { if (c !== e.currentTarget) c.checked = false; });
                        preparer();
                    });
                    if (!sansSimulation) preparer();
                    return true;
                }
                function supprimerAttaque(sansSimulation = false) {
                    if (enCours || synchroEnCours) return;
                    const n = nbLignesAttaque();
                    if (!n) return;
                    table.deleteRow(n + 2);
                    zebre();
                    if (!sansSimulation) preparer();
                }
                function actualiserMethode() {
                    const cache = methode() === 1 ? "none" : "";
                    champ("fz_ajouteAttaque").style.display = cache;
                    champ("fz_supprimeAttaque").style.display = cache;
                }
                function preparer() {
                    if (enCours || synchroEnCours) return false;
                    etat = null;
                    champ("fz_lanceFlood").disabled = true;
                    let a = val("fz_floodTDCA"), b = val("fz_floodTDCB");
                    const anti = val("fz_floodAntiSonde");
                    const m = methode();
                    const armee = lireArmee();
                    if ([a, b, anti, ...armee].some(n => n === null) || !a || !b || !Number.isSafeInteger(Commun.somme(armee))) {
                        message("Saisissez des nombres entiers valides.", true);
                        return false;
                    }
                    if (!nbAttaque || !attaqueAutorisee(a, b)) {
                        message(nbAttaque ? "Cible hors de portée." : "Aucune place d’attaque disponible.", true);
                        return false;
                    }
                    const places = Math.max(0, nbAttaque - (Math.min(anti, Commun.somme(armee)) > 0 ? 1 : 0));
                    while (nbLignesAttaque() > places) supprimerAttaque(true);
                    const nombreLignes = nbLignesAttaque();
                    const attaques = [anti, ...Array.from({length: nombreLignes}, (_, i) => val("fz_attaque" + (i + 1)))];
                    if (attaques.some(n => n === null)) {
                        message("Saisissez des effectifs entiers valides.", true);
                        return false;
                    }
                    const coche = table.querySelector("input[name='fz_suppAttaque']:checked");
                    const indSupp = coche ? Number(coche.id.replace("fz_suppAttaque", "")) : -1;
                    const uniforme = attaques[1] ?? 0;
                    const reste = m === 2 || m === 3 ? Math.min(nbAttaque, nombreLignes + (anti > 0 ? 1 : 0)) : nbAttaque;
                    const sim = simulerFlood(armee, a, b, m, attaques, uniforme, reste, indSupp);
                    const nombreVoulu = m === 1 ? sim.length - 1 : Math.max(nombreLignes, sim.length - 1);
                    while (nbLignesAttaque() > nombreVoulu) supprimerAttaque(true);
                    champ("fz_floodAntiSonde").value = sim[0] ?? 0;
                    while (nbLignesAttaque() < nombreVoulu) {
                        if (!ajouterAttaque(true)) {
                            message("Impossible d’afficher toutes les attaques : lancement bloqué.", true);
                            return false;
                        }
                    }
                    const affichage = [sim[0] ?? 0, ...Array.from({length: nbLignesAttaque()}, (_, i) => sim[i + 1] ?? 0)];
                    let total = 0;
                    for (const [i, n] of affichage.entries()) {
                        const prise = n ? Math.min(n, Commun.priseMax(b)) : 0;
                        const pct = Math.round(prise * 100 / b);
                        a += prise;
                        b -= prise;
                        champ("fz_pourcent" + i).textContent = pct;
                        if (i === 0) {
                            champ("fz_a0").textContent = formater(a);
                            champ("fz_b0").textContent = formater(b);
                        } else {
                            champ("fz_attaque" + i).value = n;
                            table.rows[i + 2].cells[3].textContent = formater(a);
                            table.rows[i + 2].cells[4].textContent = formater(b);
                        }
                        if (n) total++;
                    }
                    if (!total || total > nbAttaque) {
                        message(total ? "Nombre d’attaques trop élevé." : "Aucune attaque à lancer.", true);
                        return false;
                    }
                    try {
                        etat = {floods: affichage, rep: CalculFlood.verifierPlan(armee, affichage, val("fz_floodTDCA"), val("fz_floodTDCB"), nbAttaque)};
                        champ("fz_lanceFlood").disabled = false;
                        message(anti !== affichage[0] ? "Antisonde ajustée aux effectifs disponibles." : "");
                        return true;
                    } catch (e) {
                        message(e.message, true);
                        return false;
                    }
                }
                for (let i = 0; i < Math.min(3, placesRegulieres()); i++) ajouterAttaque(true);
                preparer();
                actualiserMethode();
                champ("fz_methodeFlood").addEventListener("change", () => {
                    if (methode() !== 1 && !nbLignesAttaque()) ajouterAttaque(true);
                    preparer();
                    actualiserMethode();
                });
                ["fz_floodTDCA", "fz_floodTDCB", "fz_floodAntiSonde"].forEach(id => champ(id).addEventListener("input", preparer));
                ORDRE_POST.forEach(post => champUnite(post)?.addEventListener("input", preparer));
                champ("fz_ajouteAttaque").addEventListener("click", () => ajouterAttaque());
                champ("fz_supprimeAttaque").addEventListener("click", () => supprimerAttaque());
                const url = location.origin + "/ennemie.php?Attaquer=" + idCible;
                champ("fz_lanceFlood").addEventListener("click", async () => {
                    if (enCours || synchroEnCours || !etat) return;
                    let plan;
                    try {
                        const floods = [val("fz_floodAntiSonde"), ...Array.from({length: nbLignesAttaque()}, (_, i) => val("fz_attaque" + (i + 1)))];
                        const rep = CalculFlood.verifierPlan(lireArmee(), floods, val("fz_floodTDCA"), val("fz_floodTDCB"), nbAttaque);
                        plan = Object.freeze(floods.flatMap((n, i) => n > 0 ? [Object.freeze({ligne: table.rows[i + 2], unites: Object.freeze(rep[i].slice())})] : []));
                    } catch (e) {
                        message(e.message + " Modifiez la simulation avant de lancer.", true);
                        return;
                    }
                    const jeton = Multiflood.lireJeton(document, pseudoCible);
                    if (!jeton) {
                        message("Jeton ou formulaire introuvable. Actualisez la page.", true);
                        return;
                    }
                    enCours = true;
                    bloquer();
                    const resultat = await Multiflood.envoyerPlan(plan, url, pseudoCible, jeton, {
                        avant(i) {
                            if (!form.isConnected || !table.isConnected) throw new Error("Formulaire modifié.");
                            message("Envoi " + (i + 1) + "/" + plan.length + "…");
                        },
                        confirme(i) { plan[i].ligne.classList.add("fz_vert"); }
                    });
                    if (resultat.erreur) {
                        if (resultat.incertain) plan[resultat.confirmes]?.ligne.classList.add("fz_rouge");
                        message(resultat.confirmes + "/" + plan.length + " attaques confirmées. " + resultat.erreur.message + " Aucun nouvel envoi. Vérifiez les attaques en cours puis actualisez la page.", true);
                        console.error("[Fzzz] Multiflood", resultat.erreur);
                    } else {
                        message(resultat.confirmes + "/" + plan.length + " attaques confirmées. Actualisation…");
                        location.reload();
                    }
                });
            }
            pageAttaquer();
        }
        static lireJeton(doc, pseudoCible) {
            const formulaire = doc.querySelector("#formulaireChoixArmee");
            if (!formulaire || formulaire.querySelector("input[name=pseudoCible]")?.value.trim().toLowerCase() !== pseudoCible.trim().toLowerCase()) return null;
            const jeton = formulaire.querySelector("#t") || [...doc.querySelectorAll("#t")].at(-1);
            const nom = jeton?.getAttribute("name");
            const valeur = jeton?.value || jeton?.getAttribute("value");
            return nom && valeur ? {nom, valeur} : null;
        }
        static async documentReponse(url, options) {
            const controleur = new AbortController();
            const delai = setTimeout(() => controleur.abort(), 15000);
            try {
                const r = await fetch(url, {...options, credentials: "same-origin", cache: "no-store", signal: controleur.signal});
                if (!r.ok) throw new Error("HTTP " + r.status);
                return new DOMParser().parseFromString(await r.text(), "text/html");
            } finally {
                clearTimeout(delai);
            }
        }
        static async envoyerPlan(plan, url, pseudoCible, jeton, actions = {}) {
            let confirmes = 0, incertain = false;
            try {
                for (const [i, attaque] of plan.entries()) {
                    actions.avant?.(i);
                    if (!jeton) jeton = this.lireJeton(await this.documentReponse(url, {method: "GET"}), pseudoCible);
                    if (!jeton) throw new Error("Jeton suivant indisponible.");
                    const p = new URLSearchParams();
                    p.set(jeton.nom, jeton.valeur);
                    p.set("ChoixArmee", "1");
                    p.set("lieu", "1");
                    p.set("pseudoCible", pseudoCible);
                    Commun.ORDRE_POST.forEach((post, j) => p.set("unite" + post, attaque.unites[j]));
                    incertain = true;
                    const doc = await this.documentReponse(url, {method: "POST", headers: {"Content-Type": "application/x-www-form-urlencoded"}, body: p.toString()});
                    const centres = [...doc.querySelectorAll("center")];
                    if (!centres.at(-1)?.textContent.includes("Vos troupes sont en marche")) throw new Error("Envoi non confirmé par le jeu.");
                    incertain = false;
                    confirmes++;
                    actions.confirme?.(i);
                    jeton = this.lireJeton(doc, pseudoCible);
                    if (confirmes < plan.length) await new Promise(resolve => setTimeout(resolve, 1000));
                }
                return {confirmes, incertain, erreur: null};
            } catch (e) {
                return {confirmes, incertain, erreur: e instanceof Error ? e : new Error(String(e))};
            }
        }
    }

    class PageAttaquer {
        static init() {
            if (location.hostname !== 's1.fourmizzz.fr' || !Commun.pseudo) return;
            return Routeur.initialiser(Multiflood);
        }
    }

    class SimulationFloods {
        static texteMessage(attaquant, cible, prises) {
            if (!Number.isSafeInteger(cible.id) || cible.id <= 0 || !prises.length) return '';
            const lien = `[url=http://${location.hostname}/ennemie.php?Attaquer=${cible.id}&lieu=1]${cible.pseudo}[/url]`;
            return [`Salut ${attaquant.pseudo},`, '', `Pourrais-tu flooder ${lien} stp`, '', ...prises.map(String)].join('\n');
        }
        static fermer() {
            InterfaceGraphique.supprimerFenetre('fz-simulation-floods');
        }
        static panneau(titre, largeur) {
            this.fermer();
            InterfaceGraphique.init();
            const p = document.createElement('section');
            p.id = 'fz-simulation-floods';
            p.className = 'fz-panneau';
            p.style.maxWidth = largeur + 'px';
            p.setAttribute('role', 'dialog');
            p.setAttribute('aria-label', titre);
            p.innerHTML = '<div class="fz-entete"><div class="fz-titre"></div><button type="button" class="fz-croix-fermeture fz-fermer" aria-label="Fermer" title="Fermer">×</button></div><div class="fz-corps"></div>';
            p.querySelector('.fz-titre').textContent = titre;
            p.querySelector('.fz-fermer').onclick = () => this.fermer();
            document.body.append(p);
            InterfaceGraphique.enregistrerFenetre(p, () => this.fermer());
            p.querySelector('.fz-fermer').focus();
            return p;
        }
        static bouton(parent, titre, action) {
            const b = document.createElement('button');
            b.type = 'button';
            b.className = 'fz-bouton';
            b.textContent = titre;
            b.onclick = action;
            parent.append(b);
            return b;
        }
        static ouvrir(attaquant, joueurs) {
            const p = this.panneau('Floods opti : ' + attaquant.pseudo, 525);
            const corps = p.querySelector('.fz-corps');
            if (!attaquant.tdc) {
                corps.append(' TdC de l’attaquant introuvable.');
                return;
            }
            const cibles = CalculFlood.cibles(joueurs, attaquant);
            const infos = document.createElement('p');
            infos.textContent = `TdC de ${attaquant.pseudo} : ${Commun.fmt(attaquant.tdc)} cm²`;
            corps.append(infos);
            if (!cibles.length) {
                corps.append('Aucun autre membre à portée.');
                return;
            }
            const vitesse = document.createElement('label');
            vitesse.style.cssText = 'display:flex;align-items:center;gap:6px;flex-wrap:wrap;margin:6px 0';
            vitesse.append('VA de l’attaquant :');
            const va = document.createElement('input');
            va.type = 'number';
            va.min = '0';
            va.max = '1000';
            va.step = '1';
            va.value = '0';
            va.style.cssText = 'width:65px;padding:3px;background:var(--fz-saisie);color:var(--fz-texte);border:1px solid var(--fz-bordure);border-radius:4px';
            const indication = document.createElement('small');
            indication.textContent = '(Recherche en cours : calcul provisoire à VA 0)';
            vitesse.append(va, indication);
            corps.append(vitesse);
            const choixCibles = document.createElement('details');
            choixCibles.className = 'fz-detail';
            choixCibles.open = true;
            const resumeCible = document.createElement('summary');
            resumeCible.textContent = 'Choisir une cible';
            choixCibles.append(resumeCible);
            let selection = null;
            let trajetSelection = null;
            const actualiserResume = () => {
                if (selection) resumeCible.textContent = selection.pseudo + ' — ' + Commun.fmt(selection.tdc) + ' cm² — ' + trajetSelection.textContent;
            };
            const choisir = (cible, trajet) => {
                const nouvelleCible = selection !== cible;
                selection = cible;
                trajetSelection = trajet;
                actualiserResume();
                choixCibles.open = false;
                resumeCible.focus({preventScroll: true});
                if (nouvelleCible) afficher(cible);
            };
            const liste = document.createElement('div');
            liste.className = 'fz-table-scroll';
            liste.style.cssText = 'max-height:min(220px,35vh);overflow:auto;border:1px solid var(--fz-bordure);border-radius:5px';
            const tableau = document.createElement('table');
            tableau.style.cssText = 'table-layout:fixed;margin:0';
            tableau.setAttribute('aria-label', 'Cibles à portée');
            const entete = tableau.createTHead();
            const ligneEntete = entete.insertRow();
            for (const [titre, largeur] of [['Cible', '38%'], ['TdC (cm²)', '32%'], ['Trajet', '30%']]) {
                const th = document.createElement('th');
                th.textContent = titre;
                th.scope = 'col';
                th.style.cssText = 'width:' + largeur + ';position:sticky;top:0;background:var(--fz-saisie);z-index:1;white-space:normal';
                ligneEntete.append(th);
            }
            const lignesCibles = tableau.createTBody();
            const trajets = [];
            for (const [i, cible] of cibles.entries()) {
                const tr = lignesCibles.insertRow();
                const cellule = tr.insertCell();
                cellule.style.cssText = 'white-space:normal;overflow-wrap:anywhere';
                const choix = document.createElement('label');
                choix.style.cssText = 'display:flex;gap:5px;align-items:center;cursor:pointer;text-align:left';
                const radio = document.createElement('input');
                radio.type = 'radio';
                radio.name = 'fz-cible-flood';
                radio.value = String(i);
                radio.disabled = !Number.isSafeInteger(cible.id) || cible.id <= 0;
                choix.append(radio, cible.pseudo + (radio.disabled ? ' (ID introuvable)' : ''));
                cellule.append(choix);
                const terrain = tr.insertCell();
                terrain.style.whiteSpace = 'normal';
                terrain.textContent = Commun.fmt(cible.tdc);
                const trajet = tr.insertCell();
                trajet.style.whiteSpace = 'normal';
                trajet.textContent = '…';
                trajets.push({cible, trajet});
                if (!radio.disabled) {
                    tr.style.cursor = 'pointer';
                    tr.onclick = event => {
                        if (!event.target.closest('label, input')) radio.click();
                    };
                    radio.onclick = radio.onchange = () => {
                        if (radio.checked) choisir(cible, trajet);
                    };
                } else tr.style.opacity = '0.65';
            }
            liste.append(tableau);
            choixCibles.append(liste);
            corps.append(choixCibles);
            const resultat = document.createElement('div');
            corps.append(resultat);
            const afficher = cible => {
                resultat.replaceChildren();
                const prises = CalculFlood.simuler(attaquant, cible);
                if (!prises.length) {
                    resultat.textContent = 'Aucune prise possible.';
                    return;
                }
                let a = attaquant.tdc, b = cible.tdc;
                const lignes = prises.map((n, i) => {
                    a += n;
                    b -= n;
                    return `<tr><td>${i + 1}</td><td>${Commun.fmt(n)}</td><td>${Commun.fmt(a)}</td><td>${Commun.fmt(b)}</td></tr>`;
                });
                resultat.innerHTML = InterfaceGraphique.tableau(['Flood', 'Prise (cm²)', 'TdC attaquant', 'TdC cible'], lignes);
                const total = document.createElement('p');
                total.textContent = 'Total : ' + Commun.fmt(Commun.somme(prises)) + ' cm²';
                resultat.append(total);
                const note = document.createElement('p');
                note.className = 'fz-note';
                note.textContent = 'Calcul théorique : les troupes disponibles et le nombre d’attaques simultanées du joueur ne sont pas connus.';
                resultat.append(note);
                const texte = document.createElement('textarea');
                texte.className = 'fz-saisie';
                texte.rows = Math.max(6, prises.length + 4);
                texte.value = this.texteMessage(attaquant, cible, prises);
                texte.setAttribute('aria-label', 'Message à l’attaquant');
                resultat.append(texte);
                const actions = document.createElement('div');
                actions.className = 'fz-actions';
                resultat.append(actions);
                const statut = document.createElement('div');
                statut.className = 'fz-note';
                resultat.append(statut);
                this.bouton(actions, 'Copier le message', () => this.copier(texte, statut));
                this.bouton(actions, 'Envoyer par message', () => PageMessagerie.ouvrirMessage(attaquant, texte.value, statut));
            };
            const positions = new Map();
            const positionValide = position => position && Number.isFinite(position.x) && Number.isFinite(position.y);
            const majTrajets = () => {
                if (!p.isConnected) return;
                const niveau = va.valueAsNumber;
                const origine = positions.get(attaquant.pseudo);
                for (const {cible, trajet} of trajets) {
                    const destination = positions.get(cible.pseudo);
                    trajet.textContent = Number.isSafeInteger(niveau) && niveau >= 0 && niveau <= 1000 && positionValide(origine) && positionValide(destination)
                        ? Commun.duree(CalculFlood.tempsTrajet(niveau, origine, destination), 'horloge')
                        : '—';
                }
                actualiserResume();
            };
            let vaSaisie = false;
            va.oninput = () => {
                vaSaisie = true;
                indication.textContent = Number.isSafeInteger(va.valueAsNumber) && va.valueAsNumber >= 0 && va.valueAsNumber <= 1000 ? '' : 'Niveau invalide';
                majTrajets();
            };
            const relever = async joueur => {
                try {
                    const position = await DonneesJoueur.coordonnees(joueur.pseudo);
                    if (positionValide(position)) positions.set(joueur.pseudo, position);
                } catch (e) {}
            };
            Promise.all([relever(attaquant), ...cibles.filter(c => Number.isSafeInteger(c.id) && c.id > 0).map(relever)]).then(majTrajets);
            DonneesJoueur.lireVAConnue(attaquant.pseudo).then(observation => {
                if (!p.isConnected || vaSaisie) return;
                if (!observation) {
                    indication.textContent = '(VA inconnue : 0 par défaut)';
                    return;
                }
                va.value = String(observation.niveau);
                indication.textContent = observation.source === 'base' ? '(Dernière VA connue en base)' : '(laboratoire)';
                majTrajets();
            }).catch(() => {
                if (p.isConnected && !vaSaisie) indication.textContent = '(Base inaccessible : VA 0 par défaut)';
            });
        }
        static async copier(texte, statut) {
            try {
                await navigator.clipboard.writeText(texte.value);
                statut.textContent = 'Message copié.';
            } catch (e) {
                texte.focus();
                texte.select();
                statut.textContent = document.execCommand('copy') ? 'Message copié.' : 'Sélectionnez et copiez le texte.';
            }
        }
    }

    class PageMembres {
        static init() {
            Routeur.initialiser(this, () => this.installerMenu());
            Routeur.initialiser(Chasseurs);
        }
        static installerMenu() {
            if (location.hostname !== 's1.fourmizzz.fr') return;
            if (location.pathname.toLowerCase() !== '/alliance.php' || !new URLSearchParams(location.search).has('Membres')) return;
            if (this.initialisee) return;
            this.initialisee = true;
            document.addEventListener('click', e => {
                if (e.button !== 0 || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey || e.defaultPrevented) return;
                const lien = e.target.closest?.('#tabMembresAlliance a[href]');
                if (!lien || !DonneesAlliance.pseudoLien(lien)) return;
                e.preventDefault();
                this.ouvrir(lien, e.detail ? {x: e.clientX, y: e.clientY} : null).catch(e => console.error('[Fzzz] PageMembres', e));
            });
        }
        static fermer() {
            this.ouverture = null;
            InterfaceGraphique.supprimerFenetre('fz-page-membres');
        }
        static styleMenu() {
            if (document.getElementById('fz-style-menu-membres')) return;
            const style = document.createElement('style');
            style.id = 'fz-style-menu-membres';
            style.textContent = `
                .fz-menu-membres { position: fixed; box-sizing: border-box; z-index: 2147483647; width: max-content; max-width: calc(100vw - 16px); max-height: calc(100vh - 16px); overflow: auto; padding: 5px 8px; border: 1px solid var(--fz-bordure); border-radius: 6px; background: var(--fz-saisie); box-shadow: 0 3px 12px #0005; color: var(--fz-texte); font: 13px/1.35 Arial, sans-serif; text-align: left; }
                .fz-menu-membres > a:not(.fz-croix-fermeture) { display: block; padding: 3px 5px; background: transparent; color: var(--fz-texte); text-decoration: underline; overflow-wrap: anywhere; }
                .fz-menu-membres > a:not(.fz-croix-fermeture):hover, .fz-menu-membres > a:not(.fz-croix-fermeture):focus-visible { color: #854200; }
                .fz-menu-membres > a.fz-menu-pseudo { font-weight: 700; padding-right: 31px; }
                .fz-menu-membres > .fz-croix-fermeture { position: absolute; top: 3px; right: 4px; width: 23px; height: 23px; font-size: 23px; }
            `;
            document.head.append(style);
        }
        static positionnerMenu(menu, point) {
            const v = window.visualViewport;
            const gauche = (v?.offsetLeft || 0) + 8;
            const haut = (v?.offsetTop || 0) + 8;
            const droite = gauche + Math.max(0, (v?.width || document.documentElement.clientWidth) - 16);
            const bas = haut + Math.max(0, (v?.height || document.documentElement.clientHeight) - 16);
            menu.style.maxWidth = Math.max(0, droite - gauche) + 'px';
            menu.style.maxHeight = Math.max(0, bas - haut) + 'px';
            const {width: largeur, height: hauteur} = menu.getBoundingClientRect();
            const borner = (n, min, max) => Math.min(Math.max(min, max), Math.max(min, n));
            const x = borner(point.x, gauche, droite);
            const y = borner(point.y, haut, bas);
            const marge = 8;
            const alignerX = borner(x - largeur / 2, gauche, droite - largeur);
            const alignerY = borner(y - hauteur / 2, haut, bas - hauteur);
            const positions = [
                [x + marge, alignerY],
                [x - largeur - marge, alignerY],
                [alignerX, y + marge],
                [alignerX, y - hauteur - marge]
            ];
            const [px, py] = positions.find(([a, b]) => a >= gauche && a + largeur <= droite && b >= haut && b + hauteur <= bas) || positions[0];
            menu.style.left = borner(px, gauche, droite - largeur) + 'px';
            menu.style.top = borner(py, haut, bas - hauteur) + 'px';
        }
        static async ouvrir(lien, point = null) {
            this.fermer();
            const ouverture = this.ouverture = Symbol();
            await ReferentielJoueurs.assurer();
            if (this.ouverture !== ouverture || !lien.isConnected) return;
            InterfaceGraphique.init();
            this.styleMenu();
            const pseudo = DonneesAlliance.pseudoLien(lien);
            const joueurs = DonneesAlliance.membres(lien.closest('table'));
            const attaquant = joueurs.find(j => j.pseudo === pseudo) || {pseudo, lien: lien.href};
            const rect = lien.getBoundingClientRect();
            point ??= {x: rect.left + rect.width / 2, y: rect.top + rect.height / 2};
            const menu = document.createElement('nav');
            menu.id = 'fz-page-membres';
            menu.className = 'fz-menu-membres';
            menu.setAttribute('aria-label', 'Actions pour ' + pseudo);
            menu.style.visibility = 'hidden';
            const profil = document.createElement('a');
            profil.className = 'fz-menu-pseudo';
            profil.href = lien.href;
            profil.textContent = pseudo;
            const croix = document.createElement('a');
            croix.className = 'fz-croix-fermeture';
            croix.href = '#';
            croix.setAttribute('aria-label', 'Fermer');
            croix.title = 'Fermer';
            croix.textContent = '×';
            croix.onclick = event => { event.preventDefault(); this.fermer(); if (lien.isConnected) lien.focus({preventScroll: true}); };
            const message = document.createElement('a');
            message.href = '#';
            message.textContent = 'Envoyer un message';
            const floods = document.createElement('a');
            message.href = PageMessagerie.lienEcriture(pseudo);
            floods.textContent = 'Floods opti';
            floods.onclick = event => {
                event.preventDefault();
                this.fermer();
                SimulationFloods.ouvrir(attaquant, joueurs);
            };
            menu.append(profil, croix, message);
            const id = attaquant.id ?? ReferentielJoueurs.obtenir(pseudo)?.id;
            if (Number.isSafeInteger(id) && id > 0) {
                const convoi = document.createElement('a');
                convoi.href = '/commerce.php?ID=' + id;
                convoi.textContent = 'Envoyer un convoi';
                menu.append(convoi);
            }
            menu.append(floods);
            document.body.append(menu);
            this.positionnerMenu(menu, point);
            menu.style.visibility = '';
            InterfaceGraphique.enregistrerFenetre(menu, raison => {
                this.fermer();
                if (raison === 'escape' && lien.isConnected) lien.focus({preventScroll: true});
            }, lien);
            profil.focus({preventScroll: true});
            if (!this.redimensionnementMenu) {
                this.redimensionnementMenu = true;
                const repositionner = () => {
                    const actif = document.querySelector('#fz-page-membres.fz-menu-membres');
                    if (!actif) return;
                    this.positionnerMenu(actif, this.pointMenu);
                };
                window.addEventListener('resize', repositionner);
                window.visualViewport?.addEventListener('resize', repositionner);
                window.visualViewport?.addEventListener('scroll', repositionner);
            }
            this.pointMenu = point;
        }
    }

    class PageMessagerie {
        static BROUILLON = 'fz_floods_brouillon';
        static init() {
            if (location.hostname === 's1.fourmizzz.fr') Routeur.initialiser(this, () => this.reprendreBrouillon());
            if (typeof AnalyseChasse !== 'undefined') Routeur.initialiser(AnalyseChasse);
        }
        static clePseudo(pseudo) {
            return typeof pseudo === 'string' ? pseudo.trim().toLowerCase() : '';
        }
        static normaliserDestinataires(destinataires) {
            const liste = Array.isArray(destinataires) ? destinataires : [destinataires];
            const uniques = new Map();
            for (const destinataire of liste) {
                const pseudo = typeof destinataire === 'string' ? destinataire.trim() : destinataire?.pseudo?.trim();
                const cle = this.clePseudo(pseudo);
                if (!cle) throw new Error('Destinataire invalide.');
                if (!uniques.has(cle)) uniques.set(cle, pseudo);
            }
            if (!uniques.size) throw new Error('Aucun destinataire.');
            return [...uniques.values()];
        }
        static lienEcriture(destinataires) {
            const liste = this.normaliserDestinataires(destinataires);
            return '/messagerie.php?defaut=Ecrire' + (liste.length === 1 ? '&destinataire=' + encodeURIComponent(liste[0]) : '');
        }
        static ouvrirMessage(destinataires, message, statut, objet = message ? 'Floods' : '') {
            if (this.messageEnCours) return;
            try {
                const liste = this.normaliserDestinataires(destinataires);
                sessionStorage.setItem(this.BROUILLON, JSON.stringify({
                    destinataires: liste,
                    objet: String(objet ?? ''),
                    texte: String(message ?? ''),
                    date: Date.now()
                }));
                this.messageEnCours = true;
                if (statut) statut.textContent = 'Ouverture de la messagerie…';
                location.assign(this.lienEcriture(liste));
            } catch (e) {
                this.messageEnCours = false;
                if (statut) statut.textContent = 'Messagerie indisponible : ' + e.message;
            }
        }
        static attendre(condition, delai = 6000) {
            return new Promise(resolve => {
                const debut = Date.now();
                const verifier = () => {
                    let valeur;
                    try {
                        valeur = condition();
                    } catch (e) {
                        resolve(null);
                        return;
                    }
                    if (valeur || Date.now() - debut >= delai) resolve(valeur || null);
                    else setTimeout(verifier, 100);
                };
                verifier();
            });
        }
        static lireDestinataires() {
            return [...document.querySelectorAll('#destinataires_valides .pseudo_destinataire_valide')].map(el => this.clePseudo(el.textContent));
        }
        static destinatairesConformes(pseudos) {
            const attendus = new Set(pseudos.map(p => this.clePseudo(p)));
            const presents = this.lireDestinataires();
            return presents.length === attendus.size && new Set(presents).size === attendus.size && presents.every(p => attendus.has(p));
        }
        static async retirerAutres(pseudos) {
            const conserver = new Set(pseudos.map(p => this.clePseudo(p)));
            for (const d of document.querySelectorAll('#destinataires_valides .destinataire_valide')) {
                const cle = this.clePseudo(d.querySelector('.pseudo_destinataire_valide')?.textContent);
                if (!conserver.has(cle)) d.querySelector('.retirer_dest')?.click();
            }
            if (!await this.attendre(() => this.lireDestinataires().every(p => conserver.has(p)), 3000)) throw new Error('Impossible de retirer les autres destinataires.');
        }
        static suggestionsExactes(jq, instance, pseudo) {
            const menu = instance?.menu?.element;
            if (!menu?.is(':visible')) return [];
            const cle = this.clePseudo(pseudo);
            return Array.from(menu.find('li')).filter(el => {
                const item = jq.data(el, 'ui-autocomplete-item') || jq.data(el, 'item.autocomplete');
                const valeur = item?.value ?? item?.label ?? el.textContent;
                return this.clePseudo(valeur) === cle;
            });
        }
        static async ajouterDestinataire(pseudo, input) {
            const cle = this.clePseudo(pseudo);
            if (this.lireDestinataires().includes(cle)) return true;
            const jq = typeof unsafeWindow !== 'undefined' ? unsafeWindow.jQuery : window.jQuery;
            if (!input?.isConnected || typeof jq !== 'function') return false;
            const saisie = jq(input);
            if (typeof saisie.autocomplete !== 'function') return false;
            let instance = saisie.data('ui-autocomplete') || saisie.data('autocomplete');
            if (!instance) {
                try { instance = saisie.autocomplete('instance'); } catch (e) {}
            }
            if (!instance) return false;
            input.focus();
            input.value = pseudo;
            saisie.autocomplete('search', pseudo);
            const suggestion = await this.attendre(() => {
                const exactes = this.suggestionsExactes(jq, instance, pseudo);
                return exactes.length === 1 ? exactes[0] : null;
            }, 5000);
            if (!suggestion) return false;
            const item = suggestion.querySelector('.ui-menu-item-wrapper, a') || suggestion;
            const exactes = this.suggestionsExactes(jq, instance, pseudo);
            if (exactes.length !== 1 || exactes[0] !== suggestion || !suggestion.isConnected) return false;
            jq(item).trigger('mouseenter').trigger('click');
            return !!await this.attendre(() => this.lireDestinataires().includes(cle), 3000);
        }
        static champsEcriture() {
            const objet = document.getElementById('objet');
            const message = document.getElementById('message_envoi');
            const destinataire = document.getElementById('destinataire');
            const liste = document.getElementById('destinataires_valides');
            if (!objet?.getClientRects().length || !message?.getClientRects().length || !destinataire || !liste) return null;
            return {objet, message, destinataire, liste};
        }
        static viderChamps(champs) {
            champs.destinataire.value = '';
            for (const id of ['menu_amis', 'menu_groupes_amis']) {
                const menu = document.getElementById(id);
                if (menu) menu.value = '';
            }
            const separer = document.getElementById('separer_conversations');
            if (separer) separer.checked = false;
            champs.objet.value = '';
            champs.message.value = '';
        }
        static afficherErreur(message) {
            let statut = document.getElementById('fz-messagerie-statut');
            if (!statut) {
                statut = document.createElement('p');
                statut.id = 'fz-messagerie-statut';
                statut.setAttribute('role', 'alert');
                statut.style.cssText = 'color:#a94442;font-weight:bold';
                const objet = document.getElementById('objet');
                if (objet) objet.insertAdjacentElement('beforebegin', statut);
                else (document.getElementById('centre') || document.body).prepend(statut);
            }
            statut.textContent = message;
        }
        static async reprendreBrouillon() {
            if (this.brouillonEnCours) return;
            this.brouillonEnCours = true;
            try {
                const brouillon = JSON.parse(sessionStorage.getItem(this.BROUILLON));
                if (!brouillon || typeof brouillon.texte !== 'string') return;
                if (!Number.isFinite(brouillon.date) || Math.abs(Date.now() - brouillon.date) > 1800000) {
                    sessionStorage.removeItem(this.BROUILLON);
                    return;
                }
                const liste = this.normaliserDestinataires(brouillon.destinataires ?? brouillon.pseudo);
                const params = new URLSearchParams(location.search);
                if (params.get('defaut')?.toLowerCase() !== 'ecrire') return;
                const individuel = liste.length === 1;
                if (individuel ? this.clePseudo(params.get('destinataire')) !== this.clePseudo(liste[0]) : params.has('destinataire')) return;
                const champs = await this.attendre(() => this.champsEcriture(), 10000);
                if (!champs) throw new Error('Formulaire introuvable.');
                if (individuel) {
                    if (!await this.attendre(() => this.lireDestinataires().includes(this.clePseudo(liste[0])), 10000)) throw new Error('Destinataire non validé par le lien direct.');
                    await this.retirerAutres(liste);
                    this.viderChamps(champs);
                } else {
                    await this.retirerAutres([]);
                    this.viderChamps(champs);
                    for (const pseudo of liste) {
                        if (!champs.destinataire.isConnected || !await this.ajouterDestinataire(pseudo, champs.destinataire)) throw new Error('Destinataire non validé par l’autocomplétion : ' + pseudo);
                    }
                    champs.destinataire.value = '';
                }
                if (!this.destinatairesConformes(liste)) throw new Error('Destinataires incorrects ou incomplets.');
                if (!Object.values(champs).every(el => el.isConnected)) throw new Error('Formulaire modifié.');
                champs.objet.value = typeof brouillon.objet === 'string' ? brouillon.objet : 'Floods';
                champs.message.value = brouillon.texte;
                for (const champ of [champs.objet, champs.message]) {
                    champ.dispatchEvent(new Event('input', {bubbles: true}));
                    champ.dispatchEvent(new Event('change', {bubbles: true}));
                }
                if (!this.destinatairesConformes(liste)) {
                    champs.objet.value = '';
                    champs.message.value = '';
                    throw new Error('Destinataires modifiés pendant le préremplissage.');
                }
                sessionStorage.removeItem(this.BROUILLON);
                document.getElementById('fz-messagerie-statut')?.remove();
                champs.message.focus();
            } catch (e) {
                this.afficherErreur('Brouillon : ' + e.message + ' Vérifiez la messagerie puis actualisez la page pour réessayer.');
                console.error('[Fzzz] Messagerie :', e);
            } finally {
                this.brouillonEnCours = false;
            }
        }
    }

    class ChaineTdc {
        static ID_SUJET = '404937';
        static SEUIL_MIGRATION = 0.6;
        static JOURS_PRIORITE = 14;

        static signature(e) {
            return `${this.cle(e)}|${e.quantite}`;
        }
        static clePseudo(pseudo) {
            return String(pseudo || '').trim().toLowerCase();
        }

        static normaliser(texte) {
            return String(texte || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
        }

        static dateValide(annee, mois, jour, heure = 0, minute = 0) {
            if (annee < 100) annee += 2000;
            const date = new Date(annee, mois - 1, jour, heure, minute);
            return date.getFullYear() === annee && date.getMonth() === mois - 1 && date.getDate() === jour
                && date.getHours() === heure && date.getMinutes() === minute ? date : null;
        }

        static dateTexte(texte, reference, futur = true) {
            const m = String(texte || '').match(/^(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?$/);
            if (!m) return null;
            const [, j, mois, annee] = m;
            const an = annee ? Number(annee) : reference.getFullYear();
            let date = this.dateValide(an, Number(mois), Number(j));
            const jourRef = new Date(reference.getFullYear(), reference.getMonth(), reference.getDate());
            if (!annee && date && futur && date < jourRef) date = this.dateValide(an + 1, Number(mois), Number(j));
            if (!annee && date && !futur && date > jourRef) date = this.dateValide(an - 1, Number(mois), Number(j));
            return date;
        }

        static formaterDate(date) {
            return [date.getDate(), date.getMonth() + 1, date.getFullYear() % 100].map(n => String(n).padStart(2, '0')).join('/');
        }

        static mois(texte) {
            const s = this.normaliser(texte).replace(/\./g, '');
            const noms = [/^(jan|janv|janvier)$/, /^(fev|fevr|fevrier)$/, /^(mar|mars)$/, /^(avr|avri|avril)$/, /^mai$/, /^(jun|juin)$/, /^(jul|jui|juil|juillet)$/, /^aout$/, /^(sep|sept|septembre)$/, /^(oct|octobre)$/, /^(nov|novembre)$/, /^(dec|decembre)$/];
            return noms.findIndex(re => re.test(s)) + 1;
        }

        static datePost(texte, maintenant) {
            const s = this.normaliser(texte).replace(/\u00a0/g, ' ');
            const heure = s.match(/\b(\d{1,2})h(\d{2})\b/);
            if (!heure) return null;
            const h = Number(heure[1]), min = Number(heure[2]);
            const numerique = s.match(/\b(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?/);
            const litterale = s.match(/\b(\d{1,2})\s+([a-z]+)\.?(?:\s+(\d{4}|\d{2})(?!\d|h))?/);
            let j, m, an;
            if (numerique) { j = +numerique[1]; m = +numerique[2]; an = numerique[3]; }
            else if (litterale && this.mois(litterale[2])) { j = +litterale[1]; m = this.mois(litterale[2]); an = litterale[3]; }
            else if (/\bhier\b|aujourd['’]hui/.test(s) || /^\s*\d{1,2}h\d{2}\s*$/.test(s)) {
                const d = new Date(maintenant);
                if (/\bhier\b/.test(s)) d.setDate(d.getDate() - 1);
                return this.dateValide(d.getFullYear(), d.getMonth() + 1, d.getDate(), h, min);
            } else return null;
            let date = this.dateValide(an ? +an : maintenant.getFullYear(), m, j, h, min);
            if (!an && date && date > maintenant.getTime() + 300000) date = this.dateValide(maintenant.getFullYear() - 1, m, j, h, min);
            return date;
        }

        static nombre(texte) {
            const n = Commun.terrain(texte);
            return n > 0 ? n : null;
        }
        static formaterNombre(n) {
            return n.toLocaleString('fr-FR').replace(/[\u202f\u00a0]/g, ' ');
        }

        static htmlVersBBCode(element) {
            const convertir = node => {
                if (node.nodeType === 3) return node.nodeValue.replace(/[\r\n\t]+/g, ' ').replace(/\u00a0/g, ' ');
                if (node.nodeType !== 1) return '';
                const tag = node.tagName.toLowerCase();
                if (tag === 'br') return '\n';
                if (['script', 'style', 'textarea', 'button', 'input'].includes(tag)) return '';
                if (tag === 'a' && node.getAttribute('href') === '#' && node.querySelector('img[src="images/crayon.gif"]')) return '';
                const texte = Array.from(node.childNodes, convertir).join('');
                if (tag === 'b' || tag === 'strong') return `[b]${texte}[/b]`;
                if (tag === 'i' || tag === 'em') return `[i]${texte}[/i]`;
                if (tag === 'u') return `[u]${texte}[/u]`;
                if (tag === 'a' && node.getAttribute('href')) return `[url=${node.getAttribute('href')}]${texte}[/url]`;
                if (tag === 'img' && node.getAttribute('src')) return `[img]${node.getAttribute('src')}[/img]`;
                if (tag === 'font' && node.getAttribute('color')) return `[color=${node.getAttribute('color')}]${texte}[/color]`;
                if (tag === 'span' && node.style.color) return `[color=${node.style.color}]${texte}[/color]`;
                if (tag === 'center') return `[center]${texte}[/center]`;
                if (['p', 'div', 'li'].includes(tag)) return `${texte}\n`;
                return texte;
            };
            return Array.from(element.childNodes, convertir).join('').replace(/\r/g, '');
        }

        static ligneSimple(ligne) {
            return String(ligne || '').replace(/\[\/?(?:b|i|u|color|url|center)(?:=[^\]]*)?\]/gi, '').replace(/[\u00a0\u202f]/g, ' ').trim();
        }

        static lireLigne(ligne, reference, bloc) {
            const texte = this.ligneSimple(ligne);
            const m = texte.match(/^\s*(⬆️?|↑)?\s*([^:]+?)\s*:\s*([\d.,\s]+(?:[kmgt])?)\s*cm(?:²|2)\s+le\s+(\d{1,2}\/\d{1,2}(?:\/\d{2,4})?)\s*$/i)
                || texte.match(/^\s*(⬆️?|↑)?\s*([\wÀ-ÿ'’-]+)\s+([\d.,\s]+(?:[kmgt])?)\s*cm(?:²|2)\s+le\s+(\d{1,2}\/\d{1,2}(?:\/\d{2,4})?)\s*$/i);
            if (!m) return null;
            const quantite = this.nombre(m[3]);
            const date = this.dateTexte(m[4], reference, bloc === 'file');
            if (!quantite || !date) return null;
            return { pseudo: m[2].trim(), quantite, date, fleche: !!m[1], bloc };
        }

        static cle(entree) {
            return `${this.clePseudo(entree.pseudo)}|${this.formaterDate(entree.date)}`;
        }

        static parserSource(message, maintenant) {
            const lignes = this.htmlVersBBCode(message).split('\n').map(l => l.trim());
            const marqueurs = lignes.map(l => this.normaliser(this.ligneSimple(l)));
            const ch = marqueurs.findIndex(l => /^[^a-z]*chasseurs\b/.test(l));
            const ph = marqueurs.findIndex(l => /^[^a-z]*passeurs? haut\b/.test(l));
            const pb = marqueurs.findIndex(l => /^[^a-z]*passeurs? bas\b/.test(l));
            const floodez = marqueurs.findIndex(l => l.includes('floodez les personnes au-dessus de vous'));
            const retours = marqueurs.findIndex(l => /^[^a-z]*retours? postes\b/.test(l));
            const historique = marqueurs.findIndex(l => /^historique\b/.test(l));
            if (!(ch >= 0 && ch < ph && ph < pb && pb < floodez)) return null;
            if (retours >= 0 && retours <= floodez) return null;
            if (historique >= 0 && historique <= floodez) return null;
            if (retours >= 0 && historique >= 0 && retours >= historique) return null;
            const finTransition = Math.min(
                retours < 0 ? lignes.length : retours,
                historique < 0 ? lignes.length : historique
            );
            const reference = this.infosPost(message, maintenant)?.dateEnvoi || maintenant;
            const debut = lignes.findIndex((l, i) => i > pb && i < floodez && this.lireLigne(l, reference, 'file'));
            const debutChasses = debut < 0 ? floodez : debut;
            const roles = (a, b) => [this.ligneSimple(lignes[a]).replace(/^.*?\b(?:chasseurs|passeurs? (?:haut|bas))\b\s*:?\s*/i, ''), ...lignes.slice(a + 1, b).map(l => this.ligneSimple(l))]
                .flatMap(l => l.split(/[,;|]/)).map(l => l.trim()).filter(Boolean);
            const extraire = (a, b, bloc) => {
                const resultats = [];
                for (const ligne of lignes.slice(a, b)) {
                    if (!this.ligneSimple(ligne)) continue;
                    const entree = this.lireLigne(ligne, reference, bloc);
                    if (!entree) throw new Error(`Ligne non reconnue dans ${bloc} : ${this.ligneSimple(ligne)}`);
                    resultats.push(entree);
                }
                return resultats;
            };
            return {
                roles: { chasseurs: roles(ch, ph), passeursHaut: roles(ph, pb), passeursBas: roles(pb, debutChasses) },
                prefixe: lignes.slice(0, debutChasses),
                transition: lignes.slice(floodez, finTransition),
                file: extraire(debutChasses, floodez, 'file'),
                retours: retours < 0 ? [] : extraire(retours + 1, historique < 0 ? lignes.length : historique, 'retours'),
                historique: historique < 0 ? [] : extraire(historique + 1, lignes.length, 'historique')
            };
        }

        static infosPost(message, maintenant) {
            const auteur = message.previousElementSibling;
            if (!auteur?.classList.contains('auteurForum')) return null;
            const pseudo = auteur.querySelector('a[href*="Pseudo="], a')?.textContent.trim();
            if (!pseudo) return null;
            const dateEnvoi = this.datePost(auteur.querySelector('span')?.textContent || auteur.textContent, maintenant);
            return { pseudo, dateEnvoi };
        }

        static textePost(message) {
            const copie = message.cloneNode(true);
            for (const br of copie.querySelectorAll('br')) br.replaceWith('\n');
            for (const bloc of copie.querySelectorAll('p, div, li')) bloc.append('\n');
            return copie.textContent || '';
        }

        static extraireRetour(texte) {
            const s = this.normaliser(texte);
            return /\brentre(?:e|es|s)?\b/.test(s) || s.includes('vos chasseuses ont conquis');
        }

        static quantiteAnnonce(texte) {
            const s = String(texte).replace(/[\u00a0\u202f]/g, ' ').replace(/\s+/g, ' ').trim();
            const suffixe = s.match(/(?:^|[^\w])((?:\d+(?:[.,]\d+)?)\s*[kmgt])\b/i);
            if (suffixe) return this.nombre(suffixe[1]);
            const produit = s.match(/chasses?\s+lanc[ée]es?\s*:?\s*(\d+)\s*[x×*]\s*(\d{1,3}(?: \d{3})+|\d+)/i);
            if (produit) {
                const n = Number(produit[1]) * this.nombre(produit[2]);
                if (Number.isSafeInteger(n) && n > 0) return n;
            }
            const egal = s.match(/=\s*(\d{1,3}(?: \d{3})+|\d+)(?![\d])/);
            if (egal) return this.nombre(egal[1]);
            const quantites = [...s.matchAll(/(?:^|[^\d])(\d{1,3}(?: \d{3})+|\d+)\s*cm(?:²|2)?(?=\s|$|[.,;])/gi)].map(m => this.nombre(m[1])).filter(Boolean);
            if (quantites.length) return Math.max(...quantites);
            const brut = s.match(/(?:^|\s)(\d{1,3}(?: \d{3})+|\d+)\s+(?:le\s+|retour\s+(?:le\s+)?|dans\s+|$)/i)
                || s.match(/chasses?\s+lanc[ée]es?\s*:?\s*(\d{1,3}(?: \d{3})+|\d+)(?=\s|$)/i)
                || s.match(/(?:^|\s)(\d{1,3}(?: \d{3})+|\d{7,})(?=\s|$)/);
            return brut ? this.nombre(brut[1]) : null;
        }

        static quantiteRetour(texte) {
            const s = String(texte).replace(/[\u00a0\u202f]/g, ' ').replace(/\s+/g, ' ');
            const m = s.match(/(?:^|\s)(\d+(?:[.,]\d+)?\s*[kmgt])\b/i)
                || s.match(/(?:^|\s)(\d{1,3}(?: \d{3})+|\d{7,})(?!\d)/);
            return m ? this.nombre(m[1]) : null;
        }

        static lancement(texte, dateEnvoi, maintenant) {
            if (this.extraireRetour(texte)) return null;
            const s = this.normaliser(texte).replace(/\s+/g, ' ');
            if (!/chasse|lanc|cm|en cours|retour|\bdans\s+\d+\s*j|\d\s*[kmgt]\b|\d{7,}|\d{1,3}(?: \d{3})+|\d+\s+le\s+\d{1,2}\//.test(s)) return null;
            let date = null;
            const relative = s.match(/\bdans\s+(\d+)\s*(?:j|jours?)\b/);
            if (relative && dateEnvoi) {
                date = new Date(dateEnvoi.getFullYear(), dateEnvoi.getMonth(), dateEnvoi.getDate());
                date.setDate(date.getDate() + Number(relative[1]));
            }
            const explicite = s.match(/(?:arrivee?\s*:?\s*|retour\s+(?:le\s+)?|\ble\s+)(\d{1,2}\/\d{1,2}(?:\/\d{2,4})?)/);
            const dates = [...s.matchAll(/\b\d{1,2}\/\d{1,2}(?:\/\d{2,4})?\b/g)];
            if (explicite) {
                date = this.dateTexte(explicite[1], dateEnvoi || maintenant);
                if (!date) return null;
            }
            if (!explicite) {
                const retour = s.match(/(?:\barrivee?\s*:?\s*|\bretour\s+(?:le\s+)?|\ble\s+)(\d{1,2})\s+([a-z]+)\.?(?:\s+(\d{4}))?/);
                const mois = retour && this.mois(retour[2]) ? retour : !date ? [...s.matchAll(/\b(\d{1,2})\s+([a-z]+)\.?(?:\s+(\d{4}))?/g)].find(m => this.mois(m[2])) : null;
                if (mois) {
                    date = this.dateTexte(`${mois[1]}/${this.mois(mois[2])}${mois[3] ? '/' + mois[3] : ''}`, dateEnvoi || maintenant);
                    if (!date) return null;
                }
            }
            if (!date && dates.length) date = this.dateTexte(dates.at(-1)[0], dateEnvoi || maintenant);
            const quantite = this.quantiteAnnonce(texte);
            return quantite && date && Number.isFinite(date.getTime()) ? { quantite, date } : null;
        }

        static analyser(messages, terrainMap = new Map(), maintenant = new Date()) {
            const liste = Array.from(messages);
            let source, indexSource = -1;
            for (let i = liste.length - 1; i >= 0; i--) {
                source = this.parserSource(liste[i], maintenant);
                if (source) { indexSource = i; break; }
            }
            if (!source) throw new Error('Récapitulatif de la chaîne TdC introuvable.');
            const etat = new Map();
            const changements = { lancements: 0, retours: 0, migrations: 0, doublons: 0, archives: 0 };
            // Pour une même chasse, conserver l'état le plus avancé.
            for (const bloc of ['historique', 'retours', 'file']) {
                for (const entree of source[bloc]) {
                    const cle = this.cle(entree);
                    if (etat.has(cle)) changements.doublons++;
                    else etat.set(cle, { ...entree });
                }
            }
            const joueurs = pseudo => [...etat.values()].filter(e => this.clePseudo(e.pseudo) === this.clePseudo(pseudo));
            const autorises = new Set(Object.values(source.roles).flat().map(p => this.clePseudo(p)));
            for (const message of liste.slice(indexSource + 1)) {
                const infos = this.infosPost(message, maintenant);
                if (!infos) continue;
                const { pseudo, dateEnvoi } = infos;
                const entrees = joueurs(pseudo);
                if (!autorises.has(this.clePseudo(pseudo)) && !entrees.length) continue;
                const texte = this.textePost(message);
                const actifs = entrees.filter(e => e.bloc === 'file');
                const explicite = this.extraireRetour(texte);
                const lancement = explicite ? null : this.lancement(texte, dateEnvoi, maintenant);
                if (explicite || (actifs.length && !lancement && this.quantiteRetour(texte))) {
                    // Quantité et date initiales conservées. Retour déjà prioritaire : rien à faire.
                    for (const e of actifs) { e.bloc = 'retours'; changements.retours++; }
                    continue;
                }
                if (!lancement) continue;
                const entree = { pseudo, ...lancement, fleche: true, bloc: 'file' };
                const cle = this.cle(entree);
                if (etat.has(cle)) continue;
                for (const e of entrees.filter(e => e.bloc === 'retours')) { e.bloc = 'historique'; changements.archives++; }
                etat.set(cle, entree);
                changements.lancements++;
            }
            const seuil = new Date(maintenant.getTime() - this.JOURS_PRIORITE * 86400000);
            for (const e of etat.values()) {
                // Archiver les retours déjà présents, pas ceux détectés au cours de cette analyse.
                if (e.bloc === 'retours' && e.date < seuil && source.retours.some(r => this.cle(r) === this.cle(e))) {
                    e.bloc = 'historique'; changements.archives++;
                }
                if (e.bloc !== 'file' || e.date >= maintenant) continue;
                const terrain = terrainMap.get(this.clePseudo(e.pseudo));
                if (Number.isFinite(terrain) && terrain > e.quantite * this.SEUIL_MIGRATION) {
                    e.bloc = 'retours'; changements.migrations++;
                }
            }
            const res = { ...source, changements, indexSource, aChange: changements.lancements + changements.retours + changements.migrations + changements.doublons > 0 };
            for (const bloc of ['file', 'retours', 'historique']) {
                res[bloc] = [...etat.values()].filter(e => e.bloc === bloc);
                if (bloc !== 'retours') res[bloc].sort((a, b) => a.date - b.date);
            }
            return res;
        }

        static reconstruire(etat) {
            const ligne = (e, fleche, gras) => `${fleche && e.fleche ? '⬆️ ' : ''}${e.pseudo} : ${this.formaterNombre(e.quantite)} cm² le ${gras ? '[b]' : ''}${this.formaterDate(e.date)}${gras ? '[/b]' : ''}`;
            const bloc = (titre, couleur, entrees) => `[color=${couleur}][b]${titre}[/b]${entrees.length ? '\n' + entrees.map(e => ligne(e, false, false)).join('\n') : ''}[/color]`;
            return [etat.prefixe.join('\n').trimEnd(), etat.file.map(e => ligne(e, true, true)).join('\n'), etat.transition.join('\n').trim(), bloc('RETOURS POSTES :', '#c5130f', etat.retours), ...(etat.historique.length ? [bloc('HISTORIQUE :', '#808082', etat.historique)] : [])].filter(Boolean).join('\n\n');
        }

    }

    class LectureForum {
        static async lireSujet() {
            const corps = new URLSearchParams({ xajax: 'callGetTopic', 'xajaxargs[]': ChaineTdc.ID_SUJET, xajaxr: String(Date.now()) });
            const r = await fetch(location.origin + '/alliance.php?forum_menu', { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: corps.toString() });
            if (!r.ok) throw new Error(`HTTP ${r.status}`);
            const brut = await r.text();
            const xml = new DOMParser().parseFromString(brut, 'text/xml');
            const cmds = Array.from(xml.getElementsByTagName('cmd'));
            const html = cmds.length ? cmds.map(c => c.textContent).join('') : brut;
            if (html.includes("Vous n'avez pas accès à ce forum.")) throw new Error('Accès refusé au topic.');
            const doc = new DOMParser().parseFromString(html, 'text/html');
            return Array.from(doc.querySelectorAll('.messageForum'));
        }

    }

    class SuiviChaineTdc {
        static CLE_ETAT = 'fz-chaine-tdc-maj';
        static HASH_MAJ = '#fz-maj-chaine-tdc';
        static DELAI_MAX = 5 * 60 * 1000;
        static lire() {
            try {
                const etat = JSON.parse(sessionStorage.getItem(this.CLE_ETAT) || 'null');
                if (etat && etat.sujet === ChaineTdc.ID_SUJET && etat.pseudo === Commun.pseudo
                    && Number.isFinite(etat.ts) && Date.now() - etat.ts >= 0
                    && Date.now() - etat.ts <= this.DELAI_MAX) return etat;
            } catch (e) {
                console.error('Chaîne TdC : état illisible.', e);
            }
            this.effacer();
            return null;
        }

        static sauvegarder(etat) {
            sessionStorage.setItem(this.CLE_ETAT, JSON.stringify(etat));
        }

        static effacer() {
            sessionStorage.removeItem(this.CLE_ETAT);
        }
    }

    class ChaineTdcForum {
        static ID_BOUTON = 'fz_boutonChaineTdc';
        static init() {
            if (location.hostname !== 's1.fourmizzz.fr' || !Commun.pseudo) return;
            return this.reprendre();
        }

        static get actif() {
            return typeof Configuration === 'undefined' || Configuration.estActif('chaine-tdc');
        }

        static repondre(forum) {
            return Array.from(forum?.querySelectorAll('[onclick*="xajax_repondre("]') || []).find(e => {
                const m = e.getAttribute('onclick')?.match(/\bxajax_repondre\(\s*['"]?(\d+)['"]?\s*\)/);
                return m && m[1] === ChaineTdc.ID_SUJET;
            }) || null;
        }

        static get disponible() {
            if (!this.actif || !Commun.pseudo || location.hostname !== 's1.fourmizzz.fr' || location.pathname.toLowerCase() !== '/alliance.php') return false;
            const forum = document.getElementById('forum');
            return !!(this.repondre(forum) && forum.querySelector('.messageForum'));
        }
        static demarrer() {
            if (!this.disponible || this.enCours || (typeof ExportChasses !== 'undefined' && ExportChasses.exportEnCours)) return;
            if (document.getElementById('message')) {
                alert('Chaîne TdC : une réponse est déjà ouverte.');
                return;
            }
            this.enCours = true;
            try {
                SuiviChaineTdc.sauvegarder({ sujet: ChaineTdc.ID_SUJET, pseudo: Commun.pseudo, ts: Date.now(), etape: 'membres' });
                location.href = '/alliance.php?Membres' + SuiviChaineTdc.HASH_MAJ;
            } catch (e) {
                this.enCours = false;
                SuiviChaineTdc.effacer();
                alert(`Chaîne TdC : ${e.message || e}`);
            }
        }

        static async reprendre() {
            if (!this.actif || location.hash !== SuiviChaineTdc.HASH_MAJ || this.enCours) return;
            const etat = SuiviChaineTdc.lire();
            if (!etat) return;
            this.enCours = true;
            try {
                if (etat.etape === 'membres' && location.search === '?Membres') {
                    // Comme dans EE-Admin : attendre le tableau sur la véritable page Membres.
                    const terrains = await DonneesAlliance.attendreTerrains(document);
                    SuiviChaineTdc.sauvegarder({ ...etat, etape: 'forum', terrains: [...terrains] });
                    location.replace('/alliance.php?forum_menu' + SuiviChaineTdc.HASH_MAJ);
                    return;
                }
                if (etat.etape !== 'forum' || location.search !== '?forum_menu' || !Array.isArray(etat.terrains)) {
                    throw new Error('Étape de mise à jour inattendue.');
                }
                // Consommer l’état avant toute publication : pas de réenvoi sur rechargement.
                SuiviChaineTdc.effacer();
                const ouvrir = await this.attendre(() => typeof window.xajax_callGetTopic === 'function' && window.xajax_callGetTopic,
                    10000, 'Impossible d’ouvrir le topic de la chaîne.');
                ouvrir.call(window, Number(ChaineTdc.ID_SUJET));
                await this.attendre(() => {
                    const forum = document.getElementById('forum');
                    return this.repondre(forum) && forum.querySelector('.messageForum');
                }, 10000, 'Le topic de la chaîne n’a pas été chargé.');
                history.replaceState(history.state, '', location.pathname + location.search);
                this.enCours = false;
                await this.mettreAJour(new Map(etat.terrains));
            } catch (e) {
                SuiviChaineTdc.effacer();
                console.error('Chaîne TdC :', e);
                alert(`Chaîne TdC : ${e.message || e}`);
            } finally {
                this.enCours = false;
            }
        }

        static async attendre(condition, delai = 10000, erreur = 'Le formulaire de réponse du forum n’est pas disponible.') {
            const debut = Date.now();
            while (Date.now() - debut < delai) {
                const resultat = condition();
                if (resultat) return resultat;
                await new Promise(resolve => setTimeout(resolve, 100));
            }
            throw new Error(erreur);
        }

        static async mettreAJour(terrains) {
            if (this.enCours) return;
            const forum = document.getElementById('forum');
            const repondre = this.repondre(forum);
            if (!repondre || document.getElementById('message')) return;
            this.enCours = true;
            try {
                if (!(terrains instanceof Map) || !terrains.size) throw new Error('Aucun TdC récupéré sur la page Membres.');
                const messages = Array.from(forum.querySelectorAll('.messageForum'));
                const etat = ChaineTdc.analyser(messages, terrains);
                const nettoyage = typeof ExportChasses !== 'undefined' ? ExportChasses.preparerNettoyageHistorique(etat) : null;
                if (document.getElementById('forum') !== forum || this.repondre(forum) !== repondre || document.getElementById('message')) {
                    throw new Error('Le topic a changé pendant l’analyse.');
                }
                if (!etat.aChange) {
                    alert('Chaîne TdC : aucune modification à publier.');
                    return;
                }
                const titre = forum.querySelector('h2')?.textContent;
                const nombreAvant = forum.querySelectorAll('.messageForum').length;
                // Ouvrir la réponse native sur le topic vérifié, uniquement après le clic utilisateur.
                repondre.click();
                const formulaire = await this.attendre(() => {
                    const f = document.getElementById('forum');
                    if (f !== forum || f.querySelector('h2')?.textContent !== titre) throw new Error('Le topic a changé pendant l’ouverture de la réponse.');
                    const champ = document.querySelector('textarea#message');
                    const envoyer = document.getElementById('repondre_focus');
                    return champ && envoyer ? { champ, envoyer } : null;
                });
                if (formulaire.champ.value.trim()) throw new Error('Une réponse est déjà en cours de rédaction.');
                formulaire.champ.value = ChaineTdc.reconstruire(etat);
                formulaire.champ.dispatchEvent(new Event('input', { bubbles: true }));
                // Publication native, déclenchée exclusivement par le clic sur Chaîne TdC.
                formulaire.envoyer.click();
                try {
                    await this.attendre(() => {
                        const f = document.getElementById('forum');
                        if (!f || f.querySelector('h2')?.textContent !== titre) return false;
                        const posts = Array.from(f.querySelectorAll('.messageForum'));
                        if (posts.length <= nombreAvant) return false;
                        const dernier = ChaineTdc.parserSource(posts.at(-1), new Date());
                        if (!dernier) return false;
                        const signature = e => ChaineTdc.signature(e);
                        return ['file', 'retours', 'historique'].every(bloc => {
                            const a = dernier[bloc].map(signature).sort();
                            const b = etat[bloc].map(signature).sort();
                            return a.length === b.length && a.every((v, i) => v === b[i]);
                        });
                    });
                } catch (e) {
                    throw new Error('Envoi déclenché, mais publication non confirmée. Vérifiez le topic avant de recommencer.');
                }
                if (nettoyage && typeof ExportChasses !== 'undefined') ExportChasses.confirmerNettoyageHistorique(nettoyage);
            } catch (e) {
                console.error('Chaîne TdC :', e);
                alert(`Chaîne TdC : ${e.message || e}`);
            } finally {
                this.enCours = false;
            }
        }
    }

    class PageForum {
        static ICONE_PREMIER_POST = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16" aria-hidden="true"><defs><linearGradient id="fzPremierPostFl" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#f6f2ff"/><stop offset="1" stop-color="#8e7fc4"/></linearGradient></defs><path d="M8 1.5L14 8.5H10.2V14H5.8V8.5H2Z" fill="url(#fzPremierPostFl)" stroke="#4a3d7a" stroke-width="1.2" stroke-linejoin="round"/></svg>`;
        static init() {
            if (location.pathname.toLowerCase() !== '/alliance.php' || this.observateur) return;
            this.observateur = new MutationObserver(mutations => {
                if (Commun.mutationConcerne(mutations, '#menuAlliance, #forum')) this.rendre();
            });
            this.observateur.observe(document.body, {childList: true, subtree: true, attributes: true, attributeFilter: ['onclick']});
            if (typeof ExportChasses !== 'undefined') Routeur.initialiser(ExportChasses);
            Routeur.initialiser(ChaineTdcForum);
            this.rendre();
        }
        static rendre() {
            Boutons.rendre();
            this.ajouterBoutonPremierPost();
        }
        static ajouterBoutonPremierPost() {
            if (location.pathname.toLowerCase() !== '/alliance.php') return;
            const forum = document.getElementById('forum');
            if (!forum) return;
            const repondre = forum.querySelector( ':scope > [onclick*="xajax_repondre("]:not(#fz-premier-post)' );
            const premierPost = forum.querySelector(':scope > .auteurForum');
            let bouton = forum.querySelector('#fz-premier-post');
            if (!repondre || !premierPost) { bouton?.remove(); return; }
            if (bouton) return;
            const ajusterLargeur = element => {
                const rect = element.getBoundingClientRect();
                const droite = Math.max( rect.right, ...Array.from(element.querySelectorAll('img')).map( img => img.getBoundingClientRect().right ) );
                element.style.width = `${Math.ceil(droite - rect.left)}px`;
            };
            bouton = repondre.cloneNode(true);
            bouton.id = 'fz-premier-post';
            bouton.removeAttribute('onclick');
            bouton.removeAttribute('name');
            bouton.title = 'Remonter au premier post du sujet';
            const libelle = bouton.querySelector('span');
            const gauche = bouton.querySelector(':scope > img');
            const milieu = bouton.querySelector(':scope > div');
            const droite = milieu?.querySelector('img');
            if (libelle) { libelle.innerHTML = `Premier post${this.ICONE_PREMIER_POST}`; }
            if (gauche && milieu && droite) {
                const largeur = repondre.querySelector( ':scope > div img' ).getBoundingClientRect().width;
                gauche.src = droite.src;
                gauche.style.width = `${largeur}px`;
                milieu.style.left = `${largeur}px`;
            }
            bouton.onclick = event => {
                event.preventDefault();
                event.stopPropagation();
                const top = Math.max( 0, window.scrollY + forum.getBoundingClientRect().top - 100 );
                window.scrollTo({ top, behavior: 'instant' });
                return false;
            };
            ajusterLargeur(repondre);
            repondre.after(bouton);
            ajusterLargeur(bouton);
        }
    }

    class AnalyseChasseurs {
        static classer(donnees, moi){ var rouge = {}, vert = {}, rangs = {}, numero = 0, me = String(moi).trim().toLowerCase(); donnees.retours.forEach(function(j){ rouge[j.pseudo.toLowerCase()] = true; }); var idx = -1; donnees.file.forEach(function(j, i){ if (idx < 0 && j.pseudo.toLowerCase() == me) idx = i; }); var fin = idx >= 0 ? idx : donnees.file.length; donnees.file.slice(0, fin).forEach(function(j){ var p = j.pseudo.toLowerCase(); if (j.fleche && !rouge[p] && !vert[p]) { vert[p] = true; rangs[p] = ++numero; } }); return {rouge: rouge, vert: vert, rangs: rangs, trouve: idx >= 0}; }
    }

    class Chasseurs {
        static init() {
            if (location.hostname !== 's1.fourmizzz.fr') return;
            const COULEUR_ROUGE = "rgba(220, 60, 60, 0.45)";
            const COULEUR_VERT = "rgba(60, 180, 75, 0.45)";
            const TOUJOURS = false;
            const classer = AnalyseChasseurs.classer.bind(AnalyseChasseurs);
            const MOI = Commun.pseudo;
            if (!MOI) return;
            if (this.initialisee) return;
            this.initialisee = true;
            function actif (){ return TOUJOURS || location.hash === "#chasseurs"; }
            var donnees = null, classement = null, tColor = null, requeteSujet = null;
            var IMG_ATT = "<img src='images/icone/icone_degat_attaque.gif' alt='Dégâts en attaque :' title='Dégâts en attaque :' height='18' style='vertical-align:middle'>";
            var IMG_DEF = "<img src='images/icone/icone_degat_defense.gif' alt='Dégâts en défense :' title='Dégâts en défense :' height='18' style='vertical-align:middle'>";
            function ajouterEpees(){
                var table = document.getElementById("tabMembresAlliance");
                var tdc = document.getElementById("quantite_tdc");
                if (!table || !tdc) return;
                if (Commun.comptePlus) return;
                var mien = Commun.terrain(tdc.textContent);
                if (!mien) return;
                for (const {tr, pseudo, cellule, celluleTerrain, tdc: t} of DonneesAlliance.lignesTerrains(table)) {
                    if (tr.getAttribute("data-fz-epees") || !celluleTerrain || !t) continue;
                    const i = celluleTerrain.cellIndex;
                    const tdDef = tr.cells[i - 1], tdAtt = tr.cells[i + 1];
                    if (!tdDef || !tdAtt || tdDef === cellule || tdDef.textContent.trim() || tdAtt.textContent.trim()) continue;
                    tr.setAttribute("data-fz-epees", "1");
                    if (pseudo.toLowerCase() === MOI.toLowerCase()) continue;
                    if (Commun.attaqueAutorisee(mien, t) && !tdAtt.querySelector("img")) tdAtt.innerHTML = IMG_ATT;
                    if (Commun.attaqueAutorisee(t, mien) && !tdDef.querySelector("img")) tdDef.innerHTML = IMG_DEF;
                }
            }
            function lireSujet() {
                if (requeteSujet) return requeteSujet;
                requeteSujet = LectureForum.lireSujet().then(messages => {
                    return ChaineTdc.analyser(messages, DonneesAlliance.terrains(document));
                }).finally(() => requeteSujet = null);
                return requeteSujet;
            }
            function colorier(){
                if (!donnees || !actif ()) return;
                var table = document.getElementById("tabMembresAlliance");
                if (!table) return;
                const c = classement ??= classer(donnees, MOI);
                for (const {tr, lien: a, cellule: cellulePseudo, pseudo} of DonneesAlliance.lignes(table)) {
                    var p = pseudo.toLowerCase();
                    if (cellulePseudo) {
                        var etiquette = cellulePseudo.querySelector(".fz_rangChasseurs");
                        var numero = c.rangs[p];
                        if (numero) { if (!etiquette) { etiquette = document.createElement("span"); etiquette.className = "fz_rangChasseurs"; cellulePseudo.insertBefore(etiquette, a); } var libelle = "[" + numero + "] "; if (etiquette.textContent !== libelle) etiquette.textContent = libelle; } else if (etiquette) { etiquette.remove(); }
                    }
                    var couleur = c.rouge[p] ? COULEUR_ROUGE : (c.vert[p] ? COULEUR_VERT : "");
                    Array.prototype.forEach.call(tr.children, function(td){
                        if (couleur) {
                            if (td.style.getPropertyValue("background-color") !== couleur || td.style.getPropertyPriority("background-color") !== "important") td.style.setProperty("background-color", couleur, "important");
                        } else if (td.style.getPropertyValue("background-color")) {
                            td.style.removeProperty("background-color");
                        }
                    });
                    var titre = c.rouge[p] ? "Rentré de chasse" : (c.vert[p] ? "Retour avant le mien" : "");
                    if (tr.title !== titre) tr.title = titre;
                }
                if (!document.getElementById("fz_legendeChasseurs")){
                    var d = document.createElement("div");
                    d.id = "fz_legendeChasseurs";
                    d.style.cssText = "font:12px/1.3 Arial,sans-serif;font-weight:normal;text-align:left;margin:4px 0;display:flex;flex-wrap:wrap;gap:4px;justify-content:flex-start;max-width:100%;";
                    var S = "font:15px/1.3 Arial,sans-serif;padding:2px 6px;border-radius:3px;";
                    d.innerHTML = '<span style="background:' + COULEUR_ROUGE + ';' + S + '">Rentré de chasse</span>'
                        + '<span style="background:' + COULEUR_VERT + ';' + S + '">Retour avant le mien</span>';
                    var titreMembres = Array.prototype.find.call(document.querySelectorAll(".simulateur h2"), function(h){ return h.textContent.trim().indexOf("Les membres de l") === 0; });
                    if (titreMembres) titreMembres.insertAdjacentElement("afterend", d);
                    else table.parentNode.insertBefore(d, table);
                }
            }
            function planifier(){ clearTimeout(tColor); tColor = setTimeout(function(){ ajouterEpees(); colorier(); }, 150); }
            function demarrer(){ ajouterEpees(); if (!actif() || requeteSujet) { planifier(); return; } lireSujet().then(function(r){ donnees = r; classement = null; colorier(); }, function(e){ var msg = e.message || String(e); console.error("Chasseurs :", msg, e); alert("Chasseurs : " + msg); }); }
            new MutationObserver(mutations => {
                if (Commun.mutationConcerne(mutations, '#tabMembresAlliance, #quantite_tdc, #menuComptePlus')) planifier();
            }).observe(document.body, {childList: true, subtree: true});
            window.addEventListener("hashchange", demarrer);
            demarrer();
        }
    }

    class PageConvoi {
        static init() {
            if (location.pathname.toLowerCase() !== '/commerce.php') return;
            if (Commun.comptePlus) return;
            if (document.getElementById("fz-convoi-max")) return;
            function lireNombre(id) {
                return Commun.nombre(document.getElementById(id)?.textContent);
            }
            const formulaire = document.querySelector('form[action="commerce.php"]');
            const boutonEnvoi = formulaire?.querySelector('input[name="convoi"]');
            const explication = document.getElementById("explication_convois");
            if (!formulaire || !boutonEnvoi || !explication) {
                return;
            }
            const niveau = explication.textContent.match(/(?:étable niveau|level)\s+(\d+)/i);
            if (!niveau) {
                console.warn("ConvoiMax : niveau d'étable introuvable.");
                return;
            }
            const etable = Number(niveau[1]);
            const capaciteParOuvriere = 10 + etable / 2;
            const champs = {
                nourriture: document.getElementById("input_nbNourriture"),
                materiaux: document.getElementById("input_nbMateriaux"),
                ouvrieres: document.getElementById("input_nbOuvriere"),
                valeurNourriture: document.getElementById("nbNourriture"),
                valeurMateriaux: document.getElementById("nbMateriaux"),
                valeurOuvrieres: document.getElementById("nbOuvriere")
            };
            if (Object.values(champs).some(champ => !champ)) {
                return;
            }
            function definir(champ, valeur) {
                champ.value = valeur;
                champ.dispatchEvent(new Event("input", { bubbles: true }));
                champ.dispatchEvent(new Event("change", { bubbles: true }));
            }
            function vider() {
                Object.values(champs).forEach(function (champ) {
                    definir(champ, "");
                });
            }
            function remplir(type) {
                vider();
                const ouvrieres = lireNombre("nb_ouvrieres");
                const tdc = lireNombre("quantite_tdc");
                const disponibles = Math.max(0, ouvrieres - tdc);
                const stock = lireNombre(type === "nourriture" ? "nb_nourriture" : "nb_materiaux");
                const maximum = Math.floor(Math.min(Math.floor(disponibles * capaciteParOuvriere), stock));
                const necessaires = Math.ceil(maximum / capaciteParOuvriere);
                const champCache = type === "nourriture" ? champs.valeurNourriture : champs.valeurMateriaux;
                definir(champs[type], String(maximum));
                definir(champCache, String(maximum));
                definir(champs.ouvrieres, String(necessaires));
                definir(champs.valeurOuvrieres, String(necessaires));
            }
            const conteneur = document.createElement("div");
            conteneur.id = "fz-convoi-max";
            conteneur.style.cssText = "display:flex;justify-content:center;gap:10px;margin:0 0 12px";
            function creerBouton(texte, type) {
                const bouton = document.createElement("button");
                bouton.type = "button";
                bouton.textContent = texte;
                bouton.style.cssText = "cursor:pointer;padding:6px 12px;border-radius:6px";
                bouton.addEventListener("click", function () {
                    remplir(type);
                });
                return bouton;
            }
            conteneur.appendChild(creerBouton("Max pommes", "nourriture"));
            conteneur.appendChild(creerBouton("Max matériaux", "materiaux"));
            boutonEnvoi.parentNode.insertBefore(conteneur, boutonEnvoi);
        }
    }

    class ConsolidationNiveaux {
        static TYPES = ['A', 'B', 'D', 'L'];
        static CONTRAINTES = [...this.TYPES, 'BD', 'BL'];

        static facteursRiposte(r) {
            const att = r.tours?.find(t => t.camp === 'att');
            const def = r.tours?.find(t => t.camp === 'def');
            if (!att || !def || !r.d?.length || !r.d.every(n => Number.isSafeInteger(n) && n >= 0) || !Number.isSafeInteger(def.base)) return [];
            const coefficients = Commun.UNITES.DEF;
            let min = 0n, max = 0n;
            for (let i = 0; i < r.d.length; i++) {
                min += BigInt(Math.max(0, r.d[i] - 1)) * BigInt(coefficients[i]);
                max += BigInt(r.d[i]) * BigInt(coefficients[i]);
            }
            const facteurs = att.pertes >= Commun.somme(r.d) ? [1, 3, 10] : [10];
            if (def.base === 0) return max === 0n ? facteurs : [];
            const lo = BigInt(def.base - 1) * 10n, hi = BigInt(def.base) * 10n;
            return facteurs.filter(f => max * BigInt(f) > lo && min * BigInt(f) < hi);
        }
        static armesCompatibles(r, camp) {
            const tours = r.tours?.filter(t => t.camp === camp) ?? [];
            const unites = camp === 'att' ? r.a : r.d;
            const coefficients = camp === 'att' ? Commun.UNITES.ATT : Commun.UNITES.DEF;
            if (!tours.length || !unites?.length || !unites.every(n => Number.isSafeInteger(n) && n >= 0)) return null;
            const facteurs = camp === 'def' ? this.facteursRiposte(r).map(BigInt) : [10n];
            let min = 0n, max = 0n;
            for (let i = 0; i < unites.length; i++) {
                min += BigInt(Math.max(0, unites[i] - 1)) * BigInt(coefficients[i]);
                max += BigInt(unites[i]) * BigInt(coefficients[i]);
            }
            const candidats = [];
            for (let A = 0; A <= Commun.NIVEAU_MAX; A++) {
                const niveau = BigInt(A);
                const compatible = tours.every((t, i) => {
                    if (!Number.isSafeInteger(t.base) || !Number.isSafeInteger(t.bonus) || t.base < 0 || t.bonus < 0) return false;
                    if (t.base === 0) return t.bonus === 0 && (i > 0 || max === 0n);
                    let lo = BigInt(t.base - 1) * 10n, hi = BigInt(t.base) * 10n;
                    const compatible = (bas, haut) => {
                        if (haut <= bas) return false;
                        if (A === 0) return t.bonus === 0;
                        if (t.bonus === 0) return false;
                        return niveau * haut > BigInt(t.bonus - 1) * 100n && niveau * bas < BigInt(t.bonus) * 100n;
                    };
                    if (i > 0) return compatible(lo, hi);
                    return facteurs.some(f => compatible(min * f > lo ? min * f : lo, max * f < hi ? max * f : hi));
                });
                if (compatible) candidats.push(A);
            }
            return candidats.length ? candidats : null;
        }
        static bonusCompatibles(r, camp) {
            const resultat = {bouclier: null, boucliers: [], lieu: [], observation: '', fiabilite: null};
            const attaque = r.tours?.find(t => t.camp === (camp === 'att' ? 'def' : 'att'));
            const avant = camp === 'att' ? r.a : r.d;
            if (!attaque || !avant?.some(n => n > 0) || !attaque.pertes) {
                resultat.observation = 'Aucune perte au premier tour';
                return resultat;
            }
            if (attaque.pertes >= Commun.somme(avant)) {
                resultat.observation = 'Destruction totale au premier tour';
                return resultat;
            }
            if (![attaque.base, attaque.bonus, attaque.pertes, ...avant].every(n => Number.isSafeInteger(n) && n >= 0)) return resultat;
            const apres = Commun.retirerPerte(avant, attaque.pertes).unites;
            const pivot = apres.findIndex(n => n > 0);
            if (pivot < 0) return resultat;
            const V = Commun.UNITES.VIE;
            let min = 0n, max = 0n;
            let perdue = 0;
            for (let i = 0; i <= pivot; i++) {
                const delta = avant[i] - apres[i];
                if (!avant[i]) continue;
                perdue += delta * V[i];
                min += BigInt(Math.max(0, delta - 1)) * BigInt(V[i]);
                max += BigInt(delta + (i === pivot ? 1 : 0)) * BigInt(V[i]);
            }
            resultat.fiabilite = perdue / V[pivot];
            resultat.fragile = resultat.fiabilite < 100;

            if (resultat.fragile) {
                resultat.observation = `Pertes insuffisantes (${resultat.fiabilite.toFixed(2)} / 100)`;
                return resultat;
            }
            const bas = 20n * (BigInt(Math.max(0, attaque.base - 1)) + BigInt(Math.max(0, attaque.bonus - 1)));
            const haut = 20n * (BigInt(attaque.base) + BigInt(attaque.bonus));
            const plafond = min > 0n ? Number(haut / min) : Infinity;
            const plancher = max > 0n ? Number((bas + max - 1n) / max) : null;
            const compatible = min >= 0n && max > 0n
                ? p => p <= plafond && p >= plancher
                : p => haut >= min * BigInt(p) && bas <= max * BigInt(p);
            const lieu = camp === 'att' || r.lieu === 'Terrain de chasse' ? 0 : r.lieu === 'Fourmilière' ? 1 : r.lieu === 'Loge impériale' ? 3 : null;
            if (lieu === null) { resultat.observation = 'Lieu non reconnu'; return resultat; }
            for (let b = 0; b <= Commun.NIVEAU_MAX; b++) {
                if (!lieu) {
                    if (compatible(20 + 2 * b)) resultat.boucliers.push(b);
                } else {
                    const base = 20 + 2 * b + 2 * lieu;
                    const premier = min >= 0n && max > 0n ? Math.max(0, Math.ceil((plancher - base) / lieu)) : 0;
                    const dernier = min >= 0n && max > 0n ? Math.min(Commun.NIVEAU_MAX, Math.floor((plafond - base) / lieu)) : Commun.NIVEAU_MAX;
                    for (let niveau = premier; niveau <= dernier; niveau++) {
                        if (compatible(20 + 2 * b + (niveau + 2) * lieu)) resultat.lieu.push([b, niveau]);
                    }
                }
            }
            if (!lieu) {
                if (resultat.boucliers.length === 1) resultat.bouclier = resultat.boucliers[0];
                else resultat.observation = resultat.boucliers.length ? `Boucliers compatibles : ${resultat.boucliers.join(', ')}` : 'Aucun bouclier compatible';
            } else if (!resultat.lieu.length) resultat.observation = 'Aucun couple compatible';
            return resultat;
        }
        static observation(r, camp) {
            const structure = r.tours?.length && r.tours.every((t, i) => t.camp === (i % 2 ? 'def' : 'att'));
            const protection = structure ? this.bonusCompatibles(r, camp) : {bouclier: null, boucliers: [], lieu: [], observation: "Structure du RC indéterminée", fiabilite: null};
            r.defenses[camp] = protection;
            const armes = structure ? this.armesCompatibles(r, camp) : null;
            r.armes[camp] = armes?.length === 1 ? armes[0] : null;
            return {
                A: armes,
                B: !protection.fragile && protection.boucliers.length ? [...protection.boucliers] : null,
                D: null,
                L: null,
                BD: !protection.fragile && camp === 'def' && r.lieu === 'Fourmilière' && protection.lieu.length ? protection.lieu.map(c => [...c]) : null,
                BL: !protection.fragile && camp === 'def' && r.lieu === 'Loge impériale' && protection.lieu.length ? protection.lieu.map(c => [...c]) : null,
                bornes: {
                    A: {min: 0, max: Infinity},
                    B: {min: 0, max: Infinity},
                    D: {min: 0, max: Infinity},
                    L: {min: 0, max: Infinity}
                },
                contradiction: false
            };
        }

        static regrouper(rapports) {
            const groupes = new Map();
            for (const r of rapports) {
                r.niveauxHistoriques = {
                    att: this.observation(r, 'att'),
                    def: this.observation(r, 'def')
                };
                for (const camp of ['att', 'def']) {
                    if (camp === 'def' && r.occupation) continue;
                    const pseudo = camp === 'att' ? r.attaquant : r.cible;
                    const cle = Commun.norm(pseudo);
                    if (!cle || ['vous', 'adversaire'].includes(cle)) continue;
                    if (!groupes.has(cle)) groupes.set(cle, {pseudo, observations: []});
                    const niveaux = r.niveauxHistoriques[camp];
                    niveaux.bruts = Object.fromEntries(this.CONTRAINTES.map(type => [type, structuredClone(niveaux[type])]));
                    groupes.get(cle).observations.push({
                        r,
                        camp,
                        date: Number.isFinite(r.date?.ms) && !r.dateEstimee ? r.date.ms : null,
                        niveaux
                    });
                }
            }
            return groupes;
        }

        static restreindre(niveaux, type, valeurs) {
            const avant = niveaux[type];
            const apres = avant === null ? [...new Set(valeurs)] : avant.filter(n => valeurs.includes(n));
            apres.sort((a, b) => a - b);
            niveaux[type] = apres;
            if (!apres.length) niveaux.contradiction = true;
            return avant === null || avant.length !== apres.length;
        }

        static filtrerCouples(niveaux, type) {
            const cle = `B${type}`;
            const avant = niveaux[cle];
            if (avant === null) return false;
            const apres = avant.filter(([b, n]) =>
                (niveaux.B === null || niveaux.B.includes(b)) &&
                (niveaux[type] === null || niveaux[type].includes(n))
            );
            niveaux[cle] = apres;
            if (!apres.length) niveaux.contradiction = true;
            let modifie = avant.length !== apres.length;
            if (this.restreindre(niveaux, 'B', apres.map(c => c[0]))) modifie = true;
            if (this.restreindre(niveaux, type, apres.map(c => c[1]))) modifie = true;
            return modifie;
        }
        static propagerCouples(observations) {
            let modifie = false;
            for (const type of ['BD', 'BL']) {
                for (const courant of observations) {
                    const avant = courant.niveaux[type];
                    if (courant.date === null || avant === null) continue;
                    const apres = avant.filter(([b, n]) => observations.every(autre => {
                        if (autre.date === null || autre.date === courant.date) return true;
                        const couples = autre.niveaux[type];
                        if (couples === null) return true;
                        return couples.some(([b2, n2]) => autre.date < courant.date
                            ? b2 <= b && n2 <= n
                            : b2 >= b && n2 >= n);
                    }));
                    if (avant.length !== apres.length) {
                        courant.niveaux[type] = apres;
                        modifie = true;
                    }
                    if (!apres.length) courant.niveaux.contradiction = true;
                }
            }
            return modifie;
        }
        static propager(observations) {
            let modifie = false;
            const datees = observations.filter(o => o.date !== null);
            if (!datees.length) return false;
            const ordre = datees.map((o, i) => i).sort((a, b) => datees[a].date - datees[b].date);
            const positions = [], debuts = [], fins = [];
            let taille = 1;
            while (taille < ordre.length) taille *= 2;
            for (let debut = 0; debut < ordre.length;) {
                let fin = debut + 1;
                while (fin < ordre.length && datees[ordre[fin]].date === datees[ordre[debut]].date) fin++;
                for (let p = debut; p < fin; p++) {
                    const i = ordre[p];
                    positions[i] = p;
                    debuts[i] = debut;
                    fins[i] = fin;
                }
                debut = fin;
            }
            const limites = this.TYPES.map(type => datees.map(o => {
                const v = o.niveaux[type];
                return v?.length ? [Math.min(...v), Math.max(...v)] : [0, Infinity];
            }));
            const arbres = limites.map(bornes => {
                const mins = new Float64Array(2 * taille);
                const maxs = new Float64Array(2 * taille).fill(Infinity);
                for (let p = 0; p < ordre.length; p++) {
                    [mins[taille + p], maxs[taille + p]] = bornes[ordre[p]];
                }
                for (let p = taille - 1; p > 0; p--) {
                    mins[p] = Math.max(mins[2 * p], mins[2 * p + 1]);
                    maxs[p] = Math.min(maxs[2 * p], maxs[2 * p + 1]);
                }
                return {mins, maxs};
            });
            for (let i = 0; i < datees.length; i++) {
                const courant = datees[i];
                for (let k = 0; k < this.TYPES.length; k++) {
                    const type = this.TYPES[k], bornes = limites[k];
                    let minimum = 0, maximum = Infinity;
                    const {mins, maxs} = arbres[k];
                    for (let p = taille + debuts[i]; p > 1; p >>= 1) {
                        if (p & 1) minimum = Math.max(minimum, mins[p - 1]);
                    }
                    if (fins[i] < taille) {
                        for (let p = taille + fins[i] - 1; p > 1; p >>= 1) {
                            if (!(p & 1)) maximum = Math.min(maximum, maxs[p + 1]);
                        }
                    }
                    const valeurs = courant.niveaux[type];
                    courant.niveaux.bornes[type] = {
                        min: valeurs?.length ? Math.max(minimum, bornes[i][0]) : minimum,
                        max: valeurs?.length ? Math.min(maximum, bornes[i][1]) : maximum
                    };
                    if (minimum > maximum) {
                        courant.niveaux.contradiction = true;
                        if (this.restreindre(courant.niveaux, type, [])) modifie = true;
                    } else if (valeurs !== null) {
                        if (this.restreindre(courant.niveaux, type, valeurs.filter(n => n >= minimum && n <= maximum))) modifie = true;
                    } else if (Number.isFinite(maximum)) {
                        if (this.restreindre(courant.niveaux, type, Array.from({length: maximum - minimum + 1}, (_, i) => minimum + i))) modifie = true;
                    }
                    const apres = courant.niveaux[type];
                    const min = apres?.length ? Math.min(...apres) : 0;
                    const max = apres?.length ? Math.max(...apres) : Infinity;
                    if (min === bornes[i][0] && max === bornes[i][1]) continue;
                    bornes[i] = [min, max];
                    let p = taille + positions[i];
                    mins[p] = min;
                    maxs[p] = max;
                    while (p > 1) {
                        p >>= 1;
                        const m = Math.max(mins[2 * p], mins[2 * p + 1]);
                        const M = Math.min(maxs[2 * p], maxs[2 * p + 1]);
                        if (mins[p] === m && maxs[p] === M) break;
                        mins[p] = m;
                        maxs[p] = M;
                    }
                }
            }
            return modifie;
        }
        static reduireEtats(etats) {
            if (etats.length <= 1) return etats;
            const domine = (a, b) => a[0] <= b[0] && a[1] <= b[1] && a[2] <= b[2] && a[3] <= b[3];
            const retenus = [];
            for (const e of etats) {
                if (retenus.some(a => domine(a, e))) continue;
                for (let i = retenus.length - 1; i >= 0; i--) {
                    if (domine(e, retenus[i])) retenus.splice(i, 1);
                }
                retenus.push(e);
            }
            return retenus;
        }
        static contexteTrajectoire(observations) {
            const groupes = [], indices = new Map();
            const triees = observations.filter(o => o.date !== null).sort((a, b) => a.date - b.date);
            for (const o of triees) {
                if (!groupes.length || groupes[groupes.length - 1][0].date !== o.date) groupes.push([]);
                indices.set(o, groupes.length - 1);
                groupes[groupes.length - 1].push(o);
            }
            return {groupes, indices, prefixes: [[[0, 0, 0, 0]]], transitions: groupes.map(() => new Map())};
        }
        static avancerTrajectoire(etats, groupe, impose) {
            const suivants = [];
            for (const precedent of etats) {
                const locaux = [];
                for (const observation of groupe) {
                    const n = observation.niveaux, contrainte = impose?.observation === observation ? impose : null;
                    let candidats = [precedent.slice()];
                    for (const type of ['BD', 'BL']) {
                        if (n[type] === null) continue;
                        const j = type === 'BD' ? 2 : 3;
                        const couples = contrainte?.type === type ? [contrainte.valeur] : n[type];
                        const copies = [];
                        for (const e of candidats) {
                            for (const [b, v] of couples) {
                                if (b < e[1] || v < e[j]) continue;
                                const copie = e.slice();
                                copie[1] = b;
                                copie[j] = v;
                                copies.push(copie);
                            }
                        }
                        candidats = copies;
                    }
                    for (let j = 0; j < this.TYPES.length && candidats.length; j++) {
                        const type = this.TYPES[j];
                        const valeurs = contrainte?.type === type ? [contrainte.valeur] : n[type];
                        const fixe = (j === 1 && (n.BD !== null || n.BL !== null)) || (j === 2 && n.BD !== null) || (j === 3 && n.BL !== null);
                        const {min, max} = n.bornes[type];
                        let k = 0;
                        for (const e of candidats) {
                            if (fixe) {
                                if (valeurs !== null && !valeurs.includes(e[j])) continue;
                            } else {
                                const minimum = Math.max(e[j], min);
                                const valeur = valeurs === null ? minimum : valeurs.find(v => v >= minimum);
                                if (valeur === undefined || valeur > max) continue;
                                e[j] = valeur;
                            }
                            candidats[k++] = e;
                        }
                        candidats.length = k;
                    }
                    if (!candidats.length) break;
                    locaux.push(candidats);
                }
                if (locaux.length !== groupe.length) continue;
                if (locaux.length === 1) {
                    for (const e of locaux[0]) suivants.push(e);
                    continue;
                }
                let combinaisons = [precedent.slice()];
                for (const candidats of locaux) {
                    const fusions = [];
                    for (const e of combinaisons) {
                        for (const c of candidats) fusions.push([Math.max(e[0], c[0]), Math.max(e[1], c[1]), Math.max(e[2], c[2]), Math.max(e[3], c[3])]);
                    }
                    combinaisons = this.reduireEtats(fusions);
                }
                for (const e of combinaisons) suivants.push(e);
            }
            return this.reduireEtats(suivants);
        }
        static trajectoirePossible(observations, impose = null, contexte = null) {
            const {groupes, indices, prefixes, transitions} = contexte ?? this.contexteTrajectoire(observations);
            let debut = prefixes.length - 1;
            let etats = prefixes[debut];
            if (impose) {
                const i = indices.get(impose.observation);
                if (i !== undefined) {
                    debut = Math.min(debut, i);
                    etats = prefixes[debut];
                } else return this.trajectoirePossible(observations, null, contexte);
            }
            for (let i = debut; i < groupes.length; i++) {
                if (!etats.length) return false;
                if (!contexte || (impose && i === indices.get(impose.observation))) {
                    etats = this.avancerTrajectoire(etats, groupes[i], impose);
                } else {
                    const cache = transitions[i];
                    const cle = etats.map(e => e.join(',')).join(';');
                    if (cache.has(cle)) etats = cache.get(cle);
                    else {
                        etats = this.avancerTrajectoire(etats, groupes[i], null);
                        if (cache.size < 128) cache.set(cle, etats);
                    }
                }
                if (!impose) prefixes[i + 1] = etats;
                if (!etats.length) return false;
                if (impose && i >= indices.get(impose.observation) && prefixes.length === groupes.length + 1) {
                    const reference = prefixes[i + 1];
                    if (reference.length === etats.length && etats.every((e, j) => e.every((v, k) => v === reference[j][k]))) return prefixes[groupes.length].length > 0;
                }
            }
            return etats.length > 0;
        }
        static filtrerGlobalement(observations) {
            const contexte = this.contexteTrajectoire(observations);
            if (!this.trajectoirePossible(observations, null, contexte)) {
                for (const o of observations) {
                    if (o.date !== null) o.niveaux.contradiction = true;
                }
                return false;
            }
            let modifie = false;
            for (const observation of observations) {
                if (observation.date === null) continue;
                const n = observation.niveaux;
                for (const type of ['B', 'D', 'L', 'BD', 'BL']) {
                    const avant = n[type];
                    if (avant === null || avant.length <= 1) continue;
                    if (type === 'B' && n.BD === null && n.BL === null && n.bruts?.B === null) continue;
                    if (type === 'D' && n.BD === null) continue;
                    if (type === 'L' && n.BL === null) continue;
                    const apres = avant.filter(valeur => this.trajectoirePossible(observations, {observation, type, valeur}, contexte));
                    if (apres.length !== avant.length) {
                        n[type] = apres;
                        modifie = true;
                        contexte.transitions[contexte.indices.get(observation)].clear();
                        contexte.prefixes.length = Math.min(contexte.prefixes.length, contexte.indices.get(observation) + 1);
                        this.trajectoirePossible(observations, null, contexte);
                    }
                }
            }
            return modifie;
        }
        static niveauUnique(niveaux, type) {
            if (!niveaux || niveaux.contradiction) return null;
            const v = niveaux[type];
            if (v?.length === 1) return v[0];
            const b = niveaux.bornes?.[type];
            return !v?.length && Number.isFinite(b?.min) && b.min === b.max ? b.min : null;
        }
        static classeNiveau(niveaux, type) {
            return this.niveauUnique(niveaux, type) !== null ? ' class="rc-niveau-compatible" title="Niveau unique compatible à la date du RC"' : '';
        }
        static afficher(niveaux, type) {
            if (niveaux.contradiction) return '!';
            const valeurs = niveaux[type];
            if (valeurs?.length === 1) return String(valeurs[0]);
            if (valeurs?.length > 1) {
                const tries = [...new Set(valeurs)].sort((a, b) => a - b);
                if (tries.every((v, i) => i === 0 || v === tries[i - 1] + 1)) return `${tries[0]} à ${tries.at(-1)}`;
                return tries.join('/');
            }
            const {min, max} = niveaux.bornes[type];
            if (min === max) return String(min);
            if (Number.isFinite(max)) return min > 0 ? `${min} à ${max}` : `≤${max}`;
            return min > 0 ? `≥${min}` : '—';
        }
        static isolerContradictions(observations) {
            const contraintes = [];
            for (const o of observations) {
                o.niveaux.rejets = [];
                if (o.date === null) continue;
                for (const type of this.CONTRAINTES) {
                    const valeurs = o.niveaux[type];
                    if (valeurs === null) continue;
                    contraintes.push({o, type, valeurs});
                    o.niveaux[type] = null;
                }
            }
            const rejeter = c => {
                c.o.niveaux[c.type] = null;
                c.o.niveaux.rejets.push(`${c.type} : ${c.valeurs.map(v => Array.isArray(v) ? v.join('/') : v).join(', ')}`);
            };
            // Isoler une observation A seulement si elle est l'unique point commun
            // à toutes les inversions et contredit au moins deux dates distinctes.
            const armes = contraintes.filter(c => c.type === 'A' && c.valeurs.length === 1);
            const inversions = [];
            for (let i = 0; i < armes.length; i++) {
                for (let j = i + 1; j < armes.length; j++) {
                    const a = armes[i], b = armes[j];
                    if (a.o.date !== b.o.date && (a.o.date < b.o.date ? a.valeurs[0] > b.valeurs[0] : b.valeurs[0] > a.valeurs[0])) inversions.push([a, b]);
                }
            }
            const isolees = armes.filter(c => inversions.length && inversions.every(p => p.includes(c)) && new Set(inversions.map(p => p.find(x => x !== c).o.date)).size >= 2);
            const aberrante = isolees.length === 1 ? isolees[0] : null;
            const certaines = contraintes.filter(c => c.valeurs.length === 1 && c !== aberrante);
            const contradictoires = new Set(aberrante ? [aberrante] : []);
            for (let i = 0; i < certaines.length; i++) {
                const a = certaines[i];
                for (let j = i + 1; j < certaines.length; j++) {
                    const b = certaines[j];
                    if (a.type.length === 1 && b.type.length === 1 && a.o.date !== b.o.date) {
                        if (a.type === b.type && (a.o.date < b.o.date ? a.valeurs[0] > b.valeurs[0] : b.valeurs[0] > a.valeurs[0])) {
                            contradictoires.add(a);
                            contradictoires.add(b);
                        }
                        continue;
                    }
                    a.o.niveaux[a.type] = a.valeurs;
                    b.o.niveaux[b.type] = b.valeurs;
                    const concernees = a.o === b.o ? [a.o] : [a.o, b.o];
                    if (!this.trajectoirePossible(concernees)) {
                        contradictoires.add(a);
                        contradictoires.add(b);
                    }
                    a.o.niveaux[a.type] = null;
                    b.o.niveaux[b.type] = null;
                }
            }
            contraintes.sort((a, b) => a.valeurs.length - b.valeurs.length || a.o.date - b.o.date);
            const contexte = this.contexteTrajectoire(observations);
            for (const c of contraintes) {
                if (contradictoires.has(c)) {
                    rejeter(c);
                    continue;
                }
                c.o.niveaux[c.type] = c.valeurs;
                contexte.transitions[contexte.indices.get(c.o)].clear();
                contexte.prefixes.length = Math.min(contexte.prefixes.length, contexte.indices.get(c.o) + 1);
                if (!this.trajectoirePossible(observations, null, contexte)) {
                    rejeter(c);
                    contexte.transitions[contexte.indices.get(c.o)].clear();
                    contexte.prefixes.length = Math.min(contexte.prefixes.length, contexte.indices.get(c.o) + 1);
                }
            }
        }
        static consoliderBase(rapports, parType) {
            // Les relevés exacts sont des contraintes fixes, jamais des RC ni des candidats à rejeter.
            const types = this.TYPES;
            const ancres = [];
            for (const type of types) {
                const releves = parType?.[type];
                if (!releves?.observations?.length || releves.conflits?.length) continue;
                for (const o of releves.observations) {
                    if (!Number.isSafeInteger(o.date) || o.date % 60000 !== 0 || !Number.isSafeInteger(o.niveau) || o.niveau < 0 || o.niveau > 10000) throw new Error(`Relevé ${type} invalide pour la consolidation.`);
                    ancres.push({date: o.date, bruts: {[type]: [o.niveau]}, ancre: true});
                }
            }
            if (!ancres.length) return [];
            const preparer = o => {
                const niveaux = Object.fromEntries(this.CONTRAINTES.map(t => [t, structuredClone(o.bruts?.[t] ?? null)]));
                niveaux.bruts = structuredClone(niveaux);
                niveaux.bornes = Object.fromEntries(types.map(t => [t, {min: 0, max: Infinity}]));
                niveaux.contradiction = false;
                return {...o, niveaux};
            };
            const construire = rs => [...ancres, ...rs].map(preparer);
            const resoudre = rs => {
                const obs = construire(rs);
                if (!this.trajectoirePossible(obs)) return null;
                let modifie;
                do {
                    modifie = false;
                    for (const {niveaux} of obs) {
                        if (this.filtrerCouples(niveaux, 'D')) modifie = true;
                        if (this.filtrerCouples(niveaux, 'L')) modifie = true;
                    }
                    if (this.propager(obs)) modifie = true;
                    if (this.propagerCouples(obs)) modifie = true;
                    if (this.filtrerGlobalement(obs)) modifie = true;
                } while (modifie);
                if (obs.some(o => o.niveaux.contradiction) || !this.trajectoirePossible(obs)) return null;
                return obs.filter(o => !o.ancre);
            };
            // Une date à la minute n'impose pas d'ordre au sein de cette même minute.
            // Les observations exactes et les RC de cette minute restent dans le même groupe du solveur.
            const sources = rapports.filter(o => Number.isSafeInteger(o.date) && o.date % 60000 === 0);
            let globaux = resoudre(sources);
            const locaux = new Map(), refuses = new Set();
            if (!globaux) {
                // Écarter seulement les RC qui sont incompatibles avec les ancrages à eux seuls.
                for (const o of sources) {
                    const resultat = resoudre([o]);
                    if (resultat) locaux.set(o.id, resultat[0]);
                    else refuses.add(o.id);
                }
                globaux = resoudre(sources.filter(o => !refuses.has(o.id)));
            }
            const global = globaux !== null;
            const parId = new Map((globaux ?? [...locaux.values()]).map(o => [o.id, o]));
            const egales = (a, b) => JSON.stringify(a) === JSON.stringify(b);
            return sources.map(o => {
                const refus = refuses.has(o.id);
                // Un RC rejeté ne fournit plus de niveau. Les ancrages seuls restent valables.
                const n = (parId.get(o.id) ?? resoudre([{...o, bruts: {}}])?.[0])?.niveaux;
                if (!n) throw new Error('Ancrages exacts incompatibles entre eux.');
                const valeurs = Object.fromEntries(this.CONTRAINTES.map(t => [t, n[t]]));
                const exclusions = Object.fromEntries(this.CONTRAINTES.map(t => [t, (o.bruts?.[t] ?? []).filter(v => refus || !n[t]?.some(w => egales(v, w)))]));
                const bornes = Object.fromEntries(types.map(t => [t, {...n.bornes[t]}]));
                const exactes = Object.fromEntries(types.map(t => {
                    const r = parType?.[t];
                    if (!r?.observations?.length || r.conflits?.length) return [t, null];
                    const avant = r.observations.filter(a => a.date < o.date).at(-1);
                    const apres = r.observations.find(a => a.date > o.date);
                    return [t, avant || apres ? {min: avant?.niveau ?? 0, max: apres?.niveau ?? Infinity} : null];
                }));
                const libelle = types.map(t => {
                    const b = exactes[t];
                    const exact = b && b.min === b.max;
                    const texte = this.afficher(n, t);
                    return texte === '—' ? null : `${t}${texte}${exact ? ' (base)' : ''}`;
                }).filter(Boolean).join(' · ');
                return {id: o.id, numero: o.numero, camp: o.camp, intervalle: o.intervalle, valeurs, bornes, exclusions, exactes, libelle, conflits: refus ? ['RC incompatible avec les niveaux exacts'] : [], statut: refus ? 'rc_exclu' : global ? 'global' : 'local_seulement'};
            });
        }
        static consolider(rapports) {
            const groupes = this.regrouper(rapports);
            for (const groupe of groupes.values()) {
                const observations = groupe.observations;
                if (!this.trajectoirePossible(observations)) {
                    this.isolerContradictions(observations);
                } else {
                    for (const {niveaux} of observations) {
                        niveaux.rejets = [];
                    }
                }
                let modifie;
                do {
                    modifie = false;
                    for (const {niveaux} of observations) {
                        if (this.filtrerCouples(niveaux, 'D')) modifie = true;
                        if (this.filtrerCouples(niveaux, 'L')) modifie = true;
                    }
                    if (this.propager(observations)) modifie = true;
                    if (this.propagerCouples(observations)) modifie = true;
                    if (this.filtrerGlobalement(observations)) modifie = true;
                } while (modifie);
                groupe.contradiction = observations.some(o => o.niveaux.contradiction);
            }
            return groupes;
        }
    }
    class TrajetsVA {
        static get VA_MAX() { return Commun.VA_MAX; }
        static get TOLERANCE_RC() { return Commun.SECONDES_MINUTE; }
        static DISPERSION_FORTE = 60;
        static DISPERSION_MAX = 120;
        static ELITES = [2, 6, 8, 9, 11, 13];
        static intervalleObservation(r) {
            return r.intervalleDate ?? Commun.intervalleRapport(r.date.ms, !!(r.volTDC || r.butin));
        }
        static dureeSuccessive(a, b) {
            return (this.intervalleObservation(b)[0] - this.intervalleObservation(a)[0]) / 1000;
        }
        static retourLoge(r) {
            return r.lieu === 'Loge impériale' && ['Attaque gagnée', 'Défense perdue'].includes(r.issue) && !!r.finAtt?.some(n => n > 0);
        }
        static comparerSuccessives(precedent, courant, distance1, distance2) {
            if (precedent.butin || courant.butin) return [];
            if (this.intervalleObservation(precedent)[1] >= this.intervalleObservation(courant)[0]) return [];
            const duree = this.dureeSuccessive(precedent, courant);
            const candidats = [];
            const retour = this.retourLoge(precedent);
            if (duree <= 0) return candidats;
            if (precedent.finAtt && !precedent.finAtt.some(n => n > 0) && precedent.a?.some(n => n > 0)) return candidats;
            const calculer = va => {
                const aller = CalculTempsTrajet.tempsDepuisDistance(va, distance2);
                const rappel = retour ? CalculTempsTrajet.tempsDepuisDistance(va, distance1) : 0;
                const temps = 60 + Math.ceil(aller / 60) * 60 + (retour ? 60 + Math.ceil(rappel / 60) * 60 : 0);
                return {va, temps, ecart: 0, aller, rappel};
            };
            let gauche = 0, droite = this.VA_MAX + 1;
            if (distance2 >= 0 && (!retour || distance1 >= 0) && Number.isFinite(duree)) {
                while (gauche < droite) {
                    const va = Math.floor((gauche + droite) / 2);
                    if (calculer(va).temps <= duree) droite = va;
                    else gauche = va + 1;
                }
            }
            const monotone = distance2 >= 0 && (!retour || distance1 >= 0) && Number.isFinite(duree);
            for (let va = gauche; va <= this.VA_MAX; va++) {
                const c = calculer(va);
                if (c.temps === duree) candidats.push(c);
                else if (monotone && c.temps < duree) break;
            }
            return candidats;
        }
        static departEstime(r, distance, va) {
            return this.intervalleObservation(r)[0] / 1000 - CalculTempsTrajet.tempsDepuisDistance(va, distance);
        }
        static groupesParalleles(rapports) {
            const groupes = new Map();
            for (let va = 0; va <= this.VA_MAX; va++) {
                const departs = rapports.map(({r, distance}) => ({r, distance, depart: this.departEstime(r, distance, va)})).sort((a, b) => a.depart - b.depart);
                let fin = 0;
                for (let debut = 0; debut < departs.length; debut++) {
                    fin = Math.max(fin, debut + 1);
                    while (fin < departs.length && departs[fin].depart - departs[debut].depart <= this.DISPERSION_MAX) fin++;
                    if (fin - debut < 2) continue;
                    if (debut > 0 && departs[fin - 1].depart - departs[debut - 1].depart <= this.DISPERSION_MAX) continue;
                    const membres = departs.slice(debut, fin);
                    if (new Set(membres.map(m => m.distance)).size < 2) continue;
                    const cle = membres.map(m => m.r.numero).sort((a, b) => a - b).join(':');
                    const ecart = membres[membres.length - 1].depart - membres[0].depart;
                    if (!groupes.has(cle)) groupes.set(cle, {rapports: membres.map(m => m.r).sort((a, b) => a.date.ms - b.date.ms), candidats: []});
                    groupes.get(cle).candidats.push({va, ecart});
                }
            }
            const distances = new Map(rapports.map(({r, distance}) => [r.numero, distance]));
            for (const groupe of groupes.values()) {
                groupe.nombreDistances = new Set(groupe.rapports.map(r => distances.get(r.numero))).size;
                groupe.candidats = [];
                for (let va = 0; va <= this.VA_MAX; va++) {
                    const departs = groupe.rapports.map(r => this.departEstime(r, distances.get(r.numero), va));
                    const ecart = Math.max(...departs) - Math.min(...departs);
                    if (ecart <= this.DISPERSION_MAX) groupe.candidats.push({va, ecart});
                }
            }
            return [...groupes.values()];
        }
        static alternativeHorsDomaine(o, distances) {
            if (o.candidats.length !== 1) return null;
            const rs = o.rapports;
            if (o.type === 'Successives') {
                // Le temps arrondi est décroissant : un plateau supérieur commence au niveau suivant.
                const va = this.VA_MAX + 1;
                const retour = this.retourLoge(rs[0]);
                const aller = CalculTempsTrajet.tempsDepuisDistance(va, distances.get(rs.at(-1).numero));
                const rappel = retour ? CalculTempsTrajet.tempsDepuisDistance(va, distances.get(rs[0].numero)) : 0;
                const temps = 60 + Math.ceil(aller / 60) * 60 + (retour ? 60 + Math.ceil(rappel / 60) * 60 : 0);
                return temps === o.duree ? va : null;
            }
            // Pour des départs parallèles, ne pas supposer la dispersion monotone.
            // Quand tous les trajets valent au plus une seconde, leurs valeurs sont stables.
            const ds = rs.map(r => distances.get(r.numero));
            if (ds.some(d => !Number.isFinite(d) || d <= 0)) return null;
            const distanceMax = Math.max(...ds);
            for (let va = this.VA_MAX + 1; ; va++) {
                const departs = rs.map((r, i) => this.departEstime(r, ds[i], va));
                if (Math.max(...departs) - Math.min(...departs) <= this.DISPERSION_MAX) return va;
                if (CalculTempsTrajet.tempsDepuisDistance(va, distanceMax) <= 1) return null;
            }
        }
        static estUnique(o) {
            return o.candidats.length === 1 && o.alternativeHorsDomaine == null;
        }
        static qualifierSuccessives(candidats, empreinte) {
            if (candidats.length > 1) return 'Ambiguë';
            if (empreinte.niveau === 4) return 'Robuste';
            if (empreinte.niveau === 3) return 'Forte';
            if (empreinte.niveau >= 1) return 'Probable';
            return 'Possible';
        }
        static qualifierParalleles(groupe) {
            if (groupe.candidats.length > 1) return 'Ambiguë';
            const nombre = groupe.nombreDistances;
            const ecart = groupe.candidats[0].ecart;
            if (nombre >= 4 && ecart <= this.DISPERSION_FORTE) return 'Robuste';
            if (nombre >= 3 && ecart <= this.DISPERSION_FORTE) return 'Forte';
            return 'Probable';
        }
        static comparerCorroborations(a, b) {
            return b.n - a.n || b.types - a.types || a.mediane - b.mediane || b.uniques - a.uniques || b.robuste - a.robuste || b.forte - a.forte || b.probable - a.probable;
        }
        static clesObservation(o, distances) {
            const rs = o.rapports;
            const ds = rs.map(r => distances.get(r.numero));
            const trajet = o.type === 'Successives' ? [this.retourLoge(rs[0]) ? ds[0] : null, ds.at(-1)] : ds.sort((a, b) => a - b);
            return new Set([JSON.stringify([o.type, o.duree, trajet]), ...rs.map(r => this.cleEvenement(r))]);
        }
        static independantes(a, b) {
            for (const c of a) if (b.has(c)) return false;
            return true;
        }
        static explorerIndependants(elements, incompatibles, peutExplorer, evaluer) {
            const retenus = [];
            // Au-delà de 30 sommets, conserver la recherche historique sans
            // plafond supplémentaire ni troncature des observations.
            if (elements.length > 30) {
                const explorer = restants => {
                    if (!peutExplorer(retenus.length + restants.length)) return;
                    if (!restants.length) { evaluer(retenus); return; }
                    const [e, ...suite] = restants;
                    retenus.push(e);
                    explorer(suite.filter(x => !incompatibles(e, x)));
                    retenus.pop();
                    explorer(suite);
                };
                explorer(elements);
                return;
            }
            const masques = elements.map(e => elements.reduce((m, x, i) => e !== x && incompatibles(e, x) ? m | (1 << i) : m, 0));
            const nombre = m => {
                m -= (m >>> 1) & 0x55555555;
                m = (m & 0x33333333) + ((m >>> 2) & 0x33333333);
                return (((m + (m >>> 4)) & 0x0f0f0f0f) * 0x01010101) >>> 24;
            };
            const explorer = masque => {
                const n = retenus.length, total = nombre(masque);
                if (!peutExplorer(n + total)) return;
                if (!masque) { evaluer(retenus); return; }
                // Chaque paire disjointe de sommets incompatibles impose au
                // moins une exclusion. Cette borne ne départage jamais les ex æquo.
                let m = masque, borne = total;
                while (m) {
                    const bit = m & -m, i = 31 - Math.clz32(bit);
                    m ^= bit;
                    const conflit = m & masques[i];
                    if (conflit) { m ^= conflit & -conflit; borne--; }
                }
                if (!peutExplorer(n + borne)) return;
                const bit = masque & -masque, i = 31 - Math.clz32(bit), suite = masque ^ bit;
                retenus.push(elements[i]);
                explorer(suite & ~masques[i]);
                retenus.pop();
                if (suite & masques[i]) explorer(suite);
            };
            explorer((1 << elements.length) - 1);
        }
        static grapheIncompatibilites(clesObservations) {
            const incompatibles = clesObservations.map(() => new Set());
            const parCle = new Map();
            clesObservations.forEach((cles, id) => {
                for (const cle of cles) {
                    if (!parCle.has(cle)) parCle.set(cle, []);
                    const ids = parCle.get(cle);
                    for (const autre of ids) {
                        incompatibles[id].add(autre);
                        incompatibles[autre].add(id);
                    }
                    ids.push(id);
                }
            });
            return incompatibles;
        }
        static preparerFenetresVA(elements, incompatibles) {
            // Les fenêtres d'un même niveau partagent le même graphe. Le
            // maximum cardinal est indépendant des dates et du score secondaire.
            if (elements.length > 30) return null;
            const indices = new Map(elements.map((e, i) => [e.o, i]));
            const masques = elements.map(e => elements.reduce((m, x, i) => incompatibles[e.id].has(x.id) ? m | (1 << i) : m, 0));
            const memo = new Map([[0, 0]]);
            let visites = 0;
            const maximum = masque => {
                if (memo.has(masque)) return memo.get(masque);
                // Budget de mémorisation uniquement : si dépassé, le moteur
                // exhaustif habituel reprend cette fenêtre sans troncature.
                if (++visites > 100000) return -1;
                const bit = masque & -masque, i = 31 - Math.clz32(bit), suite = masque ^ bit;
                const avec = maximum(suite & ~masques[i]);
                if (avec < 0) return -1;
                let n = 1 + avec;
                if (suite & masques[i]) {
                    const sans = maximum(suite);
                    if (sans < 0) return -1;
                    n = Math.max(n, sans);
                }
                memo.set(masque, n);
                return n;
            };
            return (compatibles, evaluer) => {
                let masque = 0, dernier = -1;
                const locaux = [];
                for (const e of compatibles) {
                    const i = indices.get(e.o);
                    if (i === undefined || i <= dernier) return false;
                    dernier = i;
                    locaux[i] = e;
                    masque |= 1 << i;
                }
                const n = maximum(masque);
                if (n < 0) return false;
                const retenus = [];
                const explorer = (m, restant) => {
                    if (!m) { evaluer(retenus); return; }
                    const bit = m & -m, i = 31 - Math.clz32(bit), suite = m ^ bit;
                    const avec = suite & ~masques[i];
                    if (maximum(avec) + 1 === restant) {
                        retenus.push(locaux[i]);
                        explorer(avec, restant - 1);
                        retenus.pop();
                    }
                    if ((suite & masques[i]) && maximum(suite) === restant) explorer(suite, restant);
                };
                explorer(masque, n);
                return true;
            };
        }
        static corroborationsDetaillees(observations, distances, bornes = [], contexte = null, rechercheFenetre = null) {
            const elements = observations.map((o, id) => ({id, o, cles: contexte?.get(o)?.cles ?? this.clesObservation(o, distances), contexte: contexte?.get(o)}));
            const parVA = Array.from({length: this.VA_MAX + 1}, () => []);
            for (const e of elements) {
                for (const va of new Set(e.o.candidats.map(c => c.va))) {
                    if (!Number.isInteger(va) || va < 0 || va > this.VA_MAX) continue;
                    const dates = contexte?.get(e.o)?.dates.get(va) ?? this.datesCandidat(e.o, va, distances);
                    if (!bornes.some(b => va < b.minimum && dates.dernierDepartMin >= Commun.intervalleCombat(b.date.ms)[1])) parVA[va].push({...e, dates});
                }
            }
            const grapheCommun = elements.every(e => e.contexte?.incompatibles);
            const incompatibles = grapheCommun ? null : this.grapheIncompatibilites(elements.map(e => e.cles));
            const conflit = grapheCommun
                ? (e, x) => e.contexte.incompatibles.has(x.contexte.id)
                : (e, x) => incompatibles[e.id].has(x.id);
            const resultats = [];
            for (let va = 0; va <= this.VA_MAX; va++) {
                const compatibles = parVA[va];
                if (!compatibles.length) continue;
                let meilleur = null, preuves = [], communs = new Set(), possibles = new Map(), nombreEnsembles = 0, debut = Infinity, fin = -Infinity, premierePreuveMax = -Infinity, dernierePreuveMin = Infinity;
                const evaluer = retenus => {
                    if (!retenus.length) return;
                    const types = new Set(), durees = [];
                    let uniques = 0, robuste = 0, forte = 0, probable = 0;
                    let debutLocal = Infinity, finLocale = -Infinity, premiereLocale = Infinity, derniereLocale = -Infinity;
                    for (const e of retenus) {
                        const o = e.o;
                        types.add(o.type);
                        durees.push(o.duree);
                        if (this.estUnique(o)) uniques++;
                        if (o.fiabilite === 'Robuste') robuste++;
                        else if (o.fiabilite === 'Forte') forte++;
                        else if (o.fiabilite === 'Probable') probable++;
                        debutLocal = Math.min(debutLocal, e.dates.debut);
                        finLocale = Math.max(finLocale, e.dates.fin);
                        premiereLocale = Math.min(premiereLocale, e.dates.debut + 59999);
                        derniereLocale = Math.max(derniereLocale, e.dates.dernierDepartMin);
                    }
                    durees.sort((a, b) => a - b);
                    const n = retenus.length;
                    const mediane = (durees[Math.floor((n - 1) / 2)] + durees[Math.floor(n / 2)]) / 2;
                    const score = {va, n, types: types.size, mediane, uniques, robuste, forte, probable};
                    const cmp = meilleur ? this.comparerCorroborations(score, meilleur) : -1;
                    if (cmp > 0) return;
                    if (cmp < 0) {
                        meilleur = score;
                        preuves = retenus.slice();
                        communs = new Set(retenus.map(e => e.id));
                        possibles = new Map();
                        nombreEnsembles = 0;
                        debut = Infinity;
                        fin = -Infinity;
                        premierePreuveMax = -Infinity;
                        dernierePreuveMin = Infinity;
                    } else {
                        const ids = new Set(retenus.map(e => e.id));
                        communs = new Set([...communs].filter(id => ids.has(id)));
                    }
                    nombreEnsembles++;
                    for (const e of retenus) possibles.set(e.id, e);
                    debut = Math.min(debut, debutLocal);
                    fin = Math.max(fin, finLocale);
                    premierePreuveMax = Math.max(premierePreuveMax, premiereLocale);
                    dernierePreuveMin = Math.min(dernierePreuveMin, derniereLocale);
                };
                if (!rechercheFenetre || !rechercheFenetre(compatibles, evaluer)) this.explorerIndependants(compatibles, conflit, n => !meilleur || n >= meilleur.n, evaluer);
                const preuve = e => ({id: e.id, rapports: e.o.rapports.map(r => r.numero), fiabilite: e.o.fiabilite, ...e.dates});
                if (meilleur) resultats.push({score: meilleur, preuves: preuves.map(preuve), preuvesPossibles: [...possibles.values()].map(preuve), preuvesCommunes: [...communs], nombreEnsembles, debut, fin, premierePreuveMax, dernierePreuveMin});
            }
            return resultats.sort((a, b) => this.comparerCorroborations(a.score, b.score));
        }
        static selectionProbable(resultats) {
            const meilleur = resultats[0];
            if (!meilleur || meilleur.score.n < 2 || meilleur.score.uniques < 1) return [];
            return resultats.filter(r => this.comparerCorroborations(r.score, meilleur.score) === 0);
        }
    }

    // Consolidation expérimentale sur le socle validé, sans rétroaction sur ses faits.
    class ClassementVASocle extends TrajetsVA {
        static adapter(e) {
            return {
                numero: e.numero, date: {ms: e.date, texte: e.dateTexte}, attaquant: e.attaquant,
                cible: e.cible, lieu: {Loge: 'Loge impériale', Dôme: 'Fourmilière', TdC: 'Terrain de chasse'}[e.lieu],
                issue: e.combat?.issueAuteur, a: e.initiales, finAtt: e.survivantes, apresXP: e.apresXP ?? [],
                volTDC: e.nature === 'vol', intervalleDate: e.intervalleDate, evenement: e
            };
        }
        static cleEvenement(r) {
            return r.evenement.observationTemporelle;
        }
        static clesObservation(o, distances) {
            const cles = super.clesObservation(o, distances);
            for (const r of o.rapports) {
                if (r.evenement.envoiPhysique) cles.add(r.evenement.envoiPhysique);
            }
            return cles;
        }
        static datesCandidat(o, va, distances) {
            const rs = o.type === 'Successives' ? o.rapports.slice(-1) : o.rapports;
            const departs = rs.map(r => this.intervalleObservation(r).map(t => t - CalculTempsTrajet.tempsDepuisDistance(va, distances.get(r.numero)) * 1000));
            if (o.type === 'Successives' && this.retourLoge(o.rapports[0])) departs.push(this.intervalleObservation(o.rapports[0]));
            return {debut: Math.min(...departs.map(t => t[0])), fin: Math.max(...departs.map(t => t[1])), dernierDepartMin: Math.max(...departs.map(t => t[0]))};
        }
        static mouvements(h) {
            const parId = new Map(h.evenements.map(e => [e.id, e]));
            const admissible = e => e && e.camp === 'att' && CalculVASocle.valide(e) && CalculVASocle.distanceValide(e) && e.observationTemporelle;
            const chaines = h.soclePhysique.chaines.filter(c => c.camp === 'att' && admissible(parId.get(c.entree)) && admissible(parId.get(c.sortie)))
                .map(c => ({entree: this.adapter(parId.get(c.entree)), sortie: this.adapter(parId.get(c.sortie))}));
            const vols = h.soclePhysique.vols.map(v => parId.get(v.rc)).filter(admissible)
                .map(e => ({entree: this.adapter(e), sortie: this.adapter(e)}));
            return [...chaines, ...vols].sort((a, b) => a.entree.date.ms - b.entree.date.ms || Number(a.entree.volTDC) - Number(b.entree.volTDC) || a.entree.numero - b.entree.numero);
        }
        static empreinte(x, y, lien) {
            const a = x.evenement;
            const resultat = {niveau: 0, observation: 'Concordance horaire seulement ; identité non démontrée', fractionFixe: 0, preuveReutilisation: false};
            if (!x.finAtt || !y.a || lien?.conflitAttribution) return resultat;
            const sa = Commun.somme(x.finAtt), sb = Commun.somme(y.a);
            if (!sa || !sb) return resultat;
            const fixes = x.finAtt.reduce((n, q, i) => n + Math.min(q, y.a[i]), 0);
            resultat.fractionFixe = Math.min(fixes / sa, fixes / sb);
            if (a.xpDocumentee && HistoriqueArmees.egales(a.apresXP, y.a)) {
                resultat.niveau = 4; resultat.observation = 'Composition identique après XP documentée';
            } else if (HistoriqueArmees.egales(x.finAtt, y.a)) {
                resultat.niveau = 3; resultat.observation = 'Survivantes identiques';
            } else if (lien?.variantes.some(v => v.correction === 0 && v.xpCommunes.some(p => p.effectif === sb && sa === sb && p.verificationEC.statut === 'compatible_modele_XP'))) {
                resultat.niveau = 3; resultat.observation = 'Composition entière compatible avec le modèle XP/EC';
            } else {
                const elites = this.ELITES.filter(i => x.finAtt[i] > 0 && x.finAtt[i] === y.a[i]);
                resultat.niveau = elites.length >= 2 ? 2 : elites.length ? 1 : 0;
                if (elites.length) resultat.observation = `${elites.length} catégories d’élite identiques`;
            }
            return resultat;
        }
        static observations(h, liens) {
            const all = this.mouvements(h), parCle = new Map();
            for (const m of all) {
                const cle = this.cleEvenement(m.entree);
                if (!parCle.has(cle)) parCle.set(cle, m);
            }
            const mouvements = [...parCle.values()];
            const distances = new Map(all.flatMap(a => [a.entree, a.sortie]).map(r => [r.numero, r.evenement.distance]));
            const parPaire = new Map(liens.map(l => [JSON.stringify([l.avant, l.apres]), l]));
            const observations = [];
            for (const a of all) for (const b of all) {
                const x = a.sortie, y = b.entree;
                if (x.evenement.detruite || this.cleEvenement(x) === this.cleEvenement(y) || x.intervalleDate[1] >= y.intervalleDate[0]) continue;
                if (x.evenement.envoiPhysique && x.evenement.envoiPhysique === y.evenement.envoiPhysique) continue;
                const duree = this.dureeSuccessive(x, y);
                if (duree <= 0 || duree > 2 * CalculTempsTrajet.tempsDepuisDistance(0, Infinity) + this.TOLERANCE_RC) continue;
                const candidats = this.comparerSuccessives(x, y, distances.get(x.numero), distances.get(y.numero));
                if (!candidats.length) continue;
                const empreinte = this.empreinte(x, y, parPaire.get(JSON.stringify([x.evenement.id, y.evenement.id])));
                observations.push({type: 'Successives', rapports: [x, y], duree, candidats, empreinte,
                    fiabilite: this.qualifierSuccessives(candidats, empreinte),
                    observation: `${empreinte.observation} ; hypothèse de départ rapproché après le précédent mouvement`,
                    nature: [x, y].map(r => r.volTDC ? 'vol' : 'RC').join(' → '), preuveReutilisation: false});
            }
            for (const g of this.groupesParalleles(mouvements.map(m => ({r: m.entree, distance: distances.get(m.entree.numero)})))) {
                const candidats = g.candidats.map(c => {
                    const departs = g.rapports.map(r => this.intervalleObservation(r).map(t => t - CalculTempsTrajet.tempsDepuisDistance(c.va, distances.get(r.numero)) * 1000));
                    return {...c, dispersionMinMs: Math.max(0, Math.max(...departs.map(t => t[0])) - Math.min(...departs.map(t => t[1])))};
                });
                observations.push({type: 'Parallèles', rapports: g.rapports,
                    duree: (Math.max(...g.rapports.map(r => r.intervalleDate[0])) - Math.min(...g.rapports.map(r => r.intervalleDate[0]))) / 1000,
                    candidats, nombreDistances: g.nombreDistances, fiabilite: this.qualifierParalleles(g),
                    observation: `${g.nombreDistances} distances distinctes ; départs rapprochés supposés`, preuveReutilisation: false});
            }
            for (const o of observations) {
                const alternative = this.alternativeHorsDomaine(o, distances);
                if (alternative !== null) { o.alternativeHorsDomaine = alternative; o.fiabilite = 'Ambiguë'; }
            }
            return {observations, distances, nombreMouvements: mouvements.length};
        }
        // Optimisation exacte des points indépendants, distincte du classement historique.
        static classementPoints(observations, distances) {
            const elements = observations.map((o, id) => ({o, id, cles: this.clesObservation(o, distances)}));
            const resultats = [];
            for (let va = 0; va <= this.VA_MAX; va++) {
                const compatibles = elements.filter(e => e.o.candidats.some(c => c.va === va));
                if (!compatibles.length) continue;
                let meilleur = -1, ensemble = [], scoreHistorique = null, detailsPoints = null;
                const evaluer = retenus => {
                    if (!retenus.length) return;
                    const obs = retenus.map(e => e.o), durees = obs.map(o => o.duree).sort((a,b) => a-b), n = obs.length;
                    const score = {va, n, types: new Set(obs.map(o => o.type)).size, mediane: (durees[Math.floor((n-1)/2)] + durees[Math.floor(n/2)]) / 2,
                        uniques: obs.filter(o => this.estUnique(o)).length, robuste: obs.filter(o => o.fiabilite === 'Robuste').length,
                        forte: obs.filter(o => o.fiabilite === 'Forte').length, probable: obs.filter(o => o.fiabilite === 'Probable').length};
                    const detail = this.pointsEquilibres(score);
                    const points = detail.total;
                    if (points > meilleur + 1e-9 || (Math.abs(points - meilleur) <= 1e-9 && (!scoreHistorique || this.comparerCorroborations(score, scoreHistorique) < 0))) {
                        meilleur = points; ensemble = retenus.map(e => e.id); scoreHistorique = score; detailsPoints = detail?.details ?? null;
                    }
                };
                this.explorerIndependants(compatibles, (e, x) => !this.independantes(e.cles, x.cles), n => n + 0.89 >= meilleur - 1e-9, evaluer);
                if (scoreHistorique) resultats.push({va, points: meilleur, score: scoreHistorique, observations: ensemble, detailsPoints});
            }
            return resultats.sort((a,b) => b.points - a.points || this.comparerCorroborations(a.score,b.score));
        }
        // Points bornés : une observation supplémentaire vaut plus que tous les bonus.
        static estUnique(o) {
            return o.nombreCandidatsBruts == null ? super.estUnique(o) : o.nombreCandidatsBruts === 1 && o.candidats.length === 1 && o.alternativeHorsDomaine == null;
        }
        static pointsEquilibres(score) {
            const n = score.n;
            const details = {
                independance: n,
                diversite: 0.5 * Math.max(0, score.types - 1),
                duree: 0.2 * 60 / (60 + score.mediane),
                uniques: 0.1 * score.uniques / n,
                robustes: 0.04 * score.robuste / n,
                fortes: 0.03 * score.forte / n,
                probables: 0.02 * score.probable / n
            };
            return {total: Object.values(details).reduce((a,b) => a+b, 0), details};
        }
        static chronologie(observations, distances, classement, progression, pointsBruts = null, budgets = [], controleTrajectoires = null) {
            const fiches = observations.map((o, id) => ({id, candidats: o.candidats.map(c => {
                const dates = this.datesCandidat(o, c.va, distances);
                const conflits = progression.filter(b => b.minimum > c.va && dates.dernierDepartMin >= b.date);
                const chevauchements = progression.filter(b => b.minimum > c.va && dates.dernierDepartMin < b.date && dates.fin >= b.date);
                return {va: c.va, ...dates, conflits, chevauchements};
            })}));
            // Les minima du socle restent conditionnels : ce scénario n'efface jamais le classement brut.
            const index = new Map(fiches.flatMap(f => f.candidats.map(c => [`${f.id}:${c.va}`, c])));
            const admissibles = observations.map((o,id)=>({...o,nombreCandidatsBruts:o.nombreCandidatsBruts ?? o.candidats.length,candidats:o.candidats.filter(c=>!index.get(`${id}:${c.va}`).conflits.length)}));
            // La sélection conditionnelle est informative, jamais une substitution automatique au meilleur brut.
            const clesObservations = observations.map(o => this.clesObservation(o, distances));
            const contexte = new Map();
            // En cas de références d'objets répétées, conserver le graphe
            // local : chaque position d'observation doit rester distincte.
            const incompatibles = new Set(observations).size === observations.length ? this.grapheIncompatibilites(clesObservations) : null;
            observations.forEach((o, id) => {
                const dates = new Map(fiches[id].candidats.map(({va, conflits, chevauchements, ...date}) => [va, date]));
                const info = {id, cles: clesObservations[id], dates, incompatibles: incompatibles?.[id]};
                contexte.set(o, info);
                contexte.set(admissibles[id], info);
            });
            const identiques = admissibles.every((o, id) => o.candidats.length === observations[id].candidats.length && this.estUnique(o) === this.estUnique(observations[id]));
            const classementConditionnel = identiques ? classement : this.corroborationsDetaillees(admissibles, distances, [], contexte);
            const pointsConditionnels = identiques && pointsBruts ? pointsBruts : this.classementPoints(admissibles, distances);
            // Jalons : première corroboration par deux observations distinctes, dont au moins une VA unique brute.
            // Une estimation corroborée reste une hypothèse : ne pas la convertir en minimum acquis.
            const jalons=[];
            for (let va=0;va<=this.VA_MAX;va++) {
                const candidats=fiches.flatMap(f=>f.candidats.filter(c=>c.va===va&&!c.conflits.length).map(c=>({...c,id:f.id})));
                let premier=null;
                for (let i=0;i<candidats.length;i++) for (let j=i+1;j<candidats.length;j++) {
                    const a=candidats[i],b=candidats[j];
                    if (!this.estUnique(observations[a.id])&&!this.estUnique(observations[b.id])) continue;
                    if (!this.independantes(clesObservations[a.id],clesObservations[b.id])) continue;
                    const fin=Math.max(a.fin,b.fin), debut=Math.min(a.debut,b.debut);
                    if (!premier||fin<premier.fin||(fin===premier.fin&&debut<premier.debut)) premier={va,debut,fin,observations:[a.id,b.id],statut:'hypothese_corroborée_sous_bornes_conditionnelles'};
                }
                if (premier) jalons.push(premier);
            }
            jalons.sort((a,b)=>a.fin-b.fin||a.va-b.va);
            const uniques = observations.flatMap((o, id) => this.estUnique(o) ? [{o, id, d: index.get(`${id}:${o.candidats[0].va}`)}] : []);
            const parVA = new Map();
            for (const e of uniques) {
                if (e.d.conflits.length) continue;
                if (!parVA.has(e.d.va)) parVA.set(e.d.va, []);
                parVA.get(e.d.va).push(e);
            }
            // Explorer tous les sous-intervalles contenant des preuves uniques d'un même niveau.
            // Conserver toutes les alternatives optimales : aucune réutilisation d'une preuve entre phases.
            const phases = [];
            let fenetres=0, generationComplete=true;
            niveaux: for (const [va, es] of parVA) {
                if (es.length < 2) continue;
                const vus = new Set();
                const rechercheFenetre = incompatibles ? this.preparerFenetresVA(es, incompatibles) : null;
                for (const debut of new Set(es.map(e => e.d.debut))) for (const fin of new Set(es.map(e => e.d.fin))) {
                    if (++fenetres > 10000) { generationComplete=false; break niveaux; }
                    const g = es.filter(e => e.d.debut >= debut && e.d.fin <= fin);
                    if (g.length < 2) continue;
                    const cle = g.map(e => e.id).join(':');
                    if (vus.has(cle)) continue;
                    vus.add(cle);
                    const r = this.corroborationsDetaillees(g.map(e => e.o), distances, [], contexte, rechercheFenetre).find(r => r.score.va === va);
                    if (!r || r.score.n < 2 || r.score.uniques < 2) continue;
                    const remap = p => ({...p, id: g[p.id].id});
                    const possibles = r.preuvesPossibles.map(remap);
                    const cles = new Set(possibles.flatMap(p => [...clesObservations[p.id]]));
                    phases.push({va, score:r.score, debut:r.debut, fin:r.fin, preuves:r.preuves.map(remap), preuvesPossibles:possibles, cles});
                }
            }
            phases.sort((a,b) => a.debut-b.debut || a.fin-b.fin || a.va-b.va);
            const premiers = new Set(this.selectionProbable(classement).map(r => r.score.va));
            const meilleurPlat = classement[0]?.score.n ?? 0;
            let maximum = meilleurPlat, trajectoires = new Map(), visites = 0;
            // Un chemin doit expliquer davantage de preuves indépendantes que le meilleur niveau constant,
            // et contenir un niveau du premier rang historique. Pas de promotion d'un niveau secondaire isolé.
            // Index chronologique : le suffixe admissible dépend de la fin de
            // la phase, et les niveaux suivants sont strictement supérieurs.
            // Les clés du chemin sont comptées dans un tableau local réutilisé.
            const idsCles = new Map();
            const clesPhases = phases.map(p => [...p.cles].map(c => {
                if (!idsCles.has(c)) idsCles.set(c, idsCles.size);
                return idsCles.get(c);
            }));
            const presentes = new Uint8Array(idsCles.size);
            const suitesNiveau = Array.from({length: this.VA_MAX + 1}, (_, va) => {
                const suivants = new Int32Array(phases.length + 1);
                suivants[phases.length] = phases.length;
                for (let i = phases.length - 1; i >= 0; i--) suivants[i] = phases[i].va > va ? i : suivants[i + 1];
                return suivants;
            });
            const debutsSuivants = phases.map(p => {
                let a = 0, b = phases.length;
                while (a < b) {
                    const m = (a + b) >>> 1;
                    if (phases[m].debut <= p.fin) a = m + 1;
                    else b = m;
                }
                return a;
            });
            const suite = [];
            const exclusionsBudget = new Map(), exclusionsContraintes = new Map();
            const budgetsVA = budgets.filter(b => b.type === 'VA' && b.budget_certifie);
            const explorer = (total, dernierIndex, premierPresent) => {
                if (++visites > 100000) return;
                if (suite.length >= 2 && premierPresent && total > meilleurPlat && total >= maximum) {
                    if (total > maximum) { maximum = total; trajectoires.clear(); }
                    const niveaux = suite.map(p => p.va).join(':');
                    const os=suite.flatMap(p=>p.preuves.map(r=>observations[r.id]));
                    const durees=os.map(o=>o.duree).sort((a,b)=>a-b), n=os.length;
                    const score={va:suite.at(-1).va,n,types:new Set(os.map(o=>o.type)).size,mediane:(durees[Math.floor((n-1)/2)]+durees[Math.floor(n/2)])/2,
                        uniques:os.filter(o=>this.estUnique(o)).length,robuste:os.filter(o=>o.fiabilite==='Robuste').length,forte:os.filter(o=>o.fiabilite==='Forte').length,probable:os.filter(o=>o.fiabilite==='Probable').length};
                    const ancien=trajectoires.get(niveaux);
                    const variantes=(ancien?.nombreVariantes??0)+1;
                    const enveloppes=suite.map((p,i)=>({va:p.va,debutMin:Math.min(p.debut,ancien?.enveloppes[i].debutMin??Infinity),finMax:Math.max(p.fin,ancien?.enveloppes[i].finMax??-Infinity)}));
                    const phasesRetenues=!ancien||this.comparerCorroborations(score,ancien.score)<0 ? suite.map(({cles,...p})=>p) : ancien.phases;
                    const meilleurScore=!ancien||this.comparerCorroborations(score,ancien.score)<0 ? score : ancien.score;
                    trajectoires.set(niveaux,{phases:phasesRetenues,nombreVariantes:variantes,score:meilleurScore,enveloppes});
                }
                const suivants = dernierIndex < 0 ? null : suitesNiveau[phases[dernierIndex].va];
                const debut = dernierIndex < 0 ? 0 : Math.max(dernierIndex + 1, debutsSuivants[dernierIndex]);
                for (let i = suivants ? suivants[debut] : debut; i < phases.length; i = suivants ? suivants[i + 1] : i + 1) {
                    const cles = clesPhases[i];
                    let compatible = true;
                    for (const c of cles) if (presentes[c]) { compatible = false; break; }
                    if (!compatible) continue;
                    const p = phases[i];
                    let interdit = false;
                    for (const a of budgetsVA.length ? suite : []) {
                        const b = VerificationEvolutions.conflitBudgetCertifie(budgetsVA, 'VA', a.va, p.va, a.debut, p.fin);
                        if (!b) continue;
                        const cle = `${a.va}:${p.va}:${a.debut}:${p.fin}:${b.cle}`;
                        if (exclusionsBudget.size < 500) exclusionsBudget.set(cle, {avant: a.va, apres: p.va, debut: a.debut, fin: p.fin, certificat: b.cle, maximum: b.budget_maximal});
                        interdit = true;
                        break;
                    }
                    if (interdit) continue;
                    if (suite.length && controleTrajectoires?.bilan.actif) {
                        const phases = [...suite, p];
                        const conflit = controleTrajectoires.tester(phases);
                        if (conflit) {
                            const niveaux = phases.map(a => ({va: a.va, debut: a.debut, fin: a.fin}));
                            const cle = JSON.stringify(niveaux);
                            if (exclusionsContraintes.size < 500) exclusionsContraintes.set(cle, {phases: niveaux, ...conflit});
                            continue;
                        }
                    }
                    for (const c of cles) presentes[c] = 1;
                    suite.push(p);
                    explorer(total + p.score.n, i, premierPresent || premiers.has(p.va));
                    suite.pop();
                    for (const c of cles) presentes[c] = 0;
                    if (visites > 100000) return;
                }
            };
            explorer(0, -1, false);
            const complet = generationComplete && visites <= 100000;
            const hypotheses = [...trajectoires.values()].sort((a,b)=>this.comparerCorroborations(a.score,b.score));
            // Une alternative temporelle entre deux niveaux n'est pas une date de passage certaine.
            return {statut: !complet ? 'recherche_incomplete' : hypotheses.length === 1 ? 'progression_candidate' : hypotheses.length ? 'progressions_alternatives' : 'aucune_progression_suffisamment_etayee',
                complet, exclusionsBudget: [...exclusionsBudget.values()], exclusionsContraintes: [...exclusionsContraintes.values()], nombrePhasesCandidates:phases.length, fenetres, visites, nombreHypotheses: hypotheses.length, maximum, meilleurPlat, hypotheses,
                nombreCandidatsEnConflit:fiches.reduce((n,f)=>n+f.candidats.filter(c=>c.conflits.length).length,0),
                fiches, classementConditionnel, pointsConditionnels, jalons, bornesConditionnelles:progression, niveauCertain:null};
        }
        static analyser(h, liens, vaSocle, relevesVA = null, budgets = [], controleTrajectoires = null) {
            const {observations: observationsBrutes, distances, nombreMouvements} = this.observations(h, liens);
            const exclusionsBase = [];
            const observations = relevesVA ? observationsBrutes.map((o, id) => ({...o, nombreCandidatsBruts: o.candidats.length, candidats: o.candidats.filter(c => {
                const d = this.datesCandidat(o, c.va, distances);
                const ok = VerificationEvolutions.candidatCompatible(relevesVA, c.va, d.debut, d.fin);
                if (!ok) exclusionsBase.push({id, va: c.va, debut: d.debut, fin: d.fin, rapports: o.rapports.map(r => r.numero)});
                return ok;
            })})) : observationsBrutes;
            const classement = this.corroborationsDetaillees(observations, distances);
            const progression = vaSocle.selection.progressionConditionnelle ?? [];
            const premiers = this.selectionProbable(classement);
            const conflits = premiers.flatMap(r => progression.filter(b => b.minimum > r.score.va && r.dernierePreuveMin >= b.date).map(b => ({va: r.score.va, ...b})));
            const retenus = premiers.filter(r => !conflits.some(c => c.va === r.score.va)).map(r => r.score.va);
            // Pas de substitution automatique au meilleur score contesté ; pas de minimum certain déduit d'un recouvrement possible.
            const points = {equilibres: this.classementPoints(observations, distances)};
            const resume = retenus.length ? `VA${retenus.join('/')}?` : 'VA?';
            const chronologie = this.chronologie(observations, distances, classement, progression, points.equilibres, budgets, controleTrajectoires);
            const meilleurPoints = points.equilibres[0];
            const exAequoPoints = meilleurPoints ? points.equilibres.filter(r=>Math.abs(r.points-meilleurPoints.points)<1e-9) : [];
            const admissiblesPoints = exAequoPoints.filter(r=>chronologie.pointsConditionnels.some(p=>p.va===r.va&&p.score.n>=2&&p.score.uniques>=1&&Math.abs(p.points-r.points)<1e-9));
            const selectionPoints={statut:!exAequoPoints.length?'aucune_observation':!admissiblesPoints.length?'insuffisance_ou_conflit_conditionnel':'hypothese_experimentale',
                niveauxBruts:exAequoPoints.map(r=>r.va),niveaux:admissiblesPoints.map(r=>r.va)};
            return {version: 2, chronologie, selectionPoints, exclusionsBase, statut: conflits.length ? 'hypothese_en_conflit_conditionnel' : retenus.length ? 'estimation_experimentale' : 'corroborations_insuffisantes',
                resume, retenus, conflits, nombreMouvements, classement, points, progressionConditionnelle: progression,
                observations: observations.map(o => ({...o, rapports: o.rapports.map(r => r.evenement.id),
                    numeros: o.rapports.map(r => r.numero), qualifications: o.rapports.map(r => r.evenement.qualificationEnvoi),
                    minimumsVol: o.rapports.map(r => r.evenement.effectifMinimumVol ?? null)}))};
        }
    }

    // Consolidation TDP indépendante, sans rétroaction sur le socle ou les sondes.
    class ClassementTDPSocle {
        static independantes(a,b) {
            return a !== b && (a.fin < b.debut || b.fin < a.debut) && !a.cles.some(c=>b.cles.includes(c));
        }
        static groupes(h, tdp) {
            const parId = new Map(h.evenements.map(e=>[e.id,e]));
            const groupes = new Map(), exclusions = [], bornes = [], groupesContestes=new Set();
            for (const o of tdp.observations) {
                const a=parId.get(o.avant), b=parId.get(o.apres);
                if (!a || !b) continue;
                const q=a.qualificationSocle, sourcePartielle=o.poolFermeContredit || q?.armeePartielleDemontreeDansDomaine || q?.envoiPartielEnTrajetDansDomaine;
                const cleA=a.observationTemporelle, cleB=b.observationTemporelle;
                const distinctes=cleA && cleB && cleA!==cleB && (!a.envoiPhysique || a.envoiPhysique!==b.envoiPhysique);
                if (distinctes && !sourcePartielle && q?.armeeTotalePresumee && o.statut==='minimum_conditionnel' && Number.isInteger(o.minimum)) {
                    bornes.push({avant:o.avant,apres:o.apres,date:o.date,minimum:o.minimum,statut:'minimum_sous_hypothese_armée_totale_et_pool_ferme'});
                }
                const m=o.modeleDirect;
                if (!m?.eligiblePonteComplete) continue;
                const raison = sourcePartielle ? 'reserve_source_documentee' : !distinctes ? 'observation_non_independante_ou_meme_envoi' : m.statut!=='compatible_modele_direct' ? 'modele_direct_non_compatible' : null;
                const cle=JSON.stringify([cleA,cleB]);
                if (raison) { exclusions.push({avant:o.avant,apres:o.apres,raison}); if(distinctes) groupesContestes.add(cle); continue; }
                if (!groupes.has(cle)) groupes.set(cle,[]);
                groupes.get(cle).push({o,a,b});
            }
            for (const cle of groupesContestes) {
                for (const {o} of groupes.get(cle)??[]) exclusions.push({avant:o.avant,apres:o.apres,raison:'variante_du_meme_groupe_contestee'});
                groupes.delete(cle);
            }
            const uniques = xs => [...new Set(xs)].sort((a,b)=>a-b);
            const preuves=[...groupes.values()].map((g,id)=>{
                const niveaux=uniques(g.flatMap(({o})=>o.modeleDirect.tdpPonteComplete));
                return {id, rapports:g.map(({o})=>[o.avant,o.apres]), cles:[...new Set(g.flatMap(({a,b})=>[a.observationTemporelle,b.observationTemporelle,a.envoiPhysique,b.envoiPhysique].filter(Boolean)))],
                    debut:Math.min(...g.map(({o})=>o.intervalleAvant[0])), fin:Math.max(...g.map(({o})=>o.intervalleApres[1])), date:Math.max(...g.map(({o})=>o.date)), niveaux,
                    precis:niveaux.filter(n=>g.every(({o})=>o.modeleDirect.tdpPrecis.includes(n))),
                    uniques:niveaux.filter(n=>niveaux.length===1 && g.every(({o})=>o.modeleDirect.tdpUniques.includes(n)))};
            });
            return {preuves,exclusions,bornes};
        }
        static analyser(h,tdp,relevesTDP = null,budgets = [], controleTrajectoires = null) {
            const {preuves: preuvesBrutes,exclusions,bornes}=this.groupes(h,tdp);
            const exclusionsBase = [];
            const preuves = relevesTDP ? preuvesBrutes.map(p => {
                const niveaux = p.niveaux.filter(n => VerificationEvolutions.candidatCompatible(relevesTDP, n, p.debut, p.fin));
                for (const n of p.niveaux.filter(n => !niveaux.includes(n))) exclusionsBase.push({preuve: p.id, tdp: n, debut: p.debut, fin: p.fin, rapports: p.rapports});
                return {...p, niveaux, precis: p.precis.filter(n => niveaux.includes(n)), uniques: p.uniques.filter(n => niveaux.includes(n))};
            }) : preuvesBrutes;
            const niveaux=[];
            for (let n=0;n<=Commun.TDP_MAX;n++) {
                const precises=preuves.filter(p=>p.precis.includes(n)), uniques=preuves.filter(p=>p.uniques.includes(n));
                if (!precises.length && !uniques.length) continue;
                const couples=precises.flatMap(a=>uniques.filter(b=>this.independantes(a,b)).map(b=>({a:a.id,b:b.id,debut:Math.min(a.debut,b.debut),fin:Math.max(a.fin,b.fin),date:Math.max(a.date,b.date)}))).sort((a,b)=>a.date-b.date || a.debut-b.debut);
                const fortes=[...new Set([...precises,...uniques])].sort((a,b)=>a.fin-b.fin);
                // Maximiser les corroborations indépendantes et non chevauchantes, en conservant une précise et une unique distinctes.
                let meilleur=[], visites=0;
                const chercher=(restants,retenues)=>{
                    if (++visites>100000 || retenues.length+restants.length<=meilleur.length) return;
                    if (!restants.length) {
                        if (retenues.some(a=>a.precis.includes(n)&&retenues.some(b=>a!==b&&b.uniques.includes(n)))) meilleur=retenues;
                        return;
                    }
                    const [p,...suite]=restants;
                    chercher(suite.filter(q=>this.independantes(p,q)),[...retenues,p]);
                    if (visites<=100000) chercher(suite,retenues);
                };
                if (couples.length) {meilleur=[preuves[couples[0].a],preuves[couples[0].b]];chercher(fortes,[]);}
                niveaux.push({tdp:n,precises:precises.length,uniques:uniques.length,corrobore:couples.length>0,independantes:meilleur.map(p=>p.id),rechercheIndependanceComplete:visites<=100000,couples,
                    premiere:couples[0]??null,preuveNiveau:false});
            }
            const progression=[], conflits=[], exclusionsBudget=[], exclusionsContraintes=[], corroborees=niveaux.filter(n=>n.corrobore).sort((a,b)=>a.premiere.date-b.premiere.date||a.tdp-b.tdp);
            // Tester l'ordre des corroborations, jamais transformer un TDP supposé en preuve indépendante.
            for (const n of corroborees) {
                const p=progression.at(-1);
                if (p && n.tdp<p.tdp) {conflits.push({tdp:n.tdp,minimumConditionnel:p.tdp,date:n.premiere.date,raison:'baisse_apparente'});continue;}
                if (p && n.tdp===p.tdp) continue;
                const c=n.couples.find(c=>!p || c.debut>p.fin);
                if (!c) {conflits.push({tdp:n.tdp,minimumConditionnel:p?.tdp,date:n.premiere.date,raison:'periodes_non_separees'});continue;}
                const conflitsCandidat = candidat => budgets.length ? progression.flatMap(a => {
                    const b = VerificationEvolutions.conflitBudgetCertifie(budgets, 'TDP', a.tdp, n.tdp, a.debut, candidat.fin);
                    return b ? [{avant:a.tdp, apres:n.tdp, debut:a.debut, fin:candidat.fin, certificat:b.cle, maximum:b.budget_maximal}] : [];
                }) : [];
                const refusConjoints = [];
                const admissible = n.couples.find(candidat => {
                    if (p && candidat.debut <= p.fin || conflitsCandidat(candidat).length) return false;
                    if (!progression.length || !controleTrajectoires?.bilan.actif) return true;
                    const phases = [...progression, {tdp: n.tdp, ...candidat}];
                    const conflit = controleTrajectoires.tester(phases);
                    if (!conflit) return true;
                    if (refusConjoints.length < 500) refusConjoints.push({phases: phases.map(a => ({tdp: a.tdp, debut: a.debut, fin: a.fin})), ...conflit});
                    return false;
                });
                for (const refus of refusConjoints) if (exclusionsContraintes.length < 500) exclusionsContraintes.push(refus);
                if (!admissible && refusConjoints.length) {
                    conflits.push({tdp: n.tdp, minimumConditionnel: p?.tdp, date: c.date, raison: 'contraintes_certifiees_incompatibles'});
                    continue;
                }
                const impossibles = admissible ? [] : conflitsCandidat(c);
                // Ne pas choisir arbitrairement lequel des deux indices de ponte complète est erroné.
                if (impossibles.length) {
                    exclusionsBudget.push(...impossibles);
                    conflits.push({tdp:n.tdp,minimumConditionnel:p?.tdp,date:c.date,raison:'budget_scores_certifie_insuffisant'});
                    continue;
                }
                progression.push({tdp:n.tdp,...(admissible || c),statut:'hypothese_ponte_complete_corroboree',preuveNiveau:false});
            }
            // Signaler également les indices postérieurs contredisant une progression présumée, sans les effacer.
            const indicesContraires=[];
            for (const p of preuves) for (const n of new Set([...p.precis,...p.uniques])) {
                const b=progression.filter(x=>x.date<=p.debut && x.tdp>n).at(-1);
                if (b) indicesContraires.push({preuve:p.id,tdp:n,minimumConditionnel:b.tdp,date:p.debut});
            }
            const minimumConditionnel=progression.at(-1)?.tdp??null;
            // Une estimation affichée n'est ni une corroboration, ni une borne confirmée.
            // En l'absence de progression ou de conflit, exiger un seul niveau fort
            // et une observation réellement unique dans le modèle de ponte complète.
            const preuveUnique = !conflits.length && minimumConditionnel === null && niveaux.length === 1 && niveaux[0].uniques > 0
                ? preuves.filter(p => p.uniques.includes(niveaux[0].tdp)).sort((a, b) => b.date - a.date || a.id - b.id)[0] : null;
            const estimation = preuveUnique ? {tdp: niveaux[0].tdp, preuve: preuveUnique.id, date: preuveUnique.date} : null;
            return {statut: conflits.length ? 'progression_conditionnelle_contestee' : progression.length ? 'progression_conditionnelle' : estimation ? 'estimation_unique_non_corroboree' : 'indices_insuffisants',
                resume: conflits.length ? 'TDP?' : minimumConditionnel !== null ? `TDP≥${minimumConditionnel}?` : estimation ? `TDP${estimation.tdp}?` : 'TDP?',
                minimumConfirme:null,minimumConditionnel,estimation,progression,conflits,indicesContraires,niveaux,preuves,exclusions,bornes,exclusionsBase,exclusionsBudget,exclusionsContraintes,preuveNiveau:false};
        }
    }
    class CalculXP {
        static COEFFICIENT = 0.4356;
        static FACTEUR_DEFENSE = 1; // pourtant calculé à 0.58
        static puissance(unites) {
            return Commun.sommeStat(unites, Commun.UNITES.XP);
        }
        static protection(bouclier, lieu = 0, niveauLieu = null) {
            if (!Number.isFinite(bouclier)) return null;
            if (lieu === 0) return 1 + bouclier / 10;
            if (!Number.isFinite(niveauLieu)) return null;
            if (lieu === 1) return 1 + bouclier / 10 + (niveauLieu + 2) / 20;
            if (lieu === 2) return 1 + bouclier / 10 + 3 * (niveauLieu + 2) / 20;
            return null;
        }
        static taux(tauxBase, ec) {
            if (!Number.isFinite(tauxBase) || tauxBase < 0 || !Number.isInteger(ec) || ec < 0) return null;
            return Math.min(1, tauxBase * (1 + ec / 10));
        }
        static tauxObserve(survivantes, transformations) {
            let min = 0, max = 1, maxInclus = true, contraintes = 0;
            const xp = Array(Commun.UNITES.XP.length).fill(0);
            for (const {source, quantite} of transformations) {
                xp[source] += quantite;
            }
            for (let i = 0; i < survivantes.length; i++) {
                if (Commun.UNITES.EVOLUTION[i] < 0) continue;
                const s = survivantes[i], x = xp[i];
                if (x < 0 || x > s) return null;
                if (s === 0) continue;
                // Un effectif affiché peut conserver une fraction issue d’un combat antérieur.
                const sMin = Math.max(0, s - 1);
                if (sMin === 0 && x === 0) continue;
                contraintes++;
                const borneMin = x / s;
                const borneMax = sMin > 0 ? (x + 1) / sMin : Infinity;
                min = Math.max(min, borneMin);
                if (borneMax <= max) {
                    max = borneMax;
                    maxInclus = false;
                }
                if (min > max || (min === max && !maxInclus)) return null;
            }
            if (!contraintes) return null;
            return {min, max, maxInclus};
        }
        static afficherTaux(taux) {
            if (taux === null) return 'Non déterminable';
            if (taux.min === 1) return '100 %';
            const format = n => (n * 100).toLocaleString('fr-FR', {maximumFractionDigits: 8});
            const min = format(taux.min), max = format(taux.max);
            if (min === max) return `≈ ${min} %`;
            return `${min} à ${max} %`;
        }
        static candidatsEC(tauxBase, observe) {
            if (!Number.isFinite(tauxBase) || tauxBase <= 0 || !observe) return null;
            const {min: borneMin, max: borneMax, maxInclus} = observe;
            if (![borneMin, borneMax].every(Number.isFinite) || borneMin < 0 || borneMax > 1 || borneMin > borneMax || (borneMin === borneMax && !maxInclus)) return null;
            const limite = Commun.EC_MAX + 1;
            let gauche = 0, droite = limite;
            while (gauche < droite) {
                const ec = Math.floor((gauche + droite) / 2);
                if (this.taux(tauxBase, ec) < borneMin) gauche = ec + 1;
                else droite = ec;
            }
            const min = gauche;
            if (min === limite) return null;
            gauche = min;
            droite = limite;
            while (gauche < droite) {
                const ec = Math.floor((gauche + droite) / 2);
                const taux = this.taux(tauxBase, ec);
                if (taux < borneMax || (maxInclus && taux === borneMax)) gauche = ec + 1;
                else droite = ec;
            }
            return gauche === min ? null : {min, max: gauche - 1};
        }
        static niveauxLocaux(r, camp, type) {
            const h = r.niveauxHistoriques?.[camp];
            if (!h) return null;
            const historique = h[type], brut = h.bruts?.[type];
            if (!Array.isArray(brut) || !brut.length) return historique;
            if (!Array.isArray(historique) || !historique.length) return brut;
            const cles = new Set(brut.map(v => JSON.stringify(v)));
            const intersection = historique.filter(v => cles.has(JSON.stringify(v)));
            return intersection.length ? intersection : brut;
        }
        static basesDepuisRC(r, defense = r.defense, premiereSeulement = false) {
            const h = r.niveauxHistoriques;
            if (!h?.att || !h?.def) return null;
            const lieu = /loge/i.test(r.lieu) ? 2 : /fourmilière|d[oô]me/i.test(r.lieu) ? 1 : 0;
            const armesAtt = this.niveauxLocaux(r, 'att', 'A');
            const armesDef = this.niveauxLocaux(r, 'def', 'A');
            const protectionsAtt = h.att.B?.map(b => this.protection(b, 0));
            let protectionsDef;
            if (lieu === 0) {
                protectionsDef = h.def.B?.map(b => this.protection(b, 0));
            } else {
                const couples = lieu === 1 ? h.def.BD : h.def.BL;
                const niveauxLieu = lieu === 1 ? h.def.D : h.def.L;
                if (couples !== null && couples !== undefined) {
                    protectionsDef = couples.filter(([b, n]) => (!h.def.B || h.def.B.includes(b)) && (!niveauxLieu || niveauxLieu.includes(n))).map(([b, n]) => this.protection(b, lieu, n));
                } else {
                    protectionsDef = h.def.B?.flatMap(b => (niveauxLieu ?? []).map(n => this.protection(b, lieu, n)));
                }
            }
            if (![armesAtt, armesDef, protectionsAtt, protectionsDef].every(v => v?.length)) return null;
            const puissanceAtt = this.puissance(r.a);
            const puissanceDef = this.puissance(r.d);
            const bases = new Set();
            const pAttUniques = [...new Set(protectionsAtt)];
            const pDefUniques = [...new Set(protectionsDef)];
            const puissanceJ = defense ? puissanceDef : puissanceAtt;
            const puissanceE = defense ? puissanceAtt : puissanceDef;
            if (!Number.isFinite(puissanceJ) || !Number.isFinite(puissanceE) || puissanceJ <= 0 || puissanceE < 0) return [];
            const coefficient = this.COEFFICIENT * Math.pow(puissanceE / puissanceJ, 2);
            const facteur = defense ? this.FACTEUR_DEFENSE : 1;
            for (const aAtt of armesAtt) {
                if (!Number.isFinite(aAtt) || aAtt < 0) continue;
                for (const aDef of armesDef) {
                    if (!Number.isFinite(aDef) || aDef < 0) continue;
                    const armesJ = defense ? aDef : aAtt;
                    const armesE = defense ? aAtt : aDef;
                    const baseArmes = coefficient * (10 + armesE) / (10 + armesJ);
                    for (const pAtt of pAttUniques) {
                        if (!Number.isFinite(pAtt) || pAtt <= 0) continue;
                        for (const pDef of pDefUniques) {
                            if (!Number.isFinite(pDef) || pDef <= 0) continue;
                            const base = (defense ? baseArmes * pAtt / pDef : baseArmes * pDef / pAtt) * facteur;
                            if (Number.isFinite(base)) {
                                if (premiereSeulement) return [base];
                                bases.add(base);
                            }
                        }
                    }
                }
            }
            return [...bases];
        }
        static fusionnerEC(intervalles) {
            const resultat = [];
            for (const intervalle of intervalles.sort((a, b) => a.min - b.min)) {
                const dernier = resultat[resultat.length - 1];
                if (!dernier || (dernier.max !== null && intervalle.min > dernier.max + 1)) {
                    resultat.push({...intervalle});
                } else {
                    dernier.max = dernier.max === null || intervalle.max === null ? null : Math.max(dernier.max, intervalle.max);
                }
            }
            return resultat;
        }
        static restreindreEC(intervalles, min = 0, max = Infinity) {
            return intervalles.map(i => ({
                min: Math.max(i.min, min),
                max: Math.min(i.max ?? Infinity, max)
            })).filter(i => i.min <= i.max).map(i => ({
                min: i.min,
                max: i.max === Infinity ? null : i.max
            }));
        }
        static ecMultiplesDecuisRC(r, observe = r.tauxXP, defense = r.defense) {
            if (!observe) return null;
            const bases = this.basesDepuisRC(r, defense);
            if (bases === null) return null;
            return this.fusionnerEC(bases.map(base => this.candidatsEC(base, observe)).filter(Boolean));
        }
        static propagerEC(entrees) {
            let min = 0, max = Infinity;
            for (let i = 0; i < entrees.length;) {
                let j = i + 1;
                while (j < entrees.length && entrees[j].date === entrees[i].date) j++;
                let suivant = min;
                for (let k = i; k < j; k++) {
                    const e = entrees[k];
                    e.consolide = this.restreindreEC(e.consolide, min);
                    if (!e.consolide.length) return false;
                    suivant = Math.max(suivant, e.consolide[0].min);
                }
                min = suivant;
                i = j;
            }
            for (let i = entrees.length - 1; i >= 0;) {
                let j = i - 1;
                while (j >= 0 && entrees[j].date === entrees[i].date) j--;
                let precedent = max;
                for (let k = i; k > j; k--) {
                    const e = entrees[k];
                    e.consolide = this.restreindreEC(e.consolide, 0, max);
                    if (!e.consolide.length) return false;
                    precedent = Math.min(precedent, e.consolide[e.consolide.length - 1].max ?? Infinity);
                }
                max = precedent;
                i = j;
            }
            return true;
        }
        static consoliderEC(rapports) {
            const joueurs = new Map();
            for (const r of rapports) {
                r.ecBrute = r.xp?.length ? this.ecMultiplesDecuisRC(r) : null;
                r.ecHistorique = null;
                r.ecObservation = '';
                if (!r.ecBrute?.length || r.dateEstimee || !Number.isFinite(r.date?.ms)) continue;
                const pseudo = Commun.norm(r.defense ? r.cible : r.attaquant);
                if (!pseudo || ['vous', 'adversaire'].includes(pseudo)) continue;
                if (!joueurs.has(pseudo)) joueurs.set(pseudo, []);
                joueurs.get(pseudo).push({
                    r,
                    date: r.date.ms,
                    brute: r.ecBrute,
                    consolide: r.ecBrute,
                    exacte: r.ecBrute.length === 1 && r.ecBrute[0].min === r.ecBrute[0].max
                });
            }
            for (const entrees of joueurs.values()) {
                entrees.sort((a, b) => a.date - b.date);
                const exactes = entrees.filter(e => e.exacte);
                if (!this.propagerEC(exactes)) {
                    for (const e of entrees) e.r.ecObservation = 'Contradiction EC exactes';
                    continue;
                }
                for (const e of entrees) {
                    let min = 0, max = Infinity;
                    for (const ex of exactes) {
                        if (ex.date < e.date) min = Math.max(min, ex.brute[0].min);
                        if (ex.date > e.date) max = Math.min(max, ex.brute[0].max);
                    }
                    e.consolide = this.restreindreEC(e.brute, min, max);
                    if (!e.consolide.length) e.r.ecObservation = 'EC incompatible avec les niveaux exacts';
                    e.r.ecHistorique = e.consolide.length ? e.consolide : null;
                }
                const valides = entrees.filter(e => e.consolide.length);
                if (this.propagerEC(valides)) {
                    for (const e of valides) e.r.ecHistorique = e.consolide;
                } else {
                    for (const e of valides) {
                        if (!e.exacte) e.r.ecObservation = 'Contradiction entre intervalles EC';
                    }
                }
            }
            return joueurs;
        }
    }
    class ProductionFractionnaire {
        static MAX_VARIATIONS_FRACTIONNAIRES = 40000;
        static initiales(r, camp) { return camp === 'att' ? r.a : r.d; }
        static survivantes(r, camp) { return camp === 'att' ? r.finAtt : r.finDef; }
        static adverse(camp) { return camp === 'att' ? 'def' : 'att'; }
        static victoire(r, camp) { return camp && this.survivantes(r, camp).some(n => n > 0) && !this.survivantes(r, this.adverse(camp)).some(n => n > 0); }
        static productionsFractionnaires(s, v) {
            if (s.length !== 14 || v.length !== 14 || ![...s, ...v].every(n => Number.isSafeInteger(n) && n >= 0)) return null;
            const E = Commun.UNITES.EVOLUTION, T = Commun.UNITES.TEMPS.map(BigInt);
            const S = s.map(BigInt), delta = v.map((n, i) => BigInt(n) - S[i]);
            const pred = Array(14).fill(-1), qmax = Array(14).fill(0n), qmin = Array(14).fill(0n);
            const min = (a, b) => a < b ? a : b, max = (a, b) => a > b ? a : b;
            const cmp = (a, b) => a[0] * b[1] - b[0] * a[1];
            for (let i = 0; i < 14; i++) if (E[i] >= 0) pred[E[i]] = i;
            for (let i = 13; i >= 0; i--) {
                const j = pred[i];
                if (j < 0) { if (delta[i] + qmax[i] < 0n) return []; continue; }
                qmax[j] = min(S[j], delta[i] + qmax[i]);
                if (qmax[j] < 0n) return [];
            }
            let lo = [0n, 1n], hi = [1n, 1n], inclus = true;
            for (let i = 0; i < 14; i++) {
                if (E[i] < 0) continue;
                qmin[i] = max(0n, -delta[i]);
                if (E[i] === 6 || E[i] === 11) {
                    qmin[i] = max(qmin[i], delta[E[i]]);
                    qmax[i] = min(qmax[i], delta[E[i]]);
                }
                if (qmin[i] > qmax[i]) return [];
                if (!S[i]) continue;
                const l = [qmin[i], S[i]];
                if (cmp(l, lo) > 0n) lo = l;
                if (S[i] > 1n) {
                    const h = [qmax[i] + 1n, S[i] - 1n];
                    if (cmp(h, hi) <= 0n) { hi = h; inclus = false; }
                }
            }
            if (cmp(lo, hi) > 0n || (cmp(lo, hi) === 0n && !inclus)) return [];
            // Vérifier le plafond avant toute allocation de points.
            const plages = [], plafond = BigInt(this.MAX_VARIATIONS_FRACTIONNAIRES);
            let nombrePoints = 1n;
            for (let i = 0; i < 14; i++) {
                if (E[i] < 0 || !S[i]) continue;
                for (const [type, den] of [S[i], S[i] - 1n].entries()) {
                    if (!den) continue;
                    const start = lo[0] * den / lo[1] + 1n, end = hi[0] * den / hi[1];
                    if (end - start + 1n > plafond) return null;
                    const dernier = !inclus && end * hi[1] === hi[0] * den ? end - 1n : end;
                    if (dernier < start) continue;
                    nombrePoints += dernier - start + 1n;
                    if (nombrePoints > plafond) return null;
                    plages.push([start, dernier, den, i, type]);
                }
            }
            // Avec au plus deux sources XP, chaque taux offre au plus quatre
            // affectations, donc au plus 60 visites logiques par point (15 x 4).
            // Le plafond des points a déjà été vérifié ; celui des visites ne
            // peut pas être atteint. Si la projection exacte est assez petite,
            // développer les mêmes coûts distincts, dans le même format.
            if (nombrePoints > 100n && S.filter((n, i) => n > 0n && E[i] >= 0).length <= 2) {
                const segments = this.segmentsPonteFractionnaires(s, v);
                if (segments !== null) {
                    let taille = 0;
                    for (const [a, b, pas] of segments) {
                        taille += pas ? Math.floor((b - a) / pas) + 1 : 1;
                        if (taille > this.MAX_VARIATIONS_FRACTIONNAIRES) break;
                    }
                    if (taille <= this.MAX_VARIATIONS_FRACTIONNAIRES) {
                        const bases = new Set();
                        for (const [a, b, pas] of segments) {
                            if (!pas) bases.add(a);
                            else for (let k = 0; k <= Math.floor((b - a) / pas); k++) bases.add(a + k * pas);
                        }
                        return [...bases].sort((a, b) => a - b);
                    }
                }
            }
            const points = [lo];
            for (const [start, dernier, den, i, type] of plages) {
                for (let k = start; k <= dernier; k++) points.push([k, den, i, type]);
            }
            points.sort((a, b) => {const d = cmp(a, b); return d < 0n ? -1 : d > 0n ? 1 : 0;});
            const resultats = new Set(), limite = BigInt(Number.MAX_SAFE_INTEGER);
            // Pour une production valide, 0 <= p[i] <= v[i]. Les quantités
            // sont des entiers sûrs ; les fractions restent calculées en BigInt.
            const D = delta.map(Number), temps = Commun.UNITES.TEMPS;
            const coutSur = v.reduce((total, n, i) => total + BigInt(n) * T[i], 0n) <= limite;
            const ajouterCout = coutSur ? (base, p, i) => base + p * temps[i] : (base, p, i) => base + BigInt(p) * T[i];
            // Chaque point est un changement exact de floor(S*r) ou floor((S-1)*r).
            // Balayer les changements, sans recalculer toutes les divisions à chaque taux.
            const bornes = S.map((n, i) => [Number(max(qmin[i], max(0n, n - 1n) * lo[0] / lo[1])),
                Number(min(qmax[i], n * lo[0] / lo[1]))]);
            let explorations = 0;
            for (let j = 0; j < points.length;) {
                const premier = points[j];
                do {
                    const [num, , i, type] = points[j++];
                    if (i !== undefined) bornes[i][type === 0 ? 1 : 0] = Number(type === 0 ? min(qmax[i], num) : max(qmin[i], num));
                } while (j < points.length && cmp(premier, points[j]) === 0n);
                const q = Array(14).fill(0);
                let depasse = false;
                // Compresser les chemins sans choix en une boucle. La visite
                // logique de chaque nœud reste comptée, dans le même ordre.
                const visite = (i, base) => {
                    for (; i <= 14; i++) {
                        if (depasse) return;
                        if (++explorations > this.MAX_VARIATIONS_FRACTIONNAIRES * 256) { depasse = true; return; }
                        if (i === 14) {
                            if (base > limite || resultats.size > this.MAX_VARIATIONS_FRACTIONNAIRES) { depasse = true; return; }
                            resultats.add(Number(base)); return;
                        }
                        const entrant = pred[i] < 0 ? 0 : q[pred[i]];
                        if (E[i] < 0) {
                            const p = D[i] - entrant;
                            if (p < 0 || ((i === 6 || i === 11) && p !== 0)) return;
                            base = ajouterCout(base, p, i);
                        } else {
                            const [a, b] = bornes[i];
                            if (a > b) return;
                            if (a === b) {
                                const p = D[i] + a - entrant;
                                if (p < 0) return;
                                q[i] = a; base = ajouterCout(base, p, i);
                            } else {
                                for (let k = a; k <= b; k++) {
                                    const p = D[i] + k - entrant;
                                    if (p < 0) continue;
                                    q[i] = k; visite(i + 1, ajouterCout(base, p, i));
                                }
                                return;
                            }
                        }
                    }
                };
                visite(0, coutSur ? 0 : 0n);
                if (depasse) return null;
            }
            return [...resultats].sort((a, b) => a - b);
        }
        // Projection algébrique du modèle fractionnaire (au plus deux sources XP).
        // Chaque triplet [min, max, pas] représente une progression arithmétique
        // exacte de temps de ponte HB, sans énumérer tous ses éléments.
        static segmentsPonteFractionnaires(s, v) {
            if (s.length !== 14 || v.length !== 14 || ![...s, ...v].every(n => Number.isSafeInteger(n) && n >= 0)) return null;
            const E = Commun.UNITES.EVOLUTION, T = Commun.UNITES.TEMPS.map(BigInt);
            const actives = s.map((n, i) => n > 0 && E[i] >= 0 ? i : -1).filter(i => i >= 0);
            if (actives.length > 2) return null;
            const S = s.map(BigInt), delta = v.map((n, i) => BigInt(n) - S[i]);
            const min = (a, b) => a < b ? a : b, max = (a, b) => a > b ? a : b;
            const pred = Array(14).fill(-1), qmax = Array(14).fill(0n);
            for (let i = 0; i < 14; i++) if (E[i] >= 0) pred[E[i]] = i;
            for (let i = 13; i >= 0; i--) {
                const j = pred[i];
                if (j < 0) {
                    if (delta[i] + qmax[i] < 0n) return [];
                    continue;
                }
                qmax[j] = min(S[j], delta[i] + qmax[i]);
                if (qmax[j] < 0n) return [];
            }
            const bornes = actives.map(i => [max(0n, -delta[i]), qmax[i]]);
            if (bornes.some(([a, b]) => a > b)) return [];
            const k = actives.length === 2 && bornes[0][1] - bornes[0][0] < bornes[1][1] - bornes[1][0] ? 0 : 1;
            const x = actives.length === 2 ? actives[1 - k] : actives[0] ?? -1;
            const y = actives.length === 2 ? actives[k] : -1;
            let [yl, yh] = y < 0 ? [0n, 0n] : bornes[k];
            // Pour deux sources, parcourir seulement le plus petit intervalle.
            // Ne jamais traiter une exploration interrompue comme une preuve.
            if (yh - yl > 100000n) return null;
            if (x >= 0 && y >= 0) {
                // Inverser les inégalités nécessaires d'existence de qx,
                // avec les bornes affines issues de la production de chaque
                // unité et le même taux XP pour les deux sources.
                // Le plafond historique a été vérifié avant toute réduction.
                const plancher = (n, d) => n >= 0n ? n / d : -((-n + d - 1n) / d);
                const contraindre = (c, d) => {
                    // c*qy <= d ; plancher et plafond signés exacts.
                    if (c > 0n) yh = min(yh, plancher(d, c));
                    else if (c < 0n) yl = max(yl, -plancher(d, -c));
                    else if (d < 0n) { yl = 1n; yh = 0n; }
                };
                const [xl, xh] = bornes[actives.indexOf(x)];
                const basses = [[xl, 0n]], hautes = [[xh, 0n]];
                for (let i = 0; i < 14; i++) {
                    const c = BigInt(Number(i === y) - Number(E[y] === i));
                    const b = Number(i === x) - Number(E[x] === i);
                    const d = delta[i], nonPondable = i === 6 || i === 11;
                    if (!b) {
                        contraindre(-c, d);
                        if (nonPondable) contraindre(c, -d);
                    } else if (b === 1) {
                        basses.push([-d, -c]);
                        if (nonPondable) hautes.push([-d, -c]);
                    } else {
                        hautes.push([d, c]);
                        if (nonPondable) basses.push([d, c]);
                    }
                }
                // floor(qy*(Sx-1)/Sy) <= A+B*qy (borne haute).
                for (const [a, b] of hautes) contraindre(S[x] - 1n - S[y] * b, S[y] * (a + 1n) - 1n);
                // floor(((qy+1)*Sx-1)/(Sy-1)) >= A+B*qy (borne basse).
                if (S[y] > 1n) for (const [a, b] of basses) contraindre((S[y] - 1n) * b - S[x], S[x] - 1n - (S[y] - 1n) * a);
                for (const [a, b] of basses) for (const [d, c] of hautes) contraindre(b - c, d - a);
                // Les segments conservés sont encore calculés et vérifiés
                // par la boucle d'origine, dans le même ordre.
            }
            const base0 = delta.reduce((n, d, i) => n + d * T[i], 0n);
            const segments = [], limite = BigInt(Number.MAX_SAFE_INTEGER);
            for (let qy = yl; qy <= yh; qy++) {
                let [lo, hi] = x < 0 ? [0n, 0n] : bornes[actives.indexOf(x)];
                if (x >= 0 && y >= 0) {
                    // Existence d'un taux commun : intervalles de floor issus
                    // des effectifs affichés (S-1 à S), mêmes conventions que
                    // productionsFractionnaires().
                    lo = max(lo, qy * (S[x] - 1n) / S[y]);
                    if (S[y] > 1n) hi = min(hi, ((qy + 1n) * S[x] - 1n) / (S[y] - 1n));
                }
                for (let i = 0; i < 14; i++) {
                    const a = delta[i] + (i === y ? qy : 0n) - (y >= 0 && E[y] === i ? qy : 0n);
                    const b = Number(i === x) - Number(x >= 0 && E[x] === i);
                    const nonPondable = i === 6 || i === 11;
                    if (b === 0) {
                        if (a < 0n || (nonPondable && a !== 0n)) { lo = 1n; hi = 0n; break; }
                    } else if (b === 1) {
                        lo = max(lo, -a);
                        if (nonPondable) hi = min(hi, -a);
                    } else {
                        hi = min(hi, a);
                        if (nonPondable) lo = max(lo, a);
                    }
                }
                if (lo > hi) continue;
                const base = base0 + (y >= 0 ? qy * (T[y] - T[E[y]]) : 0n);
                const pas = x >= 0 ? T[x] - T[E[x]] : 0n;
                const a = base + lo * pas, b = base + hi * pas;
                if (min(a, b) < 0n || max(a, b) > limite) return null;
                segments.push([Number(min(a, b)), Number(max(a, b)), Number(pas < 0n ? -pas : pas)]);
            }
            return segments;
        }
        static segmentsDepuisBases(bases) {
            return Array.isArray(bases) ? bases.map(n => [n, n, 0]) : bases?.segments ?? [];
        }
        static limitesSegments(segments) {
            let min = Infinity, max = -Infinity;
            for (const [a, b] of segments) { min = Math.min(min, a); max = Math.max(max, b); }
            return [min, max];
        }
        static segmentCompatible(segment, facteur, duree, incertitude) {
            const [a, b, pas] = segment;
            if (b * facteur - duree < -incertitude || a * facteur - duree > incertitude) return false;
            if (pas === 0) return Math.abs(a * facteur - duree) <= incertitude;
            // Recherche dichotomique du premier élément dans la fenêtre.
            // Pas d'approximation continue : les trous entre temps HB sont conservés.
            let gauche = 0, droite = Math.floor((b - a) / pas);
            while (gauche < droite) {
                const milieu = gauche + Math.floor((droite - gauche) / 2);
                if ((a + milieu * pas) * facteur - duree < -incertitude) gauche = milieu + 1;
                else droite = milieu;
            }
            return Math.abs((a + gauche * pas) * facteur - duree) <= incertitude;
        }
        static basePonte(a, b, camp) {
            if (!this.victoire(a, camp)) return [];
            const s = this.survivantes(a, camp), v = this.initiales(b, camp);
            if (a.defense === (camp === 'def') && a.apresXP?.some(n => n > 0)) {
                const p = v.map((n, i) => n - a.apresXP[i]);
                return p.some(n => n < 0) || p[6] || p[11] ? [] : [Commun.tempsPonte(p)];
            }
            const basesExistantes = this.productionsFractionnaires(s, v);
            if (basesExistantes !== null) return basesExistantes;
            // Secours algébrique lorsque l'énumération atteint sa limite.
            const segments = this.segmentsPonteFractionnaires(s, v);
            if (segments !== null) {
                // Conserver le format historique pour les petits ensembles.
                let taille = 0;
                for (const [a, b, pas] of segments) {
                    taille += pas ? Math.floor((b - a) / pas) + 1 : 1;
                    if (taille > 1000) return {segments};
                }
                const bases = new Set();
                for (const [a, b, pas] of segments) {
                    if (!pas) bases.add(a);
                    else for (let k = 0; k <= Math.floor((b - a) / pas); k++) bases.add(a + k * pas);
                }
                return [...bases].sort((a, b) => a - b);
            }
            return null;
        }
    }
    class PageMembre {
        static trouverTableauScore(boite) {
            if (!boite) return null;
            return boite.querySelector(
                '.tableau_score, .tableauscore'
            );
        }
        static trouverBoitesMembre(centre) {
            return Array.from(
                centre.querySelectorAll('.boite_membre')
            );
        }
        static inverserAffichage() {
            const centre = document.querySelector('#centre');
            if (!centre) return false;
            const boites = this.trouverBoitesMembre(centre);
            if (boites.length < 2) return false;
            const boiteTableau = boites.find(
                boite => this.trouverTableauScore(boite)
            );
            if (!boiteTableau) return false;
            const tableauScore = this.trouverTableauScore(boiteTableau);
            const boiteCible = boites.find(
                boite => boite !== boiteTableau
            );
            if (!boiteCible) return false;
            const parentCommun = boiteTableau.parentElement;
            if (!parentCommun) return false;
            boiteCible.appendChild(tableauScore);
            boiteCible.style.display = 'flex';
            boiteCible.style.flexWrap = 'wrap';
            boiteCible.style.gap = '20px';
            boiteCible.style.alignItems = 'center';
            boiteCible.style.justifyContent = 'center';
            parentCommun.insertBefore(
                boiteCible,
                boiteTableau
            );
            return true;
        }
        static relever() {
            const pseudo = new URLSearchParams(location.search).get('Pseudo') || Commun.pseudo;
            DonneesJoueur.releverProfil(pseudo);
        }
        static init() {
            if (location.pathname.toLowerCase() !== '/membre.php') return;
            this.inverserAffichage();
            return this.afficherTempsTrajet();
        }
        static ajouterLigne(texte) { const lien = document.querySelector( '.boite_membre a[href^="commerce.php?ID="]' ); if (!lien) return false; const cellule = lien.closest('td'); if (!cellule) return false; let ligne = document.getElementById('tt_ligne'); if (!ligne) { ligne = document.createElement('div'); ligne.id = 'tt_ligne'; ligne.style.marginTop = '8px'; cellule.appendChild(ligne); } ligne.textContent = 'Temps de trajet : '; const valeur = document.createElement('strong'); valeur.textContent = texte; ligne.appendChild(valeur); return true; }
        static async afficherTempsTrajet() { if (!/\/Membre\.php/i.test(location.pathname)) return; if (document.getElementById('tt_ligne')) return; const ligneNative = Array.from( document.querySelectorAll('.boite_membre tr') ).find(tr => tr.cells.length >= 2 && /^Temps de trajet\s*:/i.test( tr.cells[0].textContent.trim() ) ); if (ligneNative) { const texte = ligneNative.cells[1].textContent.trim(); if (texte && this.ajouterLigne(texte)) { ligneNative.remove(); return; } } const cible = DonneesJoueur.position(document); if (!cible) return; try { const moi = await DonneesJoueur.infosTrajet(); if (moi.x === cible.x && moi.y === cible.y) return; const duree = CalculTempsTrajet.tempsDepuisDistance(moi.niveau, CalculTempsTrajet.distance(moi, cible)); this.ajouterLigne(Commun.duree(duree, 'trajet')); } catch (e) { this.ajouterLigne( 'indisponible (ouvrez votre laboratoire)' ); } }
    }

    class PageConstruction {
        static init() {
            DonneesJoueur.releverNiveaux('construction');
        }
    }

    class PageLaboratoire {
        static relever() {
            DonneesJoueur.releverNiveaux('laboratoire');
        }
        static init() {
            if (typeof ComparateurPonte !== 'undefined') Routeur.initialiser(ComparateurPonte);
        }
    }

    class PageReine {
        static init() {
            if (typeof ComparateurPonte !== 'undefined') Routeur.initialiser(ComparateurPonte, () => ComparateurPonte.releverUnites());
        }
    }

    class Routeur {
        static get page() {
            return location.pathname.toLowerCase();
        }
        static get membres() {
            return this.page === '/alliance.php' && new URLSearchParams(location.search).has('Membres');
        }
        static initialiser(module, action = () => module.init(), autorisation = true) {
            try {
                if (autorisation && typeof Configuration !== 'undefined' && !Configuration.autorise(module)) return;
                return Promise.resolve(action()).catch(e => console.error(`[Fzzz] ${module.name}`, e));
            } catch (e) {
                console.error(`[Fzzz] ${module.name}`, e);
            }
        }
        static preparer() {
            const page = this.page;
            if (page === '/construction.php') this.initialiser(PageConstruction);
            if (page === '/laboratoire.php') this.initialiser(PageLaboratoire, () => PageLaboratoire.relever(), false);
            if (page === '/membre.php') this.initialiser(PageMembre, () => PageMembre.relever(), false);
        }
        static init() {
            const page = this.page;
            if (page === '/membre.php') this.initialiser(PageMembre);
            for (const module of [MenuAnalyses, AnalyseRC, BilanTdC]) this.initialiser(module);
            if (page === '/alliance.php') this.initialiser(PageForum);
            if (page === '/armee.php') this.initialiser(PageArmee, () => PageArmee.init(), false);
            if (page === '/laboratoire.php') this.initialiser(PageLaboratoire);
            if (page === '/reine.php') this.initialiser(PageReine);
            if (page === '/ennemie.php') this.initialiser(PageAttaquer);
            if (this.membres) this.initialiser(PageMembres, () => PageMembres.init(), false);
            if (page === '/messagerie.php') this.initialiser(PageMessagerie, () => PageMessagerie.init(), false);
            if (page === '/ressources.php' && typeof PageRessources !== 'undefined') this.initialiser(PageRessources);
            if (page === '/commerce.php') this.initialiser(PageConvoi);
            this.initialiser(Horloge);
            Boutons.installerAcces();
        }
    }

    Commun.initialiser();
    Routeur.preparer();
    if (typeof Configuration !== 'undefined') Routeur.initialiser(Configuration);
    Routeur.init();

})();
