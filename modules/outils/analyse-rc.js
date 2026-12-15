class AnalyseRc {
    static init() {
        const panneau = document.createElement('section');
        panneau.id = 'rc-panneau';
        panneau.hidden = true;
        panneau.innerHTML = `<div class="fz-corps"><div class="fz-actions"><button class="fz-bouton" type="button" data-action="page">Analyser la page</button><button class="fz-bouton" type="button" data-action="texte">Analyser le texte</button></div><label>Rapports de combat à analyser<textarea style="width:100%;min-height:110px" placeholder="Collez les rapports de combat ici"></textarea></label><label>Niveau maximal de recherche : <input type="number" min="10" max="100" step="1" value="${Commun.NIVEAU_MAX}" style="width:70px"></label><p>Les niveaux affichés sont les candidats compatibles avec chaque rapport, pas nécessairement les niveaux actuels.</p><div data-resultats></div></div>`;
        Analyses.contenu.append(panneau);
        const texte = panneau.querySelector('textarea');
        const resultat = panneau.querySelector('[data-resultats]');
        const boutonPage = panneau.querySelector('[data-action="page"]');
        const executer = forum => {
            resultat.replaceChildren();
            const n = panneau.querySelector('input').valueAsNumber;
            if (!Commun.niveauMaxValide(n)) {
                resultat.textContent = 'Saisissez un niveau maximal entre 10 et 100.';
                return;
            }
            Commun.NIVEAU_MAX = n;
            try { localStorage.setItem(Commun.NIVEAU_MAX_CLE, String(n)); } catch (_) { }
            try {
                const { rapports, erreurs } = LectureRc.analyser(texte.value, forum);
                resultat.innerHTML = this.afficher(rapports, erreurs);
            } catch (e) {
                resultat.textContent = `Analyse impossible : ${e.message}`;
            }
        };
        panneau.querySelector('[data-action="texte"]').onclick = () => executer(false);
        boutonPage.onclick = () => { texte.value = SourceDonnees.page(); executer(SourceDonnees.estForum); };
        Analyses.enregistrer('rc', 'Analyse RC', () => {
            boutonPage.hidden = !SourceDonnees.pageDisponible;
            panneau.hidden = false;
        }, () => { resultat.replaceChildren(); texte.value = ''; });
    }
    static afficher(rapports, erreurs) {
        const e = Commun.echapper;
        const f = Commun.fmt;
        const liste = v => v?.length ? v.join(' / ') : 'Indéterminé';
        const couples = v => v?.length ? v.map(c => c.join('/')).join(' · ') : 'Indéterminé';
        if (!rapports.length) return `<p>Aucun rapport exploitable.</p>${erreurs.map(x => `<p>${e(x)}</p>`).join('')}`;
        const lignes = rapports.flatMap(r => ['att', 'def'].map(camp => {
            const n = r.niveaux[camp];
            const nom = camp === 'att' ? r.attaquant : r.cible;
            if (r.occupation && camp === 'def') return `<tr><td>${e(nom)} · RC ${r.numero}</td><td colspan="4">Armée d’occupation : attribution incertaine</td></tr>`;
            const b = n.B || (n.BD || n.BL)?.map(c => c[0]);
            const unique = a => a ? [...new Set(a)].sort((x, y) => x - y) : null;
            return `<tr><td>${e(nom)} · RC ${r.numero}</td><td>${liste(n.A)}</td><td>${liste(unique(b))}</td><td>${couples(n.BD)}</td><td>${couples(n.BL)}</td></tr>`;
        })).join('');
        const bilan = `<h3>Bilan Levels</h3><div style="overflow-x:auto"><table><thead><tr><th>Joueur</th><th>Armes</th><th>Bouclier</th><th>B/Dôme</th><th>B/Loge</th></tr></thead><tbody>${lignes}</tbody></table></div>`;
        const details = rapports.map(r => {
            const corps = Commun.NOMS.map((nom, i) => {
                if (!r.a[i] && !r.d[i] && !r.apresXP[i]) return '';
                return `<tr><td>${e(nom)}</td><td>${f(r.a[i])}</td><td>${f(r.finAtt[i])}</td><td>${f(r.d[i])}</td><td>${f(r.finDef[i])}</td><td>${f(r.apresXP[i])}</td></tr>`;
            }).join('');
            const xp = r.xpBrute.map(x => `<li>${f(x.quantite)} ${e(x.sourceLibelle)} → ${e(x.destLibelle)}</li>`).join('');
            return `<details><summary>RC ${r.numero} — ${e(r.attaquant)} / ${e(r.cible)} — ${e(r.issue)}</summary><p>${e(r.lieu)}${r.date ? ' · ' + e(r.date.texte) : ''}</p><p>Pertes en attaque : ${f(r.pertesAtt)} · en défense : ${f(r.pertesDef)}</p><div style="overflow-x:auto"><table><thead><tr><th>Unité</th><th>Att. avant</th><th>Att. après</th><th>Déf. avant</th><th>Déf. après</th><th>Joueur après XP</th></tr></thead><tbody>${corps}</tbody></table></div><p>XP rapportée :</p><ul>${xp || '<li>Aucune évolution mentionnée</li>'}</ul><p>Protection attaquant : ${e(r.defenses.att.observation || 'Voir Bilan Levels')}</p><p>Protection défenseur : ${e(r.defenses.def.observation || 'Voir Bilan Levels')}</p></details>`;
        }).join('');
        return `<p>${rapports.length} RC traité(s).</p>${bilan}${details}${erreurs.map(x => `<p>${e(x)}</p>`).join('')}`;
    }
}
