class Menu {
    static init() {
        'use strict';
        if (window.top !== window.self) return;

        const VERSION = '__VERSION__';
        const DATE_VERSION = '';
        const URL_SCRIPT = 'https://raw.githubusercontent.com/Chutjetedis/Darkfourmis/main/boite-outils.js';
        const URL_API_COMMITS = 'https://api.github.com/repos/Chutjetedis/Darkfourmis/commits/main';
        const CLE_CACHE_LOADER = 'fz_loader_boite:boite-outils.js';

        const formaterDateFr = (isoOrMs) => {
            if (!isoOrMs) return '';
            const d = typeof isoOrMs === 'number' ? new Date(isoOrMs) : new Date(String(isoOrMs));
            if (Number.isNaN(d.getTime())) return String(isoOrMs);
            return d.toLocaleString('fr-FR', {
                day: '2-digit', month: '2-digit', year: 'numeric',
                hour: '2-digit', minute: '2-digit'
            });
        };
        const dateDeSource = (source) => {
            const entete = (String(source).match(/\/\/\s*==UserScript==([\s\S]*?)\/\/\s*==\/UserScript==/) || [])[1] || '';
            const m = entete.match(/^\s*\/\/\s*@(?:date|updated|versionDate)\s+(.+)/mi);
            return m ? m[1].trim() : '';
        };
        const versionDe = (source) => {
            const entete = (String(source).match(/\/\/\s*==UserScript==([\s\S]*?)\/\/\s*==\/UserScript==/) || [])[1] || '';
            const m = entete.match(/^\s*\/\/\s*@version\s+(\S+)/m);
            return m ? m[1] : null;
        };
        const lireCacheLoader = () => {
            try { const c = JSON.parse(localStorage.getItem(CLE_CACHE_LOADER)); return c && typeof c.source === 'string' ? c : null; }
            catch (e) { return null; }
        };
        const infoVersionChargee = () => {
            const c = lireCacheLoader();
            if (c) {
                const v = versionDe(c.source) || VERSION;
                const dSource = dateDeSource(c.source);
                const d = dSource || (c.date ? formaterDateFr(c.date) : (DATE_VERSION ? formaterDateFr(DATE_VERSION) : ''));
                return { version: v, date: d };
            }
            return { version: VERSION, date: DATE_VERSION ? formaterDateFr(DATE_VERSION) : '' };
        };
        const versionChargee = () => infoVersionChargee().version;
        async function telechargerInfoDistante() {
            const antiCache = '_cb=' + Date.now() + '_' + Math.random().toString(36).slice(2, 8);
            let dateCommit = '';
            try {
                const apiRes = await fetch(URL_API_COMMITS + '?' + antiCache, { cache: 'no-store' });
                if (apiRes.ok) {
                    const apiJson = await apiRes.json();
                    const isoDate = apiJson?.commit?.committer?.date || apiJson?.commit?.author?.date || '';
                    if (isoDate) dateCommit = formaterDateFr(isoDate);
                    if (apiJson && apiJson.sha) {
                        const rawShaUrl = 'https://raw.githubusercontent.com/Chutjetedis/Darkfourmis/' + apiJson.sha + '/boite-outils.js?' + antiCache;
                        const rSha = await fetch(rawShaUrl, { cache: 'no-store' });
                        if (rSha.ok) {
                            const source = await rSha.text();
                            const v = versionDe(source);
                            if (!v) throw new Error('version introuvable dans le fichier');
                            return { version: v, date: dateDeSource(source) || dateCommit, source };
                        }
                    }
                }
            } catch (_) { }
            const sep = URL_SCRIPT.includes('?') ? '&' : '?';
            const r = await fetch(URL_SCRIPT + sep + antiCache, { cache: 'no-store' });
            if (!r.ok) throw new Error('HTTP ' + r.status);
            const source = await r.text();
            const v = versionDe(source);
            if (!v) throw new Error('version introuvable dans le fichier');
            return { version: v, date: dateDeSource(source) || dateCommit, source };
        }

        function couleurIconeMenu() {
            const refSpan = document.querySelector('#menu_horizontal a:not(#boutonBoiteOutils) span');
            if (!refSpan) return '#e9dcc0';
            const cs = getComputedStyle(refSpan);
            if (cs.color && cs.color !== 'rgba(0, 0, 0, 0)' && cs.color !== 'transparent') return cs.color;
            const refA = refSpan.closest('a');
            if (refA) {
                const ca = getComputedStyle(refA).color;
                if (ca && ca !== 'rgba(0, 0, 0, 0)' && ca !== 'transparent') return ca;
            }
            return '#e9dcc0';
        }
        function construireIconeDataUrl(coul) {
            const svg = "<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 64 64'>" +
                "<path d='M22 20v-6a4 4 0 0 1 4-4h12a4 4 0 0 1 4 4v6' fill='none' stroke='" + coul + "' stroke-width='5' stroke-linejoin='round'/>" +
                "<rect x='6' y='20' width='52' height='34' rx='6' fill='" + coul + "'/><rect x='6' y='34' width='52' height='4' fill='rgba(0,0,0,.35)'/>" +
                "<rect x='27' y='31' width='10' height='10' rx='2' fill='rgba(0,0,0,.35)'/></svg>";
            return 'data:image/svg+xml,' + encodeURIComponent(svg);
        }

        function ajouterBouton() {
            const ul = document.getElementById('menu_horizontal');
            if (!ul) return;

            const coul = couleurIconeMenu();
            const iconeUrl = construireIconeDataUrl(coul);
            const aideLi = document.getElementById('boutonAide')?.closest('li') || ul.lastElementChild;
            let li = document.getElementById('boutonBoiteOutils')?.closest('li');
            if (!li) {
                li = document.createElement('li');
                const a = document.createElement('a');
                a.id = 'boutonBoiteOutils';
                a.href = '#';
                const span = document.createElement('span');
                span.style.cssText = 'background:url("' + iconeUrl + '") center / contain no-repeat !important;';
                a.append(span, document.createTextNode('Outils'));
                a.addEventListener('click', (e) => { e.preventDefault(); e.stopPropagation(); basculer(); });
                li.appendChild(a);
            } else {
                const span = li.querySelector('a > span');
                if (span && span.dataset.coul !== coul) {
                    span.dataset.coul = coul;
                    span.style.setProperty('background-image', 'url("' + iconeUrl + '")', 'important');
                }
            }

            if (aideLi && aideLi.parentElement === ul) {
                if (aideLi.nextElementSibling !== li) {
                    ul.insertBefore(li, aideLi.nextElementSibling);
                }
            } else if (!li.parentElement) {
                ul.appendChild(li);
            }

            const lis = [...ul.children].filter((el) => el.tagName === 'LI');
            const ulW = ul.getBoundingClientRect().width;
            const sumW = lis.reduce((acc, el) => acc + el.getBoundingClientRect().width, 0);
            if (ulW > 0 && sumW > ulW + 2) {
                const premier = lis[0];
                const autres = lis.slice(1);
                const wPremier = premier ? premier.getBoundingClientRect().width : 0;
                const pctPremier = premier && wPremier > 0 && wPremier < ulW * 0.15 ? (wPremier / ulW) * 100 : (100 / lis.length);
                const pctAutre = (100 - pctPremier) / autres.length;
                if (premier) premier.style.setProperty('width', pctPremier.toFixed(3) + '%', 'important');
                autres.forEach((el) => el.style.setProperty('width', pctAutre.toFixed(3) + '%', 'important'));
            }
        }

        const CSS = `
    :host { all: initial; }
    * { box-sizing: border-box; }
    [hidden] { display: none !important; }
    .fond { position: fixed; inset: 0; z-index: 2147483645; background: rgba(0,0,0,.35); }
    .panneau {
      position: fixed; top: 4vh; left: 0; right: 0; margin: 0 auto; width: 92vw; max-width: 520px; max-height: 88vh;
      z-index: 2147483646; display: flex; flex-direction: column; overflow: hidden;
      background: radial-gradient(ellipse at top, #ead4a0, transparent 80%), linear-gradient(145deg, #dfc28a, #bc9455);
      color: #38240e; border: 2px solid #88602c; border-radius: 16px; box-shadow: 0 8px 24px rgba(0,0,0,.45);
      font: 15px Arial, sans-serif; text-align: left;
    }
    .entete { position: relative; display: flex; align-items: center; justify-content: center; flex-shrink: 0; padding: 10px 85px; }
    .titre {
      background: linear-gradient(180deg, #f4d58b, #d6a54b 48%, #b78330); border: 1px solid #88602c; border-radius: 30px;
      padding: 7px 20px; min-width: 55%; font-size: 15px; font-weight: 600; text-align: center; text-transform: uppercase;
      box-shadow: inset 0 1px 2px #ffffff90, inset 0 -1px 3px #00000015, 0 3px 5px #67491d50;
    }
    .bouton {
      background: linear-gradient(180deg, #f5d99b, #c99b4e); color: #38240e; border: 1px solid #88602c; border-radius: 8px;
      padding: 7px 12px; font: 600 13px Arial, sans-serif; cursor: pointer;
      box-shadow: inset 0 1px 2px #ffffff90, inset 0 -1px 3px #00000015, 0 3px 5px #67491d50;
    }
    .bouton:active { transform: translateY(1px); }
    .bouton[disabled] { opacity: .6; }
    .fermer { position: absolute; right: 10px; }
    .corps { overflow: auto; min-height: 0; padding: 10px; }
    .bloc { padding: 10px; margin: 0 0 10px; border-radius: 10px; background: #d3ac65; border-left: 4px solid #69a849; line-height: 1.6; }
    .module {
      display: flex; align-items: center; gap: 10px; padding: 8px 10px; margin: 6px 0; border-radius: 10px;
      background: linear-gradient(150deg, #f3dba3, #d3ac65); border: 1px solid #b89a5e; box-shadow: inset 0 1px 2px #ffffff90;
    }
    .icone { flex: none; width: 34px; text-align: center; font-size: 26px; line-height: 1; }
    .texte { flex: 1; min-width: 0; }
    .texte b { display: block; }
    .texte small { color: #725d34; }
    .interrupteur {
      -webkit-appearance: none; appearance: none; position: relative; flex: none; width: 46px; height: 26px; margin: 0;
      border-radius: 13px; border: 1px solid #88602c; cursor: pointer;
      background: linear-gradient(180deg, #e5d0a6, #c9b083, #ad9366);
    }
    .interrupteur::after {
      content: ""; position: absolute; top: 2px; left: 2px; width: 20px; height: 20px; border-radius: 50%;
      background: #fff4d9; border: 1px solid #88602c; transition: left .15s;
    }
    .interrupteur:checked { background: linear-gradient(180deg, #a5d17c, #69a849 48%, #488333); }
    .interrupteur:checked::after { left: 22px; }
    .actions { display: flex; flex-wrap: wrap; justify-content: center; gap: 8px; margin: 8px 0 2px; }
    .statut, .note { color: #725d34; font-size: 13px; }
    .note { margin: 8px 0; }
    .alerte { color: #a32d46; }
    .bloc { padding: 6px 10px; font-size: 13px; line-height: 1.4; }
    .bloc .actions { margin: 4px 0 0; }
    .bloc .bouton { padding: 4px 10px; font-size: 12px; }
    .groupe { grid-column: 1 / -1; margin: 6px 0 0; font-size: 13px; border-bottom: 1px solid #88602c; }
    #liste { display: grid; grid-template-columns: 1fr 1fr; gap: 4px; }
    .module { padding: 5px 6px; margin: 0; gap: 5px; }
    .texte small { display: block; font-size: 12px; line-height: 1.25; }
    .interrupteur { width: 36px; height: 20px; }
    .interrupteur::after { width: 14px; height: 14px; }
    .interrupteur:checked::after { left: 18px; }
    .icone { width: 20px; font-size: 16px; }
    .texte { font-size: 14px; line-height: 1.25; }
    .panneau { top: 2vh; max-height: 96vh; max-width: 620px; }
    .entete { padding: 8px 85px; }
    .titre { padding: 6px 16px; font-size: 15px; }
    .corps { padding: 8px; }
    .bloc { padding: 5px 10px; margin: 0 0 6px; font-size: 13px; }
    .bloc .bouton { padding: 4px 10px; }
    .bloc .actions { margin: 3px 0 0; }
    .statut:empty { display: none; }
    .texte small { display: none; }
    .texte { font-size: 15px; }
    .module.ouvert { background: #fff4d9; border: 2px solid #38240e; }
    .module.ouvert small { display: block; margin-top: 3px; font-size: 13px; color: #38240e; }
    .module.ouvert .info { color: #fff4d9; background: #38240e; border-radius: 6px; }
    .icone { width: 24px; font-size: 19px; }
    .module { padding: 8px; }
    #liste { gap: 5px; }
    .groupe { margin: 6px 0 0; font-size: 14px; }
    .note { margin: 6px 0; font-size: 13px; }
    .info { flex: none; padding: 2px 4px; border: 0; background: none; color: #725d34; font-size: 19px; line-height: 1; cursor: pointer; }
    .actions { margin: 4px 0 0; }
    .actions .bouton { padding: 6px 12px; font-size: 13px; }
  `;
        const HTML = `
    <div class="fond" id="fond"></div>
    <section class="panneau">
      <div class="entete"><small style="position:absolute;left:10px;max-width:70px;font-size:10px;line-height:1.2;font-style:italic;color:#725d34">by Darkfourmis</small><strong class="titre">Boîte à outils</strong><button type="button" class="bouton fermer" id="fermer">Fermer</button></div>
      <div class="corps">
        <div class="bloc">
          <div>Version <b id="vc"></b> <small class="statut" id="dc"></small> · GitHub <b id="vd">?</b> <small class="statut" id="dd"></small></div>
          <div class="statut" id="statut"></div>
          <div class="actions">
            <button type="button" class="bouton" id="verifier">Vérifier</button>
            <button type="button" class="bouton" id="forcer">Mettre à jour</button>
          </div>
        </div>
        <div id="liste"></div>
        <p class="note" id="note">Coche ou décoche un outil : le changement s'applique après rechargement de la page.</p>
        <div class="actions"><button type="button" class="bouton" id="aideBtn">❓ Aide</button><button type="button" class="bouton" id="recharger">Recharger la page</button></div>
      </div>
    </section>`;

        let hote = null, racine = null;
        const $ = (id) => racine.getElementById(id);

        function statut(texte, erreur) {
            const s = $('statut');
            s.textContent = texte || '';
            s.className = 'statut' + (erreur ? ' alerte' : '');
        }

        function construire() {
            hote = document.createElement('div');
            document.body.appendChild(hote);
            racine = hote.attachShadow({ mode: 'open' });
            racine.innerHTML = '<style>' + CSS + '</style>' + HTML;

            const liste = $('liste');
            const desactives = lireDesactives();
            const GROUPES = [
                ['Ressources et ponte', ['PREVISIONS', 'AUTO-OUVRIERES', 'PONTE', 'TABLEAU-BORD']],
                ['Espionnage', ['TRACEUR', 'PROFILER']],
                ['Combat, chasse et armée', ['ARRIVEES', 'ANALYSEUR-CHASSE', 'EXPORT-TDC', 'REPLACER-ARMEE', 'EXPORT-ARMEE', 'LANCEUR-CHASSES', 'ANALYSES']],
                ['Alliance et messages', ['SUJETS-MEMBRES', 'BARRE-OUTILS', 'PREMIER-POST', 'CHASSEURS', 'CHAINE-TDC']],
                ['Utilitaires', ['HORLOGE', 'CONVOI-MAX']],
                ['Développement', ['INSPECTEUR']]
            ];
            const ranges = GROUPES.flatMap(([, noms]) => noms);
            const autres = MODULES.filter((m) => !ranges.includes(m.nom)).map((m) => m.nom);
            if (autres.length) GROUPES.push(['Autres', autres]);
            const ordonnes = GROUPES.flatMap(([titre, noms]) =>
                noms.map((n) => MODULES.find((m) => m.nom === n)).filter(Boolean)
                    .map((m, i) => ({ ...m, groupe: i === 0 ? titre : '' })));
            for (const m of ordonnes) {
                if (m.groupe) {
                    const titreGroupe = document.createElement('h3');
                    titreGroupe.className = 'groupe';
                    titreGroupe.textContent = m.groupe;
                    liste.appendChild(titreGroupe);
                }
                const ligne = document.createElement('label');
                ligne.className = 'module';
                ligne.title = m.aide;
                const icone = document.createElement('span');
                icone.className = 'icone';
                icone.textContent = m.icone;
                const texte = document.createElement('span');
                texte.className = 'texte';
                const nom = document.createElement('b');
                nom.textContent = m.titre;
                const aide = document.createElement('small');
                aide.textContent = m.aide;
                const ou = document.createElement('small');
                ou.textContent = '📍 ' + m.ou;
                texte.append(nom, aide, ou);
                const coche = document.createElement('input');
                coche.type = 'checkbox';
                coche.className = 'interrupteur';
                coche.checked = !desactives[m.nom];
                coche.addEventListener('change', () => {
                    const d = lireDesactives();
                    d[m.nom] = !coche.checked;
                    ecrireDesactives(d);
                    const note = $('note');
                    note.textContent = 'Changement enregistré : recharge la page pour l\u2019appliquer.';
                    note.className = 'note alerte';
                });
                // Bouton ⓘ : affiche la description (pas de survol sur téléphone)
                const info = document.createElement('button');
                info.type = 'button';
                info.className = 'info';
                info.textContent = 'ⓘ';
                info.setAttribute('aria-label', 'Description : ' + m.titre);
                info.addEventListener('click', (e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    const dejaOuvert = ligne.classList.contains('ouvert');
                    $('liste').querySelectorAll('.ouvert').forEach((l) => l.classList.remove('ouvert'));
                    if (!dejaOuvert) ligne.classList.add('ouvert');
                });
                ligne.append(icone, texte, info, coche);
                liste.appendChild(ligne);
            }

            $('fermer').addEventListener('click', fermer);
            $('fond').addEventListener('click', fermer);
            $('aideBtn').addEventListener('click', ouvrirAide);
            $('recharger').addEventListener('click', () => location.reload());
            $('verifier').addEventListener('click', verifier);
            $('forcer').addEventListener('click', forcer);
        }

        async function verifier() {
            statut('Vérification…');
            try {
                const info = await telechargerInfoDistante();
                $('vd').textContent = info.version;
                $('dd').textContent = info.date ? '(' + info.date + ')' : '';
                statut(info.version === versionChargee() ? 'Tu as la dernière version.' : 'Une version différente est disponible : utilise « Forcer la mise à jour ».');
                return info.version;
            } catch (e) {
                statut('Vérification impossible : ' + e.message, true);
                return null;
            }
        }

        async function forcer() {
            const bouton = $('forcer');
            bouton.disabled = true;
            statut('Téléchargement de la dernière version sur GitHub…');
            let info;
            try {
                info = await telechargerInfoDistante();
                $('vd').textContent = info.version;
                $('dd').textContent = info.date ? '(' + info.date + ')' : '';
            } catch (e) {
                statut('Vérification impossible : ' + e.message, true);
                bouton.disabled = false;
                return;
            }
            const cache = lireCacheLoader();
            if (!cache) {
                statut('Aucun Loader détecté : la mise à jour passe par l\u2019extension Userscripts (version sur GitHub : ' + info.version + ').', true);
                bouton.disabled = false;
                return;
            }
            try {
                cache.source = info.source;
                cache.date = Date.now();
                localStorage.setItem(CLE_CACHE_LOADER, JSON.stringify(cache));
            } catch (e) {
                statut('Impossible d\u2019écrire dans le cache du Loader : ' + e.message, true);
                bouton.disabled = false;
                return;
            }
            statut('Cache mis à jour (version ' + info.version + ') : rechargement…');
            setTimeout(() => location.reload(), 400);
        }

        // Guide intégré, affiché en plein écran par-dessus le jeu.
        function ouvrirAide() {
            const boite = document.createElement('div');
            boite.style.cssText = 'position:fixed;inset:0;z-index:2147483647;background:#efeee5;display:flex;flex-direction:column;padding:env(safe-area-inset-top,0px) 0 env(safe-area-inset-bottom,0px)';
            const retour = document.createElement('button');
            retour.type = 'button';
            retour.textContent = '✕ Fermer l’aide';
            retour.style.cssText = 'flex:none;margin:8px 12px;padding:14px;font:bold 17px Arial,sans-serif;background:#b3261e;color:#fff;border:2px solid #fff;border-radius:12px;box-shadow:0 3px 8px rgba(0,0,0,.4);cursor:pointer';
            retour.onclick = () => boite.remove();
            const cadre = document.createElement('iframe');
            cadre.style.cssText = 'flex:1;width:100%;border:0';
            cadre.onload = () => {
                const d = cadre.contentDocument;
                d.addEventListener('click', (e) => {
                    const lien = e.target.closest('a[href^="#"]');
                    if (!lien) return;
                    e.preventDefault();
                    d.getElementById(lien.getAttribute('href').slice(1))?.scrollIntoView();
                });
            };
            cadre.srcdoc = DOC_AIDE;
            boite.append(cadre, retour); // bouton en bas, à portée du pouce
            document.body.appendChild(boite);
        }
        const DOC_AIDE = "<!doctype html><html><head><meta charset=utf8><meta name=viewport content=\"width=device-width,initial-scale=1,viewport-fit=cover\"><style>:root{color-scheme:light;box-sizing:border-box;padding-top:env(safe-area-inset-top,0px);padding-bottom:env(safe-area-inset-bottom,0px)}html{scroll-padding-top:env(safe-area-inset-top,0px)}body{margin:0;padding:0;font:14px -apple-system,BlinkMacSystemFont,sans-serif;background:#fff;color:#000}img{max-width:100%}[hidden]:not([hidden=until-found i]){display:none!important}<\/style><\/head><body>\n\n<title>Boîte à outils Fourmizzz<\/title>\n<meta name=\"claude:viewport-fit-sides\" content=\"cover\">\n\n\n<style>\n:root{\n  --bg:#efeee5; --surface:#fbfaf3; --fg:#25251c; --muted:#62614d; --line:#d6d4c0;\n  --accent:#4d5a26; --accent-ink:#ffffff; --chip:#e4e3d0;\n  --g-parch:#d5c18b; --g-parch-edge:#8e7a3c; --g-text:#1b1608; --g-olive:#4a4d3b; --g-olive-dk:#34362a;\n  --g-light:#ecead2; --g-red:#b5341c; --g-added:#e8830c; --g-brown:#7a3b00; --g-blue:#3b82f6;\n  --g-danger:#ff6a57; --g-warn:#ffb347; --g-pos:#1e5c12; --g-neg:#9c0f20;\n  --display:\"Space Grotesk\",\"Helvetica Neue\",Arial,sans-serif; --text:\"Inter\",system-ui,-apple-system,\"Segoe UI\",sans-serif; --mono:\"IBM Plex Mono\",ui-monospace,Menlo,Consolas,monospace;\n}\n@media (prefers-color-scheme: dark){:root:not([data-theme=\"light\"]){\n  --bg:#161711; --surface:#20211a; --fg:#ecebdc; --muted:#a9a892; --line:#383a2c; --accent:#b4c76a; --accent-ink:#1a1d0c; --chip:#2c2e22; color-scheme:dark}}\n:root[data-theme=\"dark\"]{\n  --bg:#161711; --surface:#20211a; --fg:#ecebdc; --muted:#a9a892; --line:#383a2c; --accent:#b4c76a; --accent-ink:#1a1d0c; --chip:#2c2e22; color-scheme:dark}\n*{box-sizing:border-box}\nbody{background:var(--bg);color:var(--fg);font:16px/1.6 var(--text);margin:0;\n  padding-left:max(16px,env(safe-area-inset-left,0px));padding-right:max(16px,env(safe-area-inset-right,0px));padding-block:0}\n.wrap{max-width:960px;margin:0 auto}\nheader.top{padding-block:44px 28px;display:grid;gap:16px}\nh1{font:600 clamp(30px,7vw,48px)/1.08 var(--display);margin:0;text-wrap:balance;letter-spacing:-.01em}\n.intro{max-width:62ch;color:var(--muted);margin:0}\n.legend{display:flex;flex-wrap:wrap;align-items:center;gap:10px;font-size:14px;color:var(--muted)}\n.swatch{width:46px;height:18px;border:2px dashed var(--g-added);border-radius:4px;background:var(--surface)}\nnav.idx{display:flex;flex-wrap:wrap;gap:8px;margin-top:6px}\nnav.idx a{font:500 13px/1 var(--mono);text-decoration:none;color:var(--fg);background:var(--chip);padding:9px 12px;border-radius:6px;letter-spacing:.02em}\nnav.idx a:hover,nav.idx a:focus-visible{outline:2px solid var(--accent);outline-offset:1px}\nsection.mod{border-top:1px solid var(--line);padding-block:40px;display:grid;gap:22px}\n.mod-top{display:grid;gap:10px}\n.mod-label{display:flex;flex-wrap:wrap;align-items:center;gap:10px;font:500 13px/1 var(--mono);color:var(--muted);letter-spacing:.04em;text-transform:uppercase}\n.code{background:var(--accent);color:var(--accent-ink);padding:6px 9px;border-radius:5px;letter-spacing:.06em}\nh2{font:600 clamp(22px,4.6vw,30px)/1.15 var(--display);margin:0;text-wrap:balance}\n.lead{margin:0;max-width:64ch}\n.where{font-size:14px;color:var(--muted);margin:0}\n.where b{color:var(--fg);font-weight:600}\n.shots{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,290px),1fr));gap:22px 20px;align-items:start}\n.shots.one{grid-template-columns:minmax(0,560px)}\nfigure{margin:0;display:grid;gap:9px;min-width:0}\nfigcaption{font-size:14px;color:var(--muted);max-width:52ch}\nfigcaption b{color:var(--fg);font-weight:600}\n.notes{margin:0;padding:0;list-style:none;display:grid;gap:8px;max-width:66ch}\n.notes li{padding-left:18px;position:relative;font-size:15px}\n.notes li::before{content:\"\";position:absolute;left:2px;top:.68em;width:7px;height:7px;border-radius:50%;background:var(--accent)}\ncode,.mono{font-family:var(--mono);font-size:.88em}\ncode{background:var(--chip);padding:2px 5px;border-radius:4px}\n.tablewrap{overflow-x:auto;max-width:100%}\ntable.ref{border-collapse:collapse;width:100%;font-size:14px;min-width:300px}\ntable.ref th,table.ref td{text-align:left;padding:8px 10px;border-bottom:1px solid var(--line);vertical-align:top}\ntable.ref th{font:600 12px/1 var(--mono);letter-spacing:.06em;text-transform:uppercase;color:var(--muted)}\n\n/* ---- maquettes : couleurs du jeu, identiques en clair et en sombre ---- */\n.game{background:var(--g-parch);color:var(--g-text);font:14px/1.45 Arial,Helvetica,sans-serif;padding:14px;border:1px solid var(--g-parch-edge);border-radius:8px;min-width:0}\n.game h3{font:700 italic 17px/1.2 Arial,sans-serif;color:var(--g-red);margin:0 0 6px}\n.game p{margin:0 0 8px}\n.added{outline:2px dashed var(--g-added);outline-offset:2px;border-radius:3px}\n.ex{font:500 11px/1 var(--mono);letter-spacing:.05em;text-transform:uppercase;color:var(--muted)}\nsvg.ic{width:1.2em;height:1.2em;vertical-align:-.2em;flex:none}\n.hdr{background:var(--g-olive);color:var(--g-light);border-radius:8px;width:100%;max-width:290px;padding:0 0 12px;font:14px/1.3 Arial,sans-serif;box-shadow:0 2px 6px #0004;overflow:hidden}\n.hdr-t{background:var(--g-olive-dk);text-align:center;padding:7px 8px;font-size:17px;letter-spacing:.02em;margin-bottom:8px}\n.hdr-r{display:flex;align-items:center;gap:8px;padding:2px 14px}\n.hdr-r svg{width:26px;height:26px}\n.bar{height:6px;background:#2f3126;margin:2px 14px 4px;border-radius:2px}\n.bar i{display:block;height:100%;background:#c9473a;border-radius:2px}\n.bar.mat i{background:#b5651d}\n.hdr-b{margin:3px 14px 5px;font-size:12px;display:inline-block;padding:1px 3px;color:var(--g-light)}\n.hdr-b.danger{color:var(--g-danger);font-weight:700}\n.hdr-b.warning{color:var(--g-warn);font-weight:700}\n.amel{display:grid;gap:8px}\n.amel h4{margin:0 0 4px;font:700 15px/1.2 Arial,sans-serif}\n.amel .soon{color:var(--g-brown);font-weight:700;font-size:.9em;margin:6px 0 0;display:inline-block;padding:2px 3px}\n.cost{display:flex;flex-wrap:wrap;gap:12px;font-size:13px}\n.cost span{display:inline-flex;align-items:center;gap:5px}\n.fields{background:#d9c78f;border:2px solid #b19a4b;padding:10px;display:grid;gap:8px;max-width:330px}\n.fields label{display:flex;align-items:center;gap:6px;font-size:13px}\n.fields .val{margin-left:auto;background:#fff;border-radius:6px;padding:3px 8px;min-width:104px;font-size:12px;text-align:left}\n.btn{display:inline-block;background:var(--g-blue);color:#fff;border-radius:999px;padding:4px 14px;font-size:13px;border:1px solid #fff9}\n.press{position:relative}\n.press::after{content:\"clic auto\";position:absolute;left:calc(100% + 8px);top:50%;transform:translateY(-50%);font:500 11px/1 var(--mono);color:var(--g-brown);white-space:nowrap}\n.chatline{display:grid;gap:10px;font-size:14px}\n.tb{display:flex;flex-wrap:wrap;align-items:center;gap:3px;margin-bottom:6px}\n.tb .sw{width:24px;height:22px;border-radius:3px;border:1px solid #0003;background:#cc0000}\n.tb .tbtn{min-width:26px;height:26px;display:inline-flex;align-items:center;justify-content:center;border-radius:4px;color:#30200d;font:700 14px Arial,sans-serif;padding:0 3px}\n.tb .tbtn svg{width:16px;height:16px}\n.tb .tbtn:nth-child(n){background:#0000000d}\n.tb label{font:12px Arial,sans-serif;color:#30200d;margin:0 4px;display:inline-flex;align-items:center;gap:3px}\n.ta{background:#fffbe9;border:1px solid var(--g-parch-edge);border-radius:4px;padding:8px;min-height:54px;font-size:14px}\n.out{font:12px/1.5 var(--mono);background:#0000001a;border-radius:4px;padding:7px 9px;word-break:break-all;color:var(--g-text)}\n.gold{display:inline-block;background:linear-gradient(180deg,#f5d99b,#c99b4e);color:#38240e;border:1px solid #88602c;border-radius:8px;padding:3px 10px;font:600 12px Arial,sans-serif}\n.msgrow{display:flex;flex-wrap:wrap;align-items:center;gap:8px;font-size:14px}\n.panel{background:radial-gradient(ellipse at top,#ead4a0,transparent 80%),linear-gradient(145deg,#dfc28a,#bc9455);border:2px solid #88602c;border-radius:14px;padding:10px;color:#38240e;font:13px/1.4 Arial,sans-serif;min-width:0}\n.panel .pt{background:linear-gradient(180deg,#f4d58b,#d6a54b 48%,#b78330);border:1px solid #88602c;border-radius:30px;padding:6px 14px;text-align:center;font-weight:700;text-transform:uppercase;font-size:13px;margin-bottom:8px}\n.panel .bloc{background:#d3ac65;border-left:4px solid #69a849;border-radius:8px;padding:7px 9px;margin:6px 0}\n.cards{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:6px;margin:8px 0}\n.cards div{background:linear-gradient(150deg,#f3dba3,#d3ac65);border:1px solid #b89a5e;border-radius:8px;padding:6px 3px;text-align:center;display:grid;gap:2px;font-size:11px}\n.cards b{font-size:13px;overflow-wrap:anywhere}\n.panel table{width:100%;border-collapse:collapse;font-size:12px}\n.panel th,.panel td{border-bottom:1px solid #88602c;padding:4px 5px;text-align:right}\n.panel th:first-child,.panel td:first-child{text-align:left}\n.pos,.neg{display:inline-block;padding:1px 6px;border-radius:6px;background:#fff4d9;font-weight:700}\n.pos{color:var(--g-pos)}.neg{color:var(--g-neg)}\n.forumbar{display:flex;align-items:center;justify-content:flex-end;gap:5px;color:#30200d}\n.forumbar span{border:1px solid #30200d;padding:3px;display:inline-flex;min-width:26px;height:26px;align-items:center;justify-content:center;font-weight:700}\n.forumbar svg{width:18px;height:18px}\n.dlg{background:#f4f4f4;color:#111;border-radius:12px;padding:14px;font:13px/1.45 system-ui,sans-serif;box-shadow:0 6px 20px #0005;max-width:360px}\n.dlg .ok{display:flex;justify-content:flex-end;gap:8px;margin-top:10px}\n.dlg .ok span{padding:4px 12px;border-radius:6px;background:#e1e1e1}\n.dlg .ok span.pri{background:var(--g-blue);color:#fff}\n.num{display:inline-block;background:#fff;color:#111;border-radius:6px;padding:2px 8px;min-width:64px;text-align:right;font-size:12px}\n.ctl{display:flex;flex-wrap:wrap;align-items:center;justify-content:flex-end;gap:6px 8px;margin-bottom:10px;font-size:15px}\n.army{width:100%;border-collapse:collapse;font-size:13px;text-align:center}\n.army th{background:#c4ae6c;padding:5px 4px;font-weight:700}\n.army td{padding:4px}\n.army td:first-child{text-align:left;padding-left:8px;font-weight:700}\n.army tr.on td{background:#c9b574}\n.army td b{font-variant-numeric:tabular-nums}\n.stack{display:grid;gap:14px;min-width:0}\n.steps{display:grid;gap:14px;counter-reset:s;margin:0;padding:0;list-style:none;max-width:66ch}\n.steps li{counter-increment:s;padding-left:42px;position:relative}\n.steps li::before{content:counter(s);position:absolute;left:0;top:-2px;width:30px;height:30px;border-radius:50%;background:var(--accent);color:var(--accent-ink);font:600 15px/30px var(--display);text-align:center}\n.names{display:flex;flex-wrap:wrap;gap:8px}\n.names .code{font:500 13px/1 var(--mono)}\nfooter{border-top:1px solid var(--line);padding-block:28px 48px;color:var(--muted);font-size:14px}\n@media (prefers-reduced-motion:no-preference){nav.idx a{transition:background .15s}}\n@media (max-width:420px){.press::after{display:none}}\n<\/style>\n<svg width=\"0\" height=\"0\" style=\"position:absolute\" aria-hidden=\"true\"><defs>\n<symbol id=\"i-apple\" viewBox=\"0 0 24 24\"><circle cx=\"12\" cy=\"14\" r=\"8\" fill=\"#d8261c\"/><path d=\"M12 6c0-3 2-4 4-4 0 3-2 4-4 4z\" fill=\"#3c8a2e\"/><\/symbol>\n<symbol id=\"i-log\" viewBox=\"0 0 24 24\"><rect x=\"2\" y=\"8\" width=\"20\" height=\"9\" rx=\"4\" fill=\"#8a5a2b\"/><ellipse cx=\"20\" cy=\"12.5\" rx=\"2.5\" ry=\"4.5\" fill=\"#d9b27a\"/><\/symbol>\n<symbol id=\"i-ant\" viewBox=\"0 0 24 24\"><ellipse cx=\"6\" cy=\"14\" rx=\"4\" ry=\"3\" fill=\"#111\"/><ellipse cx=\"13\" cy=\"13\" rx=\"2.5\" ry=\"2\" fill=\"#111\"/><ellipse cx=\"18.5\" cy=\"11\" rx=\"3\" ry=\"2.5\" fill=\"#111\"/><path d=\"M5 17l-2 4M9 17l-1 5M14 15l1 6M18 14l3 5M20 9l2-4\" stroke=\"#111\" stroke-width=\"1.2\" fill=\"none\"/><\/symbol>\n<symbol id=\"i-swords\" viewBox=\"0 0 32 32\">\n<g stroke-linecap=\"round\"><line x1=\"5\" y1=\"5\" x2=\"17\" y2=\"17\" stroke=\"#000\" stroke-width=\"7.5\"/><line x1=\"15.5\" y1=\"22.5\" x2=\"22.5\" y2=\"15.5\" stroke=\"#000\" stroke-width=\"4.6\"/><line x1=\"20\" y1=\"20\" x2=\"25\" y2=\"25\" stroke=\"#000\" stroke-width=\"5\"/><circle cx=\"26.5\" cy=\"26.5\" r=\"3.6\" fill=\"#000\"/>\n<line x1=\"27\" y1=\"5\" x2=\"15\" y2=\"17\" stroke=\"#000\" stroke-width=\"7.5\"/><line x1=\"16.5\" y1=\"22.5\" x2=\"9.5\" y2=\"15.5\" stroke=\"#000\" stroke-width=\"4.6\"/><line x1=\"12\" y1=\"20\" x2=\"7\" y2=\"25\" stroke=\"#000\" stroke-width=\"5\"/><circle cx=\"5.5\" cy=\"26.5\" r=\"3.6\" fill=\"#000\"/>\n<line x1=\"5\" y1=\"5\" x2=\"17\" y2=\"17\" stroke=\"#e8262f\" stroke-width=\"4.5\"/><line x1=\"15.5\" y1=\"22.5\" x2=\"22.5\" y2=\"15.5\" stroke=\"#f0c64b\" stroke-width=\"2.2\"/><line x1=\"20\" y1=\"20\" x2=\"25\" y2=\"25\" stroke=\"#4a4a4a\" stroke-width=\"2.6\"/><circle cx=\"26.5\" cy=\"26.5\" r=\"2.2\" fill=\"#f0c64b\"/>\n<line x1=\"27\" y1=\"5\" x2=\"15\" y2=\"17\" stroke=\"#5594fa\" stroke-width=\"4.5\"/><line x1=\"16.5\" y1=\"22.5\" x2=\"9.5\" y2=\"15.5\" stroke=\"#f0c64b\" stroke-width=\"2.2\"/><line x1=\"12\" y1=\"20\" x2=\"7\" y2=\"25\" stroke=\"#4a4a4a\" stroke-width=\"2.6\"/><circle cx=\"5.5\" cy=\"26.5\" r=\"2.2\" fill=\"#f0c64b\"/><\/g><\/symbol>\n<symbol id=\"i-img\" viewBox=\"0 0 24 24\"><rect x=\"3\" y=\"5\" width=\"18\" height=\"14\" rx=\"2\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"2\"/><path d=\"M5 17l5-6 4 4 3-3 3 5z\" fill=\"currentColor\"/><\/symbol>\n<symbol id=\"i-link\" viewBox=\"0 0 24 24\"><path d=\"M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"2\" stroke-linecap=\"round\"/><\/symbol>\n<symbol id=\"i-person\" viewBox=\"0 0 24 24\"><circle cx=\"12\" cy=\"8\" r=\"4\" fill=\"currentColor\"/><path d=\"M4 21c0-5 4-7 8-7s8 2 8 7z\" fill=\"currentColor\"/><\/symbol>\n<symbol id=\"i-group\" viewBox=\"0 0 24 24\"><circle cx=\"6\" cy=\"9\" r=\"3\" fill=\"currentColor\"/><circle cx=\"12\" cy=\"7\" r=\"3.2\" fill=\"currentColor\"/><circle cx=\"18\" cy=\"9\" r=\"3\" fill=\"currentColor\"/><path d=\"M1 20c0-4 3-5.5 5-5.5s4 1.5 4 5.5zM9 20c0-4 2-6 3-6s5 2 5 6zM14 20c0-4 2-5.5 4-5.5s5 1.5 5 5.5z\" fill=\"currentColor\"/><\/symbol>\n<symbol id=\"i-bubble\" viewBox=\"0 0 24 24\"><path d=\"M4 5h16v11H11l-5 4v-4H4z\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"2\"/><\/symbol>\n<symbol id=\"i-wrench\" viewBox=\"0 0 24 24\"><path d=\"M14 3a5 5 0 0 0-4 7L3 17l4 4 7-7a5 5 0 0 0 7-4l-3 3-3-1-1-3z\" fill=\"currentColor\"/><\/symbol>\n<\/defs><\/svg>\n<div class=\"wrap\">\n<header class=\"top\">\n  <h1>Boîte à outils Fourmizzz<\/h1>\n  <p class=\"intro\">Un seul script (version 1.16.6), quinze modules à activer selon tes besoins. Cette page montre, module par module, ce qui apparaît dans le jeu une fois le script installé. Les maquettes utilisent des chiffres d'exemple.<\/p>\n  <div class=\"legend\"><span class=\"swatch\" aria-hidden=\"true\"><\/span><span>Les pointillés orange marquent ce que le script ajoute à l'écran.<\/span><\/div>\n  <nav class=\"idx\" aria-label=\"Modules\">\n    <a href=\"#previsions\">1 · PREVISIONS<\/a><a href=\"#arrivees\">2 · ARRIVEES<\/a><a href=\"#barre-outils\">3 · BARRE-OUTILS<\/a><a href=\"#analyseur-chasse\">4 · ANALYSEUR-CHASSE<\/a><a href=\"#sujets-membres\">5 · SUJETS-MEMBRES<\/a><a href=\"#replacer-armee\">6 · REPLACER-ARMEE<\/a><a href=\"#export\">7 · Exporter armée<\/a><a href=\"#traceur\">8 · Traceur<\/a><a href=\"#ponte\">9 · Pontes<\/a><a href=\"#auto\">10 · Validation auto des ouvrières<\/a><a href=\"#menu\">11 · Menu Outils<\/a><a href=\"#inspecteur\">12 · Inspecteur de page<\/a><a href=\"#export-tdc\">13 · Export des chasses<\/a><a href=\"#profiler\">14 · Profiler<\/a><a href=\"#tableau-bord\">15 · Tableau de bord<\/a>\n  <\/nav>\n<\/header>\n\n<section class=\"mod\" id=\"previsions\">\n  <div class=\"mod-top\">\n    <div class=\"mod-label\"><span class=\"code\">PREVISIONS<\/span><span>Module 1 sur 15<\/span><\/div>\n    <h2>Prévisions de ressources<\/h2>\n    <p class=\"lead\">Te prévient avant la famine ou le débordement d'un entrepôt, calcule quand tu pourras payer une amélioration, et règle tes ouvrières sur tout le terrain de chasse. Au Laboratoire, un encadré compare aussi la rentabilité d’un niveau d’Armes ou de Bouclier avec la ponte.<\/p>\n    <p class=\"where\"><b>Où :<\/b> en-tête sur toutes les pages, puis Construction, Laboratoire et Ressources.<\/p>\n  <\/div>\n\n  <div class=\"shots\">\n    <figure><div class=\"hdr\" role=\"img\" aria-label=\"En-tête du jeu : +749 596 549 976 / jour\">\n<div class=\"hdr-t\">S1 darkfourmis<\/div>\n<div class=\"hdr-r\"><svg class=\"ic\"><use href=\"#i-ant\"/><\/svg>1 891 215 247<\/div>\n<div class=\"hdr-r\"><svg class=\"ic\"><use href=\"#i-apple\"/><\/svg>192 350 545 107 643<\/div>\n<div class=\"bar\"><i style=\"width:52%\"><\/i><\/div>\n<div class=\"hdr-b added \">+749 596 549 976 / jour<\/div>\n<div class=\"hdr-r\"><svg class=\"ic\"><use href=\"#i-log\"/><\/svg>101 533 094 459 007<\/div>\n<div class=\"bar mat\"><i style=\"width:6%\"><\/i><\/div>\n<\/div><figcaption><b>En-tête, situation normale.<\/b> Le solde de nourriture par jour remplace l'ancien « Solde : … ». Survole-le pour le détail (récolte, champignonnière, armée, chasses de retour).<\/figcaption><\/figure>\n    <figure><div class=\"hdr\" role=\"img\" aria-label=\"En-tête du jeu : Famine dans 3 h 20\">\n<div class=\"hdr-t\">S1 darkfourmis<\/div>\n<div class=\"hdr-r\"><svg class=\"ic\"><use href=\"#i-ant\"/><\/svg>1 891 215 247<\/div>\n<div class=\"hdr-r\"><svg class=\"ic\"><use href=\"#i-apple\"/><\/svg>192 350 545 107 643<\/div>\n<div class=\"bar\"><i style=\"width:6%\"><\/i><\/div>\n<div class=\"hdr-b added danger\">Famine dans 3 h 20<\/div>\n<div class=\"hdr-r\"><svg class=\"ic\"><use href=\"#i-log\"/><\/svg>101 533 094 459 007<\/div>\n<div class=\"bar mat\"><i style=\"width:6%\"><\/i><\/div>\n<\/div><figcaption><b>Famine proche.<\/b> Rouge sous 6 h, orange sous 24 h. Passe la souris dessus pour voir l'heure exacte.<\/figcaption><\/figure>\n    <figure><div class=\"hdr\" role=\"img\" aria-label=\"En-tête du jeu : Entrepôt plein dans 1 j 4 h\">\n<div class=\"hdr-t\">S1 darkfourmis<\/div>\n<div class=\"hdr-r\"><svg class=\"ic\"><use href=\"#i-ant\"/><\/svg>1 891 215 247<\/div>\n<div class=\"hdr-r\"><svg class=\"ic\"><use href=\"#i-apple\"/><\/svg>192 350 545 107 643<\/div>\n<div class=\"bar\"><i style=\"width:96%\"><\/i><\/div>\n<div class=\"hdr-b added warning\">Entrepôt plein dans 1 j 4 h<\/div>\n<div class=\"hdr-r\"><svg class=\"ic\"><use href=\"#i-log\"/><\/svg>101 533 094 459 007<\/div>\n<div class=\"bar mat\"><i style=\"width:6%\"><\/i><\/div>\n<\/div><figcaption><b>Entrepôt plein.<\/b> Même alerte sous la jauge de matériaux. Il faut avoir ouvert Construction une fois pour que le script connaisse la capacité.<\/figcaption><\/figure>\n  <\/div>\n\n  <div class=\"shots\">\n    <figure>\n      <div class=\"game\"><div class=\"amel\"><div>\n        <h4>Entrepôt de Nourriture<\/h4>\n        <p style=\"margin:0\">Capacité actuelle : 250 000 000 000<\/p>\n        <div class=\"cost\" style=\"margin-top:6px\"><span><svg class=\"ic\"><use href=\"#i-apple\"/><\/svg>180 000 000 000<\/span><span><svg class=\"ic\"><use href=\"#i-log\"/><\/svg>90 000 000 000<\/span><\/div>\n        <div class=\"soon added\">⏳ Disponible dans 2 h 15 (aujourd'hui 14 h 05) · manque 1 200 000 matériaux<\/div>\n      <\/div><\/div><\/div>\n      <figcaption><b>Construction et Laboratoire.<\/b> Sous chaque amélioration que tu ne peux pas encore payer, le script indique quand ce sera possible.<\/figcaption>\n    <\/figure>\n    <figure>\n      <div class=\"tablewrap\"><table class=\"ref\">\n        <tr><th>Message<\/th><th>Sens<\/th><\/tr>\n        <tr><td>⏳ Disponible dans …<\/td><td>Heure estimée d'après tes récoltes, la champignonnière et l'armée<\/td><\/tr>\n        <tr><td>Il manque X ouvrières<\/td><td>Le coût en ouvrières dépasse ce que tu possèdes<\/td><\/tr>\n        <tr><td>Entrepôt trop petit (capacité …)<\/td><td>Le coût dépasse la capacité de l'entrepôt<\/td><\/tr>\n        <tr><td>Jamais au rythme actuel<\/td><td>Ton solde ne permettra pas de payer<\/td><\/tr>\n      <\/table><\/div>\n      <figcaption>Les quatre messages possibles.<\/figcaption>\n    <\/figure>\n  <\/div>\n\n  <div class=\"shots\">\n    <figure>\n      <div class=\"game\"><h3>Récoltes<\/h3>\n        <p><b>51% du terrain est exploité<\/b> : 171 569 027 ouvrières travaillent sur 333 521 747cm²<\/p>\n        <div class=\"fields\"><label><svg class=\"ic\"><use href=\"#i-apple\"/><\/svg>Ouvrières nourriture <span class=\"val\">0<\/span><\/label>\n        <label><svg class=\"ic\"><use href=\"#i-log\"/><\/svg>Ouvrières matériaux <span class=\"val\">171 569 027<\/span><\/label><span class=\"btn\" style=\"justify-self:start\">Valider<\/span><\/div><\/div>\n      <figcaption><b>Avant.<\/b> Une partie du terrain reste inexploitée.<\/figcaption>\n    <\/figure>\n    <figure>\n      <div class=\"game\"><h3>Récoltes<\/h3>\n        <p><b>100% du terrain est exploité<\/b> : 333 521 747 ouvrières travaillent sur 333 521 747cm²<\/p>\n        <div class=\"fields\"><label><svg class=\"ic\"><use href=\"#i-apple\"/><\/svg>Ouvrières nourriture <span class=\"val\">0<\/span><\/label>\n        <label><svg class=\"ic\"><use href=\"#i-log\"/><\/svg>Ouvrières matériaux <span class=\"val added\">333521747<\/span><\/label><span class=\"btn press\" style=\"justify-self:start\">Valider<\/span><\/div><\/div>\n      <figcaption><b>Après.<\/b> À l'ouverture de la page Ressources, le champ matériaux se remplit seul (sans espaces) et « Valider » est cliqué 1 seconde plus tard.<\/figcaption>\n    <\/figure>\n  <\/div>\n\n  <ul class=\"notes\">\n    <li>Le nombre d'ouvrières en matériaux vaut la taille du terrain, moins les ouvrières en nourriture, sans dépasser les ouvrières que tu possèdes.<\/li>\n    <li>Les alertes de l'en-tête n'apparaissent que si l'événement tombe dans les 30 prochains jours. Sinon, c'est le solde par jour qui s'affiche.<\/li>\n    <li>Si le jeu affiche déjà une horloge dans le coût d'une amélioration, le script n'écrit que l'heure (« Disponible demain 08 h 30 ») sans le « dans … ».<\/li>\n    <li>La capacité des entrepôts est lue dans Construction et mise à jour à chaque visite de Construction ou de Laboratoire.<\/li>\n    <li>Garde-fou : « Valider » n'est jamais cliqué deux fois de suite pour la même valeur en moins de 10 secondes.<\/li>\n    <li>Le bandeau « Compte + » est décalé de 22 pixels pour ne plus cacher la ligne du terrain.<\/li>\n    <li>Réglages en haut du module : <code>AUTO_VALIDER<\/code> (false pour valider toi-même), <code>DELAI_VALIDATION<\/code>, <code>DECALAGE_COMPTE_PLUS<\/code>.<\/li>\n  <\/ul>\n<\/section>\n\n<section class=\"mod\" id=\"arrivees\">\n  <div class=\"mod-top\">\n    <div class=\"mod-label\"><span class=\"code\">ARRIVEES<\/span><span>Module 2 sur 15<\/span><\/div>\n    <h2>Arrivées et lieu des attaques<\/h2>\n    <p class=\"lead\">Ajoute à chaque attaque en cours le lieu visé et l'heure exacte d'arrivée, et à chaque chasse son heure de retour.<\/p>\n    <p class=\"where\"><b>Où :<\/b> partout où le jeu liste tes attaques et tes chasses en cours.<\/p>\n  <\/div>\n  <div class=\"shots\">\n    <figure>\n      <div class=\"game\"><div class=\"chatline\"><span>Vous allez attaquer <b>marneus-calgar<\/b> (TRAK) dans 53 minutes 38 secondes - <u>Annuler<\/u>\n      <span class=\"added\" style=\"color:var(--g-brown);font-weight:700;font-size:.9em;padding:1px 3px\"> [Terrain de chasse] · arrive le 26 nov. à 10h53m38s (RC 10h54)<\/span><\/span><\/div><\/div>\n      <figcaption><b>Attaque.<\/b> Lieu visé, date d'arrivée à la seconde, et heure du rapport de combat (RC), qui tombe à la minute suivante. Un renfort affiche « arrivent ».<\/figcaption>\n    <\/figure>\n    <figure>\n      <div class=\"game\"><div class=\"chatline\"><span>Vos fourmis vont conquérir 4 120 000 cm² dans 3 h 41 min\n      <span class=\"added\" style=\"color:var(--g-brown);font-weight:700;font-size:.9em;padding:1px 3px\"> 13h41m22s · RC 13h42<\/span><\/span><\/div><\/div>\n      <figcaption><b>Chasse.<\/b> Heure de retour et heure du rapport.<\/figcaption>\n    <\/figure>\n  <\/div>\n  <ul class=\"notes\">\n    <li>Le lieu est mémorisé au moment où tu envoies l'attaque. Une attaque lancée avant l'installation ou depuis un autre appareil s'affiche sans lieu.<\/li>\n    <li>Les données sont gardées dans ton navigateur, séparément pour chaque joueur.<\/li>\n  <\/ul>\n<\/section>\n\n<section class=\"mod\" id=\"barre-outils\">\n  <div class=\"mod-top\">\n    <div class=\"mod-label\"><span class=\"code\">BARRE-OUTILS<\/span><span>Module 3 sur 15<\/span><\/div>\n    <h2>Mise en forme des messages<\/h2>\n    <p class=\"lead\">Ajoute la barre de mise en forme du Compte+ au chat, aux nouveaux messages et aux réponses de la messagerie.<\/p>\n    <p class=\"where\"><b>Où :<\/b> chat d'alliance et général, nouveau message, réponse dans une conversation. La barre ne s'affiche pas si tu as déjà le Compte+ ou Outiiil.<\/p>\n  <\/div>\n  <div class=\"shots\">\n    <figure>\n      <div class=\"game\"><div class=\"tb added\" style=\"padding:3px\"><span class=\"sw\" title=\"Couleur\"><\/span><label><input type=\"checkbox\" checked disabled> auto<\/label>\n<span class=\"tbtn\"><b>B<\/b><\/span><span class=\"tbtn\" style=\"font:italic 700 14px Georgia,serif\">I<\/span><span class=\"tbtn\" style=\"text-decoration:underline\">U<\/span>\n<span class=\"tbtn\"><svg><use href=\"#i-img\"/><\/svg><\/span><span class=\"tbtn\"><svg><use href=\"#i-link\"/><\/svg><\/span>\n<span class=\"tbtn\"><svg><use href=\"#i-person\"/><\/svg><\/span><span class=\"tbtn\"><svg><use href=\"#i-group\"/><\/svg><\/span>\n<span class=\"tbtn\">&#10077;<\/span><span class=\"tbtn\">&#8801;<\/span><\/div><div class=\"ta\">Rendez-vous ce soir à 21 h pour le TDC<\/div><\/div>\n      <figcaption><b>Chat d'alliance.<\/b> La case « auto » colorie chaque message envoyé avec la couleur choisie. La couleur est mémorisée.<\/figcaption>\n    <\/figure>\n    <figure>\n      <div class=\"game\"><div class=\"tb added\" style=\"padding:3px\"><span class=\"sw\" title=\"Couleur\"><\/span>\n<span class=\"tbtn\"><b>B<\/b><\/span><span class=\"tbtn\" style=\"font:italic 700 14px Georgia,serif\">I<\/span><span class=\"tbtn\" style=\"text-decoration:underline\">U<\/span>\n<span class=\"tbtn\"><svg><use href=\"#i-img\"/><\/svg><\/span><span class=\"tbtn\"><svg><use href=\"#i-link\"/><\/svg><\/span>\n<span class=\"tbtn\"><svg><use href=\"#i-person\"/><\/svg><\/span><span class=\"tbtn\"><svg><use href=\"#i-group\"/><\/svg><\/span>\n<span class=\"tbtn\">&#10077;<\/span><span class=\"tbtn\">&#8801;<\/span><\/div><div class=\"ta\">Bonjour, voici le rapport.<\/div><\/div>\n      <figcaption><b>Messagerie.<\/b> Sans « auto » : choisir une couleur entoure ta sélection (ou place le curseur entre les balises).<\/figcaption>\n    <\/figure>\n  <\/div>\n  <div class=\"tablewrap\"><table class=\"ref\">\n    <tr><th>Bouton<\/th><th>Insère<\/th><\/tr>\n    <tr><td>Gras / Italique / Souligné<br><span class=\"ex\">Ctrl+B / I / U<\/span><\/td><td><code>[b]<\/code> <code>[i]<\/code> <code>[u]<\/code><\/td><\/tr>\n    <tr><td>Image<\/td><td><code>[img]adresse[/img]<\/code><\/td><\/tr>\n    <tr><td>Lien<\/td><td><code>[url=adresse]texte[/url]<\/code><\/td><\/tr>\n    <tr><td>Pseudo / Alliance<\/td><td><code>[player]…[/player]<\/code> <code>[ally]…[/ally]<\/code><\/td><\/tr>\n    <tr><td>Citation / Centrer<\/td><td><code>[quote]…[/quote]<\/code> <code>[center]…[/center]<\/code><\/td><\/tr>\n    <tr><td>Couleur<\/td><td><code>[color=#cc0000]…[/color]<\/code><\/td><\/tr>\n  <\/table><\/div>\n<\/section>\n\n<section class=\"mod\" id=\"analyseur-chasse\">\n  <div class=\"mod-top\">\n    <div class=\"mod-label\"><span class=\"code\">ANALYSEUR-CHASSE<\/span><span>Module 4 sur 15<\/span><\/div>\n    <h2>Analyseur de chasse<\/h2>\n    <p class=\"lead\">Transforme tes rapports de chasse en bilan chiffré : pertes, XP, terrain conquis, nourriture, niveaux estimés d'armes et de bouclier.<\/p>\n    <p class=\"where\"><b>Où :<\/b> messagerie, sur les messages « chasseuses ont conquis ». Le script ne fait aucune action de jeu.<\/p>\n  <\/div>\n  <div class=\"shots\">\n    <figure>\n      <div class=\"game\"><div class=\"msgrow\"><span>Vos chasseuses ont conquis 4 120 000 cm²<\/span><span class=\"gold added\">Analyser la chasse<\/span><\/div><\/div>\n      <figcaption><b>1. Le bouton.<\/b> Un clic ouvre le message, charge tous les « messages précédents » (une chasse par expédition) puis lance l'analyse.<\/figcaption>\n    <\/figure>\n    <figure>\n      <div class=\"panel\" role=\"img\" aria-label=\"Panneau d'analyse de chasse avec chiffres d'exemple\">\n        <div class=\"pt\">Analyse de chasse<\/div>\n        <div style=\"text-align:center;margin:4px 0\">Niveau TdP (Ponte + Couveuse + Solarium ; 0 = HB) <span class=\"num\">45<\/span><br><small>Ponte 20 + Couveuse 14 + Solarium 11 = 45<\/small><\/div>\n        <div class=\"bloc\"><b>3 chasse(s) analysée(s)<\/b><br>Niveaux estimés d'après les rapports : Armes <b>24<\/b>, Bouclier <b>31<\/b><\/div>\n        <div class=\"cards\">\n          <div><span>Fourmis envoyées<\/span><b>1 200 000<\/b><\/div><div><span>Fourmis perdues<\/span><b>38 400<\/b><\/div><div><span>Ennemis tués<\/span><b>2 950 000<\/b><\/div>\n          <div><span>Montées d'XP<\/span><b>61 200<\/b><\/div><div><span>Terrain conquis (cm²)<\/span><b>4 120 000<\/b><\/div><div><span>Nourriture<\/span><b>9 850 000<\/b><\/div><div><span>Temps de ponte perdu<\/span><b>2 j 3 h 12 min<\/b><\/div>\n        <\/div>\n        <table><tr><th>Évolution nette (HB)<\/th><th>Valeur<\/th><\/tr>\n        <tr><td>Vie<\/td><td><span class=\"neg\">−118 400<\/span><\/td><\/tr><tr><td>Attaque<\/td><td><span class=\"pos\">+52 300<\/span><\/td><\/tr><tr><td>Défense<\/td><td><span class=\"neg\">−9 800<\/span><\/td><\/tr><\/table>\n      <\/div>\n      <figcaption><b>2. Le panneau.<\/b> Bilan global, tableau d'évolution nette, tableau par unité (envoyées, perdues, après chasse), puis le détail de chaque chasse en dépliant sa ligne. Boutons : Fermer, Modifier la saisie, Nouvelle analyse.<\/figcaption>\n    <\/figure>\n  <\/div>\n  <ul class=\"notes\">\n    <li>Le niveau TdP est la somme de la Technique de ponte (Laboratoire), de la Couveuse et du Solarium (Construction). Il est lu tout seul à la première ouverture du panneau ; « Relire mes niveaux » le met à jour, et tu peux aussi le saisir à la main.<\/li>\n    <li>Le temps de ponte perdu tient compte du TdP. Les niveaux d'armes et de bouclier sont estimés sur la chasse où tes pertes sont les plus lourdes.<\/li>\n    <li>Si le titre annonce plus d'expéditions que le texte n'en contient, un avertissement signale un bilan partiel.<\/li>\n    <li>Tu peux aussi coller un ou plusieurs rapports dans la zone de texte du panneau.<\/li>\n  <\/ul>\n<\/section>\n\n<section class=\"mod\" id=\"sujets-membres\">\n  <div class=\"mod-top\">\n    <div class=\"mod-label\"><span class=\"code\">SUJETS-MEMBRES<\/span><span>Module 5 sur 15<\/span><\/div>\n    <h2>Préparation de guerre<\/h2>\n    <p class=\"lead\">Crée d'un coup un sujet de forum par membre de l'alliance, avec un modèle prêt à remplir.<\/p>\n    <p class=\"where\"><b>Où :<\/b> dans une section du forum où tu peux créer des sujets, à gauche de la bulle.<\/p>\n  <\/div>\n  <div class=\"shots\">\n    <figure>\n      <div class=\"game\"><div class=\"forumbar\"><span class=\"added\" style=\"background:#fff\"><svg style=\"width:20px;height:20px\"><use href=\"#i-swords\"/><\/svg><\/span><span><svg><use href=\"#i-bubble\"/><\/svg><\/span><span>?<\/span><span><svg><use href=\"#i-wrench\"/><\/svg><\/span><\/div><\/div>\n      <figcaption><b>1. Le bouton aux épées croisées.<\/b> Il demande le tag de l'alliance (proposé d'après le titre de la page), lit sa liste de membres, puis propose :<\/figcaption>\n    <\/figure>\n    <figure>\n      <div class=\"dlg\" role=\"img\" aria-label=\"Fenêtre de confirmation avec la liste des sujets à créer\">12 membres trouvés pour \"TRAK\".<br>9 sujets à créer :<br><br>Alpha, Bravo, Charlie, Delta, Echo, Foxtrot, Golf, Hotel, India<br><br>Continuer ?<div class=\"ok\"><span>Annuler<\/span><span class=\"pri\">OK<\/span><\/div><\/div>\n      <div class=\"dlg\" role=\"img\" aria-label=\"Seconde fenêtre : autoriser la modification du premier message\" style=\"margin-top:12px\">Voulez-vous permettre à tous de modifier le premier message de chaque sujet créé ?<br><br>OK = Oui (coche la case)<br>Annuler = Non (laisse décoché)<div class=\"ok\"><span>Annuler<\/span><span class=\"pri\">OK<\/span><\/div><\/div>\n      <figcaption><b>2. Confirmations.<\/b> Une première fenêtre liste les sujets à créer (les membres qui ont déjà un sujet sont ignorés), une seconde demande si tout le monde peut modifier le premier message. Le bouton affiche l'avancement (4/9) pendant la création.<\/figcaption>\n    <\/figure>\n    <figure>\n      <div class=\"game\"><p style=\"margin:0 0 6px\"><b>Titre :<\/b> Alpha (OSD: / OSL: )<\/p>\n      <div class=\"out\" style=\"white-space:pre-line\">[player]Alpha[/player]\nOSD :\nOSL :\nTDP :\nArmes :\nBouclier :\nVA :\nVC :\nArmée :<\/div><\/div>\n      <figcaption><b>3. Le sujet créé.<\/b> Un titre et un premier message modèles, à compléter ensuite. À la fin, une fenêtre indique le nombre de sujets créés et la page se recharge. En cas d'erreur, la création s'arrête sur le membre concerné.<\/figcaption>\n    <\/figure>\n  <\/div>\n<\/section>\n\n<section class=\"mod\" id=\"replacer-armee\">\n  <div class=\"mod-top\">\n    <div class=\"mod-label\"><span class=\"code\">REPLACER-ARMEE<\/span><span>Module 6 sur 15<\/span><\/div>\n    <h2>Replacer l'armée<\/h2>\n    <p class=\"lead\">Un clic pour remettre ton armée en « antisonde » : tout part en Loge, puis quelques unités de ta plus petite unité reviennent au Dôme et au Terrain de chasse.<\/p>\n    <p class=\"where\"><b>Où :<\/b> page Armée, juste sous le titre « Troupes en Garnison ». Ce module reprend la fonction « Replacer l'armée » d'Outiiil.<\/p>\n  <\/div>\n  <div class=\"shots\">\n    <figure>\n      <div class=\"game\"><h3 style=\"text-align:center;font-style:normal;color:var(--g-text)\">Troupes en Garnison<\/h3>\n        <div class=\"ctl added\" style=\"padding:4px\">Terrain <span class=\"num\">1<\/span> Dôme <span class=\"num\">10000000<\/span> <span class=\"btn\" style=\"background:#e8e8e8;color:#222;border-color:#0003\">Replacer l'armée<\/span><\/div>\n        <table class=\"army\"><tr><th><\/th><th>Terrain<\/th><th>Dôme<\/th><th>Loge<\/th><\/tr>\n        <tr class=\"on\"><td>JSN<\/td><td><\/td><td><\/td><td><b>20 000 000<\/b><\/td><\/tr><\/table><\/div>\n      <figcaption><b>Avant.<\/b> Toute l'armée est en Loge. Les deux champs donnent le nombre d'unités à laisser au Terrain et au Dôme.<\/figcaption>\n    <\/figure>\n    <figure>\n      <div class=\"game\"><h3 style=\"text-align:center;font-style:normal;color:var(--g-text)\">Troupes en Garnison<\/h3>\n        <div class=\"ctl\" style=\"padding:4px\">Terrain <span class=\"num\">1<\/span> Dôme <span class=\"num\">10000000<\/span> <span class=\"btn\" style=\"background:#e8e8e8;color:#222;border-color:#0003\">Replacer l'armée<\/span><\/div>\n        <table class=\"army\"><tr><th><\/th><th>Terrain<\/th><th>Dôme<\/th><th>Loge<\/th><\/tr>\n        <tr class=\"on\"><td>JSN<\/td><td><b class=\"added\">1<\/b><\/td><td><b class=\"added\">9 377 424<\/b><\/td><td><b>10 622 575<\/b><\/td><\/tr><\/table><\/div>\n      <figcaption><b>Après.<\/b> La page se recharge toute seule. Le Dôme reçoit un peu moins que demandé (entre 90 % et 100 %), ce qui évite un chiffre toujours identique.<\/figcaption>\n    <\/figure>\n  <\/div>\n  <ul class=\"notes\">\n    <li>Le script choisit lui-même l'unité : la plus petite que tu possèdes (par exemple la JSN).<\/li>\n    <li>Les deux champs sont mémorisés dans ton navigateur, par appareil. Au départ : 1 au Terrain, 0 au Dôme.<\/li>\n    <li>Si tu as moins d'unités que Terrain + Dôme, le script met 30 % de ton stock au Dôme et 1 au Terrain.<\/li>\n    <li>Si l'armée est déjà bien placée, le bouton le dit et n'envoie rien. Si le jeu refuse un déplacement, son message s'affiche à côté des champs et la page ne se recharge pas.<\/li>\n    <li>Réglages en haut du module : <code>DEFAUT_TERRAIN<\/code>, <code>DEFAUT_DOME<\/code> (valeurs de départ des champs) et <code>DEBUG<\/code> (true pour voir le détail des échanges avec le jeu).<\/li>\n  <\/ul>\n<\/section>\n\n<section class=\"mod\" id=\"export\"><div class=\"mod-top\"><div class=\"mod-label\"><span>Module 7 sur 15<\/span><\/div><h2>Exporter armée<\/h2><p class=\"lead\">Bouton « Exporter armée » : texte prêt à copier avec les lieux, Armes, Bouclier, troupes et statistiques.<\/p><p class=\"where\"><b>Où :<\/b> page Armée.<\/p><\/div><\/section>\n<section class=\"mod\" id=\"traceur\"><div class=\"mod-top\"><div class=\"mod-label\"><span>Module 8 sur 15<\/span><\/div><h2>Traceur<\/h2><p class=\"lead\">Suit les mouvements (tdc, trophées), les vacances et bannis, et l’évolution d’une alliance. Les données viennent des exports officiels du jeu.<\/p><p class=\"where\"><b>Où :<\/b> menu Communauté, entrée « Traceur ».<\/p><\/div><\/section>\n<section class=\"mod\" id=\"ponte\"><div class=\"mod-top\"><div class=\"mod-label\"><span>Module 9 sur 15<\/span><\/div><h2>Pontes<\/h2><p class=\"lead\">Décompte à moins de 48 h de la fin, puis « Pontes finies ». Passe par la page de la Reine pour relever l’heure. Sur cette page, tu peux aussi écrire une durée (ex. « 1j 12h ») dans la case du temps : le nombre d’unités à pondre se remplit tout seul.<\/p><p class=\"where\"><b>Où :<\/b> sous le bandeau, et page de la Reine.<\/p><\/div><\/section>\n<section class=\"mod\" id=\"auto\"><div class=\"mod-top\"><div class=\"mod-label\"><span>Module 10 sur 15<\/span><\/div><h2>Validation auto des ouvrières<\/h2><p class=\"lead\">Clique « Valider » à ta place après avoir rempli les ouvrières. Désactivé par défaut : vérifie que les règles du jeu l’autorisent.<\/p><p class=\"where\"><b>Où :<\/b> page Ressources.<\/p><\/div><\/section>\n<section class=\"mod\" id=\"menu\"><div class=\"mod-top\"><div class=\"mod-label\"><span>Module 11 sur 15<\/span><\/div><h2>Menu Outils<\/h2><p class=\"lead\">Active ou désactive chaque module (recharge ensuite la page), affiche la version et cette aide.<\/p><p class=\"where\"><b>Où :<\/b> icône « Outils » du bandeau.<\/p><\/div><\/section>\n<section class=\"mod\" id=\"inspecteur\"><div class=\"mod-top\"><div class=\"mod-label\"><span>Module 12 sur 15<\/span><\/div><h2>Inspecteur de page<\/h2><p class=\"lead\">Copie les infos d’une page pour créer ou corriger un script : « Page », « Tout » ou « HTML » d’un élément. Désactivé par défaut. Relis avant de partager.<\/p><p class=\"where\"><b>Où :<\/b> en bas à gauche de l’écran.<\/p><\/div><\/section>\n<section class=\"mod\" id=\"export-tdc\"><div class=\"mod-top\"><div class=\"mod-label\"><span class=\"code\">EXPORT-TDC<\/span><span>Module 13 sur 15<\/span><\/div><h2>Export des chasses<\/h2><p class=\"lead\">Bouton « Exporter chasses » : envoie les lignes RETOURS POSTES et HISTORIQUE vers ta feuille de calcul. Au premier clic, saisis l’adresse Apps Script et la clé. Maj+clic pour les changer.<\/p><p class=\"where\"><b>Où :<\/b> sujet du forum d’alliance, à droite de « Répondre ».<\/p><\/div><\/section>\n<section class=\"mod\" id=\"profiler\"><div class=\"mod-top\"><div class=\"mod-label\"><span class=\"code\">PROFILER<\/span><span>Module 14 sur 15<\/span><\/div><h2>Profiler<\/h2><p class=\"lead\">Saisis un pseudo puis « Analyser » : le script croise les données du Traceur et de la page ouverte pour dégager les habitudes d’un joueur, et prépare un texte à copier dans un sujet de guerre.<\/p><p class=\"where\"><b>Où :<\/b> forum d’alliance, bouton « Profiler » ; ou menu Communauté, « Traceur », onglet Profiler.<\/p><\/div><\/section>\n<section class=\"mod\" id=\"tableau-bord\"><div class=\"mod-top\"><div class=\"mod-label\"><span class=\"code\">TABLEAU-BORD<\/span><span>Module 15 sur 15<\/span><\/div><h2>Tableau de bord<\/h2><p class=\"lead\">Affiche ce qui est en cours : ponte, construction, recherche, chasse, attaques et convois, avec le temps restant. Survole une ligne pour le détail. Les données sont relevées quand tu visites la page concernée.<\/p><p class=\"where\"><b>Où :<\/b> boîte « Compte + ». Sans cette boîte à l’écran, rien ne s’affiche.<\/p><\/div><\/section>\n<section class=\"mod\" id=\"mise-en-route\">\n  <div class=\"mod-top\"><h2>Mise en route<\/h2><\/div>\n  <ol class=\"steps\">\n    <li>Installe le script <b>Fourmizzz - Boîte à outils<\/b> dans Tampermonkey.<\/li>\n    <li>Désactive les cinq anciens scripts (Prévisions, Arrivées, Barre d'outils, Analyseur de chasse, Sujets par membre), ainsi que « Outils unifiés », « Tableau de Bord » et « Profiler » s'ils sont installés. Sinon tout s'affiche en double.<\/li>\n    <li>Recharge le jeu. Pour une correction ou un ajout, donne-moi le nom du module :<\/li>\n  <\/ol>\n  <div class=\"names\"><span class=\"code\">PREVISIONS<\/span><span class=\"code\">ARRIVEES<\/span><span class=\"code\">BARRE-OUTILS<\/span><span class=\"code\">ANALYSEUR-CHASSE<\/span><span class=\"code\">SUJETS-MEMBRES<\/span><span class=\"code\">REPLACER-ARMEE<\/span><\/div>\n<\/section>\n<footer>Maquettes illustratives : les écrans réels du jeu peuvent différer légèrement.<\/footer>\n<\/div>\n\n<\/body><\/html>";

        function ouvrir() {
            if (!hote) construire();
            const courante = infoVersionChargee();
            $('vc').textContent = courante.version;
            $('dc').textContent = courante.date ? '(' + courante.date + ')' : '';
            hote.style.display = '';
        }
        function fermer() { if (hote) hote.style.display = 'none'; }
        function basculer() { if (hote && hote.style.display !== 'none') fermer(); else ouvrir(); }

        ajouterBouton();
        setInterval(ajouterBouton, 1000);
    }
}
