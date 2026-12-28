# language: fr
Fonctionnalité: Gérer les cours

  Scénario: Importer, sauvegarder et restaurer le catalogue
    Étant donné l’écran de connexion
    Quand je me connecte à l’administration
    Alors les écrans de connexion et d’administration passent axe
    Quand je sauvegarde le catalogue
    Et j’importe un ZIP avec un nouvel épisode
    Alors le catalogue contient le nouvel épisode
    Quand je soumets un texte qui référence une image absente
    Alors le catalogue contient le nouvel épisode
    Quand je modifie le texte du nouvel épisode
    Alors le catalogue affiche son nouveau titre et garde ses médias
    Quand je restaure la sauvegarde
    Alors le nouvel épisode disparaît du catalogue
