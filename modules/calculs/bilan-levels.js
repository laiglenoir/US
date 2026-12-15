class BilanLevels {
    static TYPES = ['A', 'B', 'D', 'L'];

    static facteursRiposte(r) {
        const att = r.tours?.find(t => t.camp === 'att');
        const def = r.tours?.find(t => t.camp === 'def');
        if (!att || !def || !r.d?.length || !r.d.every(n => Number.isSafeInteger(n) && n >= 0) || !Number.isSafeInteger(def.base)) return [];
        const coefficients = Commun.UNITES.DEF;
        let min = 0n, max = 0n;
        for (let i = 0; i < r.d.length; i++) {
            min += BigInt(Math.max(0, r.d[i] - 1)) * BigInt(coefficients[i]);
            max += BigInt(r.d[i]) * BigInt(coefficients[i]);
        }
        const facteurs = att.pertes >= Commun.somme(r.d) ? [1, 3, 10] : [10];
        if (def.base === 0) return max === 0n ? facteurs : [];
        const lo = BigInt(def.base - 1) * 10n, hi = BigInt(def.base) * 10n;
        return facteurs.filter(f => max * BigInt(f) > lo && min * BigInt(f) < hi);
    }
    static armesCompatibles(r, camp) {
        const tours = r.tours?.filter(t => t.camp === camp) ?? [];
        const unites = camp === 'att' ? r.a : r.d;
        const coefficients = camp === 'att' ? Commun.UNITES.ATT : Commun.UNITES.DEF;
        if (!tours.length || !unites?.length || !unites.every(n => Number.isSafeInteger(n) && n >= 0)) return null;
        const facteurs = camp === 'def' ? this.facteursRiposte(r).map(BigInt) : [10n];
        let min = 0n, max = 0n;
        for (let i = 0; i < unites.length; i++) {
            min += BigInt(Math.max(0, unites[i] - 1)) * BigInt(coefficients[i]);
            max += BigInt(unites[i]) * BigInt(coefficients[i]);
        }
        const candidats = [];
        for (let A = 0; A <= Commun.NIVEAU_MAX; A++) {
            const niveau = BigInt(A);
            const compatible = tours.every((t, i) => {
                if (!Number.isSafeInteger(t.base) || !Number.isSafeInteger(t.bonus) || t.base < 0 || t.bonus < 0) return false;
                if (t.base === 0) return t.bonus === 0 && (i > 0 || max === 0n);
                let lo = BigInt(t.base - 1) * 10n, hi = BigInt(t.base) * 10n;
                const compatible = (bas, haut) => {
                    if (haut <= bas) return false;
                    if (A === 0) return t.bonus === 0;
                    if (t.bonus === 0) return false;
                    return niveau * haut > BigInt(t.bonus - 1) * 100n && niveau * bas < BigInt(t.bonus) * 100n;
                };
                if (i > 0) return compatible(lo, hi);
                return facteurs.some(f => compatible(min * f > lo ? min * f : lo, max * f < hi ? max * f : hi));
            });
            if (compatible) candidats.push(A);
        }
        return candidats.length ? candidats : null;
    }
    static bonusCompatibles(r, camp) {
        const resultat = { bouclier: null, boucliers: [], lieu: [], observation: '', fiabilite: null };
        const attaque = r.tours?.find(t => t.camp === (camp === 'att' ? 'def' : 'att'));
        const avant = camp === 'att' ? r.a : r.d;
        if (!attaque || !avant?.some(n => n > 0) || !attaque.pertes) {
            resultat.observation = 'Aucune perte au premier tour';
            return resultat;
        }
        if (attaque.pertes >= Commun.somme(avant)) {
            resultat.observation = 'Destruction totale au premier tour';
            return resultat;
        }
        if (![attaque.base, attaque.bonus, attaque.pertes, ...avant].every(n => Number.isSafeInteger(n) && n >= 0)) return resultat;
        const apres = Commun.retirerPerte(avant, attaque.pertes).unites;
        const pivot = apres.findIndex(n => n > 0);
        if (pivot < 0) return resultat;
        const V = Commun.UNITES.VIE;
        let min = 0n, max = 0n;
        let perdue = 0;
        for (let i = 0; i <= pivot; i++) {
            const delta = avant[i] - apres[i];
            if (!avant[i]) continue;
            perdue += delta * V[i];
            min += BigInt(Math.max(0, delta - 1)) * BigInt(V[i]);
            max += BigInt(delta + (i === pivot ? 1 : 0)) * BigInt(V[i]);
        }
        resultat.fiabilite = perdue / V[pivot];
        resultat.fragile = resultat.fiabilite < 100;

        if (resultat.fragile) {
            resultat.observation = `Pertes insuffisantes (${resultat.fiabilite.toFixed(2)} / 100)`;
            return resultat;
        }
        const bas = 20n * (BigInt(Math.max(0, attaque.base - 1)) + BigInt(Math.max(0, attaque.bonus - 1)));
        const haut = 20n * (BigInt(attaque.base) + BigInt(attaque.bonus));
        const compatible = p => haut >= min * BigInt(p) && bas <= max * BigInt(p);
        const lieu = camp === 'att' || r.lieu === 'Terrain de chasse' ? 0 : r.lieu === 'Fourmilière' ? 1 : r.lieu === 'Loge impériale' ? 3 : null;
        if (lieu === null) { resultat.observation = 'Lieu non reconnu'; return resultat; }
        for (let b = 0; b <= Commun.NIVEAU_MAX; b++) {
            if (!lieu) {
                if (compatible(20 + 2 * b)) resultat.boucliers.push(b);
            } else {
                for (let niveau = 0; niveau <= Commun.NIVEAU_MAX; niveau++) {
                    if (compatible(20 + 2 * b + (niveau + 2) * lieu)) resultat.lieu.push([b, niveau]);
                }
            }
        }
        if (!lieu) {
            if (resultat.boucliers.length === 1) resultat.bouclier = resultat.boucliers[0];
            else resultat.observation = resultat.boucliers.length ? `Boucliers compatibles : ${resultat.boucliers.join(', ')}` : 'Aucun bouclier compatible';
        } else if (!resultat.lieu.length) resultat.observation = 'Aucun couple compatible';
        return resultat;
    }
    static observation(r, camp) {
        const structure = r.tours?.length && r.tours.every((t, i) => t.camp === (i % 2 ? 'def' : 'att'));
        const protection = structure ? this.bonusCompatibles(r, camp) : { bouclier: null, boucliers: [], lieu: [], observation: "Structure du RC indéterminée", fiabilite: null };
        r.defenses[camp] = protection;
        const armes = structure ? this.armesCompatibles(r, camp) : null;
        r.armes[camp] = armes?.length === 1 ? armes[0] : null;
        return {
            A: armes,
            B: !protection.fragile && protection.boucliers.length ? [...protection.boucliers] : null,
            D: null,
            L: null,
            BD: !protection.fragile && camp === 'def' && r.lieu === 'Fourmilière' && protection.lieu.length ? protection.lieu.map(c => [...c]) : null,
            BL: !protection.fragile && camp === 'def' && r.lieu === 'Loge impériale' && protection.lieu.length ? protection.lieu.map(c => [...c]) : null,
            bornes: {
                A: { min: 0, max: Infinity },
                B: { min: 0, max: Infinity },
                D: { min: 0, max: Infinity },
                L: { min: 0, max: Infinity }
            },
            contradiction: false
        };
    }


}
