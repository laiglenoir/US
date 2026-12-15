class Previsions {
    static init() {
        "use strict";

        const MINUTE = 60000, HOUR = 3600000, DAY = 86400000;
        const HARVEST_INTERVAL = 30 * MINUTE;
        const HARVESTS_PER_DAY = 48;
        const HORIZON = 365 * DAY;
        const INCOME_MAX_AGE = 15 * MINUTE;

        const page = location.pathname.toLowerCase();
        const sur = (nom) => page.endsWith("/" + nom);

        /* ---------- Formats ---------- */
        const nombre = (v) => String(Math.round(v)).replace(/\B(?=(\d{3})+(?!\d))/g, " ");
        function entier(texte) {
            const t = texte == null ? "" : String(texte);
            const chiffres = t.replace(/\D/g, "");
            if (!chiffres) return 0;
            return /^\s*[-−]\s*\d/.test(t) ? -Number(chiffres) : Number(chiffres);
        }
        function formatDuree(ms) {
            const minutes = Math.ceil(ms / MINUTE);
            if (minutes < 60) return minutes + " min";
            if (minutes < 24 * 60) return Math.floor(minutes / 60) + " h " + String(minutes % 60).padStart(2, "0");
            const heures = Math.ceil(minutes / 60);
            if (heures > 30 * 24) return "plus de 30 j";
            return Math.floor(heures / 24) + " j " + (heures % 24) + " h";
        }
        const PARIS = new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/Paris", year: "numeric", month: "numeric", day: "numeric", hour: "numeric", minute: "numeric", weekday: "short", hourCycle: "h23" });
        const JOURS = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };
        const NOMS_JOURS = ["dim.", "lun.", "mar.", "mer.", "jeu.", "ven.", "sam."];
        function parties(date) {
            const p = Object.fromEntries(PARIS.formatToParts(date).map((x) => [x.type, x.value]));
            return { annee: +p.year, mois: +p.month, jour: +p.day, h: +p.hour, m: +p.minute, sem: JOURS[p.weekday] || 0 };
        }
        const heure = (d) => { const p = parties(d); return p.h + " h " + String(p.m).padStart(2, "0"); };
        function joursEntre(a, b) {
            const minuit = (d) => { const p = parties(d); return Date.UTC(p.annee, p.mois - 1, p.jour); };
            return Math.round((minuit(b) - minuit(a)) / DAY);
        }
        function formatFin(fin, maintenant) {
            const j = joursEntre(maintenant, fin);
            if (j === 0) return "aujourd'hui " + heure(fin);
            if (j === 1) return "demain " + heure(fin);
            if (j > 1 && j < 7) return NOMS_JOURS[parties(fin).sem] + " " + heure(fin);
            const p = parties(fin);
            return String(p.jour).padStart(2, "0") + "/" + String(p.mois).padStart(2, "0") + " " + heure(fin);
        }
        const urgence = (reste) => (reste < 6 * HOUR ? "danger" : reste < 24 * HOUR ? "warning" : "");

        /* ---------- Lecture des pages du jeu ---------- */
        function lireStock(doc) {
            const lire = (id) => { const t = doc.querySelector("#data #" + id)?.textContent.trim(); return t ? Number(t) : NaN; };
            const s = { food: lire("nb_nourriture"), materials: lire("nb_materiaux"), workers: lire("nb_ouvrieres") };
            return Object.values(s).some(Number.isNaN) ? null : s;
        }
        function secondesRestantes(doc, id) {
            const re = new RegExp("reste\\((\\d+),\\s*\"" + id + "\"\\)");
            for (const sc of doc.querySelectorAll("script")) { const m = re.exec(sc.textContent); if (m) return Number(m[1]); }
            return null;
        }
        function variableScript(doc, nom) {
            const re = new RegExp("var\\s+" + nom + "\\s*=\\s*([\\d.]+)");
            for (const sc of doc.querySelectorAll("script")) { const m = re.exec(sc.textContent); if (m) return Number(m[1]); }
            return null;
        }
        function nombreSuivi(resume, etiquette) {
            for (const strong of resume.querySelectorAll("strong")) {
                let texte = "";
                for (let n = strong.nextSibling; n && n.nodeName !== "STRONG"; n = n.nextSibling) texte += n.textContent || "";
                if (texte.includes(etiquette)) return entier(strong.textContent);
            }
            return null;
        }
        function nombrePrecede(resume, etiquette) {
            for (const strong of resume.querySelectorAll("strong")) {
                if (strong.previousSibling?.textContent?.includes(etiquette)) return entier(strong.textContent);
            }
            return null;
        }
        function lireChasses(doc, maintenant) {
            const chasses = [];
            for (const c of doc.querySelectorAll('span[id^="chasse_"]')) {
                const gain = /conquérir\s+([\d\s\u00a0\u202f]+)\s*cm/.exec(c.parentElement?.textContent || "");
                const s = secondesRestantes(doc, c.id);
                if (gain && s !== null) chasses.push({ retour: maintenant + s * 1000, gain: entier(gain[1]) });
            }
            return chasses;
        }
        function lireRevenus(doc, maintenant) {
            const resume = doc.querySelector("#nbNourriture")?.closest("p");
            const nour = doc.querySelector("#RecolteNourriture"), mat = doc.querySelector("#RecolteMateriaux");
            const recolte = secondesRestantes(doc, "retour_ouvrieres");
            if (!resume || !nour || !mat || recolte === null) return null;
            const champi = variableScript(doc, "champi") ?? nombreSuivi(resume, "champignonnière");
            const armee = nombrePrecede(resume, "consomme");
            if (champi === null || armee === null) return null;
            const choix = doc.querySelector('input[name="choixOuvriere"]:checked')?.value;
            return {
                foodWorkers: entier(nour.defaultValue), materialWorkers: entier(mat.defaultValue),
                mushroomPerDay: champi, armyPerDay: armee,
                taxRate: (variableScript(doc, "pillage") ?? variableScript(doc, "pourcentagePillage") ?? 0) / 100,
                nextHarvestAt: maintenant + recolte * 1000,
                hunts: lireChasses(doc, maintenant),
                newWorkersGoTo: choix === "nourriture" ? "food" : choix === "materiaux" ? "materials" : "none",
                lu: maintenant
            };
        }
        function lireCouts(doc) {
            return [...doc.querySelectorAll(".ligneAmelioration")].flatMap((ligne) => {
                const nom = ligne.querySelector(".desciption_amelioration h2")?.textContent.trim();
                const cellule = ligne.querySelector(".cout_amelioration");
                if (!nom || !cellule) return [];
                const montant = (sel) => entier(cellule.querySelector(sel)?.textContent);
                return [{
                    nom, cout: { food: montant(".nourriture"), materials: montant(".materiaux"), workers: montant(".ouvriere") },
                    verrouille: !!ligne.querySelector(".verificationNonOK"),
                    description: ligne.querySelector(".desciption_amelioration"), ligne
                }];
            });
        }
        function lireCapacites(doc) {
            const couts = lireCouts(doc);
            const cap = (nom) => {
                const ligne = couts.find((c) => c.nom === nom);
                const m = /Capacité actuelle\s*:\s*([\d\s\u00a0\u202f]+)/.exec(ligne?.description?.textContent || "");
                return m ? entier(m[1]) : null;
            };
            const food = cap("Entrepôt de Nourriture"), materials = cap("Entrepôt de Matériaux");
            return food === null || materials === null ? null : { food, materials };
        }

        /* ---------- Mémoire (par serveur et par joueur) ---------- */
        const pseudo = document.querySelector("#data #pseudo")?.textContent.trim() || "";
        const cle = (nom) => "fz_prev:" + location.host + ":" + pseudo + ":" + nom;
        const lireMemoire = (nom) => { try { return JSON.parse(localStorage.getItem(cle(nom))); } catch (e) { return null; } };
        const ecrireMemoire = (nom, v) => { try { localStorage.setItem(cle(nom), JSON.stringify(v)); } catch (e) { } };

        async function chargerDoc(url) {
            const r = await fetch(url, { credentials: "same-origin" });
            if (!r.ok) throw new Error("statut " + r.status);
            return new DOMParser().parseFromString(await r.text(), "text/html");
        }
        async function chargerRevenus(maintenant) {
            if (document.querySelector("#RecolteNourriture")) {
                const r = lireRevenus(document, maintenant);
                if (r) { ecrireMemoire("revenus", r); return r; }
            }
            const memo = lireMemoire("revenus");
            if (memo && maintenant - memo.lu < INCOME_MAX_AGE) return memo;
            try {
                const r = lireRevenus(await chargerDoc("/Ressources.php"), maintenant);
                if (r) { ecrireMemoire("revenus", r); return r; }
            } catch (e) { }
            return memo;
        }
        async function chargerCapacites(rafraichir) {
            if (sur("construction.php")) {
                const c = lireCapacites(document);
                if (c) { ecrireMemoire("capacites", c); return c; }
            }
            if (rafraichir) {
                try {
                    const c = lireCapacites(await chargerDoc("/construction.php"));
                    if (c) { ecrireMemoire("capacites", c); return c; }
                } catch (e) { }
            }
            return lireMemoire("capacites");
        }

        /* ---------- Moteur de prévision ---------- */
        function* segments(etat, t0) {
            const garde = 1 - etat.taxRate;
            const tauxNourriture = (etat.mushroomPerDay * garde - etat.armyPerDay) / DAY;
            const capN = etat.capacites?.food ?? Infinity, capM = etat.capacites?.materials ?? Infinity;
            const chasses = [...etat.hunts].sort((a, b) => a.retour - b.retour);
            let { food, materials, foodWorkers, materialWorkers } = etat;
            let oisives = Math.max(0, etat.workers - foodWorkers - materialWorkers);
            let t = t0;
            const horizon = t + HORIZON;
            let recolte = etat.nextHarvestAt;
            while (recolte < t) recolte += HARVEST_INTERVAL;
            const embaucher = (gain) => {
                const n = Math.min(gain, oisives);
                oisives -= n;
                if (etat.newWorkersGoTo === "food") foodWorkers += n;
                if (etat.newWorkersGoTo === "materials") materialWorkers += n;
            };
            while (chasses[0] && chasses[0].retour < t) embaucher(chasses.shift().gain);
            while (t < horizon) {
                const chasse = chasses[0];
                const fin = Math.min(recolte, chasse ? chasse.retour : Infinity);
                yield { debut: t, fin, food, materials, tauxNourriture, capN, capM };
                food = Math.min(capN, Math.max(0, food + tauxNourriture * (fin - t)));
                t = fin;
                if (chasse && chasse.retour === t) embaucher(chasses.shift().gain);
                if (recolte === t) {
                    food = Math.min(capN, food + foodWorkers * garde);
                    materials = Math.min(capM, materials + materialWorkers * garde);
                    recolte += HARVEST_INTERVAL;
                }
            }
        }
        function quandPayer(etat, cout, t0) {
            if (cout.workers > etat.workers) return { type: "workers", manque: cout.workers - etat.workers };
            for (const r of ["food", "materials"]) {
                const cap = etat.capacites?.[r];
                if (cap !== undefined && cap !== null && cout[r] > cap) return { type: "warehouse", capacite: cap };
            }
            if (etat.food >= cout.food && etat.materials >= cout.materials) return { type: "now" };
            for (const s of segments(etat, t0)) {
                if (s.materials < cout.materials) continue;
                if (s.food >= cout.food) return { type: "at", at: s.debut };
                if (s.tauxNourriture > 0) {
                    const atteint = s.debut + (cout.food - s.food) / s.tauxNourriture;
                    if (atteint < s.fin) return { type: "at", at: atteint };
                }
            }
            return { type: "never" };
        }
        function perspectives(etat, t0) {
            const res = { famine: null, nourriturePleine: null, materiauxPleins: null };
            for (const s of segments(etat, t0)) {
                if (!res.famine && s.tauxNourriture < 0) {
                    const vide = s.debut + s.food / -s.tauxNourriture;
                    if (vide < s.fin) res.famine = vide;
                }
                if (!res.nourriturePleine && Number.isFinite(s.capN)) {
                    if (s.food >= s.capN) res.nourriturePleine = s.debut;
                    else if (s.tauxNourriture > 0) {
                        const plein = s.debut + (s.capN - s.food) / s.tauxNourriture;
                        if (plein < s.fin) res.nourriturePleine = plein;
                    }
                }
                if (!res.materiauxPleins && s.materials >= s.capM) res.materiauxPleins = s.debut;
                if (res.famine && res.nourriturePleine && res.materiauxPleins) break;
            }
            return res;
        }
        function soldeJournalier(etat) {
            const garde = 1 - etat.taxRate;
            return {
                food: (etat.foodWorkers * HARVESTS_PER_DAY + etat.mushroomPerDay) * garde - etat.armyPerDay,
                materials: etat.materialWorkers * HARVESTS_PER_DAY * garde
            };
        }

        /* ---------- Affichage ---------- */
        const style = document.createElement("style");
        style.textContent = `
        .fz-prev-badge{font-size:11px;line-height:1.3;margin-top:2px;color:inherit;opacity:.95}
        .fz-prev-badge.warning{color:#c76b00;font-weight:bold}
        .fz-prev-badge.danger{color:#cc0000;font-weight:bold}
        .fz-prev-ligne{margin-top:4px;font-size:.9em;color:#7a3b00;font-weight:bold}
    `;
        document.head.appendChild(style);

        const signe = (v) => (v < 0 ? "−" : "+") + nombre(Math.abs(v));
        function badge(texte, titre, classe) {
            const d = document.createElement("div");
            d.className = "fz-prev-badge" + (classe ? " " + classe : "");
            d.textContent = texte;
            if (titre) d.title = titre;
            return d;
        }
        function dessinerEntete(etat, calcul, maintenant) {
            document.querySelectorAll(".fz-prev-badge").forEach((n) => n.remove());
            const alerte = (libelle, quand) => {
                const reste = Math.max(0, quand - maintenant);
                return badge(libelle + " " + formatDuree(reste), formatFin(new Date(quand), new Date(maintenant)), urgence(reste));
            };
            const detail = [
                "Nourriture par jour : " + signe(soldeJournalier(etat).food),
                "Récolte " + signe(etat.foodWorkers * HARVESTS_PER_DAY) + ", champignonnière " + signe(etat.mushroomPerDay) + ", armée " + signe(-etat.armyPerDay)
            ];
            if (!etat.capacites) detail.push("Capacité des entrepôts inconnue : ouvrez Construction pour être prévenu d'un entrepôt plein");
            for (const c of etat.hunts) if (c.retour > maintenant) detail.push("Chasse de retour " + formatFin(new Date(c.retour), new Date(maintenant)) + " : +" + nombre(c.gain) + " cm²");

            const celluleN = document.querySelector("#boiteInfo .jauge_nourriture")?.closest("td.tooltip_boite_info");
            if (celluleN) {
                const proche = (t) => t !== null && t - maintenant <= 30 * DAY;
                const b = proche(calcul.famine) ? alerte("Famine dans", calcul.famine)
                    : proche(calcul.nourriturePleine) ? alerte("Entrepôt plein dans", calcul.nourriturePleine)
                        : badge(signe(soldeJournalier(etat).food) + " / jour");
                b.title = detail.join("\n");
                celluleN.append(b);
            }
            const celluleM = document.querySelector("#boiteInfo .jauge_materiaux")?.closest("td.tooltip_boite_info");
            if (celluleM && calcul.materiauxPleins !== null && calcul.materiauxPleins - maintenant <= 30 * DAY) celluleM.append(alerte("Entrepôt plein dans", calcul.materiauxPleins));
        }
        function dessinerCouts(etat, calculs, maintenant) {
            document.querySelectorAll(".fz-prev-ligne").forEach((n) => n.remove());
            const NOMS = { food: "nourriture", materials: "matériaux" };
            for (const { cout, verrouille, description, ligne } of calculs) {
                if (verrouille || !description) continue;
                const a = ligne.__fzPrev;
                if (!a) continue;
                let texte = null;
                const horlogeJeu = !!ligne.querySelector('.cout_amelioration img[src$="horloge.png"]');
                if (a.type === "workers") texte = "Il manque " + nombre(a.manque) + " ouvrières";
                else if (a.type === "warehouse") texte = "Entrepôt trop petit (capacité " + nombre(a.capacite) + ")";
                else if (a.type === "never") texte = "Jamais au rythme actuel";
                else if (a.type === "at") {
                    const reste = Math.max(0, a.at - maintenant);
                    const quand = horlogeJeu ? formatFin(new Date(a.at), new Date(maintenant))
                        : "dans " + formatDuree(reste) + " (" + formatFin(new Date(a.at), new Date(maintenant)) + ")";
                    const manque = ["food", "materials"].filter((r) => cout[r] > etat[r])
                        .map((r) => nombre(Math.ceil(cout[r] - etat[r])) + " " + NOMS[r]);
                    texte = "⏳ Disponible " + quand + (manque.length ? " · manque " + manque.join(", ") : "");
                }
                if (!texte) continue;
                const d = document.createElement("div");
                d.className = "fz-prev-ligne";
                d.title = "Estimation d'après les récoltes, la champignonnière et l'armée";
                d.textContent = texte;
                description.append(d);
            }
        }

        /* ---------- Ressources : ouvrières sur 100 % du terrain ---------- */
        const DELAI_VALIDATION = 1000;
        const AUTO_VALIDER = !lireDesactives()["AUTO-OUVRIERES"]; // réglable dans « Outils »
        function ajusterOuvrieres(stock) {
            const nour = document.querySelector("#RecolteNourriture"), mat = document.querySelector("#RecolteMateriaux");
            if (!nour || !mat) return;
            const m = /travaillent sur\s*([\d\s\u00a0\u202f]+)\s*cm/i.exec(document.body.textContent);
            if (!m) return;
            const terrain = entier(m[1]);
            const cible = Math.max(0, Math.min(terrain, stock.workers) - entier(nour.value));
            if (!terrain || entier(mat.value) === cible) return;
            const remplir = () => {
                mat.value = String(cible);
                for (const type of ["focus", "keydown", "input", "keyup", "change", "blur"]) mat.dispatchEvent(new Event(type, { bubbles: true }));
                mat.value = String(cible);
            };
            remplir();
            if (!AUTO_VALIDER) return;
            const cleAuto = cle("auto_ouvrieres");
            try {
                const dernier = JSON.parse(sessionStorage.getItem(cleAuto));
                if (dernier && dernier.cible === cible && Date.now() - dernier.t < 10000) return;
                sessionStorage.setItem(cleAuto, JSON.stringify({ cible, t: Date.now() }));
            } catch (e) { }
            setTimeout(() => {
                remplir();
                const racine = mat.form || mat.closest("form") || mat.parentElement?.parentElement || document;
                const bouton = [...racine.querySelectorAll('input[type="submit"], input[type="button"], button, a, [onclick]')]
                    .find((b) => /valider/i.test((b.value || "") + " " + b.textContent))
                    || racine.querySelector('input[type="submit"], button[type="submit"]');
                if (bouton) bouton.click();
            }, DELAI_VALIDATION);
        }

        /* ---------- Bandeau « Compte + » : le descendre pour ne plus cacher l'en-tête ---------- */
        const DECALAGE_COMPTE_PLUS = 22;
        function decalerComptePlus() {
            if (!DECALAGE_COMPTE_PLUS) return;
            const boite = document.querySelector("#boiteInfo");
            if (!boite) return;
            const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
            for (let n = w.nextNode(); n; n = w.nextNode()) {
                if (!/^\s*Compte \+\s*$/.test(n.nodeValue)) continue;
                let el = n.parentElement;
                while (el.parentElement && el.parentElement !== document.body && !el.parentElement.contains(boite)) el = el.parentElement;
                if (el.contains(boite) || el.dataset.fzDecale) return;
                el.dataset.fzDecale = "1";
                const t = getComputedStyle(el).transform;
                el.style.transform = (t && t !== "none" ? t + " " : "") + "translateY(" + DECALAGE_COMPTE_PLUS + "px)";
                return;
            }
        }

        async function demarrer() {
            decalerComptePlus();
            const stock = lireStock(document);
            if (!stock) return;
            if (sur("ressources.php")) ajusterOuvrieres(stock);
            const lecture = Date.now();
            const revenus = await chargerRevenus(lecture);
            if (!revenus) return;
            const capacites = await chargerCapacites(sur("laboratoire.php"));
            const etat = { ...revenus, ...stock, capacites };
            const calcul = perspectives(etat, lecture);

            const couts = (sur("construction.php") || sur("laboratoire.php")) ? lireCouts(document) : [];
            for (const c of couts) if (!c.verrouille) c.ligne.__fzPrev = quandPayer(etat, c.cout, lecture);

            const rafraichir = () => {
                decalerComptePlus();
                const maintenant = Date.now();
                dessinerEntete(etat, calcul, maintenant);
                if (couts.length) dessinerCouts(etat, couts, maintenant);
            };
            rafraichir();
            setInterval(rafraichir, 30000);
        }
        demarrer().catch(() => { });
    }
}
