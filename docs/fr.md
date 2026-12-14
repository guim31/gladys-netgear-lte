# NETGEAR LTE

Suivez votre **modem 4G LTE NETGEAR** depuis Gladys Assistant : la force et la qualité du signal
mobile, l'opérateur et le type de réseau, si les données mobiles et le WAN Ethernet sont connectés,
les données consommées sur le cycle de facturation et les SMS non lus, avec des scènes sur un SMS
reçu. Tout reste sur votre réseau local : l'intégration lit le `model.json` du modem, l'API de ses
propres pages web, sans aucun cloud.

Développée sans le matériel : vos retours sont bienvenus, sur
[les issues du projet](https://github.com/guim31/gladys-netgear-lte/issues). Cette intégration n'est
pas affiliée à NETGEAR.

## Aperçu

- **Signal** : barres de signal (0 à 5), RSRP, RSRQ, RSSI quand le modem le mesure, et qualité radio.
- **Réseau** : type de réseau (5G, 4G+, 4G, 3G, 2G ou Pas de service), opérateur et itinérance.
- **Connexions** : si les données mobiles sont connectées et, sur les modèles à bascule Ethernet
  (LB1120, LB2120, LM1200), si le WAN Ethernet l'est.
- **Données** : les données consommées sur le cycle de facturation, comptées par le modem.
- **SMS** : le nombre de SMS non lus, et un déclencheur de scène pour chaque SMS reçu.
- **Envoi de SMS, désactivé par défaut** : une action de scène, une fois autorisée.
- **Widget** : le modem en un coup d'œil.

## Prérequis

- Un modem ou hotspot LTE NETGEAR dont l'interface web répond à `/model.json`, joignable par Gladys
  sur le réseau local.
- Le mot de passe administrateur de son interface web.
- Gladys Assistant 5.1 ou plus récent.

### Modèles pris en charge

Les modems NETGEAR que gère l'intégration `netgear_lte` de Home Assistant : LB1120 et LB2120 (modems
LTE à bascule Ethernet), LM1200, hotspots mobiles AirCard 7xx et 8xx (AC785, AC790, AC810…),
Nighthawk MR1100 (M1). Non pris en charge : les Nighthawk 5G M5/M6 (autre interface), les routeurs
Wi-Fi NETGEAR et les Orbi.

## Configuration

- **Adresse du modem** : l'adresse locale de l'interface web, par exemple `192.168.5.1` (LB1120,
  LB2120, LM1200) ou `192.168.1.1` (AirCard, Nighthawk). Ajoutez `:port` au besoin.
- **Mot de passe** : le mot de passe administrateur de l'interface web.
- **Intervalle de rafraîchissement** : de 15 secondes à 5 minutes (30 secondes par défaut).
- **Autoriser l'envoi de SMS** : désactivé par défaut. Activé, l'action de scène « Envoyer un SMS »
  peut envoyer des messages depuis la SIM du modem ; votre forfait peut les facturer.
- **Langue des noms** : la langue des noms de fonctionnalités et du type de réseau, fixés quand
  l'appareil est ajouté à Gladys (français par défaut).

Lancez ensuite **Tester la connexion**, puis ajoutez le modem depuis l'onglet **Découverte**.

## Appareils

### Le modem

Un appareil par modem, nommé d'après son modèle (par exemple « NETGEAR LB2120 »), identifié par son
numéro de série. Une fonctionnalité apparaît dès que le modem a donné sa valeur une fois : un modem
sans bascule Ethernet n'affiche pas de WAN Ethernet.

| Fonctionnalité                  | Type                 | Remarques                                     |
| ------------------------------- | -------------------- | --------------------------------------------- |
| Barres de signal                | signal, 0 à 5        | comme le modem les affiche                    |
| RSRP (dBm)                      | signal, entier       | puissance reçue, -80 est bon, -110 est faible |
| RSRQ (dB)                       | signal, entier       | qualité, -10 est bon, -15 est médiocre        |
| RSSI (dBm)                      | signal, entier       | seulement quand le modem le mesure            |
| Qualité radio                   | signal, %            | la qualité calculée par le modem              |
| Type de réseau                  | texte                | 5G, 4G+, 4G, 3G, 2G, Pas de service           |
| Opérateur                       | texte                | le réseau qu'utilise le modem                 |
| Données mobiles connectées      | binaire, 1 connecté  | la connexion de données du modem              |
| Itinérance                      | binaire, 1 itinérant | le modem utilise un réseau étranger           |
| WAN Ethernet connecté           | binaire, 1 connecté  | modèles à bascule : le lien Internet filaire  |
| Données du cycle de facturation | taille, Go           | compté par le modem, remis à zéro à sa date   |
| SMS non lus                     | compteur             | messages du modem pas encore lus              |
| Température du modem            | température, °C      | la température que donne le modem             |

Les valeurs sont lues à l'intervalle choisi et seuls les changements sont envoyés à Gladys.

## Widgets

