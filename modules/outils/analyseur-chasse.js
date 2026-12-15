class AnalyseurChasse {
    static init() {
        'use strict';
        if (window.top !== window.self) return;

        const UNITS = [
            ['Jeune Soldate Naine', 8, 3, 2, 300], ['Soldate Naine', 10, 5, 4, 450], ['Naine d’Élite', 13, 7, 6, 570],
            ['Jeune Soldate', 16, 10, 9, 740], ['Soldate', 20, 15, 14, 1000], ['Concierge', 30, 1, 25, 1410],
            ['Concierge d’Élite', 40, 1, 35, 1410], ['Artilleuse', 10, 30, 15, 1440], ['Artilleuse d’Élite', 12, 35, 18, 1520],
            ['Soldate d’Élite', 27, 24, 23, 1450], ['Tank', 35, 55, 1, 1860], ['Tank d’Élite', 50, 80, 1, 1860],
            ['Tueuse', 50, 50, 50, 2740], ['Tueuse d’Élite', 55, 55, 55, 2740]];

        const key = s => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[’‘]/g, "'")
            .toLowerCase().trim().split(/\s+/).map(w => w.replace(/s$/, '')).join(' ');
        const INDEX = new Map(UNITS.map((u, i) => [key(u[0]), i]));
        const num = s => Number(s.replace(/\D/g, ''));
        const sum = a => a.reduce((x, y) => x + y, 0);
        const total = (army, col) => sum(army.map((n, i) => n * UNITS[i][col]));
        function unit(name) {
            const i = INDEX.get(key(name));
            if (i === undefined) throw new Error('unité inconnue : ' + name.trim());
            return i;
        }

        const FOOD = /carcasses\D{0,100}?(\d(?:[\d\s.,'\-\u200d]*\d)?)/gi;
        const foods = text => [...text.matchAll(FOOD)].map(m => num(m[1]));

        function analyse(block) {
            const get = (re, label) => { const m = block.match(re); if (!m) throw new Error('ligne introuvable : ' + label); return m; };
            const start = UNITS.map(() => 0);
            for (const part of get(/Troupes en attaque\s*:\s*([^.]+)\./i, 'Troupes en attaque')[1].split(',')) {
                const m = part.trim().match(/^(\d[\d\s]*?)\s+(\D+)$/);
                if (!m) throw new Error('troupe illisible : ' + part);
                start[unit(m[2])] += num(m[1]);
            }
            const hit = get(/Vous infligez\s+([\d\s]+)\(\+([\d\s]+)\)\s*dégâts et tuez\s+([\d\s]+)ennemi/i, 'Vous infligez');
            const got = get(/inflige\s+([\d\s]+)\(\+([\d\s]+)\)\s*dégâts à vos fourmis et en tue\s+([\d\s]+)\./i, 'dégâts reçus');
            const killed = num(got[3]);
            let left = killed;
            const lost = start.map(n => { const d = Math.min(n, left); left -= d; return d; });
            if (left > 0) throw new Error('les pertes dépassent l’armée envoyée');
            const alive = start.map((n, i) => n - lost[i]);
            const end = alive.slice(), xp = [];
            for (const m of block.matchAll(/-\s*(\d[\d\s]*?)\s+([^\d.\-]+?)\s+(?:sont devenues|est devenue)\s+(?:des |une )?([^\d.\-\r\n]+?)(?=\s*(?:-|Vos |[\r\n]|$))/gi)) {
                const n = num(m[1]), from = unit(m[2]), to = unit(m[3]);
                end[from] -= n; end[to] += n; xp.push({ n, from, to });
            }
            const cm = block.match(/conquis\s+([\d\s]+)cm/i), food = foods(block);
            const lostLife = total(lost, 1), damage = num(got[1]) + num(got[2]);
            return {
                start, lost, end, xp, killed, enemies: num(hit[3]),
                cm: cm ? num(cm[1]) : 0, food: sum(food), noFood: !food.length,
                weapons: num(hit[1]) ? Math.round(num(hit[2]) / num(hit[1]) * 10) : null,
                shield: lostLife ? Math.round((damage / lostLife - 1) * 10) : null, lostLife
            };
        }

        function analyseAll(text) {
            const blocks = text.split(/(?=Troupes en attaque\s*:)/i).filter(b => /^Troupes en attaque/i.test(b));
            const ok = [], errors = [];
            blocks.forEach((b, i) => { try { ok.push({ id: i + 1, ...analyse(b) }); } catch (e) { errors.push(`Chasse ${i + 1} ignorée (${e.message})`); } });
            const announced = text.match(/en\s+([\d\s]+)expéditions?/i);
            return { ok, errors, allFood: foods(text), found: blocks.length, announced: announced ? num(announced[1]) : null };
        }

        const host = document.createElement('div');
        document.body.append(host);
        const root = host.attachShadow({ mode: 'open' });
        root.innerHTML = `<style>
                :host {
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
                .fz-panneau,
                .fz-panneau * { box-sizing: border-box; }
                .fz-panneau[hidden],
                .fz-panneau [hidden] { display: none !important; }
                .fz-panneau {
                    position: fixed;
                    top: 4vh;
                    left: 0;
                    right: 0;
                    margin: 0 auto;
                    width: 92vw;
                    max-width: 900px;
                    max-height: 85vh;
                    z-index: 2147483646;
                    background: var(--fz-gradient-fond);
                    color: var(--fz-texte);
                    border: 2px solid var(--fz-bordure);
                    border-radius: var(--fz-rayon-panneau);
                    box-shadow: var(--fz-ombre-panneau);
                    display: flex;
                    flex-direction: column;
                    overflow: hidden;
                    font: var(--fz-taille-texte) var(--fz-police);
                    text-align: left;
                }
                .fz-entete {
                    position: relative;
                    display: flex;
                    align-items: center;
                    justify-content: center;
                    flex-shrink: 0;
                    padding: 10px 85px;
                }
                .fz-titre {
                    background: var(--fz-gradient-titre);
                    box-shadow: var(--fz-ombre-relief);
                    text-shadow: var(--fz-ombre-texte);                    
                    border: 1px solid var(--fz-bordure);
                    border-radius: 30px;
                    padding: 7px 20px;
                    min-width: 55%;
                    font-size: var(--fz-taille-15);
                    font-weight: 600;
                    text-align: center;
                    text-transform: uppercase;
                }
                .fz-corps { overflow: auto; min-height: 0; padding: var(--fz-padding); }
                .fz-actions { display: flex; flex-wrap: wrap; justify-content: center; gap: var(--fz-espacement); margin-bottom: 8px; }
                .fz-panneau button.fz-bouton {
                    background: var(--fz-gradient-bouton);
                    box-shadow: var(--fz-ombre-relief);
                    text-shadow: var(--fz-ombre-texte);
                    transition: box-shadow 0.15s, transform 0.15s;                    
                    color: var(--fz-texte);
                    border: 1px solid var(--fz-bordure);
                    border-radius: var(--fz-rayon-bouton);
                    padding: 7px 12px;
                    font: 600 var(--fz-taille-13) var(--fz-police);
                    cursor: pointer;
                }
                .fz-panneau button.fz-bouton:hover { background: var(--fz-gradient-survol); }
                .fz-panneau button.fz-bouton:active { box-shadow: var(--fz-ombre-creuse); transform: translateY(1px); }
                .fz-fermer { position: absolute; right: 10px; }
                .fz-cartes {
                    display: grid;
                    grid-template-columns: repeat(auto-fit, minmax(100px, 1fr));
                    gap: var(--fz-espacement);
                    margin-bottom: 10px;
                }
                .fz-carte {
                    display: flex;
                    flex-direction: column;
                    align-items: center;
                    justify-content: center;
                    gap: 4px;
                    padding: 8px;
                    background: var(--fz-gradient-carte);
                    border: 1px solid #b89a5e;
                    box-shadow: var(--fz-ombre-relief);
                    text-shadow: var(--fz-ombre-texte);                    
                    border-radius: var(--fz-rayon-carte);
                    text-align: center;
                }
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
                .fz-panneau textarea.fz-saisie {
                    width: 100%;
                    min-height: 125px;
                    resize: vertical;
                    background: var(--fz-saisie);
                    color: var(--fz-texte);
                    border: 1px solid var(--fz-bordure);
                    border-radius: var(--fz-rayon-carte);
                    padding: 10px;
                    font: var(--fz-taille-13) Consolas, monospace;
                    box-shadow: var(--fz-ombre-creuse);
                }
                .fz-panneau table { width: 100%; border-collapse: collapse; margin: 10px 0; font-size: var(--fz-taille-12); }
                .fz-panneau th,
                .fz-panneau td { border-bottom: 1px solid var(--fz-bordure); padding: 6px; text-align: right; white-space: nowrap; }
                .fz-panneau th:first-child,
                .fz-panneau td:first-child { text-align: left; }
                .fz-panneau small,
                .fz-note { color: var(--fz-texte-secondaire); }
                .fz-note { margin: 8px 0; }
                .fz-alerte { color: var(--fz-alerte); }
                @media (max-width: 650px) { .fz-panneau { top: 2vh; width: 96vw; max-height: 90vh; }
                    .fz-entete { padding: 10px 75px 10px 8px; }
                    .fz-titre { width: 100%; padding: 7px; font-size: var(--fz-taille-13); }
                    .fz-carte { padding: 6px 3px; font-size: var(--fz-taille-12); }
                    .fz-carte strong { font-size: var(--fz-taille-14); }
                }
.app{display:none;text-align:left}
.cartes3{grid-template-columns:repeat(3,minmax(0,1fr))}
.cartes3 .fz-carte:last-child:nth-child(3n+1){grid-column:1/-1}
.cartes3 strong{overflow-wrap:anywhere;max-width:100%}
.interieur{padding:10px;background:var(--fz-fond);overflow-x:auto}
.bloc{padding:var(--fz-padding);border-radius:var(--fz-rayon-carte);background:var(--fz-carte);border-left:4px solid var(--fz-succes);margin:10px 0}
.wrap{overflow-x:auto}
#tdp{width:5em;background:var(--fz-saisie);color:var(--fz-texte);border:1px solid var(--fz-bordure);border-radius:var(--fz-rayon-bouton);padding:5px 8px;font:inherit}
.center{text-align:center}
.pos,.neg{display:inline-block;padding:1px 6px;border-radius:6px;background:#fff4d9;font-weight:700}
.pos{color:#1e5c12}.neg{color:#9c0f20}
</style>
<section class="app fz-panneau">
<div class="fz-entete"><strong class="fz-titre">Analyse de chasse</strong><button type="button" id="close" class="fz-bouton fz-fermer">Fermer</button></div>
<div class="fz-corps">
<div class="center"><p><label>Niveau TdP (Ponte + Couveuse + Solarium ; 0 = HB) <input id="tdp" type="number" min="0" value="0"></label></p>
<p><button type="button" id="levels" class="fz-bouton">Relire mes niveaux</button> <small id="status"></small></p></div>
<div id="input"><div class="fz-actions"><button type="button" id="go" class="fz-bouton">Analyser le texte</button></div>
<textarea id="text" class="fz-saisie" placeholder="Collez ici un ou plusieurs rapports de chasse…"></textarea></div>
<div id="out"></div>
<div id="after" class="fz-actions" hidden><button type="button" id="edit" class="fz-bouton">Modifier la saisie</button><button type="button" id="clear" class="fz-bouton">Nouvelle analyse</button></div>
</div></section>`;
        const $ = id => root.getElementById(id);
        const f = n => Math.round(n).toLocaleString('fr-FR');
        const signed = n => (n > 0 ? '+' : '') + f(n);
        const colored = n => n ? `<span class="${n > 0 ? 'pos' : 'neg'}">${signed(n)}</span>` : signed(n);
        const card = (label, value) => `<div class="fz-carte"><span>${label}</span><strong>${value}</strong></div>`;
        const table = rows => `<div class="wrap"><table>${rows.map((r, j) => `<tr>${r.map(c => j ? `<td>${c}</td>` : `<th>${c}</th>`).join('')}</tr>`).join('')}</table></div>`;
        function time(s) {
            s = Math.round(s);
            return `${f(Math.floor(s / 86400))} j ${Math.floor(s % 86400 / 3600)} h ${Math.floor(s % 3600 / 60)} min`;
        }
        function summary(list, tdp, allFood = []) {
            const add = k => UNITS.map((_, i) => sum(list.map(r => r[k][i])));
            const start = add('start'), lost = add('lost'), end = add('end');
            const n = sum(start), dead = sum(lost);
            const bilan = [
                ['Fourmis envoyées', f(n)], ['Fourmis perdues', f(dead)],
                ['Ennemis tués', f(sum(list.map(r => r.enemies)))], ['Montées d’XP', f(sum(list.flatMap(r => r.xp.map(x => x.n))))],
                ['Terrain conquis (cm²)', f(sum(list.map(r => r.cm)))], ['Nourriture', allFood.length > list.filter(r => !r.noFood).length ? f(sum(allFood)) : list.every(r => r.noFood) ? 'Non trouvée dans le texte' : f(sum(list.map(r => r.food))) + (list.some(r => r.noFood) ? ' (partiel)' : '')],
                ['Temps de ponte perdu', time(total(lost, 4) * Math.pow(0.9, tdp))]];
            const rows = [['Évolution nette (HB)', 'Valeur']];
            for (const [label, col] of [['Vie', 1], ['Attaque', 2], ['Défense', 3]]) {
                const before = total(start, col), diff = total(end, col) - before;
                rows.push([label, colored(diff)]);
            }
            const units = [['Unité', 'Envoyées', 'Perdues', 'Après chasse', 'Évolution']];
            UNITS.forEach((u, i) => { if (start[i] || end[i]) units.push([u[0], f(start[i]), f(lost[i]), f(end[i]), signed(end[i] - start[i])]); });
            const cards = items => `<div class="fz-cartes cartes3">${items.map(x => card(...x)).join('')}</div>`;
            return cards(bilan) + table(rows) + table(units);
        }
        $('go').onclick = () => {
            const { ok, errors, found, announced, allFood } = analyseAll($('text').value);
            const out = $('out');
            const done = ok.length > 0;
            $('input').hidden = done; $('after').hidden = !done;
            if (!ok.length) { out.innerHTML = '<p class="fz-alerte">Aucune chasse reconnue.</p><p id="err"></p>'; $('err').textContent = errors.join(' ; '); return; }
            const tdp = Math.max(0, Number($('tdp').value) || 0);
            const best = ok.reduce((a, b) => b.lostLife > a.lostLife ? b : a);
            out.innerHTML =
                (announced && announced !== found ? `<p class="fz-alerte center">Le titre annonce ${f(announced)} expéditions mais le texte en contient ${found} : bilan partiel.</p>` : '') +
                '<p class="fz-alerte" id="err"></p>' +
                `<div class="bloc"><b>${ok.length} chasse(s) analysée(s)</b><br>Niveaux estimés d’après les rapports : Armes <b>${best.weapons ?? 'inconnu'}</b>, Bouclier <b>${best.shield ?? 'inconnu'}</b></div>` +
                summary(ok, tdp, allFood) +
                ok.map(r => `<details class="fz-detail fz-succes"><summary><strong>Chasse ${r.id}</strong> : ${f(r.killed)} fourmis perdues, ${r.noFood ? 'nourriture non trouvée' : f(r.food) + ' de nourriture'}</summary><div class="interieur">${summary([r], tdp)}</div></details>`).join('');
            $('err').textContent = errors.join(' ; ');
        };
        function showInput() { $('input').hidden = false; $('after').hidden = true; }
        $('edit').onclick = showInput;
        $('clear').onclick = () => { $('text').value = ''; $('out').innerHTML = ''; showInput(); };
        async function readLevels(url, indexes) {
            const res = await fetch(url, { credentials: 'same-origin' });
            if (!res.ok) throw new Error();
            const rows = new DOMParser().parseFromString(await res.text(), 'text/html').querySelectorAll('.ligneAmelioration');
            return indexes.map(i => {
                const m = rows[i]?.querySelector('.niveau_amelioration')?.textContent.match(/\d+/);
                if (!m) throw new Error();
                return Number(m[0]);
            });
        }
        let reading = null;
        function readTdp() {
            if (!reading) reading = (async () => {
                $('status').textContent = 'Lecture des niveaux…';
                try {
                    const [[ponte], [couveuse, solarium]] = await Promise.all([
                        readLevels('/laboratoire.php', [0]), readLevels('/construction.php', [3, 4])]);
                    const tdp = ponte + couveuse + solarium;
                    $('tdp').value = tdp;
                    $('status').textContent = `Ponte ${ponte} + Couveuse ${couveuse} + Solarium ${solarium} = ${tdp}`;
                    if ($('out').innerHTML) $('go').click();
                } catch (e) {
                    $('status').textContent = 'Lecture impossible : vérifie que tu es connecté, ou saisis le total à la main.';
                } finally { reading = null; }
            })();
        }
        $('levels').onclick = readTdp;
        let loaded = false;
        const panel = root.querySelector('.app');
        function openPanel() {
            panel.style.display = 'flex';
            if (!loaded) { loaded = true; readTdp(); }
        }
        $('close').onclick = () => { panel.style.display = 'none'; };

        function boxOf(row) {
            for (let el = row.nextElementSibling; el && !el.querySelector('.td_objet'); el = el.nextElementSibling) {
                const box = el.matches('.contenu_conversation') ? el : el.querySelector('.contenu_conversation');
                if (box) return box;
            }
            return null;
        }
        const countOf = box => box ? box.querySelectorAll('.message').length : 0;
        function textOf(el) {
            const copy = el.cloneNode(true);
            copy.querySelectorAll('script, style, textarea').forEach(x => x.remove());
            copy.querySelectorAll('br').forEach(x => x.replaceWith('\n'));
            copy.querySelectorAll('tr, div, p, li').forEach(x => x.append('\n'));
            return copy.textContent;
        }
        const sleep = ms => new Promise(done => setTimeout(done, ms));
        async function waitFor(test, ms = 8000) {
            for (let t = 0; t < ms; t += 200) { if (test()) return true; await sleep(200); }
            return false;
        }
        function previousLink(box) {
            return [...box.querySelectorAll('*')].reverse()
                .find(x => /^\s*voir les messages pr[ée]c[ée]dents\s*$/i.test(x.textContent) && !x.closest('[style*="display: none"]'));
        }
        let busy = false;
        async function analyseRow(cell) {
            if (busy) return;
            busy = true;
            try {
                openPanel();
                showInput();
                $('text').value = '';
                $('out').innerHTML = '<p>Ouverture du message…</p>';
                const row = cell.closest('tr') || cell.parentElement;
                if (!countOf(boxOf(row))) (cell.querySelector('a, [onclick]') || cell).click();
                if (!await waitFor(() => countOf(boxOf(row)))) {
                    $('out').innerHTML = '<p class="fz-alerte">Le message ne s’est pas chargé. Ouvre-le à la main, puis reclique sur le bouton.</p>';
                    return;
                }
                await sleep(500);
                for (let i = 0; i < 40; i++) {
                    const box = boxOf(row), link = box && previousLink(box), before = countOf(box);
                    if (!link) break;
                    $('out').innerHTML = `<p>Chargement des chasses… (${before})</p>`;
                    link.click();
                    if (!await waitFor(() => countOf(boxOf(row)) > before, 5000)) break;
                    await sleep(500);
                }
                const title = cell.cloneNode(true);
                title.querySelectorAll('.chasse-btn').forEach(x => x.remove());
                $('text').value = title.textContent.trim() + '\n' + textOf(boxOf(row));
                $('go').click();
            } finally { busy = false; }
        }
        function addButtons() {
            for (const cell of document.querySelectorAll('.td_objet')) {
                if (cell.querySelector('.chasse-btn') || !/chasseuses ont conquis/i.test(cell.textContent)) continue;
                const button = document.createElement('button');
                button.type = 'button';
                button.className = 'chasse-btn';
                button.textContent = 'Analyser la chasse';
                button.style.cssText = 'margin-left:8px;padding:3px 10px;background:linear-gradient(180deg,#f5d99b,#c99b4e);color:#38240e;border:1px solid #88602c;border-radius:8px;cursor:pointer;font:600 12px Arial,sans-serif';
                button.addEventListener('click', e => { e.preventDefault(); e.stopPropagation(); analyseRow(cell); });
                cell.append(button);
            }
        }
        new MutationObserver(addButtons).observe(document.body, { childList: true, subtree: true });
        addButtons();
    }
}
