# language: fr
Fonctionnalité: Gérer les cours

  Scénario: Importer, sauvegarder et restaurer le catalogue
    Étant donné l’écran de connexion
    Quand je me connecte à l’administration
    Alors les écrans de connexion et d’administration passent axe
    Quand je sauvegarde le catalogue
    Et j’importe un ZIP avec un nouvel épisode
    Alors le catalogue contient le nouvel épisode
    Et l’onglet Histoires affiche une carte par histoire
    Quand je soumets un texte qui référence une image absente
    Alors le catalogue contient le nouvel épisode
    Quand je réimporte le même épisode en ZIP avec un autre titre
    Alors l’épisode existant affiche le titre du ZIP
    Quand je modifie le texte du nouvel épisode
    Alors le catalogue affiche son nouveau titre et garde ses médias
    Quand je restaure la sauvegarde initiale
    Alors le nouvel épisode disparaît du catalogue

  Scénario: Supprimer une histoire traduite depuis sa carte et la restaurer
    Étant donné l’écran de connexion
    Quand je me connecte à l’administration
    Et j’annule la suppression de l’histoire
    Alors les cinq versions de l’histoire sont dans le catalogue
    Quand je confirme la suppression de l’histoire
    Alors le catalogue est vide et les anciennes pages répondent 404
    Quand je restaure la sauvegarde
    Alors les cinq versions de l’histoire sont dans le catalogue
