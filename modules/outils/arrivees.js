class Arrivees {
    static init() {
        "use strict";

        const PSEUDO = () => document.querySelector("#pseudo")?.textContent.trim() || "";
        const CLE = () => "fz_attaques_v2:" + PSEUDO();
        const MOIS = ["janv.", "févr.", "mars", "avr.", "mai", "juin", "juil.", "août", "sept.", "oct.", "nov.", "déc."];
        const EXPIRATION_ATTENTE = 6 * 3600 * 1000;
        const CONSERVATION_ABSENTES = 24 * 3600 * 1000;

        const p2 = (n) => String(n).padStart(2, "0");
        const norm = (s) => String(s || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/\s+/g, " ").trim().toLowerCase();
        const hhmm = (d) => p2(d.getHours()) + "h" + p2(d.getMinutes());
        const dateLongue = (d) => d.getDate() + " " + MOIS[d.getMonth()] + " à " + hhmm(d) + "m" + p2(d.getSeconds()) + "s";
        // Heure seule si c'est aujourd'hui, sinon avec la date.
        const court = (d) => (d.toDateString() === new Date().toDateString() ? "" : d.getDate() + "/" + p2(d.getMonth() + 1) + " ") + hhmm(d) + "m" + p2(d.getSeconds()) + "s";
        const heureRC = (d) => { const r = new Date(d.getTime() + 60000); r.setSeconds(0, 0); return r; };

        function lireEtat() {
            try {
                const e = JSON.parse(localStorage.getItem(CLE()));
                return { attente: Array.isArray(e?.attente) ? e.attente : [], ids: e?.ids && typeof e.ids === "object" ? e.ids : {} };
            } catch (e) { return { attente: [], ids: {} }; }
        }
        function ecrireEtat(etat) {
            try { localStorage.setItem(CLE(), JSON.stringify(etat)); } catch (e) { }
        }

        function libelleLieu(valeur, formulaire) {
            const champ = (formulaire || document).querySelector("[name='lieu'], #lieu");
            const select = champ && champ.tagName === "SELECT" ? champ : document.getElementById("lieu");
            const option = select && [...select.options].find((o) => o.value === String(valeur));
            if (option) return option.textContent.trim();
            return { "1": "Terrain de chasse", "2": "Fourmilière", "3": "Loge impériale" }[String(valeur)] || "Lieu " + valeur;
        }
        function enregistrerEnvoi(cible, valeurLieu, formulaire) {
            if (!cible || valeurLieu === null || valeurLieu === undefined || valeurLieu === "") return;
            const etat = lireEtat();
            const limite = Date.now() - EXPIRATION_ATTENTE;
            etat.attente = etat.attente.filter((r) => r.t > limite);
            etat.attente.push({ cible: norm(cible), t: Date.now(), lieu: libelleLieu(valeurLieu, formulaire) });
            ecrireEtat(etat);
        }

        // Flood : un seul clic sur le bouton vaut pour toutes les attaques sur la cible.
        let dernierFlood = 0;
        function capterFlood(e) {
            const bouton = e.target?.closest?.("#fz_lanceFlood");
            if (!bouton || Date.now() - dernierFlood < 1000) return;
            const form = bouton.closest("form") || document.getElementById("formulaireChoixArmee") || document;
            const champLieu = form.querySelector("#lieu, [name='lieu']") || document.getElementById("lieu");
            const champCible = form.querySelector("input[name='pseudoCible'], #pseudoCible") || document.querySelector("input[name='pseudoCible'], #pseudoCible");
            let cible = champCible?.value.trim() || new URLSearchParams(location.search).get("Attaquer") || "";
            if (!cible) cible = /attaquer\s+(.+?)\s*!?\s*$/i.exec(document.querySelector("#centre h1, #centre h2")?.textContent || "")?.[1] || "";
            if (!cible || !champLieu || champLieu.value === "") return;
            dernierFlood = Date.now();
            const etat = lireEtat();
            etat.attente = etat.attente.filter((r) => r.t > Date.now() - EXPIRATION_ATTENTE && !(r.flood && r.cible === norm(cible)));
            etat.attente.push({ cible: norm(cible), t: Date.now(), lieu: libelleLieu(champLieu.value, form), flood: true });
            ecrireEtat(etat);
        }
        document.addEventListener("pointerdown", capterFlood, true);
        document.addEventListener("click", capterFlood, true);

        const fetchOrigine = window.fetch;
        if (typeof fetchOrigine === "function") {
            window.fetch = function (entree, options) {
                const promesse = fetchOrigine.apply(this, arguments);
                try {
                    const url = typeof entree === "string" ? entree : (entree && entree.url) || "";
                    const corps = options && typeof options.body === "string" ? options.body : "";
                    if (/ennemie\.php\?Attaquer=/i.test(url) && /(^|&)ChoixArmee=/.test(corps)) {
                        const p = new URLSearchParams(corps);
                        const cible = p.get("pseudoCible"), lieu = p.get("lieu");
                        promesse.then((r) => r.clone().text()).then((html) => {
                            if (html.includes("Vos troupes sont en marche")) enregistrerEnvoi(cible, lieu);
                        }).catch(() => { });
                    }
                } catch (e) { }
                return promesse;
            };
        }
        document.addEventListener("submit", (e) => {
            const f = e.target;
            if (!f || !f.querySelector) return;
            const cible = f.querySelector("input[name='pseudoCible']");
            const lieu = f.querySelector("[name='lieu']");
            if (cible && lieu) enregistrerEnvoi(cible.value, lieu.value, f);
        }, true);

        function secondesTexte(texte) {
            const u = { j: 86400, h: 3600, m: 60, s: 1 };
            let total = 0, m;
            const re = /(\d+)\s*(jours?|j|heures?|h|minutes?|min|secondes?|sec|s)\b/gi;
            while ((m = re.exec(texte))) total += Number(m[1]) * u[m[2][0].toLowerCase()];
            return total;
        }
        function trouverReste(elt) {
            const voisins = [];
            for (let n = elt.nextSibling, k = 0; n && k < 4; n = n.nextSibling, k++) voisins.push(n);
            const parent = elt.parentElement;
            if (parent) for (let n = parent.nextSibling, k = 0; n && k < 4; n = n.nextSibling, k++) voisins.push(n);
            for (const n of voisins) {
                const m = (n.textContent || "").match(/\(\s*(\d{1,9})\s*,/);
                if (m) return { reste: Number(m[1]), ancre: n };
            }
            const t = secondesTexte(elt.textContent);
            return t ? { reste: t, ancre: elt } : null;
        }
        function inserer(ancre, texte, titre) {
            const s = document.createElement("span");
            s.className = "fz-info-arrivee";
            s.style.cssText = "font-weight:normal;color:#7a3b00;font-size:10px;opacity:.85";
            s.textContent = texte;
            if (titre) s.title = titre;
            ancre.parentNode.insertBefore(s, ancre.nextSibling);
        }

        function elementPrecedent(span) {
            let n = span;
            for (let k = 0; n && k < 3 && n.id !== "centre"; k++, n = n.parentElement) {
                if (n.previousElementSibling && n.previousElementSibling.nodeName !== "BR") return n.previousElementSibling;
            }
            return null;
        }

        function traiterAttaques() {
            const spans = [...document.querySelectorAll("span[id^='attaque_']")].filter((s) => !s.dataset.fzInfo);
            if (!spans.length) return;
            const toutes = [...document.querySelectorAll("span[id^='attaque_']")].map((s) => s.id);
            const etat = lireEtat();
            const attaques = spans.map((span) => {
                const prev = elementPrecedent(span);
                const normale = !!(prev && (prev.matches("a") || prev.querySelector("a")));
                const cible = prev ? norm(prev.textContent.replace(/\s*\(.*$/s, "")) : "";
                return { span, id: span.id, normale, cible, lecture: trouverReste(span) };
            });

            const nouvelles = attaques.filter((a) => a.normale && a.cible && a.lecture && !etat.ids[a.id]);
            const parCible = new Map();
            nouvelles.forEach((a) => { if (!parCible.has(a.cible)) parCible.set(a.cible, []); parCible.get(a.cible).push(a); });
            for (const [cible, liste] of parCible) {
                liste.sort((a, b) => (Number(a.id.replace(/\D/g, "")) - Number(b.id.replace(/\D/g, ""))) || (a.lecture.reste - b.lecture.reste));
                const envois = etat.attente.filter((r) => r.cible === cible && !r.flood).sort((a, b) => a.t - b.t);
                const flood = etat.attente.find((r) => r.cible === cible && r.flood && (!r.fin || r.fin > Date.now()));
                const retenus = envois.slice(-liste.length);
                const decalage = liste.length - retenus.length;
                liste.forEach((a, j) => {
                    const r = retenus[j - decalage];
                    if (r) etat.ids[a.id] = { lieu: r.lieu, vu: Date.now() };
                    else if (flood) {
                        etat.ids[a.id] = { lieu: flood.lieu, vu: Date.now() };
                        flood.fin = flood.fin || Date.now() + 60 * 1000;
                    }
                });
                if (retenus.length) {
                    const dernier = retenus[retenus.length - 1].t;
                    etat.attente = etat.attente.filter((r) => r.flood || !(r.cible === cible && r.t <= dernier));
                }
            }
            for (const id of Object.keys(etat.ids)) {
                if (toutes.includes(id)) etat.ids[id].vu = Date.now();
                else if (Date.now() - (etat.ids[id].vu || 0) > CONSERVATION_ABSENTES) delete etat.ids[id];
            }
            ecrireEtat(etat);

            for (const a of attaques) {
                a.span.dataset.fzInfo = "1";
                if (!a.lecture) continue;
                const arrivee = new Date(Date.now() + a.lecture.reste * 1000);
                const lieu = etat.ids[a.id]?.lieu;
                inserer(a.lecture.ancre,
                    " " + (lieu ? "[" + lieu + "] " : "") + court(arrivee) + " · RC " + hhmm(heureRC(arrivee)),
                    lieu ? "Lieu enregistré à l'envoi" : "Lieu inconnu (attaque envoyée avant l'installation du script ou depuis un autre appareil)");
            }
        }

        function traiterChasses() {
            document.querySelectorAll("span[id^='chasse_']").forEach((span) => {
                if (span.dataset.fzInfo) return;
                span.dataset.fzInfo = "1";
                const lecture = trouverReste(span);
                if (!lecture) return;
                const retour = new Date(Date.now() + lecture.reste * 1000);
                inserer(lecture.ancre, " · retour " + court(retour) + " · RC " + hhmm(heureRC(retour)));
            });
        }

        function executer() {
            document.querySelectorAll(".fz-lieu-attaque").forEach((n) => n.remove());
            traiterAttaques();
            traiterChasses();
        }

        let minuteur = null;
        new MutationObserver(() => { clearTimeout(minuteur); minuteur = setTimeout(executer, 300); })
            .observe(document.body, { childList: true, subtree: true });
        executer();
    }
}