**Modem NETGEAR LTE** : les barres de signal, les données du cycle de facturation, les SMS non lus,
puis une liste d'état avec les données mobiles, le WAN Ethernet (modèles à bascule), le réseau et
l'opérateur, et les RSRP et RSRQ. Chaque bloc sauf les connexions peut être masqué dans les réglages
du widget. Le widget fonctionne avant même l'ajout de l'appareil dans Gladys.

## Déclencheurs de scène

- **SMS reçu** : le modem a reçu un SMS. Variables : expéditeur, texte, date. Laissez le filtre
  d'expéditeur vide pour tout numéro, ou tapez-le comme le modem l'affiche (souvent avec l'indicatif,
  `+33…`). Le texte du SMS n'est jamais écrit dans les logs de l'intégration. Les anciens messages,
  présents avant le démarrage de l'intégration, ne déclenchent rien.
- **Données mobiles perdues** : la connexion de données mobiles du modem tombe. Variable : dernier
  type de réseau. Un modem éteint ou injoignable ne déclenche rien : le statut de l'intégration et
  l'appareil le montrent injoignable.
- **Données mobiles rétablies** : elle revient. Variables : type de réseau, durée de la coupure
  (minutes).

Pour un seuil de signal (RSRP sous -110 dBm, par exemple) ou la chute du WAN Ethernet, utilisez le
déclencheur d'appareil habituel de Gladys sur la fonctionnalité correspondante : il propose déjà des
seuils.

## Actions de scène

**Envoyer un SMS** : envoie un SMS depuis la SIM du modem, à un numéro (des chiffres, avec `+` et
l'indicatif) avec un message de 335 caractères au plus ; les variables de scène sont utilisables dans
les deux. Elle nécessite **Autoriser l'envoi de SMS** dans la configuration, sinon l'action échoue en
rouge. Sortie : `status`, `sent` quand le modem a indiqué le SMS comme envoyé, `pending` quand le modem a listé le message sans résultat après une dizaine de secondes. Un message que le modem ne liste jamais échoue en rouge.

## Actions de configuration

**Tester la connexion** : lit le modem tout de suite (même après un mot de passe refusé), et affiche
son modèle, son firmware, le réseau, le signal, les données mobiles, le WAN Ethernet, les SMS non lus
et si l'envoi de SMS est autorisé.

## Exemples de scènes

- Recevoir sur Telegram les SMS de votre alarme ou de votre ouvre-portail : déclencheur **SMS reçu**
  avec l'expéditeur de l'alarme, action « Envoyer un message » avec `{{triggerEvent.data.text}}`.
- Être prévenu quand le lien 4G de secours tombe : déclencheur **Données mobiles perdues**, puis une
  notification.
- Être prévenu quand le LB2120 bascule en 4G : déclencheur d'appareil sur **WAN Ethernet connecté**
  à 0.

## Utilisation du réseau

Tout reste local, entre Gladys et le modem. À chaque lecture, l'intégration lit `/model.json` une
fois : il contient toutes les valeurs et la boîte de réception des SMS. Le cookie de session est
gardé d'une lecture à l'autre ; une connexion (un `model.json` de plus et un formulaire) n'a lieu
qu'au démarrage et quand le modem a oublié la session. Rien n'est écrit dans le modem, hormis les SMS
que vous envoyez.

## Dépannage

- **Le modem ne répond pas à cette adresse** : vérifiez l'adresse, et que Gladys joint le modem (le
  modem est souvent une passerelle sur un autre sous-réseau que votre réseau principal).
- **Pas d'interface web NETGEAR LTE (model.json) à cette adresse** : un autre appareil répond, ou un
  modèle que l'intégration ne prend pas en charge (voir Modèles pris en charge).
- **Mot de passe refusé par le modem** : vérifiez le mot de passe ; l'intégration attend alors une
  demi-heure avant de réessayer, ou réessaie tout de suite quand vous enregistrez la configuration ou
  lancez Tester la connexion.
- **Ce modem n'autorise pas l'envoi de SMS** : activez les SMS dans l'interface web du modem, si le
  modèle le permet.
- Plus de détails avec `LOG_LEVEL=debug` dans les logs de l'intégration (jamais le mot de passe, le
  jeton, les numéros ni les textes des SMS).

## Limites

- Développée sans le matériel, à partir du `model.json` des tests de Home Assistant et de la
  bibliothèque `eternalegypt` : certains firmwares peuvent nommer une valeur autrement.
- Les données du cycle de facturation sont le compteur du modem, remis à zéro le jour de facturation
  réglé dans son interface web.
- L'intégration ne marque pas les SMS comme lus, ne les supprime pas, et ne pilote pas le modem
  (connexion, mode de bascule, redémarrage). Supprimez de temps en temps les anciens SMS dans l'interface web du modem : une boîte pleine peut bloquer les nouveaux messages, et le déclencheur SMS reçu avec eux.

## Retours

Questions, modèles qui marchent ou non, valeurs manquantes : ouvrez une issue sur
[github.com/guim31/gladys-netgear-lte/issues](https://github.com/guim31/gladys-netgear-lte/issues).
La connaissance du protocole vient de la bibliothèque `eternalegypt` d'Anders Melchiorsen et de
l'intégration `netgear_lte` de Home Assistant (Apache 2.0).
