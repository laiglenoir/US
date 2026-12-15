class PageConstruction {
    static init() {
        if (Configuration.estActif('PREVISIONS') || Configuration.estActif('PONTE')) lancer('CACHE-LABO-REINE', () => OutilsLaboReine.init('cache'));
    }
}
