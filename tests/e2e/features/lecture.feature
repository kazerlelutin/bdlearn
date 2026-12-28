# language: fr
Fonctionnalité: Lire les épisodes

  Scénario: Retrouver une réplique depuis la grammaire
    Étant donné le catalogue
    Quand je filtre le catalogue en japonais
    Et j’ouvre l’épisode japonais
    Alors le lecteur affiche les cases
    Et les écrans du catalogue et du lecteur passent axe
    Quand j’ouvre la grammaire au clavier et je suis une référence
    Alors la réplique ciblée reçoit le focus

  Scénario: Suivre un ancien lien
    Quand j’ouvre l’ancien lien vers le vocabulaire japonais
    Alors l’adresse canonique du vocabulaire est ouverte
