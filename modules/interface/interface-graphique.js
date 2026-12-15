class InterfaceGraphique {
    static init() {
        if (document.getElementById('fz-style-commun')) return;
        const style = document.createElement('style');
        style.id = 'fz-style-commun';
        style.textContent = `
            :root {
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
            .fz-panneau { position: fixed; top: 4vh; left: 0; right: 0; margin: 0 auto; width: 92vw; max-width: 900px; max-height: 85vh; z-index: 2147483646; background: var(--fz-gradient-fond); color: var(--fz-texte); border: 2px solid var(--fz-bordure); border-radius: var(--fz-rayon-panneau); box-shadow: var(--fz-ombre-panneau); display: flex; flex-direction: column; overflow: hidden; font: var(--fz-taille-texte) var(--fz-police); text-align: left; }
            .fz-entete { position: relative; display: flex; align-items: center; justify-content: center; flex-shrink: 0; padding: 10px 85px; }
            .fz-version { position: absolute; left: 10px; color: var(--fz-texte-secondaire); font-size: var(--fz-taille-11); }
            .fz-titre { background: var(--fz-gradient-titre); box-shadow: var(--fz-ombre-relief); text-shadow: var(--fz-ombre-texte); border: 1px solid var(--fz-bordure); border-radius: 30px; padding: 7px 20px; min-width: 55%; font-size: var(--fz-taille-15); font-weight: 600; text-align: center; text-transform: uppercase; }
            .fz-corps { overflow: auto; min-height: 0; padding: var(--fz-padding); }
            .fz-actions { display: flex; flex-wrap: wrap; justify-content: center; gap: var(--fz-espacement); margin-bottom: 8px; }
            .fz-panneau button.fz-bouton { background: var(--fz-gradient-bouton); box-shadow: var(--fz-ombre-relief); text-shadow: var(--fz-ombre-texte); transition: box-shadow 0.15s, transform 0.15s; color: var(--fz-texte); border: 1px solid var(--fz-bordure); border-radius: var(--fz-rayon-bouton); padding: 7px 12px; font: 600 var(--fz-taille-13) var(--fz-police); cursor: pointer; }
            .fz-panneau button.fz-bouton:hover { background: var(--fz-gradient-survol); }
            .fz-panneau button.fz-bouton:active { box-shadow: var(--fz-ombre-creuse); transform: translateY(1px); }
            .fz-fermer { position: absolute; right: 10px; }
            .fz-cartes { display: grid; grid-template-columns: repeat( auto-fit, minmax(100px, 1fr) ); gap: var(--fz-espacement); margin-bottom: 10px; }
            .fz-carte { display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 4px; padding: 8px; background: var(--fz-gradient-carte); border: 1px solid #b89a5e; box-shadow: var(--fz-ombre-relief); text-shadow: var(--fz-ombre-texte); border-radius: var(--fz-rayon-carte); text-align: center; }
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
            .fz-panneau textarea.fz-saisie { width: 100%; min-height: 125px; resize: vertical; background: var(--fz-saisie); color: var(--fz-texte); border: 1px solid var(--fz-bordure); border-radius: var(--fz-rayon-carte); padding: 10px; font: var(--fz-taille-13) Consolas, monospace; box-shadow: var(--fz-ombre-creuse); }
            .fz-panneau table { width: 100%; border-collapse: collapse; margin: 10px 0; font-size: var(--fz-taille-12); }
            .fz-panneau th,
            .fz-panneau td { border-bottom: 1px solid var(--fz-bordure); padding: 6px; text-align: right; white-space: nowrap; }
            .fz-panneau th:first-child,
            .fz-panneau td:first-child { text-align: left; }
            .fz-panneau small,
            .fz-note { color: var(--fz-texte-secondaire); }
            .fz-note { margin: 8px 0; }
            .fz-alerte { color: var(--fz-alerte); }
            .fz-interieur { padding: 10px; background: var(--fz-fond); overflow-x: auto; }
            .fz-table-scroll { overflow-x: auto; }
            @media (max-width: 650px) { .fz-panneau { top: 2vh; width: 96vw; max-height: 90vh; } .fz-entete { padding: 10px 75px; } .fz-titre { width: 100%; padding: 7px; font-size: var(--fz-taille-13); } .fz-carte { padding: 6px 3px; font-size: var(--fz-taille-12); } .fz-carte strong { font-size: var(--fz-taille-14); } }
        `;
        document.head.append(style);
    }
    static details(titre, resume, contenu, id = '', classes = '') {
        return `<details${id ? ` id="${id}"` : ''} class="fz-detail${classes ? ` ${classes}` : ''}">
            <summary><strong>${titre}</strong>${resume ? ` — ${resume}` : ''}</summary>
            <div class="fz-interieur">${contenu}</div>
        </details>`;
    }
    static tableau(colonnes, lignes, id = '', classes = '') {
        return `<div class="fz-table-scroll">
            <table${id ? ` id="${id}"` : ''}${classes ? ` class="${classes}"` : ''}>
                <thead><tr>${colonnes.map(c => `<th>${c}</th>`).join('')}</tr></thead>
                <tbody>${lignes.join('')}</tbody>
            </table>
        </div>`;
    }
    static lienRC(r) {
        if (r.volTDC) return 'Vol de TdC';
        return `<a href="#rc-combat-${r.numero}" class="rc-lien-combat" data-numero="${r.numero}">RC ${r.numero}</a>`;
    }
    static referenceCourteRC(r) {
        const esc = Commun.echapper;
        if (!r) return 'Référence indisponible';
        const nom = r.volTDC || r.numero < 0 ? `Vol de TdC chez ${esc(r.cible || '—')}` : this.lienRC(r);
        return `${nom} (${esc(r.date?.texte || 'date inconnue')}${r.dateEstimee ? ' *' : ''})`;
    }
    static referenceRC(r) {
        const esc = Commun.echapper;
        return `${this.lienRC(r)} — ${esc(r.auteur || '—')} [${esc(r.dateAuteur?.texte || '—')}]<br>${esc(r.date?.texte || '—')}${r.dateEstimee ? ' *' : ''}`;
    }

}
