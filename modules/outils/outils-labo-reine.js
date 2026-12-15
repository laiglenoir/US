class OutilsLaboReine {
    static init(partie) {
        // Le script d'origine utilisait GM_* : même rôle avec le stockage du navigateur.
        const GM_getValue = (k, d) => { const v = localStorage.getItem(k); return v === null ? d : v; };
        const GM_setValue = (k, v) => localStorage.setItem(k, v);
        "use strict";

        const SERVEUR = location.host;
        const CLE_CACHE = `fz_conseil_labo_${SERVEUR}`;
        const DUREE_CACHE_MS = 10 * 60 * 1000;
        const DEBUG_PREFIX = "[FZ-Conseil-Labo]";
        // Optionnel : temps réel par ouvrière en secondes (ex. 2458800 / 21474836480 pour 28 j 11 h). Laisser null pour lire Reine.php.
        const TEMPS_OUVRIERE_SEC_OVERRIDE = null;

        const UNITES_REFERENCE = {
            bouclier: "jeune soldate naine",
            armeAttaque: "tank",
            armeDefense: "tueuse d'elite",
        };

        function calculerCaracteristiques(troupe, bouclier, armes) {
            const bonusVie = 1 + bouclier * 0.10;
            const bonusArmes = 1 + armes * 0.10;
            const pvBase = troupe.pv !== undefined ? troupe.pv : (troupe.vie || 0);
            const atkBase = troupe.attaque !== undefined ? troupe.attaque : (troupe.atk || 0);
            const defBase = troupe.defense !== undefined ? troupe.defense : (troupe.def || 0);

            return {
                pv: pvBase * bonusVie,
                attaque: atkBase * bonusArmes,
                defense: defBase * bonusArmes,
            };
        }

        const STATS_UNITES = {
            "ouvriere": { nom: "Ouvrière", pluriel: "Ouvrières", pv: 0, vie: 0, atk: 0, def: 0, nourriture: 5 },
            "jeune soldate naine": { nom: "Jeune Soldate Naine", pluriel: "Jeunes Soldates Naines", pv: 8, vie: 8, atk: 3, def: 2, nourriture: 16 },
            "soldate naine": { nom: "Soldate Naine", pluriel: "Soldates Naines", pv: 10, vie: 10, atk: 5, def: 4, nourriture: 20 },
            "naine d'elite": { nom: "Naine d’Elite", pluriel: "Naines d’Elite", pv: 13, vie: 13, atk: 7, def: 6, nourriture: 26 },
            "jeune soldate": { nom: "Jeune Soldate", pluriel: "Jeunes Soldates", pv: 16, vie: 16, atk: 10, def: 9, nourriture: 30 },
            "soldate": { nom: "Soldate", pluriel: "Soldates", pv: 20, vie: 20, atk: 15, def: 14, nourriture: 36 },
            "soldate d'elite": { nom: "Soldate d’élite", pluriel: "Soldates d’élite", pv: 27, vie: 27, atk: 24, def: 23, nourriture: 44 },
            "concierge": { nom: "Concierge", pluriel: "Concierges", pv: 30, vie: 30, atk: 1, def: 25, nourriture: 70 },
            "artilleuse": { nom: "Artilleuse", pluriel: "Artilleuses", pv: 10, vie: 10, atk: 30, def: 15, nourriture: 30 },
            "artilleuse d'elite": { nom: "Artilleuse d’élite", pluriel: "Artilleuses d’élite", pv: 12, vie: 12, atk: 35, def: 18, nourriture: 34 },
            "tank": { nom: "Tank", pluriel: "Tanks", pv: 35, vie: 35, atk: 55, def: 1, nourriture: 100 },
            "tueuse": { nom: "Tueuse", pluriel: "Tueuses", pv: 50, vie: 50, atk: 50, def: 50, nourriture: 80 },
            "tueuse d'elite": { nom: "Tueuse d’élite", pluriel: "Tueuses d’élite", pv: 55, vie: 55, atk: 55, def: 55, nourriture: 90 },
        };

        function log(...args) {
            try {
                console.log(DEBUG_PREFIX, ...args);
            } catch (e) { }
        }

        function warn(...args) {
            try {
                console.warn(DEBUG_PREFIX, ...args);
            } catch (e) { }
        }

        function normaliser(txt) {
            return (txt || "")
                .toLowerCase()
                .normalize("NFD")
                .replace(/[\u0300-\u036f]/g, "")
                .replace(/[’']/g, "'")
                .replace(/\s+/g, " ")
                .trim();
        }

        function extraireNombre(txt) {
            if (!txt) return 0;
            const m = String(txt).match(/\d[\d\s\u00a0\u202f.,]*/);
            if (!m) return 0;
            const clean = m[0].replace(/[^\d]/g, "");
            if (!clean) return 0;
            const val = Number(clean);
            return Number.isFinite(val) ? val : 0;
        }

        function parserDureeSecondes(txt) {
            if (!txt) return 0;
            const sTxt = String(txt).replace(/,/g, ".");
            let total = 0;

            const j = sTxt.match(/(\d+(?:\.\d+)?(?:e[+-]?\d+)?)\s*j(?:ours?)?/i);
            const h = sTxt.match(/(\d+(?:\.\d+)?(?:e[+-]?\d+)?)\s*h(?:eures?)?/i);
            const m = sTxt.match(/(\d+(?:\.\d+)?(?:e[+-]?\d+)?)\s*m(?:in(?:utes?)?)?(?![a-z])/i);
            const s = sTxt.match(/(\d+(?:\.\d+)?(?:e[+-]?\d+)?)\s*s(?:ec(?:ondes?)?)?(?![a-z])/i);

            if (j) total += parseFloat(j[1]) * 86400;
            if (h) total += parseFloat(h[1]) * 3600;
            if (m) total += parseFloat(m[1]) * 60;
            if (s) total += parseFloat(s[1]);

            if (total > 0) return total;

            const hms = sTxt.match(/\b(\d{1,3}):(\d{2})(?::(\d{2}))?\b/);
            if (hms) {
                if (hms[3] !== undefined) {
                    return (
                        parseInt(hms[1], 10) * 3600 +
                        parseInt(hms[2], 10) * 60 +
                        parseInt(hms[3], 10)
                    );
                }
                return parseInt(hms[1], 10) * 60 + parseInt(hms[2], 10);
            }

            return 0;
        }

        function fmt(n) {
            const val = Number.isFinite(n) ? Math.round(n) : 0;
            return val
                .toLocaleString("fr-FR")
                .replace(/\u202f|\s/g, "\u00a0");
        }

        function formaterDuree(sec) {
            if (!sec || sec <= 0) return "0\u00a0s";
            const totalSec = Math.round(sec);
            const jours = Math.floor(totalSec / 86400);
            const heures = Math.floor((totalSec % 86400) / 3600);
            if (jours > 0) {
                return `${jours}\u00a0j ${heures}\u00a0h`;
            }
            const minutes = Math.floor((totalSec % 3600) / 60);
            const secondes = totalSec % 60;
            if (heures > 0) {
                return `${heures}\u00a0h ${minutes}\u00a0min`;
            }
            return `${minutes}\u00a0min ${secondes}\u00a0s`;
        }

        function chargerCache() {
            try {
                const brut = GM_getValue(CLE_CACHE, "");
                return brut ? JSON.parse(brut) : {};
            } catch (e) {
                return {};
            }
        }

        function sauverCache(data) {
            try {
                GM_setValue(CLE_CACHE, JSON.stringify(data));
            } catch (e) { }
        }

        function extraireNiveauDansConteneur(conteneur, motsCles = []) {
            if (!conteneur) return null;
            const zones = [conteneur];
            if (conteneur.parentElement && conteneur.parentElement.children && conteneur.parentElement.children.length <= 6) {
                zones.push(conteneur.parentElement);
            }

            for (const z of zones) {
                const nivSpan = z.querySelector(".niveau_amelioration, [class*='niveau']");
                const textes = [];
                if (nivSpan && nivSpan.textContent) textes.push(nivSpan.textContent);
                if (z.textContent) textes.push(z.textContent);

                for (const raw of textes) {
                    const norm = normaliser(raw);
                    // Évite d'attraper le niveau cible d'une action ("construire le niveau 42" / "ameliorer au niveau 42")
                    // si une mention explicite "niveau 41" ou "actuel" est présente, ou ne garde que la première occurrence hors verbe d'action
                    const matchesNiveau = [...norm.matchAll(/\b(?:niveau|niv\.?)\s*(?:actuel\s*)?:?\s*(\d+)/gi)];
                    for (const m of matchesNiveau) {
                        const pos = m.index || 0;
                        const prefixe = norm.slice(Math.max(0, pos - 25), pos);
                        if (!/(?:construire|ameliorer|passer|prochain|suivant|futur|cible|cout)\b/.test(prefixe)) {
                            return parseInt(m[1], 10);
                        }
                    }
                    if (matchesNiveau.length > 0) {
                        return parseInt(matchesNiveau[0][1], 10);
                    }

                    for (const mc of motsCles) {
                        const mcNorm = normaliser(mc);
                        if (!mcNorm) continue;
                        const esc = mcNorm.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
                        const reAfter = new RegExp(`\b${esc}\s*(?:niveau|niv\.?)?\s*:?\s*(\d+)\b`, "i");
                        const mAfter = norm.match(reAfter);
                        if (mAfter) return parseInt(mAfter[1], 10);
                    }
                }
            }
            return null;
        }

        function extraireNiveauAmeliorationDepuisDoc(doc, motsCles) {
            if (!doc || !Array.isArray(motsCles) || !motsCles.length) return null;
            const clesNorm = motsCles.map((mc) => normaliser(mc));

            // 1. Recherche dans les lignes / blocs contenant un titre ou libellé correspondant
            const candidats = [...doc.querySelectorAll("tr.ligneAmelioration, tr, .ligneAmelioration, .amelioration, div, li, p")];
            for (const el of candidats) {
                if (el.children && el.children.length > 18) continue;
                const h2 = el.querySelector("h2, h3, h4, strong, b, a");
                const texteTitre = h2 ? h2.textContent : "";
                const titreNorm = normaliser(texteTitre);
                const texteCompletNorm = normaliser(el.textContent || "");

                const matchTitre = titreNorm && clesNorm.some((mc) => titreNorm.includes(mc));
                const matchDirect =
                    !matchTitre &&
                    el.children.length <= 6 &&
                    clesNorm.some((mc) => texteCompletNorm.includes(mc));

                if (!matchTitre && !matchDirect) continue;

                const conteneur =
                    el.closest("tr.ligneAmelioration, tr, .ligneAmelioration, .amelioration") || el;
                const niv = extraireNiveauDansConteneur(conteneur, motsCles);
                if (typeof niv === "number" && niv >= 0) return niv;
            }

            return null;
        }

        function extraireNiveauxPonteDepuisDoc(doc) {
            return {
                tdp: extraireNiveauAmeliorationDepuisDoc(doc, ["technique de ponte"]),
                couveuse: extraireNiveauAmeliorationDepuisDoc(doc, ["couveuse"]),
                solarium: extraireNiveauAmeliorationDepuisDoc(doc, ["solarium"]),
            };
        }

        function extraireNiveauTechniquePonteDepuisDoc(doc) {
            return extraireNiveauAmeliorationDepuisDoc(doc, ["technique de ponte"]);
        }

        function detecterNiveauTechniquePonte() {
            return extraireNiveauTechniquePonteDepuisDoc(document);
        }

        function trouverCleUniteDansTexte(texteNorm) {
            const cles = Object.keys(STATS_UNITES).sort((a, b) => b.length - a.length);
            for (const cle of cles) {
                if (texteNorm.includes(cle)) return cle;
            }
            return null;
        }

        function parserPageArmee(doc) {
            const armee = {};
            doc.querySelectorAll("tr").forEach((tr) => {
                const texteLigne = normaliser(tr.textContent);
                const cle = trouverCleUniteDansTexte(texteLigne);
                if (!cle) return;

                const cellules = [...tr.querySelectorAll("td, th")];
                if (!cellules.length) return;

                const nums = cellules
                    .map((c) => extraireNombre(c.textContent))
                    .filter((n) => n > 0);

                if (nums.length > 0) {
                    const val = Math.max(...nums);
                    armee[cle] = Math.max(armee[cle] || 0, val);
                }
            });
            return armee;
        }

        function extraireNiveauTableauReine(doc) {
            if (!doc) return null;
            for (const tr of doc.querySelectorAll("table tr, tr")) {
                const txtNorm = normaliser(tr.textContent);
                if (!txtNorm) continue;
                if (txtNorm.includes("technique de ponte")) {
                    const m = txtNorm.match(/(?:technique de ponte[^\d]{0,25}(?:niveau|niv\.?)?|niveau|niv\.?)\s*(?::|de|du|d')?\s*(\d+)/i);
                    if (m) {
                        const val = parseInt(m[1], 10);
                        if (Number.isFinite(val) && val >= 0) return val;
                    }
                    const cellules = [...tr.querySelectorAll("th, td")];
                    for (let i = 0; i < cellules.length; i++) {
                        const cNorm = normaliser(cellules[i].textContent);
                        if (cNorm.includes("technique de ponte") || cNorm.includes("niveau") || cNorm === "niv") {
                            const mNum = (cellules[i].textContent || "").match(/(?:niveau|niv\.?)\s*:?\s*(\d+)/i);
                            if (mNum) return parseInt(mNum[1], 10);
                            if (cellules[i + 1]) {
                                const nSuiv = extraireNombre(cellules[i + 1].textContent);
                                if (nSuiv > 0 || /^\s*0\s*$/.test(cellules[i + 1].textContent || "")) {
                                    return nSuiv;
                                }
                            }
                        }
                    }
                }
            }
            return null;
        }

        function parserPageReine(doc) {
            let tempsOuvriereSec = 0;
            const unitesReine = {};
            const niveauTableau = extraireNiveauTableauReine(doc);

            doc.querySelectorAll("tr").forEach((tr) => {
                const texteLigne = normaliser(tr.textContent);
                const duree = parserDureeSecondes(tr.textContent);
                if (!duree) return;

                if (
                    /^ouvrieres?\b/.test(texteLigne) ||
                    (texteLigne.includes("ouvriere") && !texteLigne.includes("ponte") && !tempsOuvriereSec)
                ) {
                    if (!tempsOuvriereSec || duree < tempsOuvriereSec) {
                        tempsOuvriereSec = duree;
                    }
                }

                const cle = trouverCleUniteDansTexte(texteLigne);
                if (cle && !texteLigne.includes("ouvrier")) {
                    unitesReine[cle] = {
                        cle,
                        nom: STATS_UNITES[cle].nom,
                        pluriel: STATS_UNITES[cle].pluriel,
                        tempsPonteUniteSec: duree,
                    };
                }
            });

            if (!tempsOuvriereSec) {
                for (const tr of doc.querySelectorAll("tr")) {
                    const texteLigne = normaliser(tr.textContent);
                    if (texteLigne.includes("ouvrier") && !trouverCleUniteDansTexte(texteLigne)) {
                        const d = parserDureeSecondes(tr.textContent);
                        if (d > 0 && (!tempsOuvriereSec || d < tempsOuvriereSec)) {
                            tempsOuvriereSec = d;
                        }
                    }
                }
            }

            // Recherche complémentaire en haut de la page / zone Reine (hors unités de combat)
            if (!tempsOuvriereSec) {
                const zoneHaut = doc.querySelector("#centre") || doc.body;
                if (zoneHaut) {
                    const candidatsHaut = [...zoneHaut.querySelectorAll("p, div, span, td, li, h1, h2, h3, h4")];
                    for (const el of candidatsHaut) {
                        if (el.children && el.children.length > 4) continue;
                        const txtNorm = normaliser(el.textContent);
                        if (!txtNorm || trouverCleUniteDansTexte(txtNorm)) continue;
                        if (txtNorm.includes("ouvrier") || txtNorm.includes("ponte")) {
                            const d = parserDureeSecondes(el.textContent);
                            if (d > 0 && (!tempsOuvriereSec || d < tempsOuvriereSec)) {
                                tempsOuvriereSec = d;
                            }
                        }
                    }
                }
            }

            log("Reine parsée :", { tempsOuvriereSec, niveauTableau, unitesReine });
            return { tempsOuvriereSec, niveauTableau, unitesReine };
        }

        async function recupererDonneesJeu(forcer = false) {
            const cache = chargerCache();
            const maintenant = Date.now();

            if (
                !forcer &&
                cache.timestamp &&
                maintenant - cache.timestamp < DUREE_CACHE_MS &&
                cache.armee &&
                cache.reine &&
                cache.reine.tempsOuvriereSec > 0
            ) {
                return cache;
            }

            const parser = new DOMParser();
            const [resArmee, resReine, resLabo, resConstr] = await Promise.all([
                fetch("/Armee.php", { credentials: "same-origin" }),
                fetch("/Reine.php", { credentials: "same-origin" }),
                fetch("/laboratoire.php", { credentials: "same-origin" }),
                fetch("/construction.php", { credentials: "same-origin" }),
            ]);

            const [htmlArmee, htmlReine, htmlLabo, htmlConstr] = await Promise.all([
                resArmee && resArmee.ok ? resArmee.text() : Promise.resolve(""),
                resReine && resReine.ok ? resReine.text() : Promise.resolve(""),
                resLabo && resLabo.ok ? resLabo.text() : Promise.resolve(""),
                resConstr && resConstr.ok ? resConstr.text() : Promise.resolve(""),
            ]);

            const docArmee = parser.parseFromString(htmlArmee, "text/html");
            const docReine = parser.parseFromString(htmlReine, "text/html");
            const docLabo = parser.parseFromString(htmlLabo, "text/html");
            const docConstr = parser.parseFromString(htmlConstr, "text/html");

            const armee = parserPageArmee(docArmee);
            const reine = parserPageReine(docReine);
            const nivsLabo = extraireNiveauxPonteDepuisDoc(docLabo);
            const nivsConstr = extraireNiveauxPonteDepuisDoc(docConstr);
            const nivLabo = nivsLabo.tdp;
            const tdpNiveau =
                typeof reine.niveauTableau === "number" && reine.niveauTableau >= 0
                    ? reine.niveauTableau
                    : typeof nivLabo === "number" && nivLabo >= 0
                        ? nivLabo
                        : cache.tdpNiveau;
            const couveuseNiveau =
                typeof nivsConstr.couveuse === "number" && nivsConstr.couveuse >= 0
                    ? nivsConstr.couveuse
                    : typeof nivsLabo.couveuse === "number" && nivsLabo.couveuse >= 0
                        ? nivsLabo.couveuse
                        : cache.couveuseNiveau;
            const solariumNiveau =
                typeof nivsConstr.solarium === "number" && nivsConstr.solarium >= 0
                    ? nivsConstr.solarium
                    : typeof nivsLabo.solarium === "number" && nivsLabo.solarium >= 0
                        ? nivsLabo.solarium
                        : cache.solariumNiveau;

            const maj = {
                timestamp: maintenant,
                armee,
                reine,
                tdpNiveau,
                couveuseNiveau,
                solariumNiveau,
            };
            sauverCache(maj);
            return maj;
        }

        function injecterStyles() {
            let style = document.getElementById("fz_conseil_labo_style");
            if (!style) {
                style = document.createElement("style");
                style.id = "fz_conseil_labo_style";
                (document.head || document.documentElement).appendChild(style);
            }
            style.textContent = `
      .fz_conseilCadre {
        margin: 2px 0;
        border: 1px solid rgb(166, 144, 86);
        border-radius: 2px;
        background: rgb(215, 195, 132);
        color: rgb(0, 0, 0);
        font-family: Verdana, Arial, sans-serif;
        font-size: 9px;
        line-height: 1.22;
        overflow: hidden;
      }
      .fz_conseilBandeau {
        padding: 2px 6px;
        font-size: 9px;
        font-weight: bold;
        cursor: pointer;
        user-select: none;
        background: rgb(198, 176, 112);
        color: rgb(0, 0, 0);
      }
      .fz_conseilBandeau:hover {
        background: rgb(186, 163, 98);
      }
      .fz_conseilCadre[data-verdict="ponte"] .fz_conseilBandeau,
      .fz_conseilCadre[data-verdict="neutre"] .fz_conseilBandeau {
        border-left: 3px solid rgb(185, 52, 38);
      }
      .fz_conseilCadre[data-verdict="recherche"] .fz_conseilBandeau {
        border-left: 3px solid rgb(43, 118, 72);
      }
      .fz_conseilCorps {
        padding: 4px 6px;
        background: rgb(215, 195, 132);
        font-size: 9px;
        color: rgb(0, 0, 0);
      }
      .fz_conseilCorps p {
        margin: 2px 0;
      }
      .fz_conseilBarres {
        display: flex;
        flex-direction: column;
        gap: 5px;
        margin-bottom: 6px;
      }
      .fz_conseilBarreTete {
        display: flex;
        justify-content: space-between;
        gap: 6px;
        margin-bottom: 2px;
        font-size: 10px;
        font-weight: bold;
        color: rgb(0, 0, 0);
      }
      .fz_conseilPiste {
        height: 5px;
        background: rgb(182, 160, 98);
        border-radius: 2px;
        overflow: hidden;
      }
      .fz_conseilPiste > span {
        display: block;
        height: 100%;
        background: rgb(47, 122, 158);
      }
      .fz_conseilBarre.fz_recherche .fz_conseilPiste > span {
        background: rgb(208, 118, 32);
      }
      .fz_conseilDefile {
        overflow-x: auto;
        margin-top: 4px;
      }
      .fz_conseilTableau {
        width: 100%;
        border-collapse: collapse;
        font-size: 9.5px;
        color: rgb(0, 0, 0);
      }
      .fz_conseilTableau th, .fz_conseilTableau td {
        padding: 3px 4px;
        border-bottom: 1px solid rgb(178, 156, 98);
        text-align: right;
      }
      .fz_conseilTableau th:first-child, .fz_conseilTableau td:first-child {
        text-align: left;
      }
      .fz_conseilMeilleure {
        background: rgba(43, 118, 72, 0.16);
        font-weight: bold;
      }
      .fz_conseilNote {
        margin-top: 5px;
        font-size: 9.5px;
        color: rgb(42, 33, 20);
      }
      .fz_conseilMaj {
        margin-left: 6px;
        font-size: 9.5px;
        font-weight: normal;
        text-decoration: underline;
        cursor: pointer;
        color: rgb(0, 0, 0);
      }
      .fz_conseilChoix {
        display: flex;
        align-items: center;
        gap: 5px;
        margin: 0 0 7px 0;
        flex-wrap: wrap;
        font-size: 10px;
      }
      .fz_conseilBtnStat {
        padding: 2px 6px;
        border: 1px solid rgb(152, 130, 74);
        border-radius: 3px;
        background: rgb(229, 212, 156);
        color: rgb(28, 19, 10);
        font-family: inherit;
        font-size: 9px;
        font-weight: bold;
        line-height: 1.15;
        cursor: pointer;
        transition: background-color 0.12s ease, border-color 0.12s ease;
      }
      .fz_conseilBtnStat:hover {
        background: rgb(206, 185, 124);
        border-color: rgb(132, 112, 62);
      }
      .fz_conseilBtnStat[aria-pressed="true"] {
        background: rgb(46, 115, 78);
        color: rgb(255, 255, 255);
        border-color: rgb(33, 86, 58);
        box-shadow: inset 0 1px 2px rgba(0, 0, 0, 0.2);
      }
      .fz_conseilUnites summary {
        cursor: pointer;
        font-size: 10px;
        font-weight: bold;
        color: rgb(0, 0, 0);
      }
    `;
        }

        function calculerPourUniteRef(cfg, cleRef, contexteLabel, modeStatArme = "attaque") {
            const {
                rechercheType,
                labelStat,
                labelStatSingulier,
                niveauActuel,
                niveauCible,
                coutOuvrieres,
                armee,
                reine,
                niveauPonteTotal,
            } = cfg;

            const champStat =
                rechercheType === "arme"
                    ? modeStatArme === "defense"
                        ? "def"
                        : "atk"
                    : "vie";
            const multActuel = 1 + 0.1 * niveauActuel;
            const multSuivant = 1 + 0.1 * niveauCible;

            let statArmeeBase = 0;
            for (const [cle, qte] of Object.entries(armee || {})) {
                const info = STATS_UNITES[cle];
                if (info && qte > 0) {
                    const valUnit =
                        champStat === "def"
                            ? info.def !== undefined
                                ? info.def
                                : info.defense || 0
                            : champStat === "atk"
                                ? info.atk !== undefined
                                    ? info.atk
                                    : info.attaque || 0
                                : info.pv !== undefined
                                    ? info.pv
                                    : info.vie || 0;
                    statArmeeBase += qte * valUnit;
                }
            }
            const gainRecherche = statArmeeBase * (multSuivant - multActuel);

            const tempsBaseOuvriere = 60;
            const tempsBaseUnites = {
                "jeune soldate naine": 300,
                "soldate naine": 450,
                "naine d'elite": 570,
                "jeune soldate": 740,
                soldate: 1000,
                concierge: 1410,
                artilleuse: 1440,
                "artilleuse d'elite": 1520,
                "soldate d'elite": 1450,
                tank: 1860,
                tueuse: 2740,
                "tueuse d'elite": 2740,
            };

            const refInfoReine = reine && reine.unitesReine ? reine.unitesReine[cleRef] : null;
            const ratioRef = tempsBaseUnites[cleRef] ? tempsBaseUnites[cleRef] / tempsBaseOuvriere : 5;

            const aOverride = typeof TEMPS_OUVRIERE_SEC_OVERRIDE === "number" && TEMPS_OUVRIERE_SEC_OVERRIDE > 0;
            const aNiveauPonte = typeof niveauPonteTotal === "number" && Number.isFinite(niveauPonteTotal) && niveauPonteTotal >= 0;
            const facteurFormule = aNiveauPonte ? Math.pow(0.9, niveauPonteTotal) : 1;

            const tempsOuvriereEffectif = aOverride
                ? TEMPS_OUVRIERE_SEC_OVERRIDE
                : aNiveauPonte
                    ? tempsBaseOuvriere * facteurFormule
                    : reine && reine.tempsOuvriereSec > 0
                        ? reine.tempsOuvriereSec
                        : refInfoReine && refInfoReine.tempsPonteUniteSec > 0 && ratioRef > 0
                            ? refInfoReine.tempsPonteUniteSec / ratioRef
                            : 1;

            const dureePonteSec = coutOuvrieres * tempsOuvriereEffectif;
            const nourritureOuvrieres = coutOuvrieres * 5;

            const sourceTempsLabel = aOverride
                ? "temps ouvrière manuel"
                : aNiveauPonte
                    ? `formule 0,9^${niveauPonteTotal}`
                    : "lecture Reine.php";

            const toutesUnites = Object.keys(STATS_UNITES).map((cle) => {
                const base = STATS_UNITES[cle];
                const baseUniteSec = cle === "ouvriere" ? tempsBaseOuvriere : (tempsBaseUnites[cle] || 0);
                const ratioUnite = baseUniteSec > 0 ? baseUniteSec / tempsBaseOuvriere : 0;

                const tempsPonteCalcule = aOverride
                    ? tempsOuvriereEffectif * ratioUnite
                    : aNiveauPonte && baseUniteSec > 0
                        ? baseUniteSec * facteurFormule
                        : tempsOuvriereEffectif > 0 && ratioUnite > 0
                            ? tempsOuvriereEffectif * ratioUnite
                            : 0;

                const infoReine = reine && reine.unitesReine ? reine.unitesReine[cle] : null;
                const tempsPonteReine = infoReine && infoReine.tempsPonteUniteSec > 0 ? infoReine.tempsPonteUniteSec : 0;

                const tempsPonteFinal = tempsPonteCalcule > 0 ? tempsPonteCalcule : tempsPonteReine;

                const qte =
                    tempsPonteFinal > 0 && dureePonteSec > 0 ? Math.floor(dureePonteSec / tempsPonteFinal) : 0;
                const valBaseStat =
                    champStat === "def"
                        ? base.def !== undefined
                            ? base.def
                            : base.defense || 0
                        : champStat === "atk"
                            ? base.atk !== undefined
                                ? base.atk
                                : base.attaque || 0
                            : base.pv !== undefined
                                ? base.pv
                                : base.vie || 0;
                const gainUnitaire = valBaseStat * multActuel;
                const gainTotal = qte * gainUnitaire;
                const ecartPct =
                    gainTotal > 0 ? Math.round(((gainRecherche - gainTotal) / gainTotal) * 100) : 0;
                return {
                    cle,
                    nom: base.nom,
                    pluriel: base.pluriel,
                    qte,
                    gainTotal,
                    ecartTexte: `${ecartPct >= 0 ? "+" : "−"}${Math.abs(ecartPct)}\u00a0%`,
                };
            });

            const refBase = STATS_UNITES[cleRef] || STATS_UNITES["jeune soldate naine"];
            const refLigne = toutesUnites.find((u) => u.cle === cleRef) || {
                cle: cleRef,
                nom: refBase.nom,
                pluriel: refBase.pluriel,
                qte: 0,
                gainTotal: 0,
                ecartTexte: "0\u00a0%",
            };

            const seuilArmeeBase = refLigne.gainTotal / 0.1;
            const rechercheGagne = statArmeeBase >= seuilArmeeBase && gainRecherche > 0;
            const verdict = rechercheGagne ? "recherche" : "ponte";

            const facteur = rechercheGagne
                ? refLigne.gainTotal > 0
                    ? gainRecherche / refLigne.gainTotal
                    : 1
                : gainRecherche > 0
                    ? refLigne.gainTotal / gainRecherche
                    : 1;

            const suffixeCtx = contexteLabel ? ` (${contexteLabel})` : "";
            const resumeTitre = rechercheGagne
                ? `Conseil${suffixeCtx} · Recherche préférable · ${facteur.toFixed(1).replace(".", ",")}\u00a0× plus de ${labelStatSingulier}`
                : `Conseil${suffixeCtx} · Ponte préférable · ${refLigne.pluriel} : ${Math.max(1, Math.round(facteur))}\u00a0×`;

            const maxBarre = Math.max(gainRecherche, refLigne.gainTotal, 1);
            const pctRecherche = Math.min(100, (gainRecherche / maxBarre) * 100);
            const pctPonte = Math.min(100, (refLigne.gainTotal / maxBarre) * 100);

            const lignesTriees = toutesUnites
                .filter((u) => u.qte > 0 || u.cle === cleRef)
                .sort((a, b) => b.gainTotal - a.gainTotal);

            const rowsHtml = lignesTriees
                .map(
                    (u, idx) =>
                        `<tr${u.cle === cleRef || idx === 0 ? ' class="fz_conseilMeilleure"' : ""}><td>${u.nom}</td><td>${fmt(u.qte)}</td><td>+${fmt(u.gainTotal)}</td><td>${u.ecartTexte}</td></tr>`
                )
                .join("");

            const partieArmeeActuelle =
                statArmeeBase < seuilArmeeBase
                    ? `la tienne n'en a que ${fmt(statArmeeBase)}.`
                    : `la tienne en a ${fmt(statArmeeBase)}.`;

            return {
                verdict,
                resumeTitre,
                gainRecherche,
                refLigne,
                pctRecherche,
                pctPonte,
                dureePonteSec,
                nourritureOuvrieres,
                seuilArmeeBase,
                partieArmeeActuelle,
                rowsHtml,
                sourceTempsLabel,
            };
        }

        function construireBlocConseilArmeBouclier(cfg) {
            const details = document.createElement("details");
            details.className = "fz_conseilCadre";
            details.setAttribute("data-recherche", cfg.rechercheType);
            details.open = false;

            let modeStatArme = cfg.modeStatArme || "attaque";
            let actualisationEnCours = false;

            function rendre() {
                const estArme = cfg.rechercheType === "arme";
                const estDefense = estArme && modeStatArme === "defense";

                const cleRef = estArme
                    ? estDefense
                        ? UNITES_REFERENCE.armeDefense
                        : UNITES_REFERENCE.armeAttaque
                    : UNITES_REFERENCE.bouclier;

                const ctx = estArme ? (estDefense ? "Défense" : "Attaque") : "";
                const labelStatCourant = estArme
                    ? estDefense
                        ? "points de défense"
                        : "points d'attaque"
                    : cfg.labelStat;
                const labelStatSingCourant = estArme
                    ? estDefense
                        ? "point de défense"
                        : "point d'attaque"
                    : cfg.labelStatSingulier;

                const cfgCourant = {
                    ...cfg,
                    labelStat: labelStatCourant,
                    labelStatSingulier: labelStatSingCourant,
                };

                const res = calculerPourUniteRef(cfgCourant, cleRef, ctx, modeStatArme);

                const niveauxManquants =
                    typeof cfg.niveauPonteTotal !== "number" ||
                    !Number.isFinite(cfg.niveauPonteTotal) ||
                    cfg.niveauPonteTotal < 0;

                const titreRes = niveauxManquants
                    ? "Niveaux manquants — cliquer pour actualiser via Construction"
                    : estDefense
                        ? res.resumeTitre.replace(
                            new RegExp(cfg.labelStatSingulier, "g"),
                            labelStatSingCourant
                        )
                        : res.resumeTitre;

                details.setAttribute("data-verdict", res.verdict);
                if (estArme) {
                    details.setAttribute("data-stat", modeStatArme);
                }

                const choixHtml = estArme
                    ? `<div class="fz_conseilChoix" role="group" aria-label="Type de caractéristique d'Armes">
             <span>Comparer :</span>
             <button type="button" class="fz_conseilBtnStat" data-stat="attaque" aria-pressed="${!estDefense}">l'attaque (Tanks)</button>
             <button type="button" class="fz_conseilBtnStat" data-stat="defense" aria-pressed="${estDefense}">la défense (Tueuses d’élite)</button>
           </div>`
                    : "";

                details.innerHTML = `
        <summary class="fz_conseilBandeau">${titreRes}<span class="fz_conseilMaj">↻ MAJ niveaux</span></summary>
        <div class="fz_conseilCorps">
          ${choixHtml}
          <div class="fz_conseilBarres">
            <div class="fz_conseilBarre fz_recherche">
              <div class="fz_conseilBarreTete">
                <span>Recherche niveau ${cfg.niveauCible}</span>
                <span>+${fmt(res.gainRecherche)} ${labelStatCourant}</span>
              </div>
              <div class="fz_conseilPiste"><span style="width:${res.pctRecherche}%"></span></div>
            </div>
            <div class="fz_conseilBarre">
              <div class="fz_conseilBarreTete">
                <span>ou ${fmt(res.refLigne.qte)} ${res.refLigne.pluriel}</span>
                <span>+${fmt(res.refLigne.gainTotal)} ${labelStatCourant}</span>
              </div>
              <div class="fz_conseilPiste"><span style="width:${res.pctPonte}%"></span></div>
            </div>
          </div>
          <p>La recherche coûte ${fmt(cfg.coutOuvrieres)} ouvrières : les repondre prend ${formaterDuree(res.dureePonteSec)}, le temps de pondre ${fmt(res.refLigne.qte)} ${res.refLigne.pluriel} à la place.</p>
          <p>La recherche l'emporte dès ${fmt(res.seuilArmeeBase)} ${labelStatCourant} de base dans l'armée ; ${res.partieArmeeActuelle}</p>
          <details class="fz_conseilUnites">
            <summary>Comparer les unités débloquées</summary>
            <div class="fz_conseilDefile">
              <table class="fz_conseilTableau">
                <thead>
                  <tr>
                    <th>Unité</th>
                    <th>Pondues dans le temps</th>
                    <th>Gain (${labelStatCourant})</th>
                    <th>Recherche comparée</th>
                  </tr>
                </thead>
                <tbody>${res.rowsHtml}</tbody>
              </table>
            </div>
          </details>
          <p class="fz_conseilNote">Gains en ${labelStatCourant} de base, avec le bonus actuel pour les unités pondues, sans XP ni bonus de Dôme ou de Loge (${res.sourceTempsLabel}). Repondre les ouvrières coûte aussi ${fmt(res.nourritureOuvrieres)} nourriture ; Laboratoire et Reine travaillent en parallèle.</p>
        </div>
      `;

                const summaryEl = details.querySelector(".fz_conseilBandeau");
                if (summaryEl && niveauxManquants) {
                    summaryEl.addEventListener("click", async (e) => {
                        e.preventDefault();
                        e.stopPropagation();
                        details.open = false;
                        if (actualisationEnCours) return;
                        actualisationEnCours = true;
                        summaryEl.textContent = "Actualisation via Construction...";
                        try {
                            const resp = await fetch("/construction.php", { credentials: "same-origin" });
                            const htmlConstr = resp && resp.ok ? await resp.text() : "";
                            const domParser = new DOMParser();
                            const docConstr = htmlConstr ? domParser.parseFromString(htmlConstr, "text/html") : null;
                            const nivsConstr = docConstr ? extraireNiveauxPonteDepuisDoc(docConstr) : {};
                            const cache = chargerCache();
                            if (typeof nivsConstr.couveuse === "number" && nivsConstr.couveuse >= 0) {
                                cache.couveuseNiveau = nivsConstr.couveuse;
                            } else if (typeof cache.couveuseNiveau !== "number") {
                                cache.couveuseNiveau = 0;
                            }
                            if (typeof nivsConstr.solarium === "number" && nivsConstr.solarium >= 0) {
                                cache.solariumNiveau = nivsConstr.solarium;
                            } else if (typeof cache.solariumNiveau !== "number") {
                                cache.solariumNiveau = 0;
                            }
                            if (typeof cache.tdpNiveau !== "number") {
                                const tdpDetecte = detecterTdpActuel();
                                cache.tdpNiveau = typeof tdpDetecte === "number" && tdpDetecte >= 0 ? tdpDetecte : 0;
                            }
                            cache.timestamp = Date.now();
                            sauverCache(cache);
                        } catch (err) {
                            warn("Erreur actualisation via construction.php :", err);
                        } finally {
                            actualisationEnCours = false;
                        }
                        await executerSurLaboratoire(true);
                    });
                }

                // Relit les niveaux et l'armée à la demande
                const majEl = details.querySelector(".fz_conseilMaj");
                if (majEl && !niveauxManquants) {
                    majEl.addEventListener("click", async (e) => {
                        e.preventDefault();
                        e.stopPropagation();
                        if (actualisationEnCours) return;
                        actualisationEnCours = true;
                        majEl.textContent = "Mise à jour…";
                        await executerSurLaboratoire(true);
                    });
                }

                details.querySelectorAll(".fz_conseilBtnStat").forEach((btn) => {
                    btn.addEventListener("click", (e) => {
                        e.preventDefault();
                        e.stopPropagation();
                        const nouvelleStat = btn.getAttribute("data-stat");
                        if (nouvelleStat && nouvelleStat !== modeStatArme) {
                            modeStatArme = nouvelleStat;
                            rendre();
                        }
                    });
                });
            }

            details.setStat = (nouvelleStat) => {
                if (nouvelleStat === "attaque" || nouvelleStat === "defense") {
                    modeStatArme = nouvelleStat;
                    rendre();
                }
            };

            rendre();
            return details;
        }

        function analyserLaboratoire() {
            const resultats = [];
            const candidats = [...document.querySelectorAll("tr.ligneAmelioration, tr, .ligneAmelioration, .amelioration")];
            const vus = new Set();

            for (const el of candidats) {
                if (vus.has(el)) continue;
                const titreEl = el.querySelector("h2, h3") || (el.matches("h2, h3") ? el : null);
                if (!titreEl) continue;

                const titreNorm = normaliser(titreEl.textContent);
                let type = null;

                if (titreNorm.includes("bouclier thoracique")) {
                    type = "bouclier";
                } else if (/^armes?$/.test(titreNorm) || titreNorm.startsWith("armes ") || titreNorm.startsWith("arme ")) {
                    type = "arme";
                }

                if (!type) continue;

                const conteneur = el.closest("tr") || el.closest(".ligneAmelioration") || el;
                if (vus.has(conteneur)) continue;
                vus.add(conteneur);

                const nivSpan = conteneur.querySelector(".niveau_amelioration");
                const nivTexte = nivSpan ? nivSpan.textContent : conteneur.textContent;
                const matchNiv = nivTexte.match(/niveau\s*(\d+)/i);
                const niveauActuel = matchNiv ? parseInt(matchNiv[1], 10) : 0;

                let coutOuvrieres = 0;
                const divOuvriere = conteneur.querySelector(".cout_amelioration .ouvriere, .ouvriere, [class*='ouvrier']");
                if (divOuvriere) {
                    coutOuvrieres = extraireNombre(divOuvriere.textContent);
                }
                if (!coutOuvrieres) {
                    const mCout = (conteneur.textContent || "").match(/([\d\s\u00a0\u202f.,]+)\s*ouvri[eè]res?/i);
                    if (mCout) coutOuvrieres = extraireNombre(mCout[1]);
                }

                if (coutOuvrieres <= 0) {
                    warn("Ligne trouvée mais coût ouvrières non détecté :", titreNorm, conteneur.textContent.slice(0, 120));
                    continue;
                }

                resultats.push({
                    ancrage: conteneur,
                    type,
                    niveauActuel,
                    niveauCible: niveauActuel + 1,
                    coutOuvrieres,
                });
            }

            return resultats;
        }

        function insererBlocSousAncrage(ancrage, bloc) {
            if (ancrage && ancrage.tagName === "TR" && ancrage.parentElement) {
                const trConseil = document.createElement("tr");
                trConseil.className = "fz_conseilLigne";
                const td = document.createElement("td");
                td.colSpan = ancrage.children.length || 4;
                td.appendChild(bloc);
                trConseil.appendChild(td);

                let curseur = ancrage.nextElementSibling;
                while (
                    curseur &&
                    curseur.classList &&
                    (curseur.classList.contains("o_conseilLigne") || curseur.id === "o_rentabiliteEtableLigne")
                ) {
                    curseur = curseur.nextElementSibling;
                }

                if (curseur) {
                    curseur.insertAdjacentElement("beforebegin", trConseil);
                } else {
                    ancrage.insertAdjacentElement("afterend", trConseil);
                }
                return;
            }

            const wrap = document.createElement("div");
            wrap.className = "fz_conseilLigne";
            wrap.appendChild(bloc);
            if (ancrage && ancrage.parentElement) {
                ancrage.insertAdjacentElement("afterend", wrap);
            } else {
                document.body.appendChild(wrap);
            }
        }


        async function executerSurLaboratoire(forcer = false) {
            const path = location.pathname.toLowerCase();
            if (!path.includes("laboratoire")) return;

            injecterStyles();
            const cibles = analyserLaboratoire();
            let donnees = {};
            try {
                donnees = await recupererDonneesJeu(forcer);
            } catch (err) {
                warn("Erreur récupération Armee/Reine, tentative sur cache :", err);
                donnees = chargerCache();
            }

            document.querySelectorAll(".fz_conseilLigne").forEach((el) => el.remove());

            if (!cibles.length) {
                const titres = [...document.querySelectorAll("h2, h3")].map((h) => normaliser(h.textContent));
                warn("Aucune ligne cible détectée sur /laboratoire.php. Titres trouvés :", titres);
                return;
            }

            const reine = donnees.reine && donnees.reine.tempsOuvriereSec > 0
                ? donnees.reine
                : { tempsOuvriereSec: 1, unitesReine: {} };

            const nivsPageLabo = extraireNiveauxPonteDepuisDoc(document);
            const tdpEff = typeof nivsPageLabo.tdp === "number" ? nivsPageLabo.tdp : donnees.tdpNiveau;
            const couvEff = typeof nivsPageLabo.couveuse === "number" ? nivsPageLabo.couveuse : donnees.couveuseNiveau;
            const solEff = typeof nivsPageLabo.solarium === "number" ? nivsPageLabo.solarium : donnees.solariumNiveau;
            const niveauPonteTotal =
                typeof tdpEff === "number" && typeof couvEff === "number" && typeof solEff === "number"
                    ? tdpEff + couvEff + solEff
                    : null;

            for (const cible of cibles) {
                const bloc = construireBlocConseilArmeBouclier({
                    rechercheType: cible.type,
                    labelStat: cible.type === "arme" ? "points d'attaque" : "points de vie",
                    labelStatSingulier: cible.type === "arme" ? "point d'attaque" : "point de vie",
                    niveauActuel: cible.niveauActuel,
                    niveauCible: cible.niveauCible,
                    coutOuvrieres: cible.coutOuvrieres,
                    armee: donnees.armee || {},
                    reine,
                    niveauPonteTotal,
                });

                insererBlocSousAncrage(cible.ancrage, bloc);
            }
        }

        function mettreAJourCacheDepuisPageCourante() {
            const path = location.pathname.toLowerCase();
            const cache = chargerCache();
            if (path.includes("armee")) {
                cache.armee = parserPageArmee(document);
                cache.timestamp = Date.now();
                sauverCache(cache);
            } else if (path.includes("construction")) {
                const nivsConstrCur = extraireNiveauxPonteDepuisDoc(document);
                let modifie = false;
                if (typeof nivsConstrCur.couveuse === "number" && nivsConstrCur.couveuse >= 0) {
                    cache.couveuseNiveau = nivsConstrCur.couveuse;
                    modifie = true;
                }
                if (typeof nivsConstrCur.solarium === "number" && nivsConstrCur.solarium >= 0) {
                    cache.solariumNiveau = nivsConstrCur.solarium;
                    modifie = true;
                }
                if (modifie) {
                    cache.timestamp = Date.now();
                    sauverCache(cache);
                }
            } else if (path.includes("laboratoire")) {
                const nivsCur = extraireNiveauxPonteDepuisDoc(document);
                let modifie = false;
                if (typeof nivsCur.tdp === "number" && nivsCur.tdp >= 0) {
                    cache.tdpNiveau = nivsCur.tdp;
                    modifie = true;
                }
                if (typeof nivsCur.couveuse === "number" && nivsCur.couveuse >= 0) {
                    cache.couveuseNiveau = nivsCur.couveuse;
                    modifie = true;
                }
                if (typeof nivsCur.solarium === "number" && nivsCur.solarium >= 0) {
                    cache.solariumNiveau = nivsCur.solarium;
                    modifie = true;
                }
                if (modifie) {
                    cache.timestamp = Date.now();
                    sauverCache(cache);
                }
            } else if (path.includes("reine")) {
                const reinePars = parserPageReine(document);
                cache.reine = reinePars;
                if (typeof reinePars.niveauTableau === "number" && reinePars.niveauTableau >= 0) {
                    cache.tdpNiveau = reinePars.niveauTableau;
                }
                cache.timestamp = Date.now();
                sauverCache(cache);
            }
        }

        function verifierEtAfficherLabo(forcer = false) {
            if (!location.pathname.toLowerCase().includes("laboratoire")) return;
            injecterStyles();
            if (!document.querySelector(".fz_conseilLigne") || forcer) {
                executerSurLaboratoire(forcer);
            }
        }

        function observerLaboratoire() {
            if (!location.pathname.toLowerCase().includes("laboratoire")) return;
            if (window.__fzConseilLaboObserver) return;
            let timer = null;
            const obs = new MutationObserver(() => {
                if (!document.querySelector(".fz_conseilLigne")) {
                    clearTimeout(timer);
                    timer = setTimeout(() => {
                        executerSurLaboratoire(false);
                    }, 250);
                }
            });
            obs.observe(document.body || document.documentElement, {
                childList: true,
                subtree: true,
            });
            window.__fzConseilLaboObserver = obs;
        }

        function afficherDiagCouleurs() {
            if (!location.pathname.toLowerCase().includes("laboratoire")) return;
            const existant = document.getElementById("fz_diag_couleurs_box");
            if (existant) existant.remove();

            const selecteurs = [
                ".o_conseil",
                ".o_spoilerCadre",
                ".o_spoilerBandeau",
                ".o_spoilerContenu",
                "button.o_button",
                "tr.ligneAmelioration",
                ".fz_conseilCadre",
                ".fz_conseilBandeau",
                ".fz_conseilCorps",
                ".fz_conseilBtnStat",
            ];

            const lignes = [];
            for (const sel of selecteurs) {
                const el = document.querySelector(sel);
                if (!el) continue;
                const cs = getComputedStyle(el);
                lignes.push(
                    `${sel} -> bg: ${cs.backgroundColor} | txt: ${cs.color} | bdr: ${cs.borderTopColor}`
                );
            }

            const box = document.createElement("div");
            box.id = "fz_diag_couleurs_box";
            box.style.cssText =
                "margin:6px;padding:8px;background:#fff8e7;color:#22160a;border:2px solid #8b6938;border-radius:4px;font-family:monospace;font-size:10px;line-height:1.35;white-space:pre-wrap;word-break:break-word;position:relative;z-index:99999;";

            const titre = document.createElement("div");
            titre.style.cssText = "font-weight:bold;margin-bottom:4px;display:flex;justify-content:space-between;align-items:center;";
            titre.innerHTML = `<span>DIAG COULEURS LABO</span><button type="button" id="fz_diag_fermer" style="padding:1px 6px;font-size:10px;cursor:pointer;">Fermer</button>`;

            const pre = document.createElement("div");
            pre.textContent = lignes.length ? lignes.join("\n") : "Aucun élément de référence trouvé";

            box.appendChild(titre);
            box.appendChild(pre);

            const anchor = document.body.firstElementChild;
            if (anchor) {
                anchor.insertAdjacentElement("beforebegin", box);
            } else {
                document.body.appendChild(box);
            }

            const btnFermer = document.getElementById("fz_diag_fermer");
            if (btnFermer) {
                btnFermer.addEventListener("click", () => box.remove());
            }
        }

        function obtenirSuffixeIndex(el) {
            if (!el) return "";
            const id = el.id || el.name || "";
            const m = id.match(/(\d+)$/);
            return m ? m[1] : "";
        }

        function trouverElementsLignePonte(ancrage) {
            const scope =
                (ancrage && ancrage.closest && (ancrage.closest("form, tr, .ligne_ponte, table"))) ||
                ancrage ||
                document;

            const inputTemps =
                scope.querySelector("input[id^='input_cout_temps']") ||
                (ancrage && ancrage.matches && ancrage.matches("input[id^='input_cout_temps']") ? ancrage : null);

            const suffixe = inputTemps ? obtenirSuffixeIndex(inputTemps) : obtenirSuffixeIndex(ancrage);
            const idTemps = `cout_temps${suffixe}`;
            const idInputTemps = `input_cout_temps${suffixe}`;
            const idBtnTemps = `bouton_cout_temps${suffixe}`;
            const idNombre = `cout_nombre${suffixe}`;
            const idInputNombre = `input_cout_nombre${suffixe}`;
            const idBtnNombre = `bouton_cout_nombre${suffixe}`;
            const idNourriture = `cout_nourriture${suffixe}`;
            const idInputNourriture = `input_cout_nourriture${suffixe}`;
            const idBtnNourriture = `bouton_cout_nourriture${suffixe}`;

            const byId = (selId) =>
                (scope.querySelector && scope.querySelector(`#${selId}`)) || document.getElementById(selId);

            return {
                suffixe,
                spanTemps: byId(idTemps) || scope.querySelector("[id^='cout_temps']"),
                inputTemps: inputTemps || byId(idInputTemps),
                btnTemps: byId(idBtnTemps) || scope.querySelector("[id^='bouton_cout_temps']"),
                spanNombre: byId(idNombre) || scope.querySelector("[id^='cout_nombre']"),
                inputNombre: byId(idInputNombre) || scope.querySelector("[id^='input_cout_nombre']"),
                btnNombre: byId(idBtnNombre) || scope.querySelector("[id^='bouton_cout_nombre']"),
                hiddenNombre: byId("nombre_de_ponte") || scope.querySelector("#nombre_de_ponte"),
                spanNourriture: byId(idNourriture) || scope.querySelector("[id^='cout_nourriture']"),
                inputNourriture: byId(idInputNourriture) || scope.querySelector("[id^='input_cout_nourriture']"),
                btnNourriture: byId(idBtnNourriture) || scope.querySelector("[id^='bouton_cout_nourriture']"),
            };
        }

        function trouverTempsUnitairePourLigne(ancrage) {
            let cle = null;
            const ancres = [
                ancrage && ancrage.closest && ancrage.closest("tr"),
                ancrage && ancrage.closest && ancrage.closest("div, li"),
                ancrage && ancrage.closest && ancrage.closest("form"),
                ancrage && ancrage.closest && ancrage.closest("table"),
            ].filter(Boolean);

            for (const el of ancres) {
                const texteComplet = [
                    el.textContent || "",
                    el.id || "",
                    el.className || "",
                    ...[...(el.querySelectorAll ? el.querySelectorAll("[alt], [title], [name], [id], h1, h2, h3, h4") : [])]
                        .map((n) => `${n.alt || ""} ${n.title || ""} ${n.name || ""} ${n.id || ""} ${n.textContent || ""}`),
                ].join(" ");
                cle = trouverCleUniteDansTexte(normaliser(texteComplet));
                if (cle) break;
            }

            if (!cle && ancrage && ancrage.parentElement) {
                let prev = ancrage.previousElementSibling;
                let steps = 0;
                while (prev && steps < 6) {
                    cle = trouverCleUniteDansTexte(normaliser(prev.textContent || ""));
                    if (cle) break;
                    prev = prev.previousElementSibling;
                    steps++;
                }
            }

            const cache = chargerCache();

            const tempsBaseOuvriere = 60;
            const tempsBaseUnites = {
                "jeune soldate naine": 300,
                "soldate naine": 450,
                "naine d'elite": 570,
                "jeune soldate": 740,
                soldate: 1000,
                concierge: 1410,
                artilleuse: 1440,
                "artilleuse d'elite": 1520,
                "soldate d'elite": 1450,
                tank: 1860,
                tueuse: 2740,
                "tueuse d'elite": 2740,
            };

            const tOuv =
                typeof TEMPS_OUVRIERE_SEC_OVERRIDE === "number" && TEMPS_OUVRIERE_SEC_OVERRIDE > 0
                    ? TEMPS_OUVRIERE_SEC_OVERRIDE
                    : cache.reine && cache.reine.tempsOuvriereSec > 0
                        ? cache.reine.tempsOuvriereSec
                        : 0;

            if (cle) {
                const infoReine = cache.reine && cache.reine.unitesReine ? cache.reine.unitesReine[cle] : null;
                if (infoReine && infoReine.tempsPonteUniteSec > 0) {
                    return { sec: infoReine.tempsPonteUniteSec, cle, info: STATS_UNITES[cle] };
                }
                if (cle === "ouvriere" && tOuv > 0) {
                    return { sec: tOuv, cle, info: STATS_UNITES[cle] };
                }
                if (tOuv > 0 && tempsBaseUnites[cle]) {
                    return { sec: tOuv * (tempsBaseUnites[cle] / tempsBaseOuvriere), cle, info: STATS_UNITES[cle] };
                }
            }

            if (tOuv > 0) {
                return { sec: tOuv, cle: "ouvriere", info: STATS_UNITES["ouvriere"] };
            }
            return { sec: 1, cle: "ouvriere", info: STATS_UNITES["ouvriere"] };
        }

        function appliquerQuantiteFourmisSurLigne(ancrage, els, qte) {
            const quantiteValide = Math.max(0, Math.floor(Number.isFinite(qte) ? qte : 0));
            const valeurBrute = String(quantiteValide);

            if (els.spanNombre) els.spanNombre.textContent = fmt(quantiteValide);
            if (els.hiddenNombre) els.hiddenNombre.value = valeurBrute;
            if (els.inputNombre) {
                els.inputNombre.value = valeurBrute;
                els.inputNombre.dispatchEvent(new Event("input", { bubbles: true }));
                els.inputNombre.dispatchEvent(new Event("change", { bubbles: true }));
            }

            const scope =
                (ancrage && ancrage.closest && (ancrage.closest("form, tr, .ligne_ponte, table"))) ||
                ancrage ||
                document;

            if (scope && scope.querySelectorAll) {
                scope.querySelectorAll("input[type='hidden'], input[type='text'], input[type='tel'], input[type='number']").forEach((inp) => {
                    const cleChamp = `${inp.id || ""} ${inp.name || ""}`.toLowerCase();
                    if (
                        cleChamp.includes("nombre") ||
                        cleChamp.includes("ponte") ||
                        cleChamp.includes("qte") ||
                        cleChamp.includes("quantite")
                    ) {
                        if (typeof inp.value === "string" && /[\s\u00a0\u202f]/.test(inp.value)) {
                            inp.value = inp.value.replace(/[^\d]/g, "") || valeurBrute;
                        }
                        if (inp === els.hiddenNombre || inp === els.inputNombre || cleChamp.includes("nombre_de_ponte")) {
                            inp.value = valeurBrute;
                        }
                    }
                });
            }

            const uniteInfo = trouverTempsUnitairePourLigne(ancrage);
            const coutNourritureUnitaire =
                uniteInfo && uniteInfo.info && typeof uniteInfo.info.nourriture === "number"
                    ? uniteInfo.info.nourriture
                    : 5;
            const totalNourriture = quantiteValide * coutNourritureUnitaire;

            if (els.spanNourriture) els.spanNourriture.textContent = `${fmt(totalNourriture)} `;
            if (els.inputNourriture) {
                els.inputNourriture.value = String(totalNourriture);
                els.inputNourriture.dispatchEvent(new Event("input", { bubbles: true }));
                els.inputNourriture.dispatchEvent(new Event("change", { bubbles: true }));
            }
        }

        function convertirTempsTexteEnFourmisSurLigne(ancrage, els, texteDuree) {
            const secondes = parserDureeSecondes(texteDuree);
            const propre = texteDuree && texteDuree.trim() ? texteDuree.trim() : "";

            if (els.spanTemps) {
                els.spanTemps.textContent = propre || "0s";
            }
            if (els.inputTemps && propre) {
                els.inputTemps.value = propre;
                els.inputTemps.dispatchEvent(new Event("input", { bubbles: true }));
                els.inputTemps.dispatchEvent(new Event("change", { bubbles: true }));
            }

            if (!secondes || secondes <= 0) {
                appliquerQuantiteFourmisSurLigne(ancrage, els, 0);
                return;
            }

            const uniteInfo = trouverTempsUnitairePourLigne(ancrage);
            const secParUnite = uniteInfo && uniteInfo.sec > 0 ? uniteInfo.sec : 1;
            const qte = Math.floor(secondes / secParUnite);
            appliquerQuantiteFourmisSurLigne(ancrage, els, qte);
        }

        function initialiserConversionTempsReine() {
            if (!location.pathname.toLowerCase().includes("reine")) return;
            mettreAJourCacheDepuisPageCourante();
            injecterBoutonSimulateurReine();

            const inputsFourmis = [...document.querySelectorAll("input[id^='input_cout_nombre']")];
            const spansTemps = [...document.querySelectorAll("span[id^='cout_temps']")];
            const inputsTemps = [...document.querySelectorAll("input[id^='input_cout_temps']")];

            const sources = inputsFourmis.length ? inputsFourmis : [...spansTemps, ...inputsTemps];
            const lignesTraitees = new Set();

            for (const srcEl of sources) {
                const els = trouverElementsLignePonte(srcEl);
                const cleLigne =
                    (els.inputNombre && (els.inputNombre.id || els.inputNombre.name)) ||
                    (els.spanTemps && els.spanTemps.id) ||
                    (els.inputTemps && (els.inputTemps.id || els.inputTemps.name)) ||
                    els.suffixe ||
                    "default";

                if (lignesTraitees.has(cleLigne)) continue;
                lignesTraitees.add(cleLigne);

                const zoneTemps = els.spanTemps || els.inputTemps;
                if (!zoneTemps || !zoneTemps.parentElement) continue;

                const refFourmis =
                    els.inputNombre ||
                    document.querySelector(`#input_cout_nombre${els.suffixe}`) ||
                    document.querySelector("input[id^='input_cout_nombre']") ||
                    srcEl;

                const csFourmis = getComputedStyle(refFourmis);
                const rectFourmis = refFourmis.getBoundingClientRect ? refFourmis.getBoundingClientRect() : null;

                const largeur = Math.round((rectFourmis && rectFourmis.width) || parseFloat(csFourmis.width) || 85);
                const hauteur = Math.round((rectFourmis && rectFourmis.height) || parseFloat(csFourmis.height) || 20);

                const appliquerStyleRectangulaireIdentique = (el) => {
                    el.readOnly = false;
                    el.disabled = false;
                    el.style.setProperty("appearance", "none", "important");
                    el.style.setProperty("-webkit-appearance", "none", "important");
                    el.style.setProperty("position", "relative", "important");
                    el.style.setProperty("z-index", "20", "important");
                    el.style.setProperty("display", "inline-block", "important");
                    el.style.setProperty("visibility", "visible", "important");
                    el.style.setProperty("opacity", "1", "important");
                    el.style.setProperty("pointer-events", "auto", "important");
                    el.style.setProperty("user-select", "text", "important");
                    el.style.setProperty("-webkit-user-select", "text", "important");
                    el.style.setProperty("width", `${largeur > 0 ? largeur : 85}px`, "important");
                    el.style.setProperty("height", `${hauteur > 0 ? hauteur : 20}px`, "important");
                    el.style.setProperty("min-width", `${largeur > 0 ? largeur : 85}px`, "important");
                    el.style.setProperty("min-height", `${hauteur > 0 ? hauteur : 20}px`, "important");
                    el.style.setProperty("padding", "2px 5px", "important");
                    el.style.setProperty("margin", "0px", "important");
                    el.style.setProperty("font-family", csFourmis.fontFamily || "system-ui, -apple-system, sans-serif", "important");
                    el.style.setProperty("font-size", csFourmis.fontSize || "11px", "important");
                    el.style.setProperty("font-weight", csFourmis.fontWeight || "400", "important");
                    el.style.setProperty("line-height", "16px", "important");
                    el.style.setProperty("text-align", "left", "important");
                    el.style.setProperty("background-color", "rgb(255, 255, 255)", "important");
                    el.style.setProperty("background-image", "none", "important");
                    el.style.setProperty("color", "rgb(0, 0, 0)", "important");
                    el.style.setProperty("-webkit-text-fill-color", "rgb(0, 0, 0)", "important");
                    el.style.setProperty("border", "1px solid rgba(60, 60, 67, 0.6)", "important");
                    el.style.setProperty("border-radius", "0px", "important");
                    el.style.setProperty("box-sizing", "border-box", "important");
                    el.style.setProperty("vertical-align", "middle", "important");
                    el.style.setProperty("outline", "none", "important");
                    el.style.setProperty("box-shadow", "none", "important");
                };

                const conteneurRef = zoneTemps.parentElement;
                const tempsInitial =
                    zoneTemps.tagName === "INPUT"
                        ? (zoneTemps.value || "").trim()
                        : (zoneTemps.textContent || "").trim();

                if (zoneTemps.tagName === "INPUT") {
                    if (document.activeElement !== zoneTemps) {
                        zoneTemps.value = tempsInitial;
                    }
                    appliquerStyleRectangulaireIdentique(zoneTemps);
                    if (zoneTemps.dataset.fzChampTempsModifiable === "1") continue;
                    zoneTemps.dataset.fzChampTempsModifiable = "1";

                    ["click", "mousedown", "touchstart"].forEach((evtName) => {
                        zoneTemps.addEventListener(evtName, (evt) => evt.stopPropagation());
                    });

                    zoneTemps.addEventListener("input", () => {
                        const val = zoneTemps.value || "";
                        if (val.trim()) {
                            convertirTempsTexteEnFourmisSurLigne(conteneurRef, els, val);
                        }
                    });
                } else {
                    let champTempsEditable =
                        zoneTemps.nextElementSibling &&
                            zoneTemps.nextElementSibling.classList &&
                            zoneTemps.nextElementSibling.classList.contains("fz_sablierInlineInput")
                            ? zoneTemps.nextElementSibling
                            : null;

                    if (!champTempsEditable) {
                        champTempsEditable = document.createElement("input");
                        champTempsEditable.type = "text";
                        champTempsEditable.className = "fz_sablierInlineInput";
                        champTempsEditable.value = tempsInitial;
                        champTempsEditable.placeholder = "1j 12h";
                        champTempsEditable.autocomplete = "off";
                        champTempsEditable.title = "Modifier le temps (ex. 1j 12h)";
                        appliquerStyleRectangulaireIdentique(champTempsEditable);

                        zoneTemps.style.setProperty("display", "none", "important");
                        zoneTemps.insertAdjacentElement("afterend", champTempsEditable);

                        ["click", "mousedown", "touchstart"].forEach((evtName) => {
                            champTempsEditable.addEventListener(evtName, (evt) => {
                                evt.stopPropagation();
                            });
                        });

                        champTempsEditable.addEventListener("input", () => {
                            const val = champTempsEditable.value || "";
                            if (val.trim()) {
                                convertirTempsTexteEnFourmisSurLigne(conteneurRef, els, val);
                            }
                        });

                        champTempsEditable.addEventListener("keydown", (evt) => {
                            evt.stopPropagation();
                            if (evt.key === "Enter") {
                                evt.preventDefault();
                                const val = champTempsEditable.value || "";
                                if (val.trim()) {
                                    convertirTempsTexteEnFourmisSurLigne(conteneurRef, els, val);
                                }
                            }
                        });
                    } else if (document.activeElement !== champTempsEditable) {
                        appliquerStyleRectangulaireIdentique(champTempsEditable);
                        zoneTemps.style.setProperty("display", "none", "important");
                    }
                }
            }
        }

        function observerReine() {
            if (!location.pathname.toLowerCase().includes("reine")) return;
            if (window.__fzConseilReineObserver) return;
            let timer = null;
            const obs = new MutationObserver(() => {
                if (document.activeElement && document.activeElement.classList && document.activeElement.classList.contains("fz_sablierInlineInput")) {
                    return;
                }
                clearTimeout(timer);
                timer = setTimeout(() => {
                    if (document.activeElement && document.activeElement.classList && document.activeElement.classList.contains("fz_sablierInlineInput")) {
                        return;
                    }
                    initialiserConversionTempsReine();
                }, 250);
            });
            obs.observe(document.body || document.documentElement, {
                childList: true,
                subtree: true,
            });
            window.__fzConseilReineObserver = obs;
        }


        function afficherDiagReine() {
            if (!location.pathname.toLowerCase().includes("reine")) return;
            const existant = document.getElementById("fz_diag_reine_box");
            if (existant) existant.remove();

            const fourmisEl = document.querySelector("input[id^='input_cout_nombre']") || document.querySelector("span[id^='cout_nombre']");
            const sabliers = [...document.querySelectorAll(".fz_sablierInlineInput")];
            const tempsEl = sabliers[0] || document.querySelector("input[id^='input_cout_temps'], span[id^='cout_temps']");

            const decrire = (label, el) => {
                if (!el) return `${label}: introuvable`;
                const cs = getComputedStyle(el);
                const r = el.getBoundingClientRect ? el.getBoundingClientRect() : { width: 0, height: 0 };
                const p = el.parentElement ? getComputedStyle(el.parentElement) : null;
                return [
                    `${label} <${el.tagName.toLowerCase()} id="${el.id || ""}" class="${el.className || ""}">`,
                    `  size: ${Math.round(r.width)}x${Math.round(r.height)} (css ${cs.width} x ${cs.height})`,
                    `  radius: ${cs.borderRadius} | bg: ${cs.backgroundColor}`,
                    `  border: ${cs.borderTopWidth} ${cs.borderTopStyle} ${cs.borderTopColor}`,
                    `  padding: ${cs.padding} | font: ${cs.fontSize} ${cs.fontFamily}`,
                    p ? `  parent <${el.parentElement.tagName.toLowerCase()}> disp=${p.display} bg=${p.backgroundColor}` : ""
                ].filter(Boolean).join("\n");
            };

            const texte = [
                `SABLIER_INPUTS_CREES: ${sabliers.length}`,
                decrire("FOURMIS", fourmisEl),
                "",
                decrire("TEMPS", tempsEl)
            ].join("\n");

            const box = document.createElement("div");
            box.id = "fz_diag_reine_box";
            box.style.cssText =
                "margin:6px;padding:8px;background:#fff8e7;color:#1f150a;border:2px solid #8b6938;border-radius:4px;font-family:monospace;font-size:10px;line-height:1.35;white-space:pre-wrap;word-break:break-word;position:relative;z-index:99999;";

            const head = document.createElement("div");
            head.style.cssText = "font-weight:bold;margin-bottom:4px;display:flex;justify-content:space-between;align-items:center;";
            head.innerHTML = '<span>DIAG REINE FOURMIS / TEMPS</span><button type="button" id="fz_diag_reine_fermer" style="padding:1px 6px;font-size:10px;cursor:pointer;">Fermer</button>';

            const body = document.createElement("div");
            body.textContent = texte;

            box.appendChild(head);
            box.appendChild(body);

            const anchor = document.body.firstElementChild;
            if (anchor) {
                anchor.insertAdjacentElement("beforebegin", box);
            } else {
                document.body.appendChild(box);
            }

            const btn = document.getElementById("fz_diag_reine_fermer");
            if (btn) btn.addEventListener("click", () => box.remove());
        }


        function detecterTdpActuel() {
            if (location.pathname.toLowerCase().includes("reine")) {
                const nivTabCourant = extraireNiveauTableauReine(document);
                if (typeof nivTabCourant === "number" && nivTabCourant >= 0) {
                    return nivTabCourant;
                }
            }
            const nivLaboCourant = detecterNiveauTechniquePonte();
            if (typeof nivLaboCourant === "number" && nivLaboCourant >= 0) {
                return nivLaboCourant;
            }
            const cache = chargerCache();
            if (cache && cache.reine && typeof cache.reine.niveauTableau === "number" && cache.reine.niveauTableau >= 0) {
                return cache.reine.niveauTableau;
            }
            if (cache && typeof cache.tdpNiveau === "number" && cache.tdpNiveau >= 0) {
                return cache.tdpNiveau;
            }

            return null;
        }

        function obtenirTempsBaseUniteTdp0(cle) {
            const tempsBaseUnites = {
                "ouvriere": 60,
                "jeune soldate naine": 300,
                "soldate naine": 450,
                "naine d'elite": 570,
                "jeune soldate": 740,
                "soldate": 1000,
                "concierge": 1410,
                "artilleuse": 1440,
                "artilleuse d'elite": 1520,
                "soldate d'elite": 1450,
                "tank": 1860,
                "tueuse": 2740,
                "tueuse d'elite": 2740,
            };
            return tempsBaseUnites[cle] || 60;
        }

        function formaterDureeCourte(sec) {
            if (!Number.isFinite(sec) || sec <= 0) return "0s";
            if (sec < 1) {
                if (sec >= 0.01) return `${sec.toFixed(3).replace(".", ",")}s`;
                if (sec >= 0.0001) return `${sec.toFixed(5).replace(".", ",")}s`;
                return `${sec.toFixed(6).replace(".", ",")}s`;
            }
            const total = Math.round(sec);
            const j = Math.floor(total / 86400);
            const h = Math.floor((total % 86400) / 3600);
            const m = Math.floor((total % 3600) / 60);
            const s = total % 60;
            const parts = [];
            if (j > 0) parts.push(`${j}j`);
            if (h > 0) parts.push(`${h}h`);
            if (m > 0) parts.push(`${m}m`);
            if (s > 0 || parts.length === 0) parts.push(`${s}s`);
            return parts.join(" ");
        }

        function ouvrirSimulateurPonte() {
            if (!location.pathname.toLowerCase().includes("reine")) return;

            let modale = document.getElementById("fz_simu_ponte_modale");
            if (modale) {
                modale.style.display = "flex";
                return;
            }

            const cacheCourant = chargerCache();
            const nivsCourantsPage = extraireNiveauxPonteDepuisDoc(document);
            const tdpActuelJeu = detecterTdpActuel();

            function valOuZero(v) {
                return typeof v === "number" && Number.isFinite(v) && v >= 0 ? v : 0;
            }

            const nivTdpInit =
                typeof tdpActuelJeu === "number" && tdpActuelJeu >= 0
                    ? tdpActuelJeu
                    : valOuZero(cacheCourant && cacheCourant.tdpNiveau);
            const nivCouvInit =
                typeof nivsCourantsPage.couveuse === "number" && nivsCourantsPage.couveuse >= 0
                    ? nivsCourantsPage.couveuse
                    : valOuZero(cacheCourant && cacheCourant.couveuseNiveau);
            const nivSolInit =
                typeof nivsCourantsPage.solarium === "number" && nivsCourantsPage.solarium >= 0
                    ? nivsCourantsPage.solarium
                    : valOuZero(cacheCourant && cacheCourant.solariumNiveau);

            let niveauTotal = nivTdpInit + nivCouvInit + nivSolInit;
            const clesUnites = Object.keys(STATS_UNITES);

            // Formule officielle de ponte Fourmizzz :
            // TDP_f = TDP_i * 0,9^(TP + C + S)
            // où TDP_i est le temps de ponte de base de l'unité en secondes (ex. 2740s pour Tueuse d'élite)
            function obtenirTempsBaseCalibreTdp0(cle) {
                return obtenirTempsBaseUniteTdp0(cle);
            }

            function obtenirTempsUnitairePourNiveau(cle, niv) {
                const tempsBase = obtenirTempsBaseUniteTdp0(cle);
                const n = Math.max(0, Number(niv) || 0);
                return tempsBase * Math.pow(0.9, n);
            }

            const etatLignes = {};
            for (const cle of clesUnites) {
                const tInit = obtenirTempsUnitairePourNiveau(cle, niveauTotal);
                etatLignes[cle] = {
                    nombre: 1,
                    tempsSec: tInit,
                    dernierChampModifie: "nombre",
                };
            }

            modale = document.createElement("div");
            modale.id = "fz_simu_ponte_modale";
            modale.style.cssText = [
                "position:fixed",
                "inset:0",
                "background:rgba(0,0,0,0.65)",
                "z-index:100000",
                "display:flex",
                "align-items:center",
                "justify-content:center",
                "padding:10px",
                "font-family:Verdana,Arial,sans-serif",
            ].join(";");

            const fenetre = document.createElement("div");
            fenetre.style.cssText = [
                "width:100%",
                "max-width:520px",
                "max-height:88vh",
                "background:#e7d9ad",
                "color:#1b1307",
                "border:2px solid #7d622b",
                "border-radius:5px",
                "box-shadow:0 8px 28px rgba(0,0,0,0.45)",
                "display:flex",
                "flex-direction:column",
                "overflow:hidden",
            ].join(";");

            const header = document.createElement("div");
            header.style.cssText = [
                "display:flex",
                "align-items:center",
                "justify-content:space-between",
                "padding:8px 10px",
                "background:#cbb679",
                "border-bottom:1px solid #8e7237",
                "font-weight:bold",
                "font-size:12px",
            ].join(";");

            const titreSpan = document.createElement("span");
            titreSpan.textContent = "Simulateur de ponte";

            const btnFermer = document.createElement("button");
            btnFermer.type = "button";
            btnFermer.textContent = "✕";
            btnFermer.title = "Fermer";
            btnFermer.style.cssText = [
                "background:#b64635",
                "color:#fff",
                "border:1px solid #7d291d",
                "border-radius:3px",
                "padding:2px 7px",
                "font-weight:bold",
                "cursor:pointer",
                "font-size:11px",
            ].join(";");
            btnFermer.addEventListener("click", () => {
                modale.style.display = "none";
            });

            header.appendChild(titreSpan);
            header.appendChild(btnFermer);

            const barreTdp = document.createElement("div");
            barreTdp.style.cssText = [
                "display:flex",
                "align-items:center",
                "justify-content:space-between",
                "gap:8px",
                "padding:8px 10px",
                "background:#dcc98e",
                "border-bottom:1px solid #9c8044",
                "font-size:11px",
                "flex-wrap:wrap",
            ].join(";");

            const labelNiv = document.createElement("label");
            labelNiv.htmlFor = "fz_simu_tdp_input";
            labelNiv.textContent = "Niveau (TDP + Couveuse + Solarium) :";
            labelNiv.style.fontWeight = "bold";

            const controleNiv = document.createElement("div");
            controleNiv.style.cssText = "display:inline-flex;align-items:center;gap:4px;";

            const btnMoinsNiv = document.createElement("button");
            btnMoinsNiv.type = "button";
            btnMoinsNiv.textContent = "▼";
            btnMoinsNiv.title = "Diminuer le niveau";
            btnMoinsNiv.style.cssText =
                "padding:2px 7px;background:#efe2b9;border:1px solid #7d622b;border-radius:3px;cursor:pointer;font-weight:bold;font-size:11px;";

            const inputNiveau = document.createElement("input");
            inputNiveau.id = "fz_simu_tdp_input";
            inputNiveau.type = "number";
            inputNiveau.min = "0";
            inputNiveau.max = "500";
            inputNiveau.value = String(niveauTotal);
            inputNiveau.title = "Somme auto de TDP + Couveuse + Solarium, modifiable à la main";
            inputNiveau.style.cssText =
                "width:68px;padding:3px 5px;background:#fff;color:#000;border:1px solid #7d622b;border-radius:3px;font-size:11px;font-weight:bold;text-align:center;";

            const btnPlusNiv = document.createElement("button");
            btnPlusNiv.type = "button";
            btnPlusNiv.textContent = "▲";
            btnPlusNiv.title = "Augmenter le niveau";
            btnPlusNiv.style.cssText =
                "padding:2px 7px;background:#efe2b9;border:1px solid #7d622b;border-radius:3px;cursor:pointer;font-weight:bold;font-size:11px;";

            const zoneGaucheNiv = document.createElement("div");
            zoneGaucheNiv.style.cssText = "display:flex;align-items:center;gap:6px;flex-wrap:wrap;";
            controleNiv.appendChild(btnMoinsNiv);
            controleNiv.appendChild(inputNiveau);
            controleNiv.appendChild(btnPlusNiv);
            zoneGaucheNiv.appendChild(labelNiv);
            zoneGaucheNiv.appendChild(controleNiv);

            const bonusInfo = document.createElement("span");
            bonusInfo.style.cssText = "font-size:10.5px;font-weight:bold;color:#1b1307;white-space:nowrap;";

            barreTdp.appendChild(zoneGaucheNiv);
            barreTdp.appendChild(bonusInfo);

            const wrapTable = document.createElement("div");
            wrapTable.style.cssText = "overflow:auto;flex:1;padding:6px 8px;";

            const table = document.createElement("table");
            table.style.cssText =
                "width:100%;border-collapse:collapse;font-size:11px;background:#f4ebd0;";

            table.innerHTML = `
      <thead>
        <tr style="background:#cbb679;color:#1b1307;text-align:left;">
          <th style="padding:5px 6px;border-bottom:1px solid #8e7237;">Unité</th>
          <th style="padding:5px 6px;border-bottom:1px solid #8e7237;">Nombre</th>
          <th style="padding:5px 6px;border-bottom:1px solid #8e7237;">Temps</th>
        </tr>
      </thead>
      <tbody></tbody>
    `;

            const tbody = table.querySelector("tbody");
            const refsInputs = {};

            for (const cle of clesUnites) {
                const info = STATS_UNITES[cle];
                const tr = document.createElement("tr");
                tr.style.borderBottom = "1px solid #d5c38e";

                const tdUnite = document.createElement("td");
                tdUnite.textContent = info.nom;
                tdUnite.style.cssText = "padding:4px 6px;font-weight:bold;color:#1b1307;";

                const tdNombre = document.createElement("td");
                tdNombre.style.cssText = "padding:4px 6px;";

                const inpNombre = document.createElement("input");
                inpNombre.type = "text";
                inpNombre.value = String(etatLignes[cle].nombre);
                inpNombre.style.cssText =
                    "width:96px;padding:2px 5px;background:#fff;color:#000;border:1px solid #8e7237;border-radius:2px;font-size:10.5px;text-align:right;";

                const tdTemps = document.createElement("td");
                tdTemps.style.cssText = "padding:4px 6px;";

                const inpTemps = document.createElement("input");
                inpTemps.type = "text";
                inpTemps.value = formaterDureeCourte(etatLignes[cle].tempsSec);
                inpTemps.style.cssText =
                    "width:118px;padding:2px 5px;background:#fff;color:#000;border:1px solid #8e7237;border-radius:2px;font-size:10.5px;";

                tdNombre.appendChild(inpNombre);
                tdTemps.appendChild(inpTemps);
                tr.appendChild(tdUnite);
                tr.appendChild(tdNombre);
                tr.appendChild(tdTemps);
                tbody.appendChild(tr);

                refsInputs[cle] = { inpNombre, inpTemps };

                inpNombre.addEventListener("input", () => {
                    const qte = extraireNombre(inpNombre.value);
                    const tUnite = obtenirTempsUnitairePourNiveau(cle, niveauTotal);
                    const totalSec = qte * tUnite;
                    etatLignes[cle].nombre = qte;
                    etatLignes[cle].tempsSec = totalSec;
                    etatLignes[cle].dernierChampModifie = "nombre";
                    if (document.activeElement !== inpTemps) {
                        inpTemps.value = formaterDureeCourte(totalSec);
                    }
                });

                inpTemps.addEventListener("input", () => {
                    const sec = parserDureeSecondes(inpTemps.value);
                    const tUnite = Math.max(0.0000001, obtenirTempsUnitairePourNiveau(cle, niveauTotal));
                    const qte = sec > 0 ? Math.floor(sec / tUnite) : 0;
                    etatLignes[cle].tempsSec = sec;
                    etatLignes[cle].nombre = qte;
                    etatLignes[cle].dernierChampModifie = "temps";
                    if (document.activeElement !== inpNombre) {
                        inpNombre.value = String(qte);
                    }
                });
            }

            function mettreAJourSelonNiveau(nouveauNiv) {
                if (typeof nouveauNiv === "number") {
                    niveauTotal = Math.max(0, Math.floor(nouveauNiv));
                    if (document.activeElement !== inputNiveau) {
                        inputNiveau.value = String(niveauTotal);
                    }
                } else {
                    const raw = String(inputNiveau.value || "").trim();
                    if (raw === "") {
                        bonusInfo.textContent = "Vitesse : ×1,0";
                        return;
                    }
                    const val = parseInt(raw, 10);
                    niveauTotal = Number.isFinite(val) && val >= 0 ? val : 0;
                }

                const mult = Math.pow(0.9, Math.max(0, niveauTotal));
                bonusInfo.textContent = `0,9^${niveauTotal} = ${(mult * 100).toFixed(4).replace(".", ",")}%`;

                for (const cle of clesUnites) {
                    const tUnite = obtenirTempsUnitairePourNiveau(cle, niveauTotal);
                    const st = etatLignes[cle];
                    const { inpNombre, inpTemps } = refsInputs[cle];

                    const totalSec = st.nombre * tUnite;
                    st.tempsSec = totalSec;
                    if (document.activeElement !== inpTemps) {
                        inpTemps.value = formaterDureeCourte(totalSec);
                    }
                    if (document.activeElement !== inpNombre) {
                        inpNombre.value = String(st.nombre);
                    }
                }
                if (typeof calculerNiveauDepuisTroupesEtDuree === "function") {
                    calculerNiveauDepuisTroupesEtDuree();
                }
            }

            btnMoinsNiv.addEventListener("click", () => {
                const cur = parseInt(inputNiveau.value, 10);
                const base = Number.isFinite(cur) && cur >= 0 ? cur : niveauTotal;
                mettreAJourSelonNiveau(Math.max(0, base - 1));
            });

            btnPlusNiv.addEventListener("click", () => {
                const cur = parseInt(inputNiveau.value, 10);
                const base = Number.isFinite(cur) && cur >= 0 ? cur : niveauTotal;
                mettreAJourSelonNiveau(base + 1);
            });

            inputNiveau.addEventListener("input", () => mettreAJourSelonNiveau());
            inputNiveau.addEventListener("change", () => {
                const val = parseInt(inputNiveau.value, 10);
                mettreAJourSelonNiveau(Number.isFinite(val) && val >= 0 ? val : 0);
            });

            const blocTdpInverse = document.createElement("div");
            blocTdpInverse.style.cssText = [
                "padding:8px 10px",
                "background:#dfd09c",
                "border-top:1px solid #9c8044",
                "font-size:10.5px",
                "display:flex",
                "flex-direction:column",
                "gap:6px",
            ].join(";");

            const titreInverse = document.createElement("div");
            titreInverse.textContent = "Trouver le niveau depuis troupes + durée";
            titreInverse.style.cssText = "font-weight:bold;color:#1b1307;";

            const ligneChampsInverse = document.createElement("div");
            ligneChampsInverse.style.cssText = "display:flex;align-items:center;gap:6px;flex-wrap:wrap;";

            const selectUniteInv = document.createElement("select");
            selectUniteInv.style.cssText =
                "padding:3px 5px;background:#fff;color:#000;border:1px solid #7d622b;border-radius:3px;font-size:10.5px;max-width:155px;";
            for (const cle of clesUnites) {
                const opt = document.createElement("option");
                opt.value = cle;
                opt.textContent = STATS_UNITES[cle].nom;
                if (cle === "tueuse d'elite") opt.selected = true;
                selectUniteInv.appendChild(opt);
            }

            const inpQteInv = document.createElement("input");
            inpQteInv.type = "text";
            inpQteInv.placeholder = "Nombre";
            inpQteInv.value = "";
            inpQteInv.style.cssText =
                "width:105px;padding:3px 5px;background:#fff;color:#000;border:1px solid #7d622b;border-radius:3px;font-size:10.5px;text-align:right;";

            function creerCaseDuree(labelTxt, valInit, largeurPx = 46) {
                const wrap = document.createElement("span");
                wrap.style.cssText = "display:inline-flex;align-items:center;gap:2px;";
                const inp = document.createElement("input");
                inp.type = "number";
                inp.min = "0";
                inp.step = "any";
                inp.value = String(valInit);
                inp.title = labelTxt;
                inp.style.cssText = `width:${largeurPx}px;padding:3px 4px;background:#fff;color:#000;border:1px solid #7d622b;border-radius:3px;font-size:10.5px;text-align:right;`;
                const lbl = document.createElement("span");
                lbl.textContent = labelTxt;
                lbl.style.cssText = "font-size:10px;color:#1b1307;";
                wrap.appendChild(inp);
                wrap.appendChild(lbl);
                return { wrap, inp };
            }

            const caseJours = creerCaseDuree("j", "", 44);
            const caseHeures = creerCaseDuree("h", "", 44);
            const caseMinutes = creerCaseDuree("m", "", 46);
            const caseSecondes = creerCaseDuree("s", "", 46);

            const ligneResultatInv = document.createElement("div");
            ligneResultatInv.style.cssText = "display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;";

            const resultatNivSpan = document.createElement("span");
            resultatNivSpan.style.cssText = "font-weight:bold;color:#1b1307;";

            const btnAppliquerNiv = document.createElement("button");
            btnAppliquerNiv.type = "button";
            btnAppliquerNiv.textContent = "Appliquer ce niveau";
            btnAppliquerNiv.style.cssText =
                "padding:3px 8px;background:#efe2b9;color:#1b1307;border:1px solid #7d622b;border-radius:3px;cursor:pointer;font-weight:bold;font-size:10.5px;";

            let dernierNivCalcule = null;

            function lireSecondesCasesInverse() {
                const j = Math.max(0, parseFloat(String(caseJours.inp.value || "0").replace(",", ".")) || 0);
                const h = Math.max(0, parseFloat(String(caseHeures.inp.value || "0").replace(",", ".")) || 0);
                const m = Math.max(0, parseFloat(String(caseMinutes.inp.value || "0").replace(",", ".")) || 0);
                const s = Math.max(0, parseFloat(String(caseSecondes.inp.value || "0").replace(",", ".")) || 0);
                return j * 86400 + h * 3600 + m * 60 + s;
            }

            function calculerNiveauDepuisTroupesEtDuree() {
                const cle = selectUniteInv.value || "tueuse d'elite";
                const qte = extraireNombre(inpQteInv.value);
                const sec = lireSecondesCasesInverse();
                const base0 = obtenirTempsBaseCalibreTdp0(cle);

                if (!qte || qte <= 0) {
                    dernierNivCalcule = null;
                    resultatNivSpan.textContent = "Niveau : — (indique un nombre > 0)";
                    return;
                }
                if (!sec || sec <= 0) {
                    dernierNivCalcule = null;
                    resultatNivSpan.textContent = "Niveau : — (indique une durée > 0)";
                    return;
                }
                if (!base0 || base0 <= 0) {
                    dernierNivCalcule = null;
                    resultatNivSpan.textContent = "Niveau : —";
                    return;
                }

                const tUnit = sec / qte;
                const ratio = tUnit / base0;
                const nivCalc = ratio > 0 ? Math.log(ratio) / Math.log(0.9) : NaN;

                if (!Number.isFinite(nivCalc)) {
                    dernierNivCalcule = null;
                    resultatNivSpan.textContent = "Niveau : —";
                    return;
                }

                if (nivCalc < 0) {
                    dernierNivCalcule = 0;
                    resultatNivSpan.textContent = `Niveau : < 0 (${nivCalc.toFixed(1).replace(".", ",")})`;
                    return;
                }

                dernierNivCalcule = Math.round(nivCalc);
                const exactTxt = nivCalc.toFixed(1).replace(".", ",");
                resultatNivSpan.textContent = `Niveau trouvé : ${exactTxt} (≈ ${dernierNivCalcule})`;
            }

            selectUniteInv.addEventListener("change", calculerNiveauDepuisTroupesEtDuree);
            inpQteInv.addEventListener("input", calculerNiveauDepuisTroupesEtDuree);
            inpQteInv.addEventListener("change", calculerNiveauDepuisTroupesEtDuree);
            [caseJours.inp, caseHeures.inp, caseMinutes.inp, caseSecondes.inp].forEach((inp) => {
                inp.addEventListener("input", calculerNiveauDepuisTroupesEtDuree);
                inp.addEventListener("change", calculerNiveauDepuisTroupesEtDuree);
            });

            btnAppliquerNiv.addEventListener("click", () => {
                if (typeof dernierNivCalcule === "number" && dernierNivCalcule >= 0) {
                    mettreAJourSelonNiveau(dernierNivCalcule);
                }
            });

            ligneChampsInverse.appendChild(selectUniteInv);
            ligneChampsInverse.appendChild(inpQteInv);
            ligneChampsInverse.appendChild(caseJours.wrap);
            ligneChampsInverse.appendChild(caseHeures.wrap);
            ligneChampsInverse.appendChild(caseMinutes.wrap);
            ligneChampsInverse.appendChild(caseSecondes.wrap);
            ligneResultatInv.appendChild(resultatNivSpan);
            ligneResultatInv.appendChild(btnAppliquerNiv);
            blocTdpInverse.appendChild(titreInverse);
            blocTdpInverse.appendChild(ligneChampsInverse);
            blocTdpInverse.appendChild(ligneResultatInv);

            mettreAJourSelonNiveau(niveauTotal);
            calculerNiveauDepuisTroupesEtDuree();

            wrapTable.appendChild(table);
            fenetre.appendChild(header);
            fenetre.appendChild(barreTdp);
            fenetre.appendChild(wrapTable);
            fenetre.appendChild(blocTdpInverse);
            modale.appendChild(fenetre);

            modale.addEventListener("click", (e) => {
                if (e.target === modale) {
                    modale.style.display = "none";
                }
            });

            document.body.appendChild(modale);

            Promise.all([
                fetch("/laboratoire.php", { credentials: "same-origin" }).then((r) => (r && r.ok ? r.text() : "")),
                fetch("/construction.php", { credentials: "same-origin" }).then((r) => (r && r.ok ? r.text() : "")),
            ])
                .then(([htmlLabo, htmlConstr]) => {
                    const domParser = new DOMParser();
                    const docLabo = htmlLabo ? domParser.parseFromString(htmlLabo, "text/html") : null;
                    const docConstr = htmlConstr ? domParser.parseFromString(htmlConstr, "text/html") : null;
                    const nivsLabo = docLabo ? extraireNiveauxPonteDepuisDoc(docLabo) : {};
                    const nivsConstr = docConstr ? extraireNiveauxPonteDepuisDoc(docConstr) : {};
                    const c = chargerCache();
                    const tdpVal =
                        typeof nivsLabo.tdp === "number" && nivsLabo.tdp >= 0
                            ? nivsLabo.tdp
                            : typeof tdpActuelJeu === "number" && tdpActuelJeu >= 0
                                ? tdpActuelJeu
                                : valOuZero(c.tdpNiveau);
                    const couvVal =
                        typeof nivsConstr.couveuse === "number" && nivsConstr.couveuse >= 0
                            ? nivsConstr.couveuse
                            : typeof nivsLabo.couveuse === "number" && nivsLabo.couveuse >= 0
                                ? nivsLabo.couveuse
                                : nivCouvInit;
                    const solVal =
                        typeof nivsConstr.solarium === "number" && nivsConstr.solarium >= 0
                            ? nivsConstr.solarium
                            : typeof nivsLabo.solarium === "number" && nivsLabo.solarium >= 0
                                ? nivsLabo.solarium
                                : nivSolInit;

                    c.tdpNiveau = tdpVal;
                    c.couveuseNiveau = couvVal;
                    c.solariumNiveau = solVal;
                    c.timestamp = Date.now();
                    sauverCache(c);

                    log("Niveaux ponte (TDP, Couveuse, Solarium) :", { tdpVal, couvVal, solVal });
                    inputNiveau.title = `TDP: ${tdpVal} + Couveuse: ${couvVal} + Solarium: ${solVal} (modifiable à la main)`;
                    const sommeLabo = tdpVal + couvVal + solVal;
                    if (document.activeElement !== inputNiveau && sommeLabo !== niveauTotal) {
                        mettreAJourSelonNiveau(sommeLabo);
                    }
                })
                .catch(() => { });
        }



        function injecterBoutonSimulateurReine() {
            if (!location.pathname.toLowerCase().includes("reine")) return;
            const h4 = document.querySelector("#centre > h4") || document.querySelector("#centre h4");
            if (!h4 || !h4.parentElement) return;

            let ligne = document.getElementById("fz_ligne_pontes_header");
            if (!ligne) {
                ligne = document.createElement("div");
                ligne.id = "fz_ligne_pontes_header";
                h4.parentElement.insertBefore(ligne, h4);
                ligne.appendChild(h4);
            }

            let btn = document.getElementById("fz_btn_simulateur_ponte");
            if (!btn) {
                btn = document.createElement("button");
                btn.id = "fz_btn_simulateur_ponte";
                btn.type = "button";
                btn.textContent = "Simulateur de ponte";
                btn.addEventListener("click", (e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    ouvrirSimulateurPonte();
                });
                ligne.appendChild(btn);
            }

            ligne.style.cssText = [
                "display:flex",
                "align-items",
                "justify-content:space-between",
                "gap:8px",
                "width:100%",
                "margin:6px 0 8px 0",
                "box-sizing:border-box",
            ].join(";");

            h4.style.setProperty("display", "inline-block", "important");
            h4.style.setProperty("margin", "0", "important");

            btn.style.cssText = [
                "display:inline-block",
                "margin-left:auto",
                "padding:5px 11px",
                "background:#cbb679",
                "color:#1b1307",
                "border:1px solid #7d622b",
                "border-radius:4px",
                "font-family:Verdana,Arial,sans-serif",
                "font-size:11.5px",
                "font-weight:bold",
                "line-height:1.25",
                "vertical-align:middle",
                "cursor:pointer",
                "white-space:nowrap",
                "flex-shrink:0",
                "box-shadow:0 1px 2px rgba(0,0,0,0.18)",
            ].join(";");
        }

        function demarrer() {
            if (partie === "cache") {
                mettreAJourCacheDepuisPageCourante();
                return;
            }
            if (partie === "labo") {
                injecterStyles();
                mettreAJourCacheDepuisPageCourante();
                executerSurLaboratoire(false);
                observerLaboratoire();
                window.addEventListener("load", () => {
                    observerLaboratoire();
                    setTimeout(() => verifierEtAfficherLabo(false), 300);
                    setTimeout(() => verifierEtAfficherLabo(false), 1200);
                });
            } else {
                mettreAJourCacheDepuisPageCourante();
                initialiserConversionTempsReine();
                observerReine();
                window.addEventListener("load", () => {
                    setTimeout(() => { injecterBoutonSimulateurReine(); initialiserConversionTempsReine(); }, 300);
                });
            }
        }

        demarrer();
    }

}
