class LectureRc {
    static analyser(texte, forum = false) {
        const somme = Commun.somme;
        const nombre = Commun.nombre;
        const armee = texte => Commun.armee(texte);
        const indexUnite = texte => Commun.indexUnite(texte);
        const retirerPerte = Commun.retirerPerte.bind(Commun);
        const nettoyer = Commun.nettoyer.bind(Commun);
        function decouper(texte) {
            const s = nettoyer(texte);
            const re = /Troupes en attaque\s*:/gi;
            const departs = [...s.matchAll(re)].map(m => {
                const avant = s.slice(0, m.index);
                const titre = avant.match(/(?:Vous attaquez\s+(?:la|le|l['’])\s+|[\w.-]+\s+attaque\s+(?:votre|une de vos colonies)|R[ée]bellion\s+(?:r[ée]ussie|[ée]chou[ée]e)\s+contre\s+)[^\n]*\n\s*$/i);
                return titre ? titre.index : m.index;
            });
            const blocs = [];
            for (let i = 0; i < departs.length; i++) {
                const debut = departs[i];
                const fin = departs[i + 1] ?? s.length;
                const bloc = s.slice(debut, fin);
                if (/Troupes en attaque\s*:/i.test(bloc) && /Troupes en d[eé]fense\s*:/i.test(bloc)) {
                    const contexte = s.slice(Math.max(i ? departs[i - 1] : 0, debut - 180), debut);
                    blocs.push({ texte: bloc, date: Commun.lireDate(contexte) });
                }
            }
            return blocs;
        }

        function decouperForum(texte) { return SourceDonnees.contenusForum(texte).flatMap(p => { const d = p.date; const date = d ? { ms: Date.UTC(d.getFullYear(), d.getMonth(), d.getDate(), d.getHours(), d.getMinutes()), texte: `${d.toLocaleDateString('fr-FR', { day: 'numeric', month: 'short', year: 'numeric' })} à ${d.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' }).replace(':', 'h')}` } : null; return decouper(p.lines.join('\n')).map(b => ({ ...b, auteurPost: p.authorPost, auteur: p.author, dateAuteur: date, date: b.date || date, dateEstimee: !b.date && !!date })); }); }


        function analyserBloc(bloc, numero) {
            const titre = bloc.split(/\n|Troupes en attaque\s*:/i)[0].trim().replace(/\s+/g, ' ');
            const defense = /^([\w.-]+)\s+attaque\s+(?:votre|une de vos colonies)/i.test(titre);
            const attaquant = defense ? (titre.match(/^([\w.-]+)\s+attaque/i)?.[1] || 'Adversaire') : 'Vous';
            const cible = defense ? 'Vous' : (titre.match(/\b(?:de|contre)\s+([^,:.\n]+(?:\.[\w-]+)?)/i)?.[1]?.trim().replace(/^chasse\s+de\s+/i, '') || 'Adversaire');
            const lieu = /loge imp[eé]riale/i.test(titre) ? 'Loge impériale' : /fourmili[eè]re/i.test(titre) ? 'Fourmilière' : 'Terrain de chasse';
            const occupation = /arm[eé]e d.occupation est d[eé]j[aà] pr[eé]sente/i.test(titre);
            const aTxt = bloc.match(/Troupes en attaque\s*:\s*([^\n]*?)\.(?=\s|\n|$)/i)?.[1];
            const dTxt = bloc.match(/Troupes en d[eé]fense\s*:\s*([^\n]*?)\.(?=\s|\n|$)/i)?.[1];
            if (!aTxt || !dTxt) throw new Error('Armées initiales introuvables');
            const a = armee(aTxt);
            const d = armee(dTxt);
            if (a.inconnues.length || d.inconnues.length) throw new Error('Unités non reconnues : ' + [...a.inconnues, ...d.inconnues].join(', '));
            const tours = [];
            const lignes = bloc.split('\n').map((x) => x.trim()).filter(Boolean);
            const reDeg = /(?:Vous infligez|(?:L['’])?ennemie? inflige)\s*([\d ]+)\s*\(\s*\+\s*([\d ]+)\s*\)\s*d[eé]g[aâ]ts[^\n]*?\bet\s+(?:en\s+)?tue(?:z)?\s*([\d ]+)/i;
            for (const ligne of lignes) { const m = ligne.match(reDeg); if (!m) continue; const nous = /^Vous infligez/i.test(ligne); const camp = nous ? (defense ? 'def' : 'att') : (defense ? 'att' : 'def'); tours.push({ camp, base: nombre(m[1]), bonus: nombre(m[2]), pertes: nombre(m[3]) }); }
            if (!tours.length) throw new Error('Aucun tour de combat reconnu');
            const pertesAtt = somme(tours.filter((t) => t.camp === 'def').map((t) => t.pertes));
            const pertesDef = somme(tours.filter((t) => t.camp === 'att').map((t) => t.pertes));
            const finAtt = retirerPerte(a.unites, pertesAtt);
            const finDef = retirerPerte(d.unites, pertesDef);
            const xp = [], xpBrute = [];
            const apresXP = defense ? finDef.unites.slice() : finAtt.unites.slice();
            const reXP = /-\s*([\d ]+)\s+([^\n]+?)\s+sont devenues?\s+des?\s+([^\n.]+)/gi;
            for (const m of bloc.matchAll(reXP)) { const source = indexUnite(m[2].trim()); const dest = indexUnite(m[3].trim()); const quantite = nombre(m[1]); xpBrute.push({ ligne: m[0], sourceLibelle: m[2].trim(), destLibelle: m[3].trim(), source, dest, quantite }); if (source >= 0 && dest >= 0) { const applique = Math.min(quantite, apresXP[source]); apresXP[source] -= applique; apresXP[dest] += applique; xp.push({ source, dest, quantite, applique }); } }
            const armes = { att: null, def: null };
            const attElimine = somme(finAtt.unites) === 0;
            const defElimine = somme(finDef.unites) === 0;
            const issue = attElimine ? (defense ? 'Défense gagnée' : 'Attaque perdue') : defElimine ? (defense ? 'Défense perdue' : 'Attaque gagnée') : 'Issue indéterminée';
            const rapport = { numero, titre, attaquant, cible, lieu, occupation, defense, a: a.unites, d: d.unites, finAtt: finAtt.unites, finDef: finDef.unites, pertesAtt, pertesDef, exces: finAtt.excedent + finDef.excedent, apresXP, xp, xpBrute, tours, armes, issue };
            rapport.defenses = {};
            rapport.niveaux = Object.fromEntries(['att', 'def'].map(camp => [camp, BilanLevels.observation(rapport, camp)]));
            return rapport;
        }

        const blocs = forum ? decouperForum(texte) : decouper(texte);
        const rapports = [], erreurs = [];
        for (const [i, bloc] of blocs.entries()) {
            try {
                const r = analyserBloc(bloc.texte, i + 1);
                if (r.exces) throw new Error('Pertes supérieures aux effectifs');
                const auteur = bloc.auteur || Commun.pseudo || 'Vous';
                if (r.attaquant === 'Vous') r.attaquant = auteur;
                if (r.cible === 'Vous') r.cible = auteur;
                r.date = bloc.date;
                rapports.push(r);
            } catch (e) { erreurs.push(`RC ${i + 1} : ${e.message}`); }
        }
        return { rapports, erreurs };
    }
}
