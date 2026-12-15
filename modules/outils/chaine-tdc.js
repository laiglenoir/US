class ChaineTdc {
    static nettoyer(ligne) {
        return String(ligne || '').replace(/[\u00a0\u202f\u2009]/g, ' ').replace(/\[\/?(?:b|i|u|center|color(?:=[^\]]*)?|player|url(?:=[^\]]*)?)\]/gi, '').replace(/\s+/g, ' ').trim();
    }
    static quantite(valeur) {
        const m = String(valeur).trim().match(/^([\d.,\s]+)\s*([kmgt])?$/i);
        if (!m) return null;
        let n = m[1].replace(/\s/g, '');
        if (m[2]) n = n.replace(',', '.');
        else if (/^\d{1,3}(?:[.,]\d{3})+$/.test(n)) n = n.replace(/[.,]/g, '');
        else if (!/^\d+$/.test(n)) return null;
        const q = Number(n) * ({ k: 1e3, m: 1e6, g: 1e9, t: 1e12 }[m[2]?.toLowerCase()] || 1);
        return Number.isSafeInteger(q) && q > 0 ? q : null;
    }
    static date(texte, reference = new Date()) {
        const relative = texte.match(/\bdans\s+(\d+)\s*(?:j|jours?)\b/i);
        if (relative) {
            if (!(reference instanceof Date) || !Number.isFinite(reference.getTime())) return null;
            const d = new Date(reference);
            d.setDate(d.getDate() + Number(relative[1]));
            d.setHours(0, 0, 0, 0);
            return d;
        }
        const m = texte.match(/^(\d{1,2})\/(\d{1,2})(?:\/(\d{2}|\d{4}))?$/);
        if (!m || !reference) return null;
        const [jour, mois] = m.slice(1, 3).map(Number);
        let annee = m[3] ? Number(m[3]) + (m[3].length === 2 ? 2000 : 0) : reference.getFullYear();
        let d = new Date(annee, mois - 1, jour);
        if (!m[3] && d.getTime() < reference.getTime() - 180 * 86400000) d = new Date(++annee, mois - 1, jour);
        if (!m[3] && d.getTime() > reference.getTime() + 180 * 86400000) d = new Date(--annee, mois - 1, jour);
        return d.getFullYear() === annee && d.getMonth() === mois - 1 && d.getDate() === jour ? d : null;
    }
    static dateTexte(d) {
        return `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}/${d.getFullYear()}`;
    }
    static entree(ligne, reference = new Date()) {
        const m = this.nettoyer(ligne).match(/^(⬆️?|↑)?\s*([^:]+?)\s*:\s*([\d.,\s]+(?:[kmgt])?)\s*cm(?:²|2)\s+(?:le\s+(\d{1,2}\/\d{1,2}(?:\/\d{2,4})?)|(dans\s+\d+\s*(?:j|jours?)))$/i);
        if (!m) return null;
        const quantite = this.quantite(m[3]);
        const date = this.date(m[4] || m[5], reference);
        if (quantite === null || !date) return null;
        const pseudo = m[2].trim();
        return { pseudo, quantite, date, fleche: !!m[1], ligne, cle: Commun.norm(pseudo) + '|' + this.dateTexte(date) };
    }
    static lireReponse(texte, auteur, datePost) {
        const t = this.nettoyer(texte);
        if (/\brentre(?:e|es|s)?\b|vos chasseuses ont conquis/i.test(Commun.norm(t))) return { type: 'retour', pseudo: auteur };
        const dates = [...t.matchAll(/\b(?:arriv[eé]e?|retour|le)\s*:?\s*(?:le\s+)?(\d{1,2}\/\d{1,2}(?:\/\d{2,4})?)\b/gi)];
        const d = t.match(/\bdans\s+\d+\s*(?:j|jours?)\b/i)?.[0] || dates.at(-1)?.[1];
        if (!d || !datePost) return null;
        const date = this.date(d, datePost);
        const produit = t.match(/chasses?\s+lanc[eé]e?s?\s*:?\s*(\d+)\s*[x×*]\s*([\d.,\s]+(?:[kmgt])?)/i);
        const q = t.match(/(?:^|\s)(\d+(?:[.,]\d+)?\s*[kmgt])\b/i) || t.match(/(?:=|chasses?\s+lanc[eé]e?s?\s*:?|^|\s)([\d][\d\s.,]*?)\s*(?:cm(?:²|2)|(?=le\s+\d{1,2}\/))/i);
        const quantite = produit ? Number(produit[1]) * this.quantite(produit[2]) : q ? this.quantite(q[1]) : null;
        if (!date || !Number.isSafeInteger(quantite) || quantite <= 0) return null;
        const ligne = `⬆️ ${auteur} : ${Commun.fmt(quantite)} cm² le ${this.dateTexte(date)}`;
        return { type: 'lancement', entree: this.entree(ligne, datePost) };
    }
    static preparer(source, reponses = [], reference = new Date()) {
        const lignes = String(source).split(/\r?\n/);
        const norm = l => Commun.norm(this.nettoyer(l));
        const floodez = lignes.findIndex(l => /\bfloodez\b/.test(norm(l)));
        const debutRetours = lignes.findIndex(l => /^retours postes\b/.test(norm(l)));
        const debutHistorique = lignes.findIndex(l => /^historique\b/.test(norm(l)));
        const limiteChasses = floodez >= 0 ? floodez : debutRetours >= 0 ? debutRetours : debutHistorique >= 0 ? debutHistorique : lignes.length;
        const debutPasseurs = lignes.findLastIndex((l, i) => i < limiteChasses && /^passeurs\b/.test(norm(l)));
        const debutChasses = lignes.findIndex((l, i) => i > debutPasseurs && i < limiteChasses && this.entree(l, reference));
        const structure = debutPasseurs >= 0 && floodez >= 0;
        if (!structure) throw new Error('Structure Chasseurs / Passeurs / Floodez non reconnue. Le texte source reste inchangé.');
        if (debutRetours >= 0 && debutRetours < floodez || debutHistorique >= 0 && (debutHistorique < floodez || debutRetours >= 0 && debutHistorique < debutRetours)) throw new Error('Ordre des blocs non reconnu.');
        const debut = debutChasses < 0 ? limiteChasses : debutChasses;
        const lire = (a, b) => lignes.slice(a, b).map(l => ({ ligne: l, entree: this.entree(l, reference) }));
        const actifs = lire(debut, limiteChasses);
        const retours = debutRetours >= 0 ? lire(debutRetours + 1, debutHistorique >= 0 ? debutHistorique : lignes.length) : [];
        const historique = debutHistorique >= 0 ? lire(debutHistorique + 1, lignes.length) : [];
        let modifications = 0;
        const ajouter = (bloc, entree) => {
            if (!bloc.some(x => x.entree?.cle === entree.cle)) bloc.push({ ligne: entree.ligne, entree });
        };
        for (const reponse of reponses) {
            const r = this.lireReponse(reponse.texte, reponse.auteur, reponse.date);
            if (!r) continue;
            if (r.type === 'retour') {
                const candidats = actifs.filter(x => x.entree && Commun.norm(x.entree.pseudo) === Commun.norm(r.pseudo));
                // Plusieurs départs simultanés : pas de déplacement arbitraire.
                if (candidats.length !== 1) continue;
                const x = candidats[0];
                actifs.splice(actifs.indexOf(x), 1);
                const ligne = x.entree.ligne.replace(/^\s*(?:⬆️?|↑)\s*/, '');
                ajouter(retours, { ...x.entree, ligne, fleche: false });
                modifications++;
            } else if (r.entree && !actifs.some(x => x.entree?.cle === r.entree.cle)) {
                // Un nouveau lancement archive les retours du même joueur, sans changer leurs quantités.
                for (let i = retours.length - 1; i >= 0; i--) {
                    const x = retours[i];
                    if (x.entree && Commun.norm(x.entree.pseudo) === Commun.norm(r.entree.pseudo)) {
                        ajouter(historique, x.entree);
                        retours.splice(i, 1);
                    }
                }
                ajouter(actifs, r.entree);
                modifications++;
            }
        }
        const dedup = bloc => {
            const vus = new Set();
            return bloc.filter(x => {
                if (!x.entree) return true;
                if (vus.has(x.entree.cle)) { modifications++; return false; }
                vus.add(x.entree.cle); return true;
            }).map(x => x.ligne);
        };
        const suite = [...lignes.slice(0, debut), ...dedup(actifs), ...lignes.slice(limiteChasses, debutRetours >= 0 ? debutRetours : debutHistorique >= 0 ? debutHistorique : lignes.length)];
        if (debutRetours >= 0 || retours.length) suite.push(debutRetours >= 0 ? lignes[debutRetours] : '[b][color=#c5130f]RETOURS POSTÉS :[/color][/b]', ...dedup(retours));
        if (debutHistorique >= 0 || historique.length) suite.push(debutHistorique >= 0 ? lignes[debutHistorique] : '[b][color=#808082]HISTORIQUE :[/color][/b]', ...dedup(historique));
        return { texte: suite.join('\n'), modifications };
    }
}
