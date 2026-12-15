class Profiler {
    static init() {
        'use strict';
        if (window.top !== window.self) return;

        const API = '/api/exports/';
        const TRANCHES_2H = [
            [0, 2, '00h-02h'], [2, 4, '02h-04h'], [4, 6, '04h-06h'], [6, 8, '06h-08h'],
            [8, 10, '08h-10h'], [10, 12, '10h-12h'], [12, 14, '12h-14h'], [14, 16, '14h-16h'],
            [16, 18, '16h-18h'], [18, 20, '18h-20h'], [20, 22, '20h-22h'], [22, 24, '22h-00h']
        ];

        const cacheVersions = new Map();
        const cacheXajaxReponses = new Map();
        let listeVersionsCache = null;

        const STORAGE_KEY_FORUM_IDS = 'fz_profiler_forum_ids_v1';
        const STORAGE_KEY_TOPIC_IDS = 'fz_profiler_topic_ids_v1';

        function chargerIdsStockes(cle) {
            try {
                const raw = localStorage.getItem(cle);
                const arr = raw ? JSON.parse(raw) : [];
                return new Set(Array.isArray(arr) ? arr.map(String) : []);
            } catch (_) {
                return new Set();
            }
        }

        function sauvegarderIdsStockes(cle, setIds) {
            try {
                localStorage.setItem(cle, JSON.stringify([...setIds].slice(-100)));
            } catch (_) { }
        }

        const forumIdsConnus = chargerIdsStockes(STORAGE_KEY_FORUM_IDS);
        const topicIdsConnus = chargerIdsStockes(STORAGE_KEY_TOPIC_IDS);
        let menuForumChargeAuto = false;

        const norm = (s) => String(s || '')
            .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
            .toLowerCase().trim();

        const toDate = (v) => new Date(Date.UTC(
            +v.slice(0, 4), +v.slice(4, 6) - 1, +v.slice(6, 8),
            +v.slice(8, 10), +v.slice(10, 12)
        ));

        const heureParisInt = (v) => {
            const d = toDate(v);
            try {
                const parts = new Intl.DateTimeFormat('en-GB', {
                    timeZone: 'Europe/Paris', hour: '2-digit', hourCycle: 'h23'
                }).formatToParts(d);
                const h = parseInt(parts.find((x) => x.type === 'hour')?.value ?? '0', 10);
                return Number.isNaN(h) ? 0 : h;
            } catch (_) {
                return d.getHours();
            }
        };

        const tranche2hIndex = (h) => Math.max(0, Math.min(11, Math.floor((((h % 24) + 24) % 24) / 2)));

        function extraireIdsDepuisHtml(htmlStr) {
            if (!htmlStr) return false;
            let ajoute = false;
            for (const m of htmlStr.matchAll(/(?:xajax_)?callGetForum\s*\(\s*['"]?(\d+)['"]?/gi)) {
                if (!forumIdsConnus.has(m[1])) { forumIdsConnus.add(m[1]); ajoute = true; }
            }
            for (const m of htmlStr.matchAll(/(?:xajax_)?callGetTopic\s*\(\s*['"]?(\d+)['"]?/gi)) {
                if (!topicIdsConnus.has(m[1])) { topicIdsConnus.add(m[1]); ajoute = true; }
            }
            for (const m of htmlStr.matchAll(/(?:getTopic|loadTopic|openTopic|voirSujet|lireSujet)\s*\(\s*['"]?(\d+)['"]?/gi)) {
                if (!topicIdsConnus.has(m[1])) { topicIdsConnus.add(m[1]); ajoute = true; }
            }
            for (const m of htmlStr.matchAll(/[?&](?:topic|id_topic|sujet|id)=(\d+)\b/gi)) {
                if (!topicIdsConnus.has(m[1])) { topicIdsConnus.add(m[1]); ajoute = true; }
            }
            for (const m of htmlStr.matchAll(/(?:topic[_-]?id|sujet[_-]?id|callGetTopic[^\d]{0,20})(\d{4,8})/gi)) {
                if (!topicIdsConnus.has(m[1])) { topicIdsConnus.add(m[1]); ajoute = true; }
            }
            if (ajoute) {
                sauvegarderIdsStockes(STORAGE_KEY_FORUM_IDS, forumIdsConnus);
                sauvegarderIdsStockes(STORAGE_KEY_TOPIC_IDS, topicIdsConnus);
            }
            return ajoute;
        }

        function scannerIdsForumDom() {
            extraireIdsDepuisHtml(document.documentElement?.innerHTML || '');
            try {
                const els = document.querySelectorAll('[onclick], a[href], [data-topic], [data-id]');
                for (const el of els) {
                    const blob = [
                        el.getAttribute('onclick') || '',
                        el.getAttribute('href') || '',
                        el.getAttribute('data-topic') || '',
                        el.getAttribute('data-id') || ''
                    ].join(' ');
                    for (const m of blob.matchAll(/(\d{2,8})/g)) {
                        if (/(?:topic|sujet|forum|get|lire|voir|ouvrir|xajax)/i.test(blob)) {
                            topicIdsConnus.add(m[1]);
                        }
                    }
                }
                sauvegarderIdsStockes(STORAGE_KEY_TOPIC_IDS, topicIdsConnus);
            } catch (_) { }
        }

        async function decouvrirForumsEtTopicsAuto(onProgress = null) {
            scannerIdsForumDom();
            if (menuForumChargeAuto && (forumIdsConnus.size > 0 || topicIdsConnus.size > 0)) return;
            menuForumChargeAuto = true;
            try {
                for (const urlMenu of ['/alliance.php?forum_menu', '/alliance.php']) {
                    if (typeof onProgress === 'function') {
                        onProgress(`Découverte des forums & sujets (${urlMenu})…`);
                    }
                    const r = await fetch(urlMenu, {
                        credentials: 'same-origin',
                        cache: 'no-store'
                    });
                    if (!r.ok) continue;
                    const htmlMenu = await r.text();
                    extraireIdsDepuisHtml(htmlMenu);

                    for (const m of htmlMenu.matchAll(/xajax_(call[A-Za-z0-9_]+)\s*\(([^)]*)\)/gi)) {
                        const fnName = m[1];
                        if (/Forum|Topic|Sujet|Menu|Liste/i.test(fnName)) {
                            const args = [...m[2].matchAll(/['"]?([^'",\s]+)['"]?/g)].map((x) => x[1]);
                            try {
                                const params = new URLSearchParams();
                                params.set('xjxr', String(Date.now()));
                                params.set('xajax', fnName);
                                params.set('xajaxr', String(Date.now()));
                                for (const a of args) params.append('xajaxargs[]', a);

                                const resp = await fetch(urlMenu, {
                                    method: 'POST',
                                    credentials: 'same-origin',
                                    cache: 'no-store',
                                    headers: {
                                        'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8',
                                        'X-Requested-With': 'XMLHttpRequest'
                                    },
                                    body: params.toString()
                                });
                                if (resp.ok) {
                                    const xml = await resp.text();
                                    const cd = [...xml.matchAll(/<!\[CDATA\[([\s\S]*?)\]\]>/g)].map((x) => x[1]).join('\n');
                                    extraireIdsDepuisHtml(cd || xml);
                                }
                            } catch (_) { }
                        }
                    }
                }
            } catch (_) { }
        }

        const origOpen = XMLHttpRequest.prototype.open;
        const origSend = XMLHttpRequest.prototype.send;
        XMLHttpRequest.prototype.open = function (method, url, ...rest) {
            this._fzUrl = url;
            return origOpen.call(this, method, url, ...rest);
        };
        XMLHttpRequest.prototype.send = function (body, ...rest) {
            try {
                const s = typeof body === 'string' ? body : '';
                if (s.includes('callGetForum')) {
                    for (const m of s.matchAll(/xajaxargs\[\]=(\d+)/g)) forumIdsConnus.add(m[1]);
                    sauvegarderIdsStockes(STORAGE_KEY_FORUM_IDS, forumIdsConnus);
                }
                if (s.includes('callGetTopic')) {
                    for (const m of s.matchAll(/xajaxargs\[\]=(\d+)/g)) topicIdsConnus.add(m[1]);
                    sauvegarderIdsStockes(STORAGE_KEY_TOPIC_IDS, topicIdsConnus);
                }
            } catch (_) { }
            return origSend.call(this, body, ...rest);
        };

        function detecterPseudoPageProfil() {
            try {
                const params = new URLSearchParams(location.search);
                const p = params.get('Pseudo') || params.get('pseudo');
                if (p && p.trim()) return p.trim();
            } catch (_) { }
            if (/membre\.php/i.test(location.pathname)) {
                const titre = document.querySelector('#centre h1, #centre h2, .titre_membre, h1, h2');
                const m = (titre?.textContent || '').trim().match(/profil\s+(?:de\s+)?([^\s\n\r(]+)/i);
                if (m && m[1]) return m[1].trim();
            }
            return '';
        }

        async function fetchJson(url) {
            const r = await fetch(url, { credentials: 'same-origin', cache: 'no-store' });
            if (!r.ok) throw new Error('HTTP ' + r.status);
            return r.json();
        }

        async function getVersions() {
            if (listeVersionsCache && Array.isArray(listeVersionsCache.players) && listeVersionsCache.players.length) {
                return listeVersionsCache;
            }
            const data = await fetchJson(API);
            listeVersionsCache = data;
            return data;
        }

        async function getPlayersSnapshot(version) {
            if (cacheVersions.has(version)) return cacheVersions.get(version);
            const list = await fetchJson(API + 'players/?version=' + encodeURIComponent(version));
            const map = new Map();
            if (Array.isArray(list)) {
                list.forEach((j) => {
                    if (j && j.id !== undefined) map.set(j.id, j);
                });
            }
            cacheVersions.set(version, map);
            return map;
        }

        function associerMouvements(mouvements) {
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

        function parseDateFr(j, mo, a) {
            const jour = parseInt(j, 10);
            const mois = parseInt(mo, 10);
            let annee = parseInt(a, 10);
            if (annee < 100) annee += annee >= 70 ? 1900 : 2000;
            if (jour < 1 || jour > 31 || mois < 1 || mois > 12 || annee < 2000 || annee > 2100) return null;
            const d = new Date(annee, mois - 1, jour);
            return Number.isNaN(d.getTime()) ? null : {
                date: d,
                ms: d.getTime(),
                label: `${String(jour).padStart(2, '0')}/${String(mois).padStart(2, '0')}/${annee}`
            };
        }

        function dateBlocDansPlage(texteBloc, maxAgeJoursForum) {
            if (!maxAgeJoursForum || maxAgeJoursForum <= 0) {
                const m = String(texteBloc || '').match(/\b([0-2]?\d|3[01])[\/-](0?[1-9]|1[0-2])[\/-](\d{2,4})\b/);
                const p = m ? parseDateFr(m[1], m[2], m[3]) : null;
                return { ok: true, dateLabel: p ? p.label : '' };
            }
            const limiteMs = Date.now() - maxAgeJoursForum * 86400000;
            const datesDetectees = [];

            for (const m of String(texteBloc || '').matchAll(/\b([0-2]?\d|3[01])[\/-](0?[1-9]|1[0-2])[\/-](\d{2,4})\b/g)) {
                const p = parseDateFr(m[1], m[2], m[3]);
                if (p) datesDetectees.push(p);
            }

            for (const m of String(texteBloc || '').matchAll(/\b(20\d{2})-(0?[1-9]|1[0-2])-([0-2]?\d|3[01])\b/g)) {
                const p = parseDateFr(m[3], m[2], m[1]);
                if (p) datesDetectees.push(p);
            }

            if (!datesDetectees.length) {
                return { ok: true, dateLabel: '' };
            }

            datesDetectees.sort((a, b) => b.ms - a.ms);
            const plusRecente = datesDetectees[0];
            return {
                ok: plusRecente.ms >= limiteMs,
                dateLabel: plusRecente.label
            };
        }

        function ajouterArrivee(arrivees, j, mo, a, h, mi, maxAgeJours) {
            const an = String(a).length === 2 ? 2000 + Number(a) : Number(a);
            const heure = Number(h);
            const minute = Number(mi || 0);
            if (Number.isNaN(an) || Number.isNaN(heure) || heure < 0 || heure > 23) return;
            const d = new Date(an, Number(mo) - 1, Number(j), heure, minute, 0);
            if (Number.isNaN(d.getTime())) return;
            if (maxAgeJours > 0 && Date.now() - d.getTime() > maxAgeJours * 86400000) return;
            const cleMinute = Math.floor(d.getTime() / 60000);
            const jourFmt = `${String(j).padStart(2, '0')}/${String(mo).padStart(2, '0')}/${an}`;
            arrivees.set(cleMinute, { jour: jourFmt, h: heure, ts: d.getTime() });
        }

        // Extraction stricte des heures d'arrivée d'attaques de `pseudo` dans les rapports / lignes du forum
        function extraireArrivees(texte, pseudo, maxAgeJours, arrivees) {
            const t = String(texte || '').replace(/\s+/g, ' ');
            const p = String(pseudo).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
            const quand = '(\\d{1,2})[\\/-](\\d{1,2})[\\/-](\\d{4}|\\d{2})\\s*(?:à|a)?\\s*';

            const motifs = [
                // Rapport reçu : "20/10/22 13h33 Pseudo attaque votre..." / "... Pseudo vous a pris..." / "... Pseudo a volé..."
                new RegExp(quand + '(\\d{1,2})\\s*[h:]\\s*(\\d{2})\\s*(?:copy\\s*Afficher les options\\s*)?(?:\\[player\\])?' + p + '(?:\\[\\/player\\])?\\s*(?:attaque|attaquent|a\\s+attaqu[ée]|vous\\s+a\\s+pris|prend|a\\s+pris|pille|a\\s+pill[ée]|vol[ée]?|a\\s+vol[ée]|envahit|a\\s+envahi)', 'gi'),
                // Format "Vol par Pseudo : ..." ou "Soumission par Pseudo" précédé d'une date/heure
                new RegExp(quand + '(\\d{1,2})\\s*[h:]\\s*(\\d{2})[^\\d]{0,40}?(?:vol|pillage|attaque|soumission|prise)\\s+(?:de\\s+|par\\s+)(?:\\[player\\])?' + p + '(?:\\[\\/player\\])?', 'gi'),
                // Ligne de traceur / forum avec [p]Pseudo[/p]
                new RegExp(quand + '(\\d{1,2}):(\\d{2}):\\d{2}\\s*\\[p\\]' + p + '\\[\\/p\\][^\\[]*(?:\\[t\\][^\\[]*\\[\\/t\\])?[^\\[]{0,90}?\\(\\+', 'gi')
            ];

            for (const re of motifs) {
                for (const [, j, mo, a, h, mi] of t.matchAll(re)) {
                    ajouterArrivee(arrivees, j, mo, a, h, mi, maxAgeJours);
                }
            }
        }

        function analyserTextesSurDocument(doc, pseudo, maxAgeJoursForum, resultats) {
            const cibleNorm = norm(pseudo);
            if (!cibleNorm || !doc) return;

            const motsIgnores = new Set([
                'osd', 'osl', 'tdp', 'armes', 'bouclier', 'va', 'vc', 'armee', 'armée',
                'mv', 'rc', 'tdc', 'cm²', 'cm2', 'trophees', 'trophées', 'forum', 'sujet',
                'page', 'taper', 'tape', 'tapé', 'attaque', 'attaques', 'attaqué', 'raid',
                'pillage', 'prise', 'prises', 'cible', 'cibles', 'contre', 'sur', 'avec',
                'dans', 'pour', 'par', 'les', 'des', 'une', 'est', 'sont', 'avoir', 'fait',
                'faire', 'rien', 'tout', 'tous', 'plus', 'moins', 'heure', 'heures', 'jour',
                'jours', 'aujourd', 'hui', 'hier', 'demain', 'le', 'la', 'du', 'de', 'au', 'aux',
                'fourmizzz', 'informations', 'alliance', 'etat', 'état', 'nombre', 'colonie',
                'localisation', 'distance', 'temps', 'trajet', 'score', 'classement', 'combat',
                'technologie', 'fourmiliere', 'fourmilière', 'troupes', 'defense', 'défense',
                'degats', 'dégâts', 'ennemie', 'ennemies', 'ennemi', 'victoire', 'defaite',
                'défaite', 'rebellion', 'rébellion', 'soumission', 'liberation', 'libération',
                'invasion', 'corbeille', 'butin', 'vol', 'chasse', 'dome', 'dôme', 'loge',
                'imperiale', 'impériale', 'house', 'terrain', 'nourriture', 'materiaux', 'matériaux',
                'jeunes', 'soldates', 'naines', 'elites', 'élites', 'tanks', 'tueuses', 'concierges',
                'artilleuses', 'arrivee', 'arrivée', 'depart', 'départ', 'note', 'br', 'lol', 'oui', 'non'
            ]);

            const addCible = (nomCible, poids = 1) => {
                const propre = String(nomCible || '').replace(/^[\s\[\]()«»"'.,:;!?-]+|[\s\[\]()«»"'.,:;!?-]+$/g, '').trim();
                if (!propre || norm(propre) === cibleNorm || propre.length < 2) return;
                if (motsIgnores.has(norm(propre))) return;
                if (/^\d+$/.test(propre)) return;
                resultats.cibles.set(propre, (resultats.cibles.get(propre) || 0) + poids);
            };

            const escapedPseudo = pseudo.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

            // Formulations variées d'action de `pseudo` (attaque, vol, pillage, soumission, prise, traceur)
            const verbesAction = `(?:attaque|attaquent|a\\s+attaqu[ée]|prend|a\\s+pris|pille|a\\s+pill[ée]|vol[ée]?|a\\s+vol[ée]|envahit|a\\s+envahi)`;
            const regexActionPseudo = new RegExp(
                `(?:(?:^|[\\s#:\\[\\]])(?:\\[player\\])?${escapedPseudo}(?:\\[\\/player\\])?\\s+${verbesAction}\\b|(?:vol|pillage|attaque|soumission|prise)\\s+(?:de\\s+|par\\s+)(?:\\[player\\])?${escapedPseudo}(?:\\[\\/player\\])?\\b|\\[p\\]${escapedPseudo}\\[\\/p\\])`,
                'i'
            );

            // Découpe le texte en blocs/segments d'action pour isoler ceux qui concernent `pseudo`
            const extraireSegmentsAction = (texteComplet) => {
                const morceaux = texteComplet
                    .split(/(?=(?:#\d+\s*)?(?:\[[^\]]+\]\s*)?(?:\b(?:[0-2]?\d|3[01])[\/-](?:0?[1-9]|1[0-2])[\/-]\d{2,4}\b\s*(?:à|a)?\s*(?:\b([01]?\d|2[0-3])\s*(?:h|:)\s*([0-5]\d)(?::[0-5]\d)?\b\s*)?)?(?:(?:vol|pillage|attaque|soumission|prise)\s+(?:de\s+|par\s+)?|\[p\])?(?:\[player\])?[A-Za-z0-9_\-]{2,25}(?:\[\/player\])?(?:\[\/p\])?\s+(?:attaque|attaquent|a\s+attaqu[ée]|prend|a\s+pris|pille|a\s+pill[ée]|vol[ée]?|a\s+vol[ée]|envahit|a\s+envahi)\b)/i)
                    .map((s) => String(s || '').replace(/\s+/g, ' ').trim())
                    .filter(Boolean);

                const filtres = morceaux.filter((seg) => regexActionPseudo.test(seg));
                if (filtres.length) return filtres;
                return regexActionPseudo.test(texteComplet) ? [texteComplet.replace(/\s+/g, ' ').trim()] : [];
            };

            // Cible uniquement le conteneur principal du forum (#forum) si présent, sinon le document
            const forumRoot = doc.getElementById ? (doc.getElementById('forum') || doc.querySelector('#forum, .forum, .messages_forum')) : null;
            const scopeRoot = forumRoot || doc.body;
            if (!scopeRoot) return;

            const messages = [...scopeRoot.querySelectorAll('.messageForum, .message, .post, tr')];
            const sourcesTexte = messages.length ? messages : [scopeRoot];

            for (const el of sourcesTexte) {
                if (!el || (el.closest && el.closest('#fzProfiler, #fzTraceur, [data-fz-inspecteur="1"]'))) continue;
                const txtMsg = (el.textContent || '').replace(/\s+/g, ' ').trim();
                if (!txtMsg) continue;
                extraireArrivees(txtMsg, pseudo, maxAgeJoursForum, resultats.arrivees);
            }

            const zones = [...scopeRoot.querySelectorAll('.messageForum, .message, .contenu_conversation, .post, article, tr, li, p, div')];
            const lignesRetenues = [];
            const vusLignes = new Set();

            for (const z of zones) {
                if (z.closest && z.closest('#fzProfiler, #fzTraceur, #menu, #menu_horizontal, header, nav, [data-fz-inspecteur="1"]')) continue;
                if (z.tagName === 'DIV' && z.children.length > 8) continue;
                const txt = (z.textContent || '').replace(/\s+/g, ' ').trim();
                if (!txt || txt.length > 3000) continue;

                const segments = extraireSegmentsAction(txt);
                for (const seg of segments) {
                    const court = seg.slice(0, 280).trim();
                    if (!vusLignes.has(court)) {
                        vusLignes.add(court);
                        lignesRetenues.push({ txt: court, el: z });
                    }
                }
            }

            for (const itemLigne of lignesRetenues) {
                const txt = itemLigne.txt;
                const elRef = itemLigne.el;
                const controleDate = dateBlocDansPlage(txt, maxAgeJoursForum);
                if (!controleDate.ok) {
                    resultats.blocsIgnoresDate++;
                    continue;
                }
                resultats.blocsRetenus++;
                const prefixDate = controleDate.dateLabel ? `[${controleDate.dateLabel}] ` : '';
                const pseudosExtrait = [];
                const addPseudoExtrait = (nomCible, poids = 1) => {
                    const propre = String(nomCible || '').replace(/^[\s\[\]()«»"'.,:;!?-]+|[\s\[\]()«»"'.,:;!?-]+$/g, '').trim();
                    if (!propre || norm(propre) === cibleNorm || propre.length < 2) return;
                    if (motsIgnores.has(norm(propre))) return;
                    if (/^\d+$/.test(propre)) return;
                    if (!pseudosExtrait.some((p) => norm(p) === norm(propre))) {
                        pseudosExtrait.push(propre);
                    }
                    addCible(propre, poids);
                };

                // Récupère l'auteur du message courant (ex. ludo38) si présent juste au-dessus du bloc
                let auteurPost = '';
                const msgBox = elRef && elRef.closest ? elRef.closest('.messageForum, .message, .post') : null;
                let prev = msgBox ? msgBox.previousElementSibling : null;
                while (prev && !auteurPost) {
                    if (prev.matches && prev.matches('.auteurForum, .auteur, .author, .username, .membre')) {
                        const aLien = prev.querySelector('a[href*="Pseudo="], a') || prev;
                        const cand = (aLien.textContent || '').replace(/\s+/g, ' ').trim();
                        if (cand && cand.length >= 2 && cand.length <= 25 && norm(cand) !== cibleNorm) {
                            auteurPost = cand;
                            break;
                        }
                    }
                    if (prev.matches && prev.matches('.messageForum, .message, .post, h2')) break;
                    prev = prev.previousElementSibling;
                }
                if (!auteurPost && msgBox) {
                    const headerCandidates = [...msgBox.querySelectorAll('.pseudo, .auteur, .author, .username, .membre, a[href*="Pseudo="]')];
                    for (const hc of headerCandidates) {
                        const cand = (hc.textContent || '').replace(/\s+/g, ' ').trim();
                        if (
                            cand &&
                            cand.length >= 2 &&
                            cand.length <= 25 &&
                            norm(cand) !== cibleNorm &&
                            !/^(?:effacer|modifier|fourmizzz|indice|vous|votre|alliance|terrain|fourmiliere|fourmilière|dome|dôme|loge|copy|afficher les options|\d+)$/i.test(cand)
                        ) {
                            auteurPost = cand;
                            break;
                        }
                    }
                }

                const estRapportRecu = /\battaqu[ée]?s?\s+votre\b/i.test(txt) || /\bvous\s+a\s+(?:pris|vol[ée]|pill[ée]|attaqu[ée])\b/i.test(txt);
                if (estRapportRecu) {
                    addPseudoExtrait(auteurPost || 'Membre / Alliance', 2);
                } else if (auteurPost) {
                    addPseudoExtrait(auteurPost, 1);
                }

                for (const m of txt.matchAll(/\[player\]([^\[\]]{2,25})\[\/player\]/gi)) {
                    addPseudoExtrait(m[1], 2);
                }
                for (const m of txt.matchAll(/(?:attaque|attaquent|a\s+attaqu[ée]|prend|a\s+pris|pille|a\s+pill[ée]|vol[ée]?|a\s+vol[ée]|contre|chez|sur)\s+(?!votre\b|la\b|le\b|les\b|un\b|une\b|des\b|son\b|sa\b|ses\b|terrain\b|fourmiliere|fourmilière\b|loge\b|dome�|dôme�)([A-Za-z0-9_\-]{2,25})/gi)) {
                    addPseudoExtrait(m[1], 1);
                }

                const tagPseudos = pseudosExtrait.length ? ` [Pseudos : ${pseudosExtrait.join(', ')}]` : '';
                resultats.extraits.push(prefixDate + txt + tagPseudos);

                // Si une date+heure figure sur l'extrait de `pseudo`, l'enregistrer aussi comme arrivée
                for (const m of txt.matchAll(/\b(\d{1,2})[\/-](\d{1,2})[\/-](\d{2,4})\s*(?:à|a)?\s*\b([01]?\d|2[0-3])\s*(?:h|:)\s*([0-5]\d)(?::[0-5]\d)?\b/gi)) {
                    ajouterArrivee(resultats.arrivees, m[1], m[2], m[3], m[4], m[5], maxAgeJoursForum);
                }

                // Sinon, heure seule sur la ligne d'action de `pseudo`
                if (!/\b\d{1,2}[\/-]\d{1,2}[\/-]\d{2,4}\b/.test(txt)) {
                    for (const m of txt.matchAll(/(?:à|a|vers)?\s*\b([01]?\d|2[0-3])\s*(?:h|:)\s*([0-5]\d)(?::[0-5]\d)?\b/gi)) {
                        const h = parseInt(m[1], 10);
                        if (!Number.isNaN(h) && h >= 0 && h <= 23) {
                            resultats.heuresTdc.push({ h, poids: 1, source: 'page' });
                        }
                    }
                }
            }
        }

        async function extraireInfosPageOuverte(pseudo, utiliserPageOuverte = true, maxAgeJoursForum = 0) {
            const resultats = {
                cibles: new Map(),
                arrivees: new Map(),
                heuresTdc: [],
                extraits: [],
                blocsRetenus: 0,
                blocsIgnoresDate: 0,
                mouvementsSujetJoueur: 0
            };
            const cibleNorm = norm(pseudo);
            if (!cibleNorm || !utiliserPageOuverte) return resultats;

            analyserTextesSurDocument(document, pseudo, maxAgeJoursForum, resultats);
            return resultats;
        }

        function top3AvecPourcentages(mapOuCompteurs) {
            const entries = mapOuCompteurs instanceof Map
                ? [...mapOuCompteurs.entries()]
                : Object.entries(mapOuCompteurs || {});
            const total = entries.reduce((acc, [, v]) => acc + v, 0);
            if (!total) return { total: 0, items: [] };
            const sorted = entries
                .filter(([, v]) => v > 0)
                .sort((a, b) => b[1] - a[1])
                .slice(0, 3)
                .map(([label, count]) => ({
                    label,
                    count,
                    pct: Math.round((count / total) * 1000) / 10
                }));
            return { total, items: sorted };
        }

        function compilerCreneaux2h(heuresListe) {
            const counts = new Array(12).fill(0);
            for (const item of heuresListe) {
                const h = typeof item === 'number' ? item : item.h;
                const poids = typeof item === 'object' && item !== null ? (item.poids || 1) : 1;
                if (typeof h === 'number' && !Number.isNaN(h)) {
                    counts[tranche2hIndex(h)] += poids;
                }
            }
            const total = counts.reduce((a, b) => a + b, 0);
            if (!total) return { total: 0, items: [] };
            const ranked = TRANCHES_2H.map(([, , libelle], idx) => ({
                label: libelle,
                count: counts[idx],
                pct: Math.round((counts[idx] / total) * 1000) / 10
            }))
                .filter((x) => x.count > 0)
                .sort((a, b) => b.count - a.count)
                .slice(0, 3);
            return { total, items: ranked };
        }

        async function analyserMembre(pseudo, heuresHistorique = 24, optionsSources = { traceur: true, page: true }, maxAgeJoursForum = 0, onProgress = null) {
            const pseudoClean = String(pseudo || '').trim();
            const cibleNorm = norm(pseudoClean);
            const utiliserTraceur = typeof optionsSources === 'boolean' ? optionsSources : Boolean(optionsSources?.traceur);
            const utiliserPage = typeof optionsSources === 'boolean' ? true : Boolean(optionsSources?.page);

            const pageData = await extraireInfosPageOuverte(pseudoClean, utiliserPage, maxAgeJoursForum);

            const ciblesMap = new Map(pageData.cibles);
            const heuresMouvTdc = [...pageData.heuresTdc];
            // Heures combinées (Page ouverte + Traceur) sur base de tranches d'1 heure
            const heuresArriveesUnifiees = [];
            for (const x of pageData.arrivees.values()) {
                if (typeof x.h === 'number' && !Number.isNaN(x.h)) {
                    heuresArriveesUnifiees.push({ h: x.h, poids: 1, jour: x.jour, source: 'page' });
                }
            }

            let joueurActuel = null;
            let totalMouvementsReleves = 0;
            let prisesEffectuees = 0;
            let traceurUtilise = false;
            let avertissement = '';

            if (!utiliserTraceur && !utiliserPage) {
                avertissement = 'Coche « Utiliser Traceur », « Utiliser page ouverte » ou les deux.';
            }

            if (utiliserTraceur) {
                try {
                    const versionsData = await getVersions();
                    const liste = Array.isArray(versionsData?.players) ? versionsData.players : [];
                    if (!liste.length) {
                        avertissement = 'Aucun export Traceur disponible.';
                    } else {
                        traceurUtilise = true;
                        const derniereSnap = await getPlayersSnapshot(liste[0]);
                        for (const j of derniereSnap.values()) {
                            if (norm(j.pseudo) === cibleNorm) {
                                joueurActuel = j;
                                break;
                            }
                        }

                        const cibleMs = toDate(liste[0]).getTime() - Number(heuresHistorique || 24) * 3600000;
                        let idxFin = liste.findIndex((v) => toDate(v).getTime() <= cibleMs);
                        if (idxFin < 0) idxFin = Math.min(liste.length - 1, 72);
                        const periode = liste.slice(0, idxFin + 1).reverse();

                        let avant = await getPlayersSnapshot(periode[0]);
                        for (let i = 1; i < periode.length; i++) {
                            if (typeof onProgress === 'function') {
                                onProgress(`Analyse Traceur ${i}/${periode.length - 1}…`);
                            }
                            const apres = await getPlayersSnapshot(periode[i]);
                            const mouvements = [];
                            apres.forEach((j, id) => {
                                const a = avant.get(id);
                                if (!a) return;
                                const tdc = (j.field || 0) - (a.field || 0);
                                const tro = (j.trophyScore || 0) - (a.trophyScore || 0);
                                if (tdc || tro || j.alliance !== a.alliance || j.onHoliday !== a.onHoliday || j.isBanned !== a.isBanned) {
                                    mouvements.push({ j, a, tdc, tro, version: periode[i] });
                                }
                            });
                            associerMouvements(mouvements);

                            const hParis = heureParisInt(periode[i]);

                            for (const m of mouvements) {
                                if (norm(m.j?.pseudo) !== cibleNorm) continue;
                                if (m.tdc > 0) {
                                    totalMouvementsReleves++;
                                    heuresMouvTdc.push({ h: hParis, poids: 1, source: 'traceur' });
                                    heuresArriveesUnifiees.push({ h: hParis, poids: 1, jour: m.version ? `${m.version.slice(6, 8)}/${m.version.slice(4, 6)}/${m.version.slice(0, 4)}` : '', source: 'traceur' });
                                    if (m.lien && m.lien.j) {
                                        const adversaire = m.lien.j.pseudo || 'Inconnu';
                                        prisesEffectuees++;
                                        ciblesMap.set(adversaire, (ciblesMap.get(adversaire) || 0) + 1);
                                    }
                                }
                            }

                            avant = apres;
                        }
                    }
                } catch (err) {
                    avertissement = 'Traceur indisponible (' + err.message + ').';
                }
            }

            const pageUtilisee = utiliserPage && (pageData.blocsRetenus > 0 || pageData.cibles.size > 0 || pageData.heuresTdc.length > 0 || pageData.arrivees.size > 0);
            let sourceLabel = 'Aucune source';
            if (traceurUtilise && pageUtilisee) sourceLabel = 'Traceur + Page ouverte';
            else if (traceurUtilise) sourceLabel = 'Traceur uniquement';
            else if (pageUtilisee || utiliserPage) sourceLabel = 'Page ouverte uniquement';

            if (ciblesMap.size === 0 && (pageData.mouvementsSujetJoueur || 0) > 0) {
                ciblesMap.set('Vous / Alliance', pageData.mouvementsSujetJoueur);
            }
            const topCibles = top3AvecPourcentages(ciblesMap);
            const toutesCibles = [...ciblesMap.entries()]
                .filter(([, v]) => v > 0)
                .sort((a, b) => b[1] - a[1])
                .map(([label, count]) => ({
                    label,
                    count,
                    pct: topCibles.total ? Math.round((count / topCibles.total) * 1000) / 10 : 0
                }));
            // Statistiques horaires communes (arrivées page/traceur + prises TDC+) regroupées par créneau de 2 h
            const slots2h = TRANCHES_2H.map(([hStart, hEnd, libelle]) => ({
                hStart,
                hEnd,
                labelBase: libelle,
                count: 0,
                jours: new Set(),
                sources: new Set()
            }));

            const ajouterEvenementHoraire = (h, poids = 1, jour = '', source = '') => {
                if (typeof h !== 'number' || Number.isNaN(h)) return;
                const idx = tranche2hIndex(h);
                const slot = slots2h[idx];
                slot.count += poids || 1;
                if (jour) slot.jours.add(jour);
                if (source) slot.sources.add(source);
            };

            for (const x of heuresArriveesUnifiees) {
                ajouterEvenementHoraire(x.h, x.poids || 1, x.jour || '', x.source || '');
            }
            for (const x of heuresMouvTdc) {
                ajouterEvenementHoraire(x.h, x.poids || 1, x.jour || '', x.source || '');
            }

            const totalStatsCommunes = slots2h.reduce((acc, s) => acc + s.count, 0);
            const topStatsCommunes = {
                total: totalStatsCommunes,
                items: slots2h
                    .filter((s) => s.count > 0)
                    .map((s) => ({
                        label: s.labelBase,
                        count: s.count,
                        pct: totalStatsCommunes ? Math.round((s.count / totalStatsCommunes) * 1000) / 10 : 0
                    }))
                    .sort((a, b) => b.count - a.count)
                    .slice(0, 3)
            };

            const topCreneauxTdc = topStatsCommunes;
            const topArrivees = topStatsCommunes;

            const nbJoursTraceur = Math.max(1, Math.round((Number(heuresHistorique) || 24) / 24));
            const dureeLabel = heuresHistorique % 24 === 0 ? `${nbJoursTraceur}j` : `${heuresHistorique}h`;

            const fmtLignesTop = (topObj, videMsg) => topObj.items.length
                ? topObj.items.map((it, idx) => `${idx + 1}. [b]${it.label}[/b] → [color=#8b1e1e][b]${it.pct}%[/b][/color] [i](${it.count})[/i]`).join('\n')
                : `[i]${videMsg}[/i]`;

            const texteGuerre = [
                `[b][color=#5d3d14][player]${pseudoClean}[/player]${joueurActuel?.alliance ? ' [' + joueurActuel.alliance + ']' : ''}[/color][/b]`,
                ``,
                `[b][color=#2f5d1c]🎯 Cibles[/color][/b]`,
                fmtLignesTop(topCibles, 'Aucune cible'),
                ``,
                `[b][color=#1f4e78]🕒 Créneaux (2h)[/color][/b]`,
                fmtLignesTop(topStatsCommunes, 'Aucun créneau')
            ].join('\n');

            return {
                pseudo: pseudoClean,
                joueurActuel,
                heuresHistorique,
                sourceLabel,
                traceurUtilise,
                forumUtilise: pageUtilisee,
                pageUtilisee,
                totalMouvementsReleves,
                prisesEffectuees,
                topCibles,
                toutesCibles,
                topStatsCommunes,
                topCreneauxTdc,
                topArrivees,
                extraitsForum: pageData.extraits,
                topicsFouilles: 0,
                blocsRetenus: pageData.blocsRetenus,
                blocsIgnoresDate: pageData.blocsIgnoresDate,
                avertissement,
                texteGuerre
            };
        }

        window.fzProfilerApi = { analyserMembre, extraireInfosPageOuverte };

        const SVG_ENQUETEUR = `
      <svg viewBox="0 0 32 32" width="18" height="18" style="display:block" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
        <path d="M5 13h22"/>
        <path d="M9 13l2.5-6.5h9L23 13"/>
        <circle cx="11.5" cy="18.5" r="3.5"/>
        <circle cx="20.5" cy="18.5" r="3.5"/>
        <path d="M15 18.5h2"/>
        <path d="M10 25.5c1.8-1.5 4-2 6-2s4.2.5 6 2"/>
      </svg>
    `;

        const hote = document.createElement('div');
        hote.id = 'fzProfiler';
        hote.hidden = true;
        hote.style.cssText = 'position:fixed;inset:0;z-index:990;background:rgba(0,0,0,.45);font-family:Arial,sans-serif;text-align:left';

        const shadow = hote.attachShadow({ mode: 'open' });
        shadow.innerHTML = `
      <style>
        :host([hidden]) { display: none !important; }
        :host(:not([hidden])) { display: block; }
        * { box-sizing: border-box; }
        .wrap {
          position: fixed; top: 88px; left: 0; right: 0; margin: 0 auto;
          width: 92vw; max-width: 680px; max-height: calc(100vh - 104px);
          display: flex; flex-direction: column; overflow: hidden;
          background: radial-gradient(ellipse at top, #ead4a0, transparent 80%), linear-gradient(145deg, #dfc28a, #bc9455);
          color: #38240e; border: 2px solid #88602c; border-radius: 16px;
          box-shadow: 0 10px 28px rgba(0,0,0,.5); font: 14px/1.4 Arial, sans-serif;
        }
        .top {
          display: flex; align-items: center; justify-content: space-between; gap: 8px;
          padding: 10px 14px; background: linear-gradient(180deg, #f4d58b, #d6a54b 48%, #b78330);
          border-bottom: 1px solid #88602c; flex-shrink: 0; position: relative; z-index: 2;
        }
        .title { display: flex; align-items: center; gap: 8px; font-weight: 700; font-size: 15px; text-transform: uppercase; }
        .badge-src {
          display: inline-block; padding: 2px 8px; border-radius: 999px;
          font-size: 11px; font-weight: 700; background: #fff4d9; color: #5d3d14;
          border: 1px solid #88602c;
        }
        .btn {
          background: linear-gradient(180deg, #f5d99b, #c99b4e); color: #38240e;
          border: 1px solid #88602c; border-radius: 8px; padding: 6px 12px;
          font: 600 13px Arial, sans-serif; cursor: pointer;
          box-shadow: inset 0 1px 2px #ffffff90, 0 2px 4px rgba(0,0,0,.2);
        }
        .btn:hover { background: linear-gradient(180deg, #ffe4ac, #dab064); }
        .btn.primary { background: linear-gradient(180deg, #a5d17c, #69a849 48%, #488333); color: #16220b; }
        .body { padding: 12px; overflow: auto; min-height: 0; display: grid; gap: 10px; }
        .controls { display: flex; flex-wrap: wrap; gap: 10px; align-items: center; }
        input[type="text"], select {
          background: #eddbaf; color: #38240e; border: 1px solid #88602c;
          border-radius: 8px; padding: 7px 10px; font-size: 14px;
        }
        .input-wrap { position: relative; flex: 1; min-width: 180px; display: flex; }
        input[type="text"] { width: 100%; min-width: 0; }
        .suggest-list {
          position: absolute; top: 100%; left: 0; right: 0; z-index: 20;
          margin-top: 2px; background: #fff8e7; border: 1px solid #88602c;
          border-radius: 8px; box-shadow: 0 6px 16px rgba(0,0,0,.3);
          max-height: 240px; overflow-y: auto;
        }
        .suggest-item {
          padding: 6px 10px; font-size: 13px; cursor: pointer;
          display: flex; justify-content: space-between; align-items: center; gap: 8px;
          border-bottom: 1px solid rgba(136,96,44,.18);
        }
        .suggest-item:last-child { border-bottom: none; }
        .suggest-item:hover { background: #f3dba3; }

        /* Ligne d'options : alignement net case + sélecteur */
        .options-grid {
          display: grid;
          grid-template-columns: repeat(auto-fit, minmax(230px, 1fr));
          gap: 8px;
        }
        .opt-pair {
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 8px;
          padding: 6px 8px;
          border-radius: 9px;
          background: rgba(255,244,217,.45);
          border: 1px solid rgba(136,96,44,.35);
        }
        .opt-pair select {
          padding: 5px 8px;
          font-size: 12px;
          height: 30px;
        }
        .chk {
          display: inline-flex;
          align-items: center;
          gap: 7px;
          font-size: 12px;
          font-weight: 700;
          color: #38240e;
          cursor: pointer;
          user-select: none;
          margin: 0;
          height: 30px;
        }
        .chk input[type="checkbox"] {
          appearance: none;
          -webkit-appearance: none;
          position: relative;
          flex: 0 0 18px;
          width: 18px;
          height: 18px;
          margin: 0;
          padding: 0;
          border: 1.5px solid #6b491c;
          border-radius: 5px;
          background: #fff8e7;
          cursor: pointer;
        }
        .chk input[type="checkbox"]:checked {
          background: #4e8f35;
          border-color: #2f5d1c;
        }
        .chk input[type="checkbox"]:checked::after {
          content: "";
          position: absolute;
          left: 5px;
          top: 1.5px;
          width: 5px;
          height: 9.5px;
          border: solid #ffffff;
          border-width: 0 2.2px 2.2px 0;
          transform: rotate(42deg);
        }

        .card {
          background: linear-gradient(150deg, #f3dba3, #d3ac65); border: 1px solid #88602c;
          border-radius: 10px; padding: 10px; display: grid; gap: 6px;
        }
        .card h4 { margin: 0 0 4px; font-size: 13px; text-transform: uppercase; color: #5d3d14; display: flex; align-items: center; justify-content: space-between; gap: 8px; }
        .row { display: flex; justify-content: space-between; align-items: center; padding: 4px 6px; background: rgba(255,244,217,.55); border-radius: 6px; }
        .pct { font-weight: 700; color: #7a3b00; }
        .blocs-trigger {
          all: unset;
          cursor: pointer;
          text-decoration: underline;
          font-weight: 700;
          color: #5d3d14;
          display: inline-flex;
          align-items: center;
          gap: 4px;
        }
        .blocs-trigger:hover { color: #38240e; }
        .blocs-menu {
          margin-top: 6px;
          display: grid;
          gap: 5px;
          max-height: 240px;
          overflow: auto;
          padding: 8px;
          background: rgba(255,248,231,.82);
          border: 1px solid #88602c;
          border-radius: 10px;
          box-shadow: inset 0 1px 3px rgba(0,0,0,.12);
        }
        .blocs-menu[hidden] { display: none !important; }
        .blocs-item {
          font-size: 12px;
          padding: 5px 8px;
          background: rgba(255,255,255,.72);
          border: 1px solid rgba(136,96,44,.25);
          border-radius: 7px;
        }
        textarea {
          width: 100%; min-height: 130px; background: #fff8e7; color: #2b1b09;
          border: 1px solid #88602c; border-radius: 8px; padding: 8px;
          font: 12px/1.4 Consolas, monospace; resize: vertical;
        }
        .warn { color: #9c0f20; font-weight: 600; font-size: 12px; }
        .muted { color: #6c552b; font-size: 12px; }
      </style>
      <div class="wrap" id="p_wrap">
        <div class="top">
          <div class="title">${SVG_ENQUETEUR}<span>Profiler · Habitudes & Guerre</span></div>
          <button type="button" class="btn" id="p_close">Fermer</button>
        </div>
        <div class="body">
          <div style="display:flex;gap:6px;margin-bottom:8px">
            <button type="button" class="btn" id="p_vers_traceur" style="flex:1">Traceur</button>
            <button type="button" class="btn primary" style="flex:1">Profiler</button>
          </div>
          <div class="controls">
            <div class="input-wrap">
              <input type="text" id="p_pseudo" autocomplete="off" placeholder="Pseudo du membre à profiler…" />
              <div class="suggest-list" id="p_suggest" hidden></div>
            </div>
            <button type="button" class="btn primary" id="p_run">Analyser</button>
          </div>
          <div id="p_status" class="muted">Saisis un pseudo pour croiser Traceur + forum.</div>
          <div class="options-grid">
            <div class="opt-pair">
              <label class="chk">
                <input type="checkbox" id="p_use_traceur" checked />
                <span>Utiliser Traceur</span>
              </label>
              <select id="p_periode" title="Période Traceur">
                <option value="24" selected>Traceur 1j</option>
                <option value="48">Traceur 2j</option>
                <option value="72">Traceur 3j</option>
              </select>
            </div>
            <div class="opt-pair">
              <label class="chk">
                <input type="checkbox" id="p_use_page" checked />
                <span>Utiliser page ouverte</span>
              </label>
              <select id="p_forum_age" title="Ancienneté max des attaques prises en compte sur la page">
                <option value="7">7 jours</option>
                <option value="14">14 jours</option>
                <option value="30">30 jours</option>
                <option value="90">90 jours</option>
                <option value="0" selected>Toutes dates</option>
              </select>
            </div>
          </div>
          <div id="p_warn" class="warn"></div>
          <div id="p_results"></div>
          <div class="card">
            <h4>Bloc prêt pour sujet de guerre</h4>
            <textarea id="p_export" placeholder="Le texte du sujet guerre avec les habitudes apparaîtra ici…"></textarea>
            <div class="controls">
              <button type="button" class="btn" id="p_copy">Copier le texte</button>
            </div>
          </div>
        </div>
      </div>
    `;

        document.body.appendChild(hote);
        const $p = (id) => shadow.getElementById(id);

        let ouvertDepuisMs = 0;

        function fermer() {
            if (Date.now() - ouvertDepuisMs < 250) return;
            hote.hidden = true;
        }

        function ajusterPositionSousBandeau() {
            const wrapEl = $p('p_wrap');
            if (!wrapEl) return;
            let basBandeau = 0;
            const candidats = [
                document.getElementById('menuAlliance'),
                document.getElementById('menu_horizontal'),
                document.getElementById('menu'),
                document.getElementById('haut'),
                document.querySelector('header')
            ];
            for (const el of candidats) {
                if (!el || !el.getBoundingClientRect) continue;
                const r = el.getBoundingClientRect();
                if (r.height > 0 && r.top >= -20 && r.bottom > basBandeau && r.bottom < window.innerHeight * 0.65) {
                    basBandeau = Math.max(basBandeau, r.bottom);
                }
            }
            const topPx = basBandeau > 0 ? Math.round(basBandeau + 8) : 88;
            wrapEl.style.top = `${topPx}px`;
            wrapEl.style.maxHeight = `calc(100vh - ${topPx + 14}px)`;
        }

        function ouvrir(pseudoInitial = '') {
            ouvertDepuisMs = Date.now();
            hote.hidden = false;
            ajusterPositionSousBandeau();
            scannerIdsForumDom();
            const pseudoCible = pseudoInitial || detecterPseudoPageProfil();
            if (pseudoCible) {
                $p('p_pseudo').value = pseudoCible;
                lancerAnalyse();
            } else {
                setTimeout(() => $p('p_pseudo')?.focus(), 50);
            }
        }

        $p('p_wrap').addEventListener('click', (e) => {
            e.stopPropagation();
        });
        hote.addEventListener('click', (e) => {
            if (e.target === hote) fermer();
        });
        $p('p_close').addEventListener('click', (e) => {
            e.preventDefault();
            e.stopPropagation();
            ouvertDepuisMs = 0;
            fermer();
        });

        function renderBlocClassement(titre, dataObj, videTexte) {
            if (!dataObj || !dataObj.items.length) {
                return `<div class="card"><h4>${titre}</h4><div class="muted">${videTexte}</div></div>`;
            }
            const rows = dataObj.items.map((it, idx) =>
                `<div class="row"><span><b>#${idx + 1}</b> ${it.label} <small class="muted">(${it.count})</small></span><span class="pct">${it.pct}%</span></div>`
            ).join('');
            return `<div class="card"><h4>${titre} <small class="muted">(total : ${dataObj.total})</small></h4>${rows}</div>`;
        }

        async function lancerAnalyse() {
            const pseudo = $p('p_pseudo').value.trim();
            if (!pseudo) {
                $p('p_status').textContent = 'Merci d’indiquer un pseudo.';
                return;
            }
            const heures = parseInt($p('p_periode').value, 10) || 24;
            const utiliserTraceur = Boolean($p('p_use_traceur')?.checked);
            const utiliserPage = Boolean($p('p_use_page')?.checked);
            const maxAgeJoursForum = parseInt($p('p_forum_age')?.value ?? '0', 10);
            $p('p_warn').textContent = '';
            $p('p_results').innerHTML = '';
            $p('p_status').textContent = `Analyse de ${pseudo} en cours…`;

            let res;
            try {
                res = await analyserMembre(pseudo, heures, { traceur: utiliserTraceur, page: utiliserPage }, maxAgeJoursForum, (msg) => {
                    $p('p_status').textContent = msg;
                });
            } catch (err) {
                $p('p_warn').textContent = 'Erreur pendant l’analyse : ' + (err && err.message ? err.message : String(err));
                $p('p_status').textContent = 'Analyse interrompue.';
                return;
            }

            if (res.avertissement) {
                $p('p_warn').textContent = res.avertissement;
            }

            try {
                const allianceTxt = res.joueurActuel?.alliance ? `[${res.joueurActuel.alliance}]` : '(alliance inconnue)';
                const tdcTxt = res.joueurActuel?.field !== undefined
                    ? `${Number(res.joueurActuel.field).toLocaleString('fr-FR')} cm²`
                    : 'TDC non trouvé';

                const resumeHtml = `
          <div class="card">
            <h4>
              <span>Fiche membre : ${res.pseudo} ${allianceTxt}</span>
              <span class="badge-src">Sources : ${res.sourceLabel}</span>
            </h4>
            <div class="muted">Terrain actuel : <b>${tdcTxt}</b> · Prises TDC (+) relevées : <b>${res.totalMouvementsReleves}</b></div>
            <div class="muted">
              Page ouverte :
              <button type="button" id="p_toggle_blocs" class="blocs-trigger" aria-expanded="false">
                <span id="p_toggle_blocs_arrow">▸</span>
                <span>${res.blocsRetenus} attaque(s) retenue(s)</span>
              </button>
              ${res.blocsIgnoresDate > 0 ? ` · <b>${res.blocsIgnoresDate}</b> ignorée(s) (hors plage date)` : ''}
            </div>
            <div id="p_blocs_detail" class="blocs-menu" hidden>
              ${res.extraitsForum.length
                        ? res.extraitsForum.map((x, idx) => `<div class="blocs-item"><b>#${idx + 1}</b> ${x}</div>`).join('')
                        : `<div class="muted">Aucun extrait détaillé disponible pour ces blocs.</div>`
                    }
            </div>
          </div>
        `;

                const top3Joueurs = (res.topCibles && res.topCibles.items ? res.topCibles.items : []).slice(0, 3);
                const ciblesCardHtml = top3Joueurs.length
                    ? `<div class="card">
              <h4>
                <span>Top 3 joueurs</span>
                <small class="muted">total ${res.topCibles.total}</small>
              </h4>
              ${top3Joueurs.map((it, idx) => `<div class="row"><span><b>#${idx + 1}</b> ${it.label} <small class="muted">(${it.count})</small></span><span class="pct">${it.pct}%</span></div>`).join('')}
            </div>`
                    : `<div class="card"><h4>Top 3 joueurs</h4><div class="muted">Aucune cible identifiée sur la période.</div></div>`;

                $p('p_results').innerHTML =
                    resumeHtml +
                    ciblesCardHtml +
                    renderBlocClassement('Top 3 créneaux communs (2 h · arrivées + TDC+)', res.topStatsCommunes, 'Aucune donnée horaire relevée sur la période.');

                const btnToggleBlocs = shadow.getElementById('p_toggle_blocs');
                const arrowBlocs = shadow.getElementById('p_toggle_blocs_arrow');
                const boxBlocs = shadow.getElementById('p_blocs_detail');
                if (btnToggleBlocs && boxBlocs) {
                    boxBlocs.hidden = true;
                    btnToggleBlocs.setAttribute('aria-expanded', 'false');
                    btnToggleBlocs.addEventListener('click', (e) => {
                        e.preventDefault();
                        e.stopPropagation();
                        const nextHidden = !boxBlocs.hidden;
                        boxBlocs.hidden = nextHidden;
                        btnToggleBlocs.setAttribute('aria-expanded', String(!nextHidden));
                        if (arrowBlocs) arrowBlocs.textContent = nextHidden ? '▸' : '▾';
                    });
                }

                const btnToggleCibles = shadow.getElementById('p_toggle_cibles');
                const boxCibles = shadow.getElementById('p_cibles_detail');
                if (btnToggleCibles && boxCibles) {
                    btnToggleCibles.addEventListener('click', (e) => {
                        e.preventDefault();
                        e.stopPropagation();
                        boxCibles.hidden = !boxCibles.hidden;
                    });
                }

                $p('p_export').value = res.texteGuerre;
                $p('p_status').textContent = `Analyse terminée pour ${res.pseudo} (${heures} h · ${res.sourceLabel}).`;
            } catch (errRender) {
                $p('p_warn').textContent = 'Erreur affichage : ' + (errRender && errRender.message ? errRender.message : String(errRender));
                $p('p_status').textContent = 'Erreur d’affichage.';
            }
        }

        let timerSuggest = null;
        let pseudoVientDetreValide = false;

        function cacherSuggestions() {
            clearTimeout(timerSuggest);
            const box = $p('p_suggest');
            if (box) {
                box.hidden = true;
                box.innerHTML = '';
            }
        }

        async function mettreAJourSuggestions() {
            if (pseudoVientDetreValide) {
                cacherSuggestions();
                return;
            }
            const qRaw = ($p('p_pseudo')?.value || '').trim();
            const q = norm(qRaw);
            const box = $p('p_suggest');
            if (!box) return;
            if (q.length < 2) {
                cacherSuggestions();
                return;
            }
            try {
                const versionsData = await getVersions();
                const derniereVersion = versionsData?.players?.[0];
                if (!derniereVersion) return;
                const snap = await getPlayersSnapshot(derniereVersion);
                const matches = [];
                for (const j of snap.values()) {
                    if (!j || !j.pseudo) continue;
                    const pNorm = norm(j.pseudo);
                    if (pNorm.includes(q)) {
                        matches.push({
                            pseudo: String(j.pseudo),
                            alliance: j.alliance || '',
                            field: Number(j.field || 0),
                            starts: pNorm.startsWith(q) ? 1 : 0
                        });
                    }
                }
                matches.sort((a, b) => (b.starts - a.starts) || (b.field - a.field) || a.pseudo.localeCompare(b.pseudo));
                const top8 = matches.slice(0, 8);
                if (!top8.length) {
                    cacherSuggestions();
                    return;
                }
                box.innerHTML = top8.map((m) =>
                    `<div class="suggest-item" data-pseudo="${m.pseudo.replace(/"/g, '&quot;')}">
            <span><b>${m.pseudo}</b> ${m.alliance ? `<small class="muted">[${m.alliance}]</small>` : ''}</span>
            <small class="muted">${Math.round(m.field / 1e9 * 10) / 10 >= 1 ? `${Math.round(m.field / 1e9 * 10) / 10}G` : `${Math.round(m.field / 1e6)}M`}</small>
          </div>`
                ).join('');
                box.hidden = false;
                box.querySelectorAll('.suggest-item').forEach((el) => {
                    const validerChoix = (ev) => {
                        ev.preventDefault();
                        ev.stopPropagation();
                        const etatTraceurAvant = Boolean($p('p_use_traceur')?.checked);
                        const etatPageAvant = Boolean($p('p_use_page')?.checked);
                        const choisi = el.getAttribute('data-pseudo') || '';
                        pseudoVientDetreValide = true;
                        $p('p_pseudo').value = choisi;
                        cacherSuggestions();
                        if ($p('p_use_traceur')) $p('p_use_traceur').checked = etatTraceurAvant;
                        if ($p('p_use_page')) $p('p_use_page').checked = etatPageAvant;
                    };
                    el.addEventListener('pointerdown', validerChoix);
                    el.addEventListener('click', validerChoix);
                });
            } catch (_) { }
        }

        $p('p_pseudo').addEventListener('input', () => {
            pseudoVientDetreValide = false;
            clearTimeout(timerSuggest);
            timerSuggest = setTimeout(mettreAJourSuggestions, 120);
        });
        $p('p_pseudo').addEventListener('focus', () => {
            if (!pseudoVientDetreValide && ($p('p_pseudo')?.value || '').trim().length >= 2) {
                mettreAJourSuggestions();
            }
        });
        $p('p_wrap').addEventListener('click', (e) => {
            if (!e.target.closest || (!e.target.closest('.input-wrap'))) {
                const box = $p('p_suggest');
                if (box) box.hidden = true;
            }
        });

        $p('p_run').addEventListener('click', () => {
            const box = $p('p_suggest');
            if (box) box.hidden = true;
            lancerAnalyse();
        });
        $p('p_pseudo').addEventListener('keydown', (e) => {
            if (e.key === 'Enter') {
                e.preventDefault();
                const box = $p('p_suggest');
                if (box) box.hidden = true;
                lancerAnalyse();
            }
        });

        $p('p_copy').addEventListener('click', async () => {
            const txt = $p('p_export').value;
            if (!txt) return;
            try {
                if (typeof GM_setClipboard === 'function') {
                    GM_setClipboard(txt);
                } else {
                    await navigator.clipboard.writeText(txt);
                }
                $p('p_status').textContent = 'Texte du sujet guerre copié dans le presse-papiers ✓';
            } catch (_) {
                $p('p_export').select();
                document.execCommand('copy');
                $p('p_status').textContent = 'Texte sélectionné / copié ✓';
            }
        });

        ESPIONNAGE.profiler = { ouvrir, fermer: () => { hote.hidden = true; } };
        $p('p_vers_traceur').style.display = ESPIONNAGE.traceur ? '' : 'none';
        $p('p_vers_traceur').addEventListener('click', (e) => {
            e.stopPropagation();
            hote.hidden = true;
            ESPIONNAGE.traceur.ouvrir();
        });

        scannerIdsForumDom();
        setInterval(scannerIdsForumDom, 2000);
        window.addEventListener('resize', () => { if (!hote.hidden) ajusterPositionSousBandeau(); });

        function estMenuAllianceDeploye() {
            const menuAlliance = document.getElementById('menuAlliance');
            if (!menuAlliance) return false;
            const cs = window.getComputedStyle(menuAlliance);
            if (cs.display === 'none' || cs.visibility === 'hidden' || parseFloat(cs.opacity || '1') === 0) {
                return false;
            }
            const rect = menuAlliance.getBoundingClientRect();
            if (rect.width <= 0 || rect.height <= 0) return false;
            const visibleItems = [...menuAlliance.querySelectorAll('li, a')].filter((el) => {
                const s = window.getComputedStyle(el);
                const r = el.getBoundingClientRect();
                if (s.display === 'none' || s.visibility === 'hidden' || parseFloat(s.opacity || '1') === 0) return false;
                if (r.width <= 0 || r.height <= 0) return false;
                // Exclut les éléments repliés hors écran ou sans hauteur réelle
                return r.bottom > 0 && r.right > 0;
            });
            return visibleItems.length > 0;
        }

        function estSurPageForum() {
            const pathname = String(location.pathname || '');
            const search = String(location.search || '');
            const hash = String(location.hash || '');
            const fullQuery = search + '&' + hash.replace(/^#/, '');

            // Uniquement sur alliance.php avec forum_menu (ou paramètre de forum/sujet)
            if (!/alliance\.php$/i.test(pathname)) {
                return false;
            }

            if (document.getElementById('formulaireChat') || document.getElementById('actualiser')) {
                return false;
            }

            const aForumMenuParam = /(?:[?&]|^)forum_menu(?:&|$|=)/i.test(fullQuery);
            const aForumSujetParam = /(?:[?&]|^)(?:id_forum|forum_id|cat|sujet|topic|id_topic)=/i.test(fullQuery);
            if (aForumMenuParam || aForumSujetParam) {
                return true;
            }

            const forumActif = document.querySelector('#forum, #forum_menu, form[name="form_cat"], .messageForum');
            if (forumActif && (forumActif.offsetParent !== null || forumActif.getBoundingClientRect().height > 0)) {
                return true;
            }

            return false;
        }

        function ajouterBoutonProfiler() {
            const btnExistant = document.getElementById('fz-profiler-btn');
            if (!estSurPageForum() || estMenuAllianceDeploye()) {
                if (btnExistant) btnExistant.remove();
                return;
            }
            if (btnExistant) return;

            const btn = document.createElement('button');
            btn.type = 'button';
            btn.id = 'fz-profiler-btn';
            btn.title = 'Ouvrir Profiler (habitudes Traceur + page ouverte)';
            btn.innerHTML = SVG_ENQUETEUR + '<span style="margin-left:5px;font-size:12px;font-weight:700">Profiler</span>';
            btn.style.cssText = [
                'display:inline-flex',
                'align-items:center',
                'margin:6px 8px',
                'padding:5px 11px',
                'background:linear-gradient(180deg,#f5d99b,#c99b4e)',
                'color:#38240e',
                'border:1px solid #88602c',
                'border-radius:8px',
                'box-shadow:0 2px 6px rgba(0,0,0,.25)',
                'cursor:pointer',
                'position:relative',
                'z-index:980'
            ].join(';');
            btn.addEventListener('click', (e) => {
                e.preventDefault();
                e.stopPropagation();
                ouvrir();
            });

            const menuAlliance = document.getElementById('menuAlliance');
            const forumCible = document.getElementById('forum') || document.getElementById('tableau_message') || document.querySelector('form[name="form_cat"]');
            if (menuAlliance && menuAlliance.parentElement) {
                menuAlliance.insertAdjacentElement('afterend', btn);
            } else if (forumCible && forumCible.parentElement) {
                forumCible.insertAdjacentElement('beforebegin', btn);
            } else {
                const menu = document.getElementById('menu') || document.getElementById('menu_horizontal');
                if (menu && menu.parentElement) {
                    menu.insertAdjacentElement('afterend', btn);
                } else if (document.body) {
                    btn.style.position = 'fixed';
                    btn.style.top = '8px';
                    btn.style.right = '8px';
                    document.body.appendChild(btn);
                }
            }
        }

        ajouterBoutonProfiler();
        setInterval(ajouterBoutonProfiler, 400);
        document.addEventListener('click', () => setTimeout(ajouterBoutonProfiler, 50), true);
    }
}
