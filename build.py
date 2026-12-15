"""Assemble les classes dans l'ordre explicite et publie le bundle validé."""
import json
import re
import subprocess
from pathlib import Path

RACINE = Path(__file__).resolve().parent
BUNDLE = RACINE / 'boite-outils.js'
VERSION_INITIALE = (1, 17, 0)


def main():
    fichiers = json.loads((RACINE / 'build-order.json').read_text(encoding='utf-8'))
    if not isinstance(fichiers, list) or not fichiers or len(set(fichiers)) != len(fichiers):
        raise ValueError('Ordre des modules invalide')
    dossier = RACINE / 'modules'
    sources = []
    for nom in fichiers:
        fichier = dossier / nom
        if not fichier.resolve().is_relative_to(dossier.resolve()) or fichier.suffix != '.js':
            raise ValueError(f'Chemin invalide : {nom}')
        sources.append(fichier.read_text(encoding='utf-8').rstrip())
    attendus = {str(f.relative_to(dossier)).replace('\\', '/') for f in dossier.rglob('*.js')} - {'entete.js'}
    if set(fichiers) != attendus:
        raise ValueError(f'Module absent ou non référencé : {set(fichiers) ^ attendus}')
    entete = (dossier / 'entete.js').read_text(encoding='utf-8').rstrip()
    modele = entete + '\n\n(function () {\n    "use strict";\n' + '\n\n'.join(sources) + '\n})();\n'
    ancien = BUNDLE.read_text(encoding='utf-8') if BUNDLE.exists() else ''
    m = re.search(r'^//\s*@version\s+(\d+\.\d+\.\d+)\s*$', ancien, re.M)
    version = VERSION_INITIALE
    if m:
        v = tuple(map(int, m.group(1).split('.')))
        if v >= VERSION_INITIALE and modele.replace('__VERSION__', m.group(1)) == ancien:
            version = v
        elif v >= VERSION_INITIALE:
            version = (v[0], v[1], v[2] + 1)
    texte_version = '.'.join(map(str, version))
    code = modele.replace('__VERSION__', texte_version)
    if re.search(r'\bclass\s+(?:CalculVA|CalculTDP|HistoriqueArmees\w*|PagePseudo|LanceurChasse)\b', code):
        raise ValueError('Classe exclue présente')
    subprocess.run(['node', '--check'], input=code, encoding='utf-8', check=True)
    subprocess.run(['node', '-e', 'new Function(require("fs").readFileSync(0,"utf8"));'], input=code, encoding='utf-8', check=True)
    subprocess.run(['node', str(RACINE / 'tests' / 'tests.cjs')], input=code, encoding='utf-8', check=True)
    if code == ancien:
        print(f'Code inchangé : {texte_version}')
        return
    temp = BUNDLE.with_suffix('.tmp')
    temp.write_text(code, encoding='utf-8', newline='\n')
    temp.replace(BUNDLE)
    print(f'boite-outils.js : {texte_version}')


if __name__ == '__main__':
    main()
