class BilanTdC {
    static init() {
        if (!SourceDonnees.estForum) return;
        if (!Commun.pseudo) return;
        InterfaceGraphique.init();
        const parseNum = Commun.nombre;
        function parsePosts(text, now) {
            const posts = SourceDonnees.contenusForum(text, now).map(p => ({ ...p, entries: [], notes: [] }));
            posts.forEach(function (p) {
                var sumB = [], sumV = [], rawB = [], rawV = [];
                p.lines.forEach(function (l) {
                    var m;
                    if ((m = l.match(/Butin chez\s+([^\s:]+)\s*:\s*([\d ]+)\s*cm/i))) sumB.push({ type: 'butin', target: m[1], amount: parseNum(m[2]) });
                    else if ((m = l.match(/Vol par\s+([^\s:]+)\s*:\s*([\d ]+)\s*cm/i))) sumV.push({ type: 'vol', target: m[1], amount: parseNum(m[2]) });
                    else if ((m = l.match(/fourmis\s+ont\s+conquis\s+([\d\s\u00a0\u202f]+)\s*cm(?:²|2)?(?:.*?Ces terres appartenaient à\s+([^\s.]+))?/i))) { rawB.push({ type: 'butin', target: m[2] || '', amount: parseNum(m[1]) }); }
                    else if ((m = l.match(/(\S+)\s+vous a pris\s+([\d ]+)\s*cm/i))) rawV.push({ type: 'vol', target: m[1], amount: parseNum(m[2]) });
                });
                function pick(sum, raw, label) { if (sum.length) { if (raw.length) { var a = sum.reduce(function (s, e) { return s + e.amount; }, 0); var b = raw.reduce(function (s, e) { return s + e.amount; }, 0); if (a === b) p.notes.push({ warn: false, text: 'Détail ignoré : ' + raw.length + ' ligne(s), même total.' }); else p.notes.push({ warn: true, text: 'Le détail (' + b.toLocaleString('fr-FR') + ') diffère du total (' + a.toLocaleString('fr-FR') + ') pour le ' + label + '. Le total est retenu.' }); } return sum; } return raw; }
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
            const t = { butin: 0, vol: 0, net: 0, floods: 0, nButin: 0, nVol: 0, ignored: 0, used: 0, internes: 0, nInternes: 0, horsAlliance: 0 };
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
                    const P = players[pk] || (players[pk] = { name: p.author, tag: allianceAuteur || '', butin: 0, vol: 0, n: 0 });
                    const T = targets[tk] || (targets[tk] = { name: e.target, butin: 0, vol: 0, n: 0 });
                    const ak = allianceAuteur || '';
                    const A = allis[ak] || (allis[ak] = { tag: ak, butin: 0, vol: 0, n: 0 });
                    [P, T, A].forEach((o) => { o[eff] += e.amount; o.n++; });
                    t[eff] += e.amount;
                    t.floods++;
                    if (eff === 'butin') t.nButin++; else t.nVol++;
                }
            });
            const list = (o) => Object.values(o).map((v) => { v.net = v.butin - v.vol; return v; }).sort((a, b) => b.net - a.net);
            t.net = t.butin - t.vol;
            return { players: list(players), targets: list(targets), alliances: list(allis), totals: t, nous };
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
        const MOI = Commun.pseudo;
        var nous = '', groups = [], openState = {};
        var CLE_NOUS = 'fz_bilantdc_nous';
        function lireNous() { try { return localStorage.getItem(CLE_NOUS); } catch (e) { return null; } }
        function ecrireNous(v) { try { localStorage.setItem(CLE_NOUS, v); } catch (e) { } }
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
            function det(k, titre, contenu) { return ` <details class="fz-detail" data-k="${k}"${openState[k] ? ' open' : ''}> <summary>${titre}</summary> <div class="tdc-interieur"> ${contenu} </div> </details> `; }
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
            const titreTopic = document.querySelector('#forum > h2')?.textContent.trim() || '';
            const couleurBilan = t.net < 0 ? 'v' : t.net > 0 ? 'b' : '';
            body.innerHTML = `
                <div class="tdc-topic"> Bilan du Topic : ${esc(titreTopic)} </div>
                <div class="fz-cartes tdc-tiles">
                    <div class="fz-carte tdc-tile fz-succes"> <div class="tdc-k">Terrain pris</div> <div class="tdc-n">${signed(t.butin)}</div> <div class="tdc-u"> ${t.nButin} flood${t.nButin > 1 ? 's' : ''} </div> </div>
                    <div class="fz-carte tdc-tile fz-echec"> <div class="tdc-k">Terrain perdu</div> <div class="tdc-n">${signed(-t.vol)}</div> <div class="tdc-u"> ${t.nVol} flood${t.nVol > 1 ? 's' : ''} </div> </div>
                    <div class="fz-carte tdc-tile"> <div class="tdc-k">Bilan net</div> <div class="tdc-n ${couleurBilan}"> ${signed(t.net)} </div> <div class="tdc-u"> ${t.floods} flood${t.floods > 1 ? 's' : ''} </div> </div>
                </div>
                ${t.nInternes > 0 ? ` <div class="tdc-internes"> Internes exclus : ${t.nInternes} (${fmt(t.internes)} cm²) </div> ` : ''}
                ` + (phrase ? '<div class="tdc-phrase">' + esc(phrase) + '</div>' : '') + select + camps +
                det('joueurs', 'Par auteur du post', '<p class="tdc-note">Le membre qui a écrit le post (ex. Guitube).</p>' + table(last.players, 'Auteur', function (r) { return esc(r.name) + (multi ? ' <span class="tdc-sub">' + esc(etiquette(r.tag)) + '</span>' : ''); })) +
                det('cibles', 'Par joueur cité dans le post', '<p class="tdc-note">Le joueur nommé après « Butin chez » ou « Vol par » (ex. mydolle).</p>' + table(last.targets, 'Joueur cité', function (r) { return esc(r.name); })) +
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
            const f = Commun.fmt;
            const signe = n => `[color=${n < 0 ? 'red' : 'green'}]${n > 0 ? '+' : ''}${f(n)}[/color]`;
            const lignes = [`[center][b]Bilan TdC — ${etiquette(nous)}[/b][/center]`, '', `Récupéré : ${f(t.butin)} cm²`, `Volé : ${f(t.vol)} cm²`, `Bilan : ${signe(t.net)} cm²`, `Floods : ${t.floods}`, '', ...last.players.map(r => `${r.name} : ${signe(r.net)} cm² (${r.n} floods)`)];
            copyText(lignes.join('\n'), document.getElementById('tdc-copy'), 'Copier Bilan');
        }
        function openPanel() {
            var p = document.getElementById('tdc-panel');
            if (!p) {
                p = document.createElement('div');
                p.id = 'tdc-panel';
                p.innerHTML = ` <div id="tdc-body" class="fz-corps tdc-body"></div> <div class="fz-actions tdc-actions"> <button class="fz-bouton" id="tdc-refresh">Actualiser</button> <button class="fz-bouton" id="tdc-copy">Copier Bilan</button> </div> `;
                Analyses.contenu.appendChild(p);
                document.getElementById('tdc-refresh').onclick = () => refresh(SourceDonnees.texteForum());
                document.getElementById('tdc-copy').onclick = copyTable;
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
        Analyses.enregistrer('tdc', 'Bilan TdC', openPanel, () => { last = null; posts = []; excluded = new Set(); corrections = new Map(); const corps = document.getElementById('tdc-body'); if (corps) corps.innerHTML = ''; });
    }
}
