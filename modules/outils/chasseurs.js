class Chasseurs {
    static init() {
        if (location.hostname !== 's1.fourmizzz.fr') return;
        const CLE_SUJET = 'fz_chasseurs_sujet:' + Commun.alliance;
        let ID_SUJET = '404937';
        try { ID_SUJET = localStorage.getItem(CLE_SUJET) || ID_SUJET; } catch (_) { }
        const COULEUR_ROUGE = "rgba(220, 60, 60, 0.45)";
        const COULEUR_VERT = "rgba(60, 180, 75, 0.45)";
        const TOUJOURS = false;
        class AnalyseChasseurs {
            static analyser(texte) {
                const res = { file: [], retours: [] };
                const vus = { file: new Set(), retours: new Set() };
                let section = 'file';
                for (const ligne of String(texte).split(/\r?\n/)) {
                    if (/retours?\s+post/i.test(Commun.norm(ligne))) { section = 'retours'; continue; }
                    if (/historique/i.test(Commun.norm(ligne))) { section = 'historique'; continue; }
                    const entree = ChaineTdc.entree(ligne);
                    if (!entree || !res[section] || vus[section].has(entree.cle)) continue;
                    vus[section].add(entree.cle);
                    res[section].push({ pseudo: entree.pseudo, fleche: entree.fleche });
                }
                return res;
            }
            static classer(donnees, moi) { var rouge = {}, vert = {}, rangs = {}, numero = 0, me = String(moi).trim().toLowerCase(); donnees.retours.forEach(function (j) { rouge[j.pseudo.toLowerCase()] = true; }); var idx = -1; donnees.file.forEach(function (j, i) { if (idx < 0 && j.pseudo.toLowerCase() == me) idx = i; }); var fin = idx >= 0 ? idx : donnees.file.length; donnees.file.slice(0, fin).forEach(function (j) { var p = j.pseudo.toLowerCase(); if (j.fleche && !rouge[p] && !vert[p]) { vert[p] = true; rangs[p] = ++numero; } }); return { rouge: rouge, vert: vert, rangs: rangs, trouve: idx >= 0 }; }
        }
        const analyser = AnalyseChasseurs.analyser.bind(AnalyseChasseurs);
        const classer = AnalyseChasseurs.classer.bind(AnalyseChasseurs);
        const MOI = Commun.pseudo;
        if (!MOI) return;
        const nombre = Commun.nombre;
        Boutons.ajouter('fz_boutonChasseurs', 'Chasseurs', null, 'alliance.php?Membres#chasseurs');
        if (location.pathname !== "/alliance.php" || location.search.indexOf("Membres") < 0) return;
        const configurer = document.createElement('button');
        configurer.type = 'button';
        configurer.textContent = 'Configurer le sujet Chasseurs';
        configurer.style.cssText = 'display:block;margin:6px auto;cursor:pointer';
        configurer.onclick = () => {
            const id = (prompt('Numéro du sujet Chasseurs', ID_SUJET) || '').trim();
            if (!/^\d+$/.test(id)) return;
            try { localStorage.setItem(CLE_SUJET, id); } catch (_) { }
            location.hash = 'chasseurs';
            location.reload();
        };
        if (location.hash === '#chasseurs') (document.getElementById('tabMembresAlliance')?.parentElement || document.body).prepend(configurer);
        function actif() { return TOUJOURS || location.hash === "#chasseurs"; }
        var donnees = null, classement = null, tColor = null, requeteSujet = null;
        var IMG_ATT = "<img src='images/icone/icone_degat_attaque.gif' alt='Dégâts en attaque :' title='Dégâts en attaque :' height='18' style='vertical-align:middle'>";
        var IMG_DEF = "<img src='images/icone/icone_degat_defense.gif' alt='Dégâts en défense :' title='Dégâts en défense :' height='18' style='vertical-align:middle'>";
        function ajouterEpees() {
            var table = document.getElementById("tabMembresAlliance");
            var tdc = document.getElementById("quantite_tdc");
            if (!table || !tdc) return;
            if (Commun.comptePlus) return;
            var mien = nombre(tdc.textContent);
            if (!mien) return;
            Array.prototype.forEach.call(table.querySelectorAll("tr"), function (tr) {
                if (tr.getAttribute("data-fz-epees")) return;
                var a = tr.querySelector("a[href^='Membre.php?Pseudo=']");
                if (!a) return;
                var tdPseudo = a.closest("td");
                if (!tdPseudo) return;
                var i = tdPseudo.cellIndex;
                var tdDef = tr.cells[i + 1], tdTer = tr.cells[i + 2], tdAtt = tr.cells[i + 3];
                if (!tdDef || !tdTer || !tdAtt) return;
                tr.setAttribute("data-fz-epees", "1");
                if (a.textContent.trim().toLowerCase() == MOI.toLowerCase()) return;
                var t = nombre(tdTer.textContent);
                if (!t) return;
                if (Commun.attaqueAutorisee(mien, t) && !tdAtt.querySelector("img")) tdAtt.innerHTML = IMG_ATT;
                if (Commun.attaqueAutorisee(t, mien) && !tdDef.querySelector("img")) tdDef.innerHTML = IMG_DEF;
            });
        }
        function lireSujet() {
            if (requeteSujet) return requeteSujet;
            const corps = "xajax=callGetTopic&xajaxargs%5B%5D=" + encodeURIComponent(ID_SUJET) + "&xajaxr=" + Date.now();
            requeteSujet = fetch(location.origin + "/alliance.php?forum_menu", {
                method: "POST", credentials: "same-origin",
                headers: { "Content-Type": "application/x-www-form-urlencoded" },
                body: corps
            }).then(function (r) {
                if (!r.ok) throw new Error('HTTP ' + r.status);
                return r.text();
            }).then(function (brut) {
                var html = brut;
                try { var xml = new DOMParser().parseFromString(brut, "text/xml"); var cmds = xml.getElementsByTagName("cmd"); if (cmds.length) { html = ""; for (var i = 0; i < cmds.length; i++) html += cmds[i].textContent; } } catch (e) { }
                if (html.indexOf("Vous n'avez pas accès à ce forum.") >= 0) throw "acces";
                var doc = new DOMParser().parseFromString(html, "text/html");
                var msgs = Array.prototype.slice.call(doc.querySelectorAll(".messageForum")).reverse();
                for (var k = 0; k < msgs.length; k++) { var c = msgs[k].cloneNode(true); Array.prototype.forEach.call(c.querySelectorAll("br"), function (b) { b.replaceWith("\n"); }); Array.prototype.forEach.call(c.querySelectorAll("p,div,li"), function (b) { b.append("\n"); }); var r = analyser(c.textContent); if (r.file.length + r.retours.length > 0) return r; }
                throw "vide";
            }).finally(() => requeteSujet = null);
            return requeteSujet;
        }
        function colorier() {
            if (!donnees || !actif()) return;
            var table = document.getElementById("tabMembresAlliance");
            if (!table) return;
            const c = classement ??= classer(donnees, MOI);
            Array.prototype.forEach.call(table.querySelectorAll("tr"), function (tr) {
                var a = tr.querySelector("a[href^='Membre.php?Pseudo=']");
                if (!a) return;
                var p = a.textContent.trim().toLowerCase();
                var cellulePseudo = a.closest("td");
                if (cellulePseudo) {
                    var etiquette = cellulePseudo.querySelector(".fz_rangChasseurs");
                    var numero = c.rangs[p];
                    if (numero) { if (!etiquette) { etiquette = document.createElement("span"); etiquette.className = "fz_rangChasseurs"; cellulePseudo.insertBefore(etiquette, a); } var libelle = "[" + numero + "] "; if (etiquette.textContent !== libelle) etiquette.textContent = libelle; } else if (etiquette) { etiquette.remove(); }
                }
                var couleur = c.rouge[p] ? COULEUR_ROUGE : (c.vert[p] ? COULEUR_VERT : "");
                Array.prototype.forEach.call(tr.children, function (td) {
                    if (couleur) {
                        if (td.style.getPropertyValue("background-color") !== couleur || td.style.getPropertyPriority("background-color") !== "important") td.style.setProperty("background-color", couleur, "important");
                    } else if (td.style.getPropertyValue("background-color")) {
                        td.style.removeProperty("background-color");
                    }
                });
                var titre = c.rouge[p] ? "Rentré de chasse" : (c.vert[p] ? "Retour avant le mien" : "");
                if (tr.title !== titre) tr.title = titre;
            });
            if (!document.getElementById("fz_legendeChasseurs")) {
                var d = document.createElement("div");
                d.id = "fz_legendeChasseurs";
                d.style.cssText = "font:12px/1.3 Arial,sans-serif;font-weight:normal;text-align:left;margin:4px 0;display:flex;flex-wrap:wrap;gap:4px;justify-content:flex-start;max-width:100%;";
                var S = "font:15px/1.3 Arial,sans-serif;padding:2px 6px;border-radius:3px;";
                d.innerHTML = '<span style="background:' + COULEUR_ROUGE + ';' + S + '">Rentré de chasse</span>'
                    + '<span style="background:' + COULEUR_VERT + ';' + S + '">Retour avant le mien</span>';
                var titreMembres = Array.prototype.find.call(document.querySelectorAll(".simulateur h2"), function (h) { return h.textContent.trim().indexOf("Les membres de l") === 0; });
                if (titreMembres) titreMembres.insertAdjacentElement("afterend", d);
                else table.parentNode.insertBefore(d, table);
            }
        }
        function planifier() { clearTimeout(tColor); tColor = setTimeout(function () { ajouterEpees(); colorier(); }, 150); }
        function demarrer() { ajouterEpees(); if (!actif() || donnees || requeteSujet) { planifier(); return; } lireSujet().then(function (r) { donnees = r; classement = null; colorier(); }, function (e) { var msg = e === "acces" ? "acces refuse au sujet (verifiez ID_SUJET)" : e === "vide" ? "aucune ligne 'pseudo : N cm² le jj/mm/aa' trouvee dans le sujet" : "erreur reseau"; console.error("Chasseurs :", msg, e); alert("Chasseurs : " + msg); }); }
        new MutationObserver(mutations => {
            if (Commun.mutationConcerne(mutations, '#tabMembresAlliance, #quantite_tdc, #menuComptePlus')) planifier();
        }).observe(document.body, { childList: true, subtree: true });
        window.addEventListener("hashchange", demarrer);
        demarrer();
    }
}
