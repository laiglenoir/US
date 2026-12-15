class Analyses {
    static panneau = null; static onglets = null; static contenu = null; static modules = new Map(); static actif = null; static dernierContexte = null;
    static init() {
        InterfaceGraphique.init();
        const style = document.createElement('style');
        style.textContent = `
            #fz-analyses-onglets { display: flex; justify-content: center; gap: var(--fz-espacement); padding: 0 var(--fz-padding) var(--fz-padding); flex-shrink: 0; }
            #fz-analyses-onglets button { flex: 1; }
            #fz-analyses-onglets button.actif { background: var(--fz-gradient-titre); box-shadow: var(--fz-ombre-creuse); }
            #fz-analyses-contenu { display: flex; flex-direction: column; min-height: 0; overflow: hidden; }
            #fz-analyses-contenu > section, #fz-analyses-contenu > div { display: flex; flex-direction: column; min-height: 0; overflow: hidden; }
            #fz-analyses-version { display: block; flex-shrink: 0; width: 100%; text-align: center; font-size: 10px; line-height: 10px; margin: -8px 0 0; padding: 0; }
            `;
        document.head.append(style);
        this.panneau = document.createElement('section');
        this.panneau.id = 'fz-analyses';
        this.panneau.className = 'fz-panneau';
        this.panneau.hidden = true;
        this.panneau.innerHTML = `
            <div class="fz-entete">
                <strong class="fz-titre">Analyses</strong>
                <button type="button" id="fz-analyses-fermer" class="fz-bouton fz-fermer">Fermer</button>
            </div>
            <div id="fz-analyses-onglets"></div>
            <div id="fz-analyses-contenu"></div>
            <span id="fz-analyses-version">v__VERSION__</span>
        `;
        document.body.append(this.panneau);
        this.onglets = this.panneau.querySelector('#fz-analyses-onglets');
        this.contenu = this.panneau.querySelector('#fz-analyses-contenu');
        this.panneau.querySelector('#fz-analyses-fermer').onclick = () => this.fermer();
        Boutons.icones.fz_boutonAnalyses = Boutons.icones.fz_boutonBilanTdC;
        Boutons.ajouter('fz_boutonAnalyses', 'Analyse', () => this.ouvrir());
    }
    static enregistrer(id, libelle, ouvrir, reinitialiser = null) { this.modules.set(id, { libelle, ouvrir, reinitialiser }); const bouton = document.createElement('button'); bouton.type = 'button'; bouton.className = 'fz-bouton'; bouton.dataset.module = id; bouton.textContent = libelle; bouton.onclick = () => this.selectionner(id); this.onglets.append(bouton); }
    static ouvrir() { const contexte = SourceDonnees.contexte(); if (this.dernierContexte !== contexte) { for (const module of this.modules.values()) module.reinitialiser?.(); this.dernierContexte = contexte; } this.panneau.hidden = false; const id = (this.modules.has(this.actif) ? this.actif : null) || (SourceDonnees.estForum && this.modules.has('tdc') ? 'tdc' : 'rc'); this.selectionner(id); }
    static fermer() { this.panneau.hidden = true; }
    static selectionner(id) { const module = this.modules.get(id); if (!module) return; this.actif = id; for (const element of this.contenu.children) { element.hidden = true; } for (const bouton of this.onglets.children) { const actif = bouton.dataset.module === id; bouton.classList.toggle('actif', actif); bouton.setAttribute('aria-pressed', actif); } module.ouvrir(); }
}
