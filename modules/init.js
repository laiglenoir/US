class Initialisation {
    static init() {
        if (window.top !== window.self || !document.body || window.__fzBoiteOutilsInitialisee) return;
        window.__fzBoiteOutilsInitialisee = true;
        Commun.initialiser();
        Configuration.lancer('PREVISIONS', Previsions);
        Configuration.lancer('ARRIVEES', Arrivees);
        Configuration.lancer('BARRE-OUTILS', BarreOutils);
        Configuration.lancer('ANALYSEUR-CHASSE', AnalyseurChasse);
        Configuration.lancer('TRACEUR', Traceur);
        Configuration.lancer('PONTE', Ponte);
        Configuration.lancer('INSPECTEUR', Inspecteur);
        Configuration.lancer('PROFILER', Profiler);
        Configuration.lancer('MENU-ESPIONNAGE', MenuEspionnage);
        Configuration.lancer('TABLEAU-BORD', TableauBord);
        Configuration.lancer('HORLOGE', Horloge);
        Configuration.lancer('CHASSEURS', Chasseurs);
        if (Configuration.estActif('ANALYSES')) {
            lancer('ANALYSES', () => {
                Analyses.init();
                AnalyseRc.init();
                BilanTdC.init();
            });
        }
        const pages = {
            'alliance.php': PageAlliance,
            'armee.php': PageArmee,
            'commerce.php': PageCommerce,
            'construction.php': PageConstruction,
            'ressource.php': PageRessources,
            'ressources.php': PageRessources,
            'laboratoire.php': PageLaboratoire,
            'reine.php': PageReine
        };
        const page = pages[Commun.page];
        if (page) lancer(page.name, () => page.init());
        Configuration.lancer('MENU', Menu);
    }
}
if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', () => Initialisation.init(), { once: true });
else Initialisation.init();
