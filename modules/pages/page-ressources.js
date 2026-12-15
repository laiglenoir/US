class PageRessources {
    static init() {
        if (location.hostname === 's1.fourmizzz.fr') {
            Configuration.lancer('LANCEUR-CHASSES', LanceurChasses);
        }
    }
}
