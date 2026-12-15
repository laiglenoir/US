class PageArmee {
    static init() {
        Configuration.lancer('REPLACER-ARMEE', ReplacerArmee);
        Configuration.lancer('EXPORT-ARMEE', ExportArmee);
        if (Configuration.estActif('PREVISIONS') || Configuration.estActif('PONTE')) lancer('CACHE-LABO-REINE', () => OutilsLaboReine.init('cache'));
    }
}
