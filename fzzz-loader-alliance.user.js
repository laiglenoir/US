// ==UserScript==
// @name         Fourmizzz - Loader - Alliance
// @namespace    fourmizzz-loader-alliance
// @version      1.2.0
// @description  Chargeur dynamique avec diagnostic et cache local
// @match        *://*.fourmizzz.fr/*
// @author       laiglenoir
// @updateURL    https://raw.githubusercontent.com/laiglenoir/US/main/fzzz-loader-alliance.user.js
// @downloadURL  https://raw.githubusercontent.com/laiglenoir/US/main/fzzz-loader-alliance.user.js
// @run-at       document-end
// @noframes
// @grant        unsafeWindow
// @grant        GM_xmlhttpRequest
// @grant        GM_getValue
// @grant        GM_setValue
// @grant        GM_deleteValue
// @grant        GM_listValues
// @grant        GM_info
// @grant        GM_registerMenuCommand
// @grant        GM.xmlHttpRequest
// @grant        GM.getValue
// @grant        GM.setValue
// @grant        GM.deleteValue
// @grant        GM.listValues
// @grant        GM.info
// @grant        GM.registerMenuCommand
// @connect      raw.githubusercontent.com
// @connect      script.google.com
// @connect      script.googleusercontent.com
// ==/UserScript==
(function () {
    'use strict';
    const moderne = typeof GM !== 'undefined' ? GM : {};
    const api = {
        get: moderne.getValue?.bind(moderne) ?? (typeof GM_getValue === 'function' ? GM_getValue : null),
        set: moderne.setValue?.bind(moderne) ?? (typeof GM_setValue === 'function' ? GM_setValue : null),
        list: moderne.listValues?.bind(moderne) ?? (typeof GM_listValues === 'function' ? GM_listValues : null),
        del: moderne.deleteValue?.bind(moderne) ?? (typeof GM_deleteValue === 'function' ? GM_deleteValue : null),
        http: moderne.xmlHttpRequest?.bind(moderne) ?? (typeof GM_xmlhttpRequest === 'function' ? GM_xmlhttpRequest : null),
        menu: moderne.registerMenuCommand?.bind(moderne) ?? (typeof GM_registerMenuCommand === 'function' ? GM_registerMenuCommand : null),
        info: moderne.info ?? (typeof GM_info !== 'undefined' ? GM_info : {})
    };
    class Loader {
        static URL = 'https://raw.githubusercontent.com/laiglenoir/US/main/';
        static FICHIER_LOADER = 'fzzz-loader-alliance.user.js';
        static verificationLoaderEnCours = false;
        static etatLoader = { distante: 'non vérifiée', verification: 'aucune', erreur: '' };
        static CLE_MANIFEST = 'cache:manifest';
        static PREFIXE_CACHE = 'cache:public:';
        static CACHE_VALIDITE = 15 * 60 * 1000;
        static CACHE_EXPIRATION = 3 * 24 * 60 * 60 * 1000;
        static TIMEOUT = 30000;
        static journal = [];
        static etats = {};
        static memoire = new Map();
        static occupé = false;
        static formaterDuree(ms) {
            if (ms % 86400000 === 0) return ms / 86400000 + ' jours';
            if (ms % 3600000 === 0) return ms / 3600000 + ' h';
            if (ms % 60000 === 0) return ms / 60000 + ' min';
            return ms / 1000 + ' s';
        }
        static log(...args) {
            const ligne = new Date().toLocaleString('fr-FR') + ' — ' + args.join(' ');
            this.journal.push(ligne);
            if (this.journal.length > 200) this.journal.shift();
            console.log('[Fzzz-Loader]', ...args);
            this.afficher();
        }
        static async lire(cle) {
            if (this.memoire.has(cle)) return this.memoire.get(cle);
            try {
                if (api.get) return await api.get(cle, null);
            } catch (e) { this.log('Lecture cache :', e.message); }
            return null;
        }
        static async ecrire(cle, valeur) {
            this.memoire.set(cle, valeur);
            try {
                if (!api.set) throw new Error('API de stockage indisponible');
                await api.set(cle, valeur);
                return true;
            } catch (e) { this.log('Cache non persisté :', e.message); return false; }
        }
        static async supprimer(cle) {
            this.memoire.set(cle, null);
            if (api.del) await api.del(cle);
            else if (api.set) await api.set(cle, null);
            else throw new Error('Suppression indisponible');
        }
        static age(cache) {
            const age = Date.now() - new Date(cache?.date ?? 'invalide').getTime();
            return Number.isFinite(age) && age >= 0 ? age : Infinity;
        }
        static async telecharger(fichier) {
            this.log('Requête GitHub :', fichier);
            const url = this.URL + fichier + '?t=' + Date.now();
            const verifier = r => {
                if (r.status !== 200) {
                    const e = new Error('HTTP ' + r.status);
                    e.status = r.status;
                    throw e;
                }
                if (typeof r.responseText !== 'string' || !r.responseText.trim()) throw new Error('Fichier vide');
                return r.responseText;
            };
            if (!api.http) {
                const controle = new AbortController();
                const timer = setTimeout(() => controle.abort(), this.TIMEOUT);
                try {
                    const r = await fetch(url, {cache: 'no-store', signal: controle.signal});
                    return verifier({status: r.status, responseText: await r.text()});
                } finally { clearTimeout(timer); }
            }
            return new Promise((resolve, reject) => {
                let termine = false;
                let requete;
                const finir = (e, r) => {
                    if (termine) return;
                    termine = true;
                    clearTimeout(timer);
                    if (e) reject(e);
                    else { try { resolve(verifier(r)); } catch (err) { reject(err); } }
                };
                const timer = setTimeout(() => {
                    finir(new Error('Délai dépassé'));
                    try { requete?.abort?.(); } catch (_) {}
                }, this.TIMEOUT);
                try {
                    requete = api.http({method: 'GET', url, timeout: this.TIMEOUT,
                        onload: r => finir(null, r),
                        onerror: () => finir(new Error('Erreur réseau')),
                        ontimeout: () => finir(new Error('Délai dépassé')),
                        onabort: () => finir(new Error('Requête annulée'))});
                    if (typeof requete?.then === 'function') requete.then(r => finir(null, r), e => finir(e));
                } catch (e) { finir(e); }
            });
        }
        static validerManifest(liste) {
            if (!Array.isArray(liste) || liste.length !== 1 || liste[0] !== 'dist/outils-alliance.bundle.js') throw new Error('Manifeste Alliance invalide');
            if (!Array.isArray(liste) || liste.some(f => typeof f !== 'string' || !/^(?:[a-zA-Z0-9_-][a-zA-Z0-9_.-]*\/)*[a-zA-Z0-9_-][a-zA-Z0-9_.-]*\.js$/.test(f))) throw new Error('Manifeste invalide');
            return [...new Set(liste)];
        }
        static async nettoyer(liste) {
            if (!api.list) { this.log('Liste du cache indisponible'); return; }
            try {
                for (const cle of await api.list()) {
                    if (cle.startsWith(this.PREFIXE_CACHE) && !liste.includes(cle.slice(this.PREFIXE_CACHE.length))) await this.supprimer(cle);
                }
            } catch (e) { this.log('Nettoyage :', e.message); }
        }
        static async manifeste(force) {
            const cache = await this.lire(this.CLE_MANIFEST);
            if (!force && this.age(cache) < this.CACHE_VALIDITE) {
                try { return {liste: this.validerManifest(cache.liste), distant: false}; } catch (_) {}
            }
            try {
                const liste = this.validerManifest(JSON.parse(await this.telecharger('manifest-alliance.json')));
                const persiste = await this.ecrire(this.CLE_MANIFEST, {liste, date: new Date().toISOString()});
                await this.nettoyer(liste);
                this.log('Manifeste GitHub reçu');
                return {liste, distant: true, persiste};
            } catch (e) {
                this.log('Manifeste :', e.message);
                if (!force && this.age(cache) < this.CACHE_EXPIRATION) return {liste: this.validerManifest(cache.liste), distant: false};
                throw e;
            }
        }
        static version(source) {
            return source?.match(/\/\/\s*==UserScript==([\s\S]*?)\/\/\s*==\/UserScript==/)?.[1].match(/^\s*\/\/\s*@version\s+(\S+)/m)?.[1] ?? 'inconnue';
        }
        static URL_COORDINATION = '';
        static urlCoordinationValide(url) {
            return typeof url === 'string' && /^https:\/\/script\.google\.com\/macros\/s\/[\w-]+\/exec$/.test(url);
        }
        static secretCoordination() {
            return Array.from(crypto.getRandomValues(new Uint8Array(32)), x => x.toString(16).padStart(2, '0')).join('');
        }
        static async ecrireCoordination(cle, valeur) {
            if (!api.set) return false;
            try {
                await api.set(cle, valeur);
                this.memoire.set(cle, valeur);
                return true;
            } catch (_) { return false; }
        }
        static distribution = {"alliance": "SFNL", "empreinteCoordination": "e448e99564a7942c3540bdc051fc86aee0c25996e1d137326ec719893530fcf4", "serveur": "s1", "url": "https://script.google.com/macros/s/AKfycbxBmpaf-iFU15-lsA6WFg2mFprWqysA6U71MeVA22XPwbrRQWRkTXrh4lmv_-l3yr20/exec"};
        static accesAlliance = '';
        static tracesDistribution = [];
        static bilanDistribution() {
            return this.tracesDistribution.map(t => {
                const resultat = t.phase === 'DEPART' && Date.now() - t.date > this.TIMEOUT ?
                    'Sans résultat enregistré' : t.phase;
                const suite = t.prochain > Date.now() ? ' · nouvel essai possible dès ' + new Date(t.prochain).toLocaleTimeString('fr-FR') : '';
                return 'Distribution ' + new Date(t.date).toLocaleString('fr-FR') + ' · ' + t.trace +
                    ' · ' + resultat + ' · ' + t.ms + ' ms' + suite;
            });
        }
        static adressePrivee = null;
        static async configurationCoordination() {
            return this.adressePrivee;
        }
        static async empreinte(texte) {
            const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(texte));
            return Array.from(new Uint8Array(digest), x => x.toString(16).padStart(2, '0')).join('');
        }
        static async empreinteMembre(source) {
            if (typeof source !== 'string' || !/^\/\/ ==UserScript==\n\/\/ @name         Fourmizzz - Outils Membres\n\/\/ @namespace    fourmizzz-outils-reunis\n\/\/ @version      \d+\.\d+\.\d+\n\/\/ @author       [^\r\n\u2028\u2029]+\n\/\/ ==\/UserScript==\n\n/.test(source)) return null;
            return this.empreinte(source.slice(source.indexOf('\n\n') + 2));
        }
        static async demanderDistribution(data) {
            return new Promise((resolve, reject) => {
                let fini = false;
                const echec = code => {
                    fini = true;
                    reject(new Error(code));
                };
                const terminer = r => {
                    if (fini) return;
                    fini = true;
                    try {
                        if (r.status !== 200) return echec('HTTP_' + Number(r.status));
                        if (r.finalUrl && !['script.google.com', 'script.googleusercontent.com'].includes(new URL(r.finalUrl).hostname)) return echec('REDIRECTION');
                        if (!r.responseText) return echec('VIDE');
                        if (/^\s*</.test(r.responseText)) return echec('HTML');
                        resolve(JSON.parse(r.responseText));
                    } catch (_) { echec('JSON'); }
                };
                const requete = api.http({method: 'POST', url: this.distribution.url, anonymous: true,
                    timeout: this.TIMEOUT, headers: {'Content-Type': 'application/json'}, data: JSON.stringify(data),
                    onload: terminer, ontimeout: () => echec('DELAI'), onerror: () => echec('RESEAU'), onabort: () => echec('INTERROMPU')});
                requete?.then?.(terminer, () => echec('RESEAU'));
            });
        }
        static async choisirVersion(source, cachePublic = null) {
            if (typeof navigator !== 'undefined' && navigator.locks?.request) {
                return navigator.locks.request('fz-distribution-alliance', () => this.selectionAlliance(source, cachePublic));
            }
            return this.selectionAlliance(source, cachePublic);
        }
        static async selectionAlliance(source, cachePublic) {
            this.adressePrivee = null;
            this.accesAlliance = '';
            let somme = source.match(/^\/\/ FzzzPublic ([a-f0-9]{64})$/m)?.[1];
            if (!somme) throw new Error('Version publique invalide');
            const config = this.distribution;
            const pseudo = document.getElementById('pseudo')?.textContent.trim().normalize('NFC').toLowerCase();
            const alliance = document.getElementById('tag_alliance')?.textContent.trim();
            const serveur = location.hostname.match(/^(s\d+)\.fourmizzz\.fr$/)?.[1];
            if (!pseudo || !serveur || serveur !== config.serveur || alliance !== config.alliance) return source;
            this.accesAlliance = 'Distribution indisponible';
            if (!this.urlCoordinationValide(config.url) || !/^[a-f0-9]{64}$/.test(config.empreinteCoordination) ||
                !api.http || !api.get || !api.set) return source;
            const base = 'distribution:' + JSON.stringify([config.empreinteCoordination, serveur, alliance, pseudo]);
            const suivi = base + ':diagnostic';
            const historique = await this.lire(suivi);
            this.tracesDistribution = Array.isArray(historique) ? historique.slice(0, 3) : [];
            const cle = base + ':jeton', etat = base + ':etat', prive = 'membres:' + base;
            const cleCoord = async url => {
                const prefixe = 'coordination:joueur:' + JSON.stringify([url, serveur, alliance]) + ':';
                const id = Number(await this.lire(prefixe + 'alias:' + pseudo));
                return prefixe + (Number.isSafeInteger(id) && id > 0 ? 'id:' + id : 'pseudo:' + pseudo);
            };
            const urlValide = async url => this.urlCoordinationValide(url) && await this.empreinte(url) === config.empreinteCoordination;
            let jeton = await this.lire(cle);
            if (!/^[a-f0-9]{64}$/.test(jeton)) {
                const ancienne = await this.lire('coordination:url');
                const connu = await urlValide(ancienne) && await this.lire(await cleCoord(ancienne));
                jeton = /^[a-f0-9]{64}$/.test(connu) ? connu : this.secretCoordination();
                if (!await this.ecrireCoordination(cle, jeton)) return source;
            }
            const empreinte = await this.empreinte(jeton);
            const precedent = await this.lire(etat);
            let cache = await this.lire(prive);
            if (cache && (cache.empreinte !== empreinte || !await urlValide(cache.url) ||
                !Number.isSafeInteger(cache.date) || !/^[a-f0-9]{64}$/.test(cache.somme) ||
                !cache.source || await this.empreinteMembre(cache.source) !== cache.somme ||
                Date.now() - cache.date >= this.CACHE_EXPIRATION || cache.date > Date.now())) cache = null;
            const noter = (code, minutes, detail = '') => this.ecrireCoordination(etat, {code, somme, empreinte, detail, prochain: Date.now() + minutes * 60000});
            const activer = async (version, secours) => {
                const destination = await cleCoord(version.url);
                if (await this.lire(destination) !== jeton && !await this.ecrireCoordination(destination, jeton)) return source;
                this.adressePrivee = version.url;
                this.retirerAcces = async code => {
                    this.adressePrivee = null;
                    await noter(code, 15);
                    await this.supprimer(prive);
                };
                this.accesAlliance = secours ? 'Version membre en cache' : 'Validé';
                return version.source;
            };
            const reference = empreinte.slice(0, 12);
            const libelles = {EN_ATTENTE: 'En attente de validation', REFUSE: 'Demande refusée', REVOQUE: 'Accès révoqué',
                INELIGIBLE: 'Accès non disponible pour ce compte', A_REVALIDER: 'Nouvelle validation nécessaire', LIMITE: 'Demandes limitées'};
            const afficher = (code, detail = '') => {
                this.accesAlliance = (libelles[code] || 'Distribution indisponible' + (detail ? ' (' + detail + ')' : '')) + ' · ' + reference;
                if (['REFUSE', 'A_REVALIDER'].includes(code) && api.menu) {
                    try { api.menu('Alliance — Nouvelle demande', async () => {
                        if (!confirm('Envoyer une nouvelle demande à l’administrateur ?')) return;
                        if (!await this.ecrireCoordination(cle, this.secretCoordination())) return;
                        await this.supprimer(etat);
                        location.reload();
                    }); } catch (_) {}
                }
            };
            if (precedent?.empreinte === empreinte && precedent.prochain > Date.now() &&
                (precedent.code !== 'PAUSE' || precedent.detail) &&
                (precedent.somme === somme || precedent.code !== 'APPROUVE' && precedent.detail !== 'INTEGRITE')) {
                if (precedent.code === 'APPROUVE' && cache?.somme === somme) return activer(cache, false);
                if (precedent.code !== 'APPROUVE') {
                    afficher(precedent.code, precedent.detail);
                    return cache && precedent.code === 'PAUSE' ? activer(cache, true) : source;
                }
            }
            const trace = this.secretCoordination().slice(0, 16), date = Date.now();
            const etape = async (phase, prochain = 0) => {
                const ligne = {trace, date, phase, ms: Date.now() - date, prochain};
                this.tracesDistribution = [ligne, ...this.tracesDistribution.filter(t => t.trace !== trace).slice(0, 2)];
                await this.ecrireCoordination(suivi, this.tracesDistribution);
            };
            try {
                const aJour = cache?.somme === somme;
                await etape('DEPART');
                const r = await this.demanderDistribution({schema: 1, serveur, alliance, pseudo, empreinte, aJour, trace});
                if (!r || typeof r.etat !== 'string') throw new Error('REPONSE');
                if (Object.hasOwn(libelles, r.etat)) {
                    await noter(r.etat, r.etat === 'EN_ATTENTE' ? 5 : 60);
                    await this.supprimer(prive).catch(() => {});
                    await etape(r.etat);
                    afficher(r.etat);
                    return source;
                }
                if (r.etat !== 'APPROUVE') throw new Error(r.code || (r.etat === 'PAUSE' ? 'PAUSE_SERVEUR' : 'SERVEUR'));
                if (!this.urlCoordinationValide(r.url)) throw new Error('URL_COORDINATION');
                if (!await urlValide(r.url)) throw new Error('EMPREINTE_URL');
                const contenu = aJour ? cache.source : r.source;
                if (!contenu) throw new Error('BUNDLE_ABSENT');
                const signature = await this.empreinteMembre(contenu);
                if (!signature) throw new Error('ENTETE');
                if (signature !== somme && cachePublic && !aJour) {
                    const fichier = 'dist/outils-alliance.bundle.js';
                    const clePublique = this.PREFIXE_CACHE + fichier;
                    const versionLocale = this.version(source);
                    let publication;
                    try {
                        publication = await this.telecharger(fichier);
                        const marqueur = publication.match(/^\/\/ FzzzPublic ([a-f0-9]{64})$/m)?.[1];
                        if (marqueur !== signature || this.version(publication) !== this.version(contenu) ||
                            this.version(publication).localeCompare(versionLocale, 'en', {numeric: true}) < 0) throw new Error();
                        this.compiler(publication);
                    } catch (_) { throw new Error('INTEGRITE'); }
                    somme = signature;
                    const date = new Date().toISOString();
                    const persiste = await this.ecrire(clePublique, {source: publication, date});
                    Object.assign(cachePublic, {date, cache: this.version(publication), origine: 'GitHub',
                        erreur: persiste ? '' : 'Cache non persisté'});
                }
                if (signature !== somme) throw new Error('INTEGRITE');
                const version = {source: contenu, somme, url: r.url, empreinte, date: Date.now()};
                let stocke = await this.ecrireCoordination(prive, version);
                if (stocke && api.get) {
                    try {
                        const relu = await api.get(prive, null);
                        stocke = relu?.somme === somme && relu.empreinte === empreinte &&
                            relu.source === contenu && relu.url === r.url && relu.date === version.date;
                    } catch (_) { stocke = false; }
                }
                if (stocke) await noter('APPROUVE', 360);
                else await noter('PAUSE', 2, 'CACHE_NON_PERSISTE');
                const code = await activer(version, false);
                await etape(code === source ? 'STOCKAGE_JETON' : !stocke ? 'CACHE_NON_PERSISTE' :
                    aJour ? 'CACHE_REVALIDE' : 'BUNDLE_VERIFIE');
                return code;
            } catch (e) {
                const connu = /^(?:HTTP_\d{1,3}|GITHUB_\d{3}|LIAISON|ONGLET|LECTURE_A1|PROPRIETES|RELAIS|TRAITEMENT|REPONSE|A1_PERIME|DISTRIBUTION|DEMANDES|VERROU|JETON_GITHUB|EN_COURS|DEJA_LU|LECTURE_GITHUB|FORMAT_GITHUB|REDIRECTION|VIDE|HTML|JSON|DELAI|RESEAU|INTERROMPU|PAUSE_SERVEUR|SERVEUR|URL_COORDINATION|EMPREINTE_URL|BUNDLE_ABSENT|ENTETE|INTEGRITE)$/;
                const detail = connu.test(e?.message) ? e.message : 'LOCAL';
                const minutes = ['DEJA_LU', 'EN_COURS'].includes(detail) ? 1 : 15;
                await etape(detail, Date.now() + minutes * 60000);
                await noter('PAUSE', minutes, detail);
                afficher('PAUSE', detail);
                return cache ? activer(cache, true) : source;
            }
        }
        static async lancerVersion(source, etat, depuisCache = false) {
            let code = source;
            try { code = await this.choisirVersion(source, depuisCache ? etat : null); }
            catch (_) { this.accesAlliance = 'Distribution indisponible'; }
            if (!/^\/\/ FzzzPublic [a-f0-9]{64}$/m.test(source)) throw new Error('Publication Alliance invalide');
            etat.executee = this.version(code);
            this.log('Profil', this.accesAlliance.split(' · ')[0] || 'Public', etat.executee);
            this.compiler(code)();
        }
        static coordinationEnCours = new Map();
        static async jetonCoordination(cle) {
            if (!this.coordinationEnCours.has(cle)) {
                const p = (async () => {
                    let secret = await this.lire(cle);
                    if (!/^[a-f0-9]{64}$/.test(secret || '')) {
                        secret = this.secretCoordination();
                        if (!await this.ecrireCoordination(cle, secret)) throw new Error('Stockage sécurisé indisponible.');
                    }
                    return secret;
                })();
                this.coordinationEnCours.set(cle, p);
                p.catch(() => this.coordinationEnCours.delete(cle));
            }
            return this.coordinationEnCours.get(cle);
        }
        static async appelerCoordination(d) {
            const url = await this.configurationCoordination();
            if (!url || !api.http || !api.get || !api.set) throw new Error('Coordination non configurée.');
            const serveur = location.hostname.match(/^(s\d+)\.fourmizzz\.fr$/)?.[1];
            if (!serveur || !d.pseudo || !d.alliance) throw new Error('Compte Fourmizzz indisponible.');
            const prefixe = 'coordination:joueur:' + JSON.stringify([url, serveur, d.alliance]) + ':';
            const alias = prefixe + 'alias:' + d.pseudo.toLowerCase();
            const id = Number(await this.lire(alias));
            const cle = prefixe + (Number.isSafeInteger(id) && id > 0 ? 'id:' + id : 'pseudo:' + d.pseudo.toLowerCase());
            const jeton = await this.jetonCoordination(cle);
            const corps = {serveur, alliance: d.alliance, pseudo: d.pseudo, action: d.action, data: d.data, jeton, versionClient: d.versionClient, versionLoader: this.versionLoader?.() || 'inconnue'};
            let resultat = await this.envoyerCoordination(url, corps);
            const lireStatut = r => d.action === 'statut' ? r : d.action === 'lot_activites' && d.data?.principale?.action === 'statut' && r.principale?.ok ? r.principale.resultat : null;
            const statut = lireStatut(resultat);
            if (Number.isSafeInteger(statut?.id) && statut.id > 0) {
                const cleId = prefixe + 'id:' + statut.id;
                const stable = await this.lire(cleId);
                if (/^[a-f0-9]{64}$/.test(stable || '') && stable !== jeton) {
                    resultat = await this.envoyerCoordination(url, {...corps, jeton: stable});
                } else if (!stable) {
                    if (!await this.ecrireCoordination(cleId, jeton)) throw new Error('Stockage sécurisé indisponible.');
                }
                if (!await this.ecrireCoordination(alias, lireStatut(resultat)?.id || statut.id)) throw new Error('Stockage sécurisé indisponible.');
            }
            const decision = lireStatut(resultat)?.etat;
            if (['REVOQUE', 'REFUSE', 'A_REVALIDER', 'SUSPENDU'].includes(decision)) {
                await this.retirerAcces?.(decision === 'SUSPENDU' ? 'INELIGIBLE' : decision);
            }
            return resultat;
        }
        static CLE_HORLOGE = 'fz_coordination_horloge';
        static DUREE_HORLOGE = 24 * 3600000;
        static DELAI_HORLOGE_MAX = 4000;
        static horlogeCoordination() {
            try {
                const h = JSON.parse(localStorage.getItem(this.CLE_HORLOGE) || 'null'), age = Date.now() - h?.date;
                if (h && Number.isSafeInteger(h.decalage) && Math.abs(h.decalage) <= this.DUREE_HORLOGE &&
                    Number.isFinite(h.incertitude) && h.incertitude >= 0 && h.incertitude <= this.DELAI_HORLOGE_MAX / 2 &&
                    age >= 0 && age <= this.DUREE_HORLOGE) return h;
            } catch (_) {}
            return null;
        }
        static memoriserHorlogeCoordination(r, envoi, reception, duree) {
            const a = r?.serveurReceptionUTC, b = r?.serveurUTC;
            if (![a, b, envoi, reception].every(Number.isSafeInteger) || a <= 0 || b < a ||
                reception < envoi || !Number.isFinite(duree) || Math.abs(reception - envoi - duree) > 1000) return null;
            const transit = reception - envoi - (b - a);
            if (transit < -100 || transit > this.DELAI_HORLOGE_MAX) return null;
            let decalage = Math.round(((a - envoi) + (b - reception)) / 2);
            if (Math.abs(decalage) > this.DUREE_HORLOGE) return null;
            if (Math.abs(decalage) < 1000) decalage = 0;
            const ancien = this.horlogeCoordination(), incertitude = Math.max(0, transit) / 2;
            if (ancien && Math.abs(ancien.decalage - decalage) <= Math.max(1000, ancien.incertitude + incertitude)) decalage = ancien.decalage;
            const h = {decalage, date: reception, incertitude};
            try { localStorage.setItem(this.CLE_HORLOGE, JSON.stringify(h)); } catch (_) {}
            return h;
        }
        static localiserVueCoordination(action, resultat, decalage, data) {
            if (!resultat) return resultat;
            decalage = decalage || 0;
            const vue = v => {
                if (!v || !Array.isArray(v.attaques) && v.inchangee !== true) return v;
                return {...v, decalageHorlogeMs: decalage,
                    projectionDepuis: Number.isSafeInteger(v.projectionDepuis) ? v.projectionDepuis - decalage : v.projectionDepuis,
                    ...(Array.isArray(v.attaques) ? {attaques: v.attaques.map(a => {
                        const t = Date.parse(a.arriveeUTC);
                        return Number.isFinite(t) ? {...a, arriveeUTC: new Date(t - decalage).toISOString()} : a;
                    })} : {})};
            };
            if (action === 'lot_activites' && resultat.projection?.ok && resultat.projection.resultat) {
                resultat = {...resultat, projection: {...resultat.projection, resultat: vue(resultat.projection.resultat)}};
            }
            if (action === 'vue') return vue(resultat);
            if (action === 'membres' || action === 'statut') {
                return resultat.vue ? {...resultat, vue: vue(resultat.vue)} : resultat;
            }
            if (action === 'lot_activites' && resultat.principale?.ok && data?.principale) return {...resultat,
                principale: {...resultat.principale, resultat: this.localiserVueCoordination(data.principale.action, resultat.principale.resultat, decalage, data.principale.data)}};
            return resultat;
        }
        static SCHEMA_COORDINATION = 1;
        static bilanCoordination = {partagees: 0, schema: 'non consulté'};
        static verifierSchemaCoordination(resultat) {
            const schema = resultat.schema;
            this.bilanCoordination.schema = schema === undefined ? 'non communiqué' :
                Number.isSafeInteger(schema) ? 'S' + schema : 'invalide';
            if (schema === undefined || schema === this.SCHEMA_COORDINATION || (resultat.ok === false && resultat.code === 'CLIENT_INCOMPATIBLE')) return;
            const erreur = new Error('Version incompatible de Coordination (' + this.bilanCoordination.schema +
                ', attendu S' + this.SCHEMA_COORDINATION + '). Vérifiez le déploiement et le loader.');
            erreur.code = 'SERVEUR_INCOMPATIBLE';
            erreur.retryAfterMs = 900000;
            throw erreur;
        }
        static envoyerCoordination(url, corps) {
            if (['statut', 'vue', 'livraisons'].includes(corps.action) && !corps.data?.resumeLivraisons &&
                typeof AbortController !== 'undefined' && typeof navigator !== 'undefined' && navigator.locks?.request &&
                typeof BroadcastChannel === 'function' &&
                typeof crypto !== 'undefined' && crypto.subtle && typeof TextEncoder !== 'undefined') {
                return this.lectureCoordination(url, corps);
            }
            return this.transmettreCoordination(url, corps);
        }
        static async lectureCoordination(url, corps) {
            const lire = () => this.transmettreCoordination(url, corps);
            let canal, entre = false, timer;
            try {
                const hash = async texte => Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',
                    new TextEncoder().encode(texte))), n => n.toString(16).padStart(2, '0')).join('');
                const cle = await hash(JSON.stringify([this.SCHEMA_COORDINATION, url, corps]));
                const verrou = 'fz-lecture-' + await hash(cle);
                canal = new BroadcastChannel('fz-reponse-' + cle);
                const reponse = new Promise(resolve => {
                    canal.onmessage = e => resolve(e.data);
                });
                const transmettre = async () => {
                    const publier = message => {
                        try { canal.postMessage({...message, schema: this.bilanCoordination.schema}); } catch (_) {}
                    };
                    try {
                        const resultat = await lire();
                        publier({resultat});
                        return resultat;
                    } catch (e) {
                        publier({erreur: e.message, code: e.code, retryAfterMs: e.retryAfterMs});
                        throw e;
                    }
                };
                return await navigator.locks.request(verrou, {ifAvailable: true}, async libre => {
                    entre = true;
                    if (libre) return transmettre();
                    const controle = new AbortController();
                    timer = setTimeout(() => controle.abort(), 26000);
                    let repris = false;
                    try {
                        return await navigator.locks.request(verrou, {signal: controle.signal}, async () => {
                            repris = true;
                            clearTimeout(timer);
                            // Le message peut parvenir juste après la libération du verrou.
                            const partage = await Promise.race([reponse, new Promise(resolve => {
                                timer = setTimeout(() => resolve(null), 120);
                            })]);
                            if (!partage) return transmettre();
                            this.bilanCoordination.partagees++;
                            this.bilanCoordination.schema = partage.schema;
                            if (partage.erreur) throw Object.assign(new Error(partage.erreur), {
                                code: partage.code, retryAfterMs: partage.retryAfterMs
                            });
                            return partage.resultat;
                        });
                    } catch (e) {
                        if (repris) throw e;
                        return lire();
                    }
                });
            } catch (e) {
                if (entre) throw e;
                return lire();
            } finally {
                if (timer !== undefined) clearTimeout(timer);
                canal?.close();
            }
        }
        static async transmettreCoordination(url, corps) {
            let h = this.horlogeCoordination();
            for (let tentative = 0; tentative < 2; tentative++) {
                const {resultat, mesure} = await this.requeteCoordination(url, {...corps, schema: this.SCHEMA_COORDINATION, decalageHorlogeMs: h?.decalage ?? null});
                this.verifierSchemaCoordination(resultat);
                if (resultat.ok === true) return this.localiserVueCoordination(corps.action, resultat, mesure?.decalage ?? h?.decalage ?? resultat.decalageHorlogeMs ?? 0, corps.data);
                if (tentative === 0 && resultat.code === 'HORLOGE_A_SYNCHRONISER' && mesure && mesure.decalage !== h?.decalage) {
                    h = mesure;
                    continue;
                }
                const erreur = new Error(String(resultat.erreur || 'Coordination : accès refusé.').slice(0, 200));
                erreur.code = resultat.code;
                if (Number.isSafeInteger(resultat.retryAfterMs) && resultat.retryAfterMs > 0) erreur.retryAfterMs = /accès temporairement suspendu|joueur suspendu/i.test(erreur.message)
                    ? resultat.retryAfterMs : Math.min(25 * 3600000, resultat.retryAfterMs);
                throw erreur;
            }
        }
        static erreurHttpCoordination(r) {
            const status = Number(r.status);
            if (!Number.isInteger(status) || status < 100 || status > 599) return new Error('Coordination : connexion Google impossible.');
            const entetes = String(r.responseHeaders || '');
            const lire = nom => entetes.match(new RegExp('^' + nom + ':[ \t]*([^\r\n]+)', 'im'))?.[1].trim();
            const attente = lire('Retry-After'), date = Date.parse(lire('Date') || '');
            const delai = /^\d+$/.test(attente || '') ? Number(attente) * 1000 : Date.parse(attente || '') - (Number.isFinite(date) ? date : Date.now());
            const valide = Number.isFinite(delai) && delai > 0 ? Math.min(25 * 3600000, Math.floor(delai)) : 0;
            const message = status === 429 ? 'Quota ou limite de requêtes Google' :
                [401, 403].includes(status) ? 'Accès Google refusé' : status === 408 ? 'Délai dépassé' :
                    status >= 500 ? 'Service Google indisponible' : 'Requête Google refusée';
            const erreur = Object.assign(new Error('Coordination : ' + message + ' (HTTP ' + status + ').'), {code: 'HTTP_' + status});
            const minimum = status === 429 ? (valide ? 60000 : 900000) : status >= 400 && status < 500 && status !== 408 ? 900000 : 0;
            if (valide || minimum) erreur.retryAfterMs = Math.max(valide, minimum);
            return erreur;
        }
        static requeteCoordination(url, corps) {
            return new Promise((resolve, reject) => {
                const envoi = Date.now(), debut = typeof performance !== 'undefined' ? performance.now() : envoi;
                let termine = false;
                const refuser = erreur => {
                    if (termine) return;
                    termine = true;
                    reject(erreur);
                };
                const echec = () => refuser(new Error('Coordination : connexion Google impossible.'));
                const terminer = r => {
                    if (termine) return;
                    try {
                        if (r.finalUrl && !['script.google.com', 'script.googleusercontent.com'].includes(new URL(r.finalUrl).hostname))
                            return refuser(Object.assign(new Error('Coordination : accès refusé (redirection inattendue).'), {code: 'REDIRECTION_INATTENDUE', retryAfterMs: 900000}));
                        if (r.status !== 200) return refuser(this.erreurHttpCoordination(r));
                        const reception = Date.now(), duree = (typeof performance !== 'undefined' ? performance.now() : reception) - debut;
                        const resultat = JSON.parse(r.responseText);
                        if (!resultat || typeof resultat !== 'object' || Array.isArray(resultat) || typeof resultat.ok !== 'boolean')
                            throw new Error('Réponse invalide');
                        const mesure = resultat.schema !== undefined && resultat.schema !== this.SCHEMA_COORDINATION ? null : this.memoriserHorlogeCoordination(resultat, envoi, reception, duree);
                        termine = true;
                        resolve({resultat, mesure});
                    } catch (_) { refuser(new Error('Coordination : réponse illisible de Google.')); }
                };
                try {
                    const data = JSON.stringify({...corps, clientUTC: envoi});
                    if (data.length > 200000) {
                        termine = true;
                        reject(new Error('Coordination : requête locale trop volumineuse, non envoyée.'));
                        return;
                    }
                    const r = api.http({method: 'POST', url, anonymous: true, headers: {'Content-Type': 'application/json'}, data, timeout: 25000, onload: terminer, onerror: echec, ontimeout: echec, onabort: echec});
                    if (typeof r?.then === 'function') r.then(terminer, echec);
                } catch (_) { echec(); }
            });
        }
        static compiler(source) {
            const page = typeof unsafeWindow !== 'undefined' ? unsafeWindow : null;
            const coordination = Object.freeze({disponible: () => this.configurationCoordination().then(Boolean),
                appeler: d => this.appelerCoordination({...d, versionClient: this.version(source)}),
                horloge: () => this.horlogeCoordination(), decalage: () => this.horlogeCoordination()?.decalage || 0,
                viderHorloge: () => localStorage.removeItem(this.CLE_HORLOGE)});
            const info = {...api.info, script: {...api.info?.script, version: this.version(source)}};
            const menu = (...args) => {
                if (!api.menu) return;
                try { Promise.resolve(api.menu(...args)).catch(e => this.log('Menu :', e.message)); } catch (e) { this.log('Menu :', e.message); }
            };
            const diagnostic = Object.freeze({
                diagnostic: () => this.diagnostic(),
                verifier: () => this.verifierLoader(),
                actualiser: () => this.actualiser(true),
                vider: () => this.vider(),
                mettreAJour: () => window.open(this.URL + this.FICHIER_LOADER + '?t=' + Date.now(), '_blank', 'noopener,noreferrer')
            });
            const fn = new Function('GM_info', 'GM_registerMenuCommand', 'FzzzCoordination', 'FzzzPage', 'FzzzLoaderDiagnostic', 'FzzzAccesAlliance', source);
            return () => fn(info, menu, coordination, page, diagnostic, this.accesAlliance);
        }
        static async charger(fichier, force) {
            const cle = this.PREFIXE_CACHE + fichier;
            const cache = await this.lire(cle);
            const etat = this.etats[fichier] ??= {};
            etat.cache = this.version(cache?.source);
            etat.date = cache?.date ?? 'aucune';
            const utiliser = (c, origine) => {
                if (!c?.source || this.age(c) >= this.CACHE_EXPIRATION) throw new Error('Aucun cache utilisable');
                etat.origine = origine;
                return this.lancerVersion(c.source, etat, origine === 'Cache valide');
            };
            if (!force && cache?.source && this.age(cache) < this.CACHE_VALIDITE) {
                await utiliser(cache, 'Cache valide'); return true;
            }
            let source, fn;
            try {
                etat.verification = new Date().toISOString();
                source = await this.telecharger(fichier);
                etat.distante = this.version(source);
                if (!/^\/\/ FzzzPublic [a-f0-9]{64}$/m.test(source)) throw new Error('Publication Alliance non compatible');
                this.compiler(source);
            } catch (e) {
                etat.erreur = e.message;
                this.log(fichier, e.message);
                if (e.status === 404 || e.status === 410) { await this.supprimer(cle); return false; }
                if (!force) { await utiliser(cache, 'Cache de secours'); return true; }
                return false;
            }
            const nouveau = {source, date: new Date().toISOString()};
            if (!force) {
                // Ne jamais réexécuter un autre bundle après une erreur partielle.
                await this.lancerVersion(source, etat);
                etat.origine = 'GitHub';
            }
            const persiste = await this.ecrire(cle, nouveau);
            etat.cache = this.version(source);
            etat.date = nouveau.date;
            etat.erreur = persiste ? '' : 'Cache non persisté';
            this.log(fichier, 'Téléchargé', etat.cache);
            return persiste;
        }
        static async actualiser(force = false) {
            if (this.occupé) return;
            this.occupé = true;
            this.afficher();
            try {
                const m = await this.manifeste(force);
                let ok = !force || m.persiste;
                for (const fichier of m.liste) {
                    try { if (!await this.charger(fichier, force)) ok = false; }
                    catch (e) { ok = false; this.log(fichier, e.message); }
                }
                if (force && ok) { this.log('Actualisation réussie — rechargement'); location.reload(); }
                else this.log(force ? 'Actualisation incomplète — aucun rechargement automatique' : 'Chargement terminé');
            } catch (e) { this.log(e.message); }
            finally { this.occupé = false; this.afficher(); }
        }
        static async vider() {
            if (this.occupé || !confirm('Vider le cache du Loader ? Les outils déjà exécutés restent actifs jusqu’au rechargement.')) return;
            this.occupé = true;
            try {
                const m = await this.lire(this.CLE_MANIFEST);
                const cles = new Set([this.CLE_MANIFEST, ...Object.keys(this.etats).map(f => this.PREFIXE_CACHE + f)]);
                if (Array.isArray(m?.liste)) for (const f of m.liste) cles.add(this.PREFIXE_CACHE + f);
                if (api.list) for (const cle of await api.list()) if (cle.startsWith(this.PREFIXE_CACHE)) cles.add(cle);
                if (api.list) for (const cle of await api.list()) if (cle.startsWith('membres:distribution:') || cle === 'cache:script:dist/outils-alliance.bundle.js') cles.add(cle);
                for (const cle of cles) await this.supprimer(cle);
                for (const e of Object.values(this.etats)) { e.cache = 'vidé'; e.date = 'aucune'; }
                this.log('Cache vidé.');
            } catch (e) { this.log('Suppression :', e.message); }
            finally { this.occupé = false; this.afficher(); }
        }
        static versionLoader() { return api.info?.script?.version ?? 'inconnue'; }
        static async verifierLoader() {
            if (this.verificationLoaderEnCours) return;
            this.verificationLoaderEnCours = true;
            this.etatLoader.verification = new Date().toISOString();
            this.etatLoader.distante = 'vérification en cours';
            this.etatLoader.erreur = '';
            this.afficher();
            try {
                const source = await this.telecharger(this.FICHIER_LOADER);
                const version = this.version(source);
                if (version === 'inconnue') { throw new Error('Version distante introuvable'); }
                this.etatLoader.distante = version;
                this.log('Version distante du Loader :', version);
            } catch (e) {
                this.etatLoader.distante = 'indisponible';
                this.etatLoader.erreur = e.message;
                this.log('Vérification du Loader :', e.message);
            } finally {
                this.verificationLoaderEnCours = false;
                this.afficher();
            }
        }
        static diagnostic() {
            return [
                'Loader ' + this.versionLoader(),
                'Coordination — attendu S' + this.SCHEMA_COORDINATION + ' · serveur ' + this.bilanCoordination.schema +
                    ' · lectures partagées reçues sur cette page ' + this.bilanCoordination.partagees,
                ...this.bilanDistribution(),
                'Gestionnaire : ' + (api.info?.scriptHandler ?? 'inconnu'),
                'API : ' + Object.entries(api)
                    .filter(([k]) => k !== 'info')
                    .map(([k, v]) => k + '=' + Boolean(v))
                    .join(', '),
                '',
                'LOADER',
                '    installée : ' + this.versionLoader(),
                '    distante : ' + this.etatLoader.distante,
                '    vérification : ' + this.etatLoader.verification,
                '    erreur : ' + this.etatLoader.erreur,
                '',
                'OUTILS',
                'Coordination : schéma 1 — horloge ' + (this.horlogeCoordination() ? this.horlogeCoordination().decalage + ' ms (±' + Math.ceil(this.horlogeCoordination().incertitude) + ' ms)' : 'non synchronisée'),
                `Cache : ${this.formaterDuree(this.CACHE_VALIDITE)} / expiration : ${this.formaterDuree(this.CACHE_EXPIRATION)}`,
                ...Object.entries(this.etats).flatMap(([f, e]) => [
                    f,
                    ...Object.entries(e).map(([k, v]) => '    ' + k + ' : ' + v)
                ]),
                '',
                ...this.journal
            ].join('\n');
        }
        static afficher() {
            if (!this.sortie) return;
            this.sortie.value = this.diagnostic();
            for (const b of this.actions) b.disabled = this.occupé;
        }
        static interface() {
            if (document.getElementById('fz-loader-diagnostic')) return false;
            const racine = document.createElement('div');
            racine.id = 'fz-loader-diagnostic';
            const shadow = racine.attachShadow({mode: 'open'});
            shadow.innerHTML = `<style>
                :host { font: 14px Arial,sans-serif; color: #38240e; }
                button { font: inherit; color: #38240e; background: #e4c47d; border: 1px solid #88602c; border-radius: 6px; padding: 8px; cursor: pointer; }
                dialog { position: fixed; inset: 0; margin: auto; width: min(440px,calc(100vw - 16px)); max-height: 75vh; overflow: auto; box-sizing: border-box; background: #dfc28a; border: 1px solid #88602c; border-radius: 10px; padding: 12px; z-index: 2147483647; box-shadow: 0 3px 15px #0005; }
                dialog:not([open]) { display: none; } textarea { box-sizing: border-box; width: 100%; height: 34vh; font: 12px monospace; background: #fff4d9; color: #38240e; }
                #fermer { position: absolute; top: 5px; right: 5px; display: inline-flex; align-items: center; justify-content: center; appearance: none; width: 30px; height: 30px; border: 0; padding: 0; background: transparent; color: #b90000; font: 900 29px/1 Arial, sans-serif; cursor: pointer; }
                #fermer:hover { color: #e00000; }
                #fermer:focus-visible { outline: 2px solid #b90000; outline-offset: 1px; }
                dialog > strong { display: block; padding-right: 28px; }
                .actions { display: flex; flex-wrap: wrap; gap: 6px; margin: 8px 0; }
                </style>
                <dialog aria-label="Diagnostic du Loader">
                    <button id="fermer" type="button" aria-label="Fermer" title="Fermer">×</button>
                    <strong>Diagnostic du Loader ${this.versionLoader()}</strong>
                    <div class="actions">
                        <button id="maj-loader">Mettre à jour le Loader</button>
                        <button id="maj">Forcer la mise à jour des outils</button>
                        <button id="vider">Vider le cache</button>
                        <button id="copier">Copier le diagnostic</button>
                    </div>
                    <textarea readonly aria-label="Diagnostic"></textarea>
                </dialog>`;
            const panneau = shadow.querySelector('dialog');
            this.sortie = shadow.querySelector('textarea');
            const majLoader = shadow.querySelector('#maj-loader');
            const maj = shadow.querySelector('#maj');
            const vider = shadow.querySelector('#vider');
            this.actions = [majLoader, maj, vider];
            const ouvrir = () => {
                this.afficher();
                if (!panneau.open) { panneau.showModal(); this.verifierLoader(); }
            };
            majLoader.onclick = () => {
                window.open(
                    this.URL + this.FICHIER_LOADER + '?t=' + Date.now(),
                    '_blank',
                    'noopener,noreferrer'
                );
            };
            shadow.querySelector('#fermer').onclick = () => panneau.close();
            const dehors = event => {
                if (event.target !== panneau) return false;
                const r = panneau.getBoundingClientRect();
                return event.clientX < r.left || event.clientX > r.right || event.clientY < r.top || event.clientY > r.bottom;
            };
            let appuiDehors = false;
            panneau.addEventListener('pointerdown', event => { appuiDehors = dehors(event); });
            panneau.addEventListener('click', event => {
                if (appuiDehors && dehors(event)) panneau.close();
                appuiDehors = false;
            });
            maj.onclick = () => this.actualiser(true);
            vider.onclick = () => this.vider();
            shadow.querySelector('#copier').onclick = async () => {
                try { await navigator.clipboard.writeText(this.diagnostic()); this.log('Diagnostic copié'); }
                catch (_) { this.sortie.focus(); this.sortie.select(); this.sortie.setSelectionRange(0, this.sortie.value.length); }
            };
            document.body.append(racine);
            const integrer = () => {
                const parametres = document.getElementById('rc-parametres-dialog');
                if (!parametres || parametres.querySelector('#fz-loader-parametres')) return;
                const bouton = document.createElement('button');
                bouton.id = 'fz-loader-parametres';
                bouton.type = 'button';
                bouton.className = 'fz-bouton';
                bouton.textContent = 'Diagnostic du Loader';
                bouton.addEventListener('click', ouvrir);
                (parametres.querySelector('.fz-actions') ?? parametres).append(bouton);
            };
            const observer = new MutationObserver(integrer);
            observer.observe(document.body, {childList: true, subtree: true});
            integrer();
            if (api.menu) {
                try {
                    Promise.resolve(api.menu('Diagnostic du Loader', ouvrir)).catch(() => {});
                } catch (_) {}
            }
            this.afficher();
            return true;
        }
    }
    if (Loader.interface()) Loader.actualiser();
})();
