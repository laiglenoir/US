class TableauBord {
    static init() {
        'use strict';

        var SELECTEUR_TITRE_CP = '#boiteComptePlus > div.titre_colonne_cliquable:nth-of-type(1)';
        var SELECTEUR_CONTENU = '#boiteComptePlus > div.contenu_boite_compte_plus:nth-of-type(2)';
        var STORAGE_KEY = 'fz_cp_reel_v4';
        var LIGNES = ['ponte', 'construction', 'recherche', 'chasse', 'attaque', 'convoi'];

        var DEFAUT = {
            ts: 0,
            lignes: {
                ponte: { detailHtml: '<i>Aucune ponte</i>', tempsText: '', finTs: 0, entries: [] },
                construction: { detailHtml: '<i>Aucune construction</i>', tempsText: '', finTs: 0, entries: [] },
                recherche: { detailHtml: '<i>Aucune recherche</i>', tempsText: '', finTs: 0, entries: [] },
                chasse: { detailHtml: '<i>Aucune chasse</i>', tempsText: '', finTs: 0, entries: [] },
                attaque: { detailHtml: '<i>Aucune attaque</i>', tempsText: '', finTs: 0, entries: [] },
                convoi: { detailHtml: '<i>Aucun convoi</i>', tempsText: '', finTs: 0, entries: [] }
            }
        };

        var popupEl = null;
        var hideTimeout = null;

        function clonerDefaut() {
            return JSON.parse(JSON.stringify(DEFAUT));
        }

        function nettoyerEntries(key, info) {
            if (!info) return;
            if (key === 'ponte' || key === 'construction' || key === 'recherche') {
                if (Array.isArray(info.entries) && info.entries.length > 1) {
                    info.entries = info.entries[0] ? [info.entries[0]] : [];
                }
            }
        }

        function lireCache() {
            try {
                var raw = localStorage.getItem(STORAGE_KEY);
                if (!raw) return clonerDefaut();
                var p = JSON.parse(raw);
                var merged = { ts: p.ts || 0, lignes: {} };
                for (var i = 0; i < LIGNES.length; i++) {
                    var k = LIGNES[i];
                    merged.lignes[k] = Object.assign({}, clonerDefaut().lignes[k], (p.lignes && p.lignes[k]) || {});
                    nettoyerEntries(k, merged.lignes[k]);
                }
                return merged;
            } catch (e) {
                return clonerDefaut();
            }
        }

        function sauverCache(data) {
            try {
                for (var i = 0; i < LIGNES.length; i++) {
                    nettoyerEntries(LIGNES[i], data.lignes[LIGNES[i]]);
                }
                localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
            } catch (e) { }
        }

        function getTexteZonePrincipale() {
            var zone = document.querySelector('#centre, #contenu, #corps, main') || document.body;
            if (!zone) return '';
            var clone = zone.cloneNode(true);
            var exclus = clone.querySelectorAll('#boiteComptePlus, #menu, .menu, nav, header, footer, script, style');
            for (var i = 0; i < exclus.length; i++) {
                exclus[i].remove();
            }
            return (clone.innerText || clone.textContent || '').replace(/\s+/g, ' ').trim();
        }

        function extraireDurees(texte) {
            if (!texte) return [];
            var clean = texte.replace(/\s+/g, ' ');
            var resultats = [];
            var vus = {};

            function ajouter(raw, sec) {
                if (!sec || sec <= 0) return;
                var label = raw.trim();
                var cle = label + '|' + sec;
                if (vus[cle]) return;
                vus[cle] = true;
                resultats.push({ raw: label, sec: sec });
            }

            var rxMots = /(\d+)\s*(jours?|heures?|minutes?|secondes?)/gi;
            var m;
            var blocMots = '';
            var secMots = 0;
            while ((m = rxMots.exec(clean)) !== null) {
                var valM = parseInt(m[1], 10);
                var unitM = m[2].toLowerCase();
                blocMots += (blocMots ? ' ' : '') + m[0];
                if (unitM.indexOf('jour') === 0) secMots += valM * 86400;
                else if (unitM.indexOf('heure') === 0) secMots += valM * 3600;
                else if (unitM.indexOf('minute') === 0) secMots += valM * 60;
                else if (unitM.indexOf('seconde') === 0) secMots += valM;
            }
            if (secMots > 0) ajouter(blocMots, secMots);

            var rxCourt = /(\d+)\s*([jhmsJHMS])/g;
            while ((m = rxCourt.exec(clean)) !== null) {
                var valC = parseInt(m[1], 10);
                var unitC = m[2].toLowerCase();
                var secC = 0;
                if (unitC === 'j') secC = valC * 86400;
                else if (unitC === 'h') secC = valC * 3600;
                else if (unitC === 'm') secC = valC * 60;
                else if (unitC === 's') secC = valC;
                ajouter(m[0], secC);
            }

            return resultats;
        }

        function formatCompact(sec) {
            if (!sec || sec <= 0) return '';
            var j = Math.floor(sec / 86400);
            var h = Math.floor((sec % 86400) / 3600);
            var m = Math.floor((sec % 3600) / 60);
            if (j > 0 && h > 0) return j + 'J ' + h + 'h';
            if (j > 0) return j + 'J';
            if (h > 0 && m > 0) return h + 'h ' + m + 'm';
            if (h > 0) return h + 'h';
            if (m > 0) return m + 'm';
            return sec + 's';
        }

        function formatDateHeure(ts) {
            if (!ts || ts <= 0) return '';
            var d = new Date(ts);
            function pad(n) { return n < 10 ? '0' + n : String(n); }
            return pad(d.getDate()) + '/' + pad(d.getMonth() + 1) + ' ' +
                pad(d.getHours()) + ':' + pad(d.getMinutes()) + ':' + pad(d.getSeconds());
        }

        function extraireActifStrict(nomsList, prefixeSpan) {
            var centre = document.querySelector('#centre') || document.body;
            if (!centre) return null;

            var candidats = centre.querySelectorAll('strong, p, div, tr');
            for (var i = 0; i < candidats.length; i++) {
                var el = candidats[i];
                if (el.closest('#boiteComptePlus')) continue;
                if (el.querySelector('strong, p, div, tr')) continue;

                var txt = (el.innerText || el.textContent || '').replace(/\s+/g, ' ').trim();
                if (!txt || txt.length > 220) continue;

                var hasAnnuler = /annuler/i.test(txt) || !!el.querySelector('a[href*="annuler"]');
                var hasFin = /se termine dans/i.test(txt);
                if (!hasAnnuler && !hasFin) continue;

                var spanTimer = prefixeSpan ? el.querySelector('span[id^="' + prefixeSpan + '"]') : null;
                var durees = extraireDurees(spanTimer ? spanTimer.textContent : txt);
                if (!durees.length) continue;

                var maxDur = durees[0];
                for (var dIdx = 1; dIdx < durees.length; dIdx++) {
                    if (durees[dIdx].sec > maxDur.sec) maxDur = durees[dIdx];
                }

                var libelle = '';
                if (Array.isArray(nomsList)) {
                    var txtLow = txt.toLowerCase();
                    for (var nIdx = 0; nIdx < nomsList.length; nIdx++) {
                        if (txtLow.indexOf(nomsList[nIdx].toLowerCase()) !== -1) {
                            libelle = nomsList[nIdx];
                            break;
                        }
                    }
                }
                if (!libelle) {
                    var avantFin = txt.split(/se termine dans/i)[0] || txt;
                    libelle = avantFin.replace(/annuler/i, '').replace(/^[\s\-–—]+/, '').trim();
                }

                return {
                    libelle: libelle || 'En cours',
                    sec: maxDur.sec,
                    rawDuree: (spanTimer ? spanTimer.textContent : maxDur.raw).trim()
                };
            }
            return null;
        }

        function extraireAttaquesEnCours(now) {
            var centre = document.querySelector('#centre') || document.body;
            if (!centre) return null;

            var spans = centre.querySelectorAll('span[id^="attaque_"]');
            var entries = [];
            var maxSec = 0;

            for (var i = 0; i < spans.length; i++) {
                var span = spans[i];
                if (span.closest('#boiteComptePlus')) continue;

                var durees = extraireDurees(span.textContent || '');
                var sec = 0;
                for (var d = 0; d < durees.length; d++) {
                    if (durees[d].sec > sec) sec = durees[d].sec;
                }
                if (sec > maxSec) maxSec = sec;

                var cible = '';
                var prev = span.previousElementSibling;
                while (prev) {
                    var lienMembre = prev.matches && prev.matches('a[href*="Membre.php"]')
                        ? prev
                        : (prev.querySelector && prev.querySelector('a[href*="Membre.php"]'));
                    if (lienMembre) {
                        cible = (lienMembre.textContent || '').trim();
                        break;
                    }
                    prev = prev.previousElementSibling;
                }

                if (!cible) {
                    var parentTxt = (span.parentNode && span.parentNode.textContent) || '';
                    var mCible = parentTxt.match(/attaquer\s+([^\s(]+)/i);
                    if (mCible) cible = mCible[1].trim();
                }

                entries.push({
                    gauche: cible || ('Attaque #' + (i + 1)),
                    droite: sec > 0 ? formatDateHeure(now + sec * 1000) : 'En cours'
                });
            }

            if (!entries.length) return null;

            var nb = entries.length;
            return {
                detailHtml: '<strong>' + nb + '</strong> ' + (nb > 1 ? 'attaques' : 'attaque'),
                tempsText: maxSec > 0 ? formatCompact(maxSec) : '',
                finTs: maxSec > 0 ? now + maxSec * 1000 : 0,
                entries: entries.slice(0, 15)
            };
        }

        function extraireConvoisEnCours(now) {
            var centre = document.querySelector('#centre') || document.body;
            if (!centre) return null;

            var blocs = centre.querySelectorAll('strong, p, div, tr');
            var entries = [];
            var maxSec = 0;
            var vus = {};

            for (var i = 0; i < blocs.length; i++) {
                var el = blocs[i];
                if (el.closest('#boiteComptePlus')) continue;
                if (el.querySelector('strong, p, div, tr')) continue;

                var txt = (el.innerText || el.textContent || '').replace(/\s+/g, ' ').trim();
                if (!txt || txt.length > 260) continue;
                if (!/livrer|convoi/i.test(txt)) continue;

                var durees = extraireDurees(txt);
                if (!durees.length) continue;

                var sec = 0;
                for (var d = 0; d < durees.length; d++) {
                    if (durees[d].sec > sec) sec = durees[d].sec;
                }
                if (sec > maxSec) maxSec = sec;

                var lienMembre = el.querySelector('a[href*="Membre.php"]');
                var destinataire = lienMembre ? (lienMembre.textContent || '').trim() : '';
                if (!destinataire) {
                    var mDest = txt.match(/\ba\s+([^\s]+)\s+dans\b/i);
                    if (mDest) destinataire = mDest[1].trim();
                }
                if (!destinataire) destinataire = 'Convoi #' + (entries.length + 1);

                var droite = sec > 0 ? formatDateHeure(now + sec * 1000) : 'En cours';
                var cle = destinataire + '|' + droite;
                if (vus[cle]) continue;
                vus[cle] = true;

                entries.push({
                    gauche: destinataire,
                    droite: droite
                });
            }

            if (!entries.length) return null;

            var nb = entries.length;
            return {
                detailHtml: '<strong>' + nb + '</strong> ' + (nb > 1 ? 'convois' : 'convoi'),
                tempsText: maxSec > 0 ? formatCompact(maxSec) : '',
                finTs: maxSec > 0 ? now + maxSec * 1000 : 0,
                entries: entries.slice(0, 15)
            };
        }

        function creerPopupDroite() {
            if (popupEl) return popupEl;
            popupEl = document.createElement('div');
            popupEl.id = 'fz_cp_popup_droite';
            popupEl.style.position = 'fixed';
            popupEl.style.display = 'none';
            popupEl.style.zIndex = '10000';
            popupEl.style.minWidth = '210px';
            popupEl.style.maxWidth = '310px';
            popupEl.style.overflow = 'visible';
            popupEl.style.padding = '7px 11px';
            popupEl.style.background = '#2a2b28';
            popupEl.style.color = '#ece8de';
            popupEl.style.border = '1px solid #6c6a62';
            popupEl.style.borderRadius = '4px';
            popupEl.style.boxShadow = '0 8px 22px rgba(0,0,0,0.7)';
            popupEl.style.fontFamily = 'Arial,Helvetica,sans-serif';
            popupEl.style.fontSize = '12px';
            popupEl.style.lineHeight = '1.32';
            popupEl.style.opacity = '1';
            popupEl.style.boxSizing = 'border-box';

            popupEl.addEventListener('mouseenter', function () { clearTimeout(hideTimeout); });
            popupEl.addEventListener('mouseleave', function () { cacherPopup(); });

            document.body.appendChild(popupEl);
            return popupEl;
        }

        function cacherPopup() {
            clearTimeout(hideTimeout);
            hideTimeout = setTimeout(function () {
                if (popupEl) popupEl.style.display = 'none';
            }, 120);
        }

        function afficherPopupPourLigne(trEl, key) {
            clearTimeout(hideTimeout);

            var data = lireCache();
            var info = data.lignes[key] || DEFAUT.lignes[key];
            var pop = creerPopupDroite();

            var titres = {
                ponte: 'PONTES',
                construction: 'CONSTRUCTION',
                recherche: 'RECHERCHE',
                chasse: 'CHASSES',
                attaque: 'ATTAQUES',
                convoi: 'CONVOIS'
            };

            var now = Date.now();
            var resteSec = info.finTs > now ? Math.floor((info.finTs - now) / 1000) : 0;
            var tempsTxt = resteSec > 0 ? formatCompact(resteSec) : (info.tempsText || '');

            var rowsHtml = '';
            if (Array.isArray(info.entries) && info.entries.length > 0) {
                for (var i = 0; i < info.entries.length; i++) {
                    var item = info.entries[i];
                    rowsHtml += '<tr>' +
                        '<td style="padding:1.5px 12px 1.5px 0;color:#f3efe6;white-space:nowrap;">' + item.gauche + '</td>' +
                        '<td style="padding:1.5px 0;color:#cfc9ba;text-align:right;white-space:nowrap;">' + item.droite + '</td>' +
                        '</tr>';
                }
            } else {
                rowsHtml = '<tr>' +
                    '<td style="padding:2px 12px 2px 0;color:#f3efe6;">' + (info.detailHtml || '<i>Aucune activité</i>') + '</td>' +
                    '<td style="padding:2px 0;color:#cfc9ba;text-align:right;white-space:nowrap;">' + (tempsTxt || '-') + '</td>' +
                    '</tr>';
            }

            pop.innerHTML =
                '<div style="font-size:11.5px;font-weight:bold;letter-spacing:0.5px;color:#e6c567;border-bottom:1px solid #525049;padding-bottom:3px;margin-bottom:5px;display:flex;justify-content:space-between;gap:12px;">' +
                '<span>' + (titres[key] || key.toUpperCase()) + '</span>' +
                '<span>' + (tempsTxt || '') + '</span>' +
                '</div>' +
                '<table style="width:100%;border-collapse:collapse;"><tbody>' + rowsHtml + '</tbody></table>';

            var titreEl = document.querySelector(SELECTEUR_TITRE_CP);
            var boite = titreEl || document.getElementById('boiteComptePlus') || trEl;
            var rectBoite = boite.getBoundingClientRect();
            var rectLigne = trEl.getBoundingClientRect();

            pop.style.display = 'block';
            pop.style.maxHeight = (window.innerHeight - 12) + 'px';
            pop.style.maxWidth = Math.max(180, window.innerWidth - rectBoite.right - 16) + 'px';
            var popRect = pop.getBoundingClientRect();

            var left = Math.round(rectBoite.right + 8);
            if (left + popRect.width > window.innerWidth - 6) {
                left = Math.max(Math.round(rectBoite.right + 4), window.innerWidth - popRect.width - 6);
            }

            var top = Math.round(rectLigne.top);
            if (key === 'chasse' || key === 'attaque' || key === 'convoi' || top + popRect.height > window.innerHeight - 6) {
                top = Math.max(6, Math.min(Math.round(rectLigne.top), window.innerHeight - popRect.height - 6));
            }

            pop.style.left = left + 'px';
            pop.style.top = top + 'px';
        }

        function attacherSurvolLignes(table) {
            for (var i = 0; i < LIGNES.length; i++) {
                (function (key) {
                    var tr = table.querySelector('#ligne_' + key);
                    if (!tr || tr.dataset.fzHoverBound === '1') return;
                    tr.dataset.fzHoverBound = '1';

                    tr.addEventListener('mouseenter', function () { afficherPopupPourLigne(tr, key); });
                    tr.addEventListener('mouseleave', function () { cacherPopup(); });
                })(LIGNES[i]);
            }
        }

        function construireTable() {
            var table = document.createElement('table');
            table.id = 'fz_mini_cp_table';
            table.style.width = '100%';
            table.style.borderCollapse = 'collapse';
            table.style.boxSizing = 'border-box';
            table.style.paddingRight = '8px';
            table.innerHTML =
                '<tbody>' +
                '<tr id="ligne_ponte" onclick="document.location.href=\'Reine.php\'" class="lien tooltip_compte_plus" title="" style="cursor:pointer;">' +
                '<td><a href="Reine.php"><div class="mini_icone_ponte"></div></a></td>' +
                '<td><a href="Reine.php" id="detail_ponte"><i>Aucune ponte</i></a></td>' +
                '<td style="text-align:right;padding-right:6px;"><a href="Reine.php" id="temps_ponte" style="width:58px;display:block;overflow:hidden;white-space:nowrap;"></a></td>' +
                '</tr>' +
                '<tr id="ligne_construction" onclick="document.location.href=\'construction.php\'" class="lien tooltip_compte_plus" title="" style="cursor:pointer;">' +
                '<td><a href="construction.php"><div class="mini_icone_construction"></div></a></td>' +
                '<td><a href="construction.php" id="detail_construction"><i>Aucune construction</i></a></td>' +
                '<td style="text-align:right;padding-right:6px;"><a href="construction.php" id="temps_construction" style="width:58px;display:block;overflow:hidden;white-space:nowrap;"></a></td>' +
                '</tr>' +
                '<tr id="ligne_recherche" onclick="document.location.href=\'laboratoire.php\'" class="lien tooltip_compte_plus" title="" style="cursor:pointer;">' +
                '<td><a href="laboratoire.php"><div class="mini_icone_recherche"></div></a></td>' +
                '<td><a href="laboratoire.php" id="detail_recherche"><i>Aucune recherche</i></a></td>' +
                '<td style="text-align:right;padding-right:6px;"><a href="laboratoire.php" id="temps_recherche" style="width:58px;display:block;overflow:hidden;white-space:nowrap;"></a></td>' +
                '</tr>' +
                '<tr id="ligne_chasse" onclick="document.location.href=\'Ressources.php\'" class="lien tooltip_compte_plus" title="" style="cursor:pointer;">' +
                '<td><a href="Ressources.php"><div class="mini_icone_chasse"></div></a></td>' +
                '<td><a href="Ressources.php" id="detail_chasse"><i>Aucune chasse</i></a></td>' +
                '<td style="text-align:right;padding-right:6px;"><a href="Ressources.php" id="temps_chasse" style="width:58px;display:block;overflow:hidden;white-space:nowrap;"></a></td>' +
                '</tr>' +
                '<tr id="ligne_attaque" onclick="document.location.href=\'Armee.php\'" class="lien tooltip_compte_plus" title="" style="cursor:pointer;">' +
                '<td><a href="Armee.php"><div class="mini_icone_attaque"></div></a></td>' +
                '<td colspan="2"><a href="Armee.php" id="detail_attaque"><i>Aucune attaque</i></a></td>' +
                '<td style="text-align:right;padding-right:6px;display:none;"><a href="Armee.php" id="temps_attaque" style="width:58px;display:block;overflow:hidden;white-space:nowrap;"></a></td>' +
                '</tr>' +
                '<tr id="ligne_convoi" onclick="document.location.href=\'commerce.php\'" class="lien tooltip_compte_plus" title="" style="cursor:pointer;">' +
                '<td><a href="commerce.php"><div class="mini_icone_convoi"></div></a></td>' +
                '<td colspan="2"><a href="commerce.php" id="detail_convoi"><i>Aucun convoi</i></a></td>' +
                '<td style="text-align:right;padding-right:6px;display:none;"><a href="commerce.php" id="temps_convoi" style="width:58px;display:block;overflow:hidden;white-space:nowrap;"></a></td>' +
                '</tr>' +
                '<tr>' +
                '<td colspan="3">' +
                '<form method="post" action="classementAlliance.php">' +
                '<span role="status" aria-live="polite" class="ui-helper-hidden-accessible"></span>' +
                '<input type="text" name="requete" id="requete" placeholder="Rechercher Joueur ou Alliance" style="text-align:center; width:100%; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;" class="ui-autocomplete-input" autocomplete="off">' +
                '</form>' +
                '</td>' +
                '</tr>' +
                '</tbody>';
            return table;
        }

        // Écran tactile : 1er appui = détail (comme le survol), 2e appui = ouvre la page.
        function activerAppui(table) {
            if (!window.matchMedia('(hover: none)').matches) return;
            var ouverte = null;
            table.addEventListener('click', function (e) {
                var tr = e.target.closest('tr[id^="ligne_"]');
                if (!tr || ouverte === tr) return;
                e.preventDefault();
                e.stopPropagation();
                ouverte = tr;
                clearTimeout(hideTimeout);
                afficherPopupPourLigne(tr, tr.id.slice('ligne_'.length));
            }, true);
            // Appui ailleurs : on referme
            document.addEventListener('click', function (e) {
                if (table.contains(e.target) || (popupEl && popupEl.contains(e.target))) return;
                ouverte = null;
                cacherPopup();
            }, true);
        }

        function afficherDansConteneur(conteneur, data) {
            var boite = document.getElementById('boiteComptePlus');
            if (boite && boite.style.display === 'none') {
                boite.style.display = 'block';
            }

            var table = conteneur.querySelector('#fz_mini_cp_table');
            if (!table) {
                var astuceDiv = conteneur.querySelector(':scope > div');
                if (astuceDiv && astuceDiv.style.display !== 'none') {
                    astuceDiv.style.display = 'none';
                }
                table = construireTable();
                conteneur.appendChild(table);
                activerAppui(table);
            }

            attacherSurvolLignes(table);

            var now = Date.now();
            for (var i = 0; i < LIGNES.length; i++) {
                var key = LIGNES[i];
                var info = data.lignes[key];
                if (!info) continue;

                var detailEl = table.querySelector('#detail_' + key);
                var tempsEl = table.querySelector('#temps_' + key);
                if (!detailEl || !tempsEl) continue;

                var detailTd = detailEl.closest('td');
                var tempsTd = tempsEl.closest('td');

                if (key === 'chasse' && info.retours) {
                    var aVenir = info.retours.filter(function (t) { return t > now; });
                    var n = aVenir.length;
                    info = {
                        detailHtml: n ? '<strong>' + n + '</strong> ' + (n > 1 ? 'chasses' : 'chasse') : DEFAUT.lignes.chasse.detailHtml,
                        finTs: n ? aVenir[0] : 0,
                        entries: aVenir.map(function (t, k) { return { gauche: 'Chasse #' + (k + 1), droite: formatDateHeure(t) }; })
                    };
                    data.lignes.chasse = Object.assign(info, { retours: aVenir });
                }
                if (key === 'ponte') {
                    // Fin des pontes relevée par la méthode du module « Fin de ponte »
                    var pseudo = (document.querySelector('#pseudo') || {}).textContent;
                    var fin = Number(localStorage.getItem('fz_ponte_fin:' + String(pseudo || '').trim())) || 0;
                    if (fin > now && !(info.finTs > now)) {
                        info = { detailHtml: 'Pontes en cours', finTs: fin, entries: [{ gauche: 'Fin des pontes', droite: formatDateHeure(fin) }] };
                        data.lignes.ponte = info;
                    }
                }
                if (info.finTs && info.finTs <= now) info = clonerDefaut().lignes[key];

                var tempsAffiche = info.tempsText || '';
                if (info.finTs && info.finTs > now) {
                    tempsAffiche = formatCompact(Math.floor((info.finTs - now) / 1000));
                }

                var htmlCible = info.detailHtml || DEFAUT.lignes[key].detailHtml;
                if (detailEl.innerHTML !== htmlCible) {
                    detailEl.innerHTML = htmlCible;
                }
                if (tempsEl.textContent !== tempsAffiche) {
                    tempsEl.textContent = tempsAffiche;
                }

                if (tempsAffiche) {
                    if (detailTd && detailTd.hasAttribute('colspan')) detailTd.removeAttribute('colspan');
                    if (tempsTd && tempsTd.style.display !== 'table-cell') tempsTd.style.display = 'table-cell';
                } else if (key === 'attaque' || key === 'convoi') {
                    if (detailTd && detailTd.getAttribute('colspan') !== '2') detailTd.setAttribute('colspan', '2');
                    if (tempsTd && tempsTd.style.display !== 'none') tempsTd.style.display = 'none';
                }
            }
        }

        function capturerPageCourante(data) {
            var page = location.pathname.split('/').pop().toLowerCase();
            var zoneTxt = getTexteZonePrincipale();
            var now = Date.now();

            if (page === 'construction.php') {
                var c = extraireActifStrict([
                    'Champignonniere', 'Champignonnière', 'Entrepot de Nourriture', 'Entrepôt de Nourriture',
                    'Entrepot de Materiaux', 'Entrepôt de Matériaux', 'Couveuse', 'Solarium',
                    'Laboratoire', 'Salle d\'analyse', 'Salle d’analyse', 'Salle de combat',
                    'Caserne', 'Dome', 'Dôme', 'Loge Imperiale', 'Loge Impériale'
                ], 'batiment_');
                if (c) {
                    var finTsC = c.sec > 0 ? now + c.sec * 1000 : 0;
                    data.lignes.construction = {
                        detailHtml: c.libelle,
                        tempsText: formatCompact(c.sec),
                        finTs: finTsC,
                        entries: [{
                            gauche: c.libelle,
                            droite: finTsC > 0 ? formatDateHeure(finTsC) : c.rawDuree
                        }]
                    };
                }
            }

            if (page === 'reine.php') {
                var maxP = 0;
                Array.prototype.forEach.call(document.scripts, function (sc) {
                    var rx = /reste\((\d+)\s*,/g, r;
                    while ((r = rx.exec(sc.textContent))) maxP = Math.max(maxP, Number(r[1]));
                });
                var moi = ((document.querySelector('#pseudo') || {}).textContent || '').trim();
                localStorage.setItem('fz_ponte_fin:' + moi, String(maxP ? now + maxP * 1000 : 0));
                data.lignes.ponte = clonerDefaut().lignes.ponte;
                var unites = [
                    'Tueuse d\'Elite', 'Tueuse d’Élite', 'Tueuses', 'Tueuse',
                    'Tank d\'Elite', 'Tank d’Élite', 'Tanks', 'Tank',
                    'Soldate d\'Elite', 'Soldate d’Élite', 'Soldates', 'Soldate',
                    'Artilleuse d\'Elite', 'Artilleuse d’Élite', 'Artilleuses', 'Artilleuse',
                    'Concierge d\'Elite', 'Concierge d’Élite', 'Concierges', 'Concierge',
                    'Jeune Soldate Naine', 'Jeune Soldate',
                    'Naine d\'Elite', 'Naine d’Élite', 'Soldates Naines', 'Soldate Naine',
                    'Ouvrieres', 'Ouvrières', 'Ouvriere', 'Ouvrière'
                ];
                var blocP = extraireActifStrict(unites, null);
                if (blocP) {
                    var finTsP = blocP.sec > 0 ? now + blocP.sec * 1000 : 0;
                    data.lignes.ponte = {
                        detailHtml: blocP.libelle,
                        tempsText: formatCompact(blocP.sec),
                        finTs: finTsP,
                        entries: [{
                            gauche: blocP.libelle,
                            droite: finTsP > 0 ? formatDateHeure(finTsP) : blocP.rawDuree
                        }]
                    };
                }
            }

            if (page === 'laboratoire.php') {
                var recherches = [
                    'Technique de ponte', 'Bouclier Thoracique', 'Armes', 'Architecture',
                    'Communication avec les animaux', 'Vitesse de chasse',
                    'Vitesse d\'attaque', 'Vitesse d’attaque', 'Genetique', 'Génétique',
                    'Acide', 'Poison'
                ];
                var blocR = extraireActifStrict(recherches, null);
                if (blocR) {
                    var finTsR = blocR.sec > 0 ? now + blocR.sec * 1000 : 0;
                    data.lignes.recherche = {
                        detailHtml: blocR.libelle,
                        tempsText: formatCompact(blocR.sec),
                        finTs: finTsR,
                        entries: [{
                            gauche: blocR.libelle,
                            droite: finTsR > 0 ? formatDateHeure(finTsR) : blocR.rawDuree
                        }]
                    };
                }
            }

            if (page === 'ressources.php') {
                // Retours lus dans les comptes à rebours du jeu : reste(secondes, "chasse_…")
                var scripts = Array.prototype.map.call(document.scripts, function (sc) { return sc.textContent; }).join('\n');
                var retours = [];
                document.querySelectorAll('span[id^="chasse_"]').forEach(function (span) {
                    var r = new RegExp('reste\\((\\d+),\\s*["\']' + span.id + '["\']').exec(scripts);
                    if (r) retours.push(now + Number(r[1]) * 1000);
                });
                retours.sort(function (x, y) { return x - y; });
                data.lignes.chasse = Object.assign(clonerDefaut().lignes.chasse, { retours: retours });
            }

            if (page === 'armee.php') {
                var att = extraireAttaquesEnCours(now);
                if (att) {
                    data.lignes.attaque = att;
                }
            }

            if (page === 'commerce.php') {
                var conv = extraireConvoisEnCours(now);
                if (conv) {
                    data.lignes.convoi = conv;
                }
            }

            data.ts = now;
            sauverCache(data);
        }

        function tickAffichage() {
            var conteneur = document.querySelector(SELECTEUR_CONTENU);
            if (!conteneur) return;
            var data = lireCache();
            afficherDansConteneur(conteneur, data);
            sauverCache(data);
        }

        function demarrer() {
            var data = lireCache();
            capturerPageCourante(data);
            tickAffichage();

            var retry = setInterval(function () {
                if (document.querySelector('#fz_mini_cp_table')) {
                    clearInterval(retry);
                    return;
                }
                tickAffichage();
            }, 400);

            setInterval(tickAffichage, 1000);
            setTimeout(function () { clearInterval(retry); }, 15000);
        }

        if (document.readyState === 'loading') {
            document.addEventListener('DOMContentLoaded', demarrer);
        } else {
            demarrer();
        }
    }
}
