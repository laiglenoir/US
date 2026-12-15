class PageAlliance {
    static init() {
        Configuration.lancer('SUJETS-MEMBRES', SujetsMembres);
        Configuration.lancer('EXPORT-TDC', ExportTdC);
        Configuration.lancer('PREMIER-POST', PremierPost);
        Configuration.lancer('CHAINE-TDC', ChaineTdcForum);
    }
}
