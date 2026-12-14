// -----------------------------------------------------------------------------
// Texts the integration sends to Gladys outside the widgets (src/widgets.js):
// connection status, errors, the report of the configuration action, the
// errors and results of the SMS sending. Four languages, the four of the
// Gladys interface; German says "du", Spanish "usted". test/i18n.test.js
// checks every table. Brand names (NETGEAR) stay as is.
// -----------------------------------------------------------------------------

import { ERROR_KINDS } from './netgear/errors.js';

/**
 * An action failure: Gladys shows the thrown message in red, the returned one
 * in green. The message is the multi-language object.
 */
export class ActionFailure extends Error {
  constructor(text) {
    super(text.en);
    this.message = text;
  }
}

export const INIT_FAILED = {
  en: 'Initialization failed, check the integration logs.',
  fr: "L'initialisation a échoué, consultez les logs de l'intégration.",
  de: 'Initialisierung fehlgeschlagen, sieh dir die Protokolle der Integration an.',
  es: 'La inicialización ha fallado, consulte los registros de la integración.',
};

export const CONNECTION_TEXT = {
  noHost: {
    en: 'Enter the address of your NETGEAR modem in the configuration.',
    fr: "Saisissez l'adresse de votre modem NETGEAR dans la configuration.",
    de: 'Gib die Adresse deines NETGEAR-Modems in der Konfiguration ein.',
    es: 'Introduzca la dirección de su módem NETGEAR en la configuración.',
  },
  invalidHost: {
    en: 'Address not understood (local address of the modem), e.g. 192.168.5.1',
    fr: 'Adresse incomprise (adresse locale du modem), ex. 192.168.5.1',
    de: 'Adresse nicht verstanden (lokale Adresse des Modems), z. B. 192.168.5.1',
    es: 'Dirección no válida (dirección local del módem), p. ej. 192.168.5.1',
  },
  noPassword: {
    en: 'Enter the password of the web interface of the modem in the configuration.',
    fr: "Saisissez le mot de passe de l'interface web du modem dans la configuration.",
    de: 'Gib das Passwort der Weboberfläche des Modems in der Konfiguration ein.',
    es: 'Introduzca la contraseña de la interfaz web del módem en la configuración.',
  },
  connecting: {
    en: 'Connecting to the modem…',
    fr: 'Connexion au modem…',
    de: 'Verbindung zum Modem…',
    es: 'Conectando con el módem…',
  },
};

// One short explanation per error kind (src/netgear/errors.js).
export const ERROR_TEXT = {
  [ERROR_KINDS.UNREACHABLE]: {
    en: 'the modem does not answer at this address',
    fr: 'le modem ne répond pas à cette adresse',
    de: 'das Modem antwortet unter dieser Adresse nicht',
    es: 'el módem no responde en esta dirección',
  },
  [ERROR_KINDS.NOT_NETGEAR]: {
    en: 'no NETGEAR LTE web interface (model.json) at this address',
    fr: "pas d'interface web NETGEAR LTE (model.json) à cette adresse",
    de: 'keine NETGEAR-LTE-Weboberfläche (model.json) unter dieser Adresse',
    es: 'no hay interfaz web NETGEAR LTE (model.json) en esta dirección',
  },
  [ERROR_KINDS.AUTH]: {
    en: 'password refused by the modem',
    fr: 'mot de passe refusé par le modem',
    de: 'Passwort vom Modem abgelehnt',
    es: 'contraseña rechazada por el módem',
  },
  [ERROR_KINDS.REFUSED]: {
    en: 'the modem refused the command',
    fr: 'le modem a refusé la commande',
    de: 'das Modem hat den Befehl abgelehnt',
    es: 'el módem ha rechazado la orden',
  },
  [ERROR_KINDS.PROTOCOL]: {
    en: 'unexpected answer from the modem, see the logs',
    fr: 'réponse inattendue du modem, voir les logs',
    de: 'unerwartete Antwort des Modems, sieh in den Protokollen nach',
    es: 'respuesta inesperada del módem, consulte los registros',
  },
};

// The "Test the connection" report.
export const REPORT_TEXT = {
  en: {
    connected: (name, firmware) => `Connected to ${name} (firmware ${firmware}).`,
    network: (type, operator) => `Network: ${type}${operator ? `, ${operator}` : ''}.`,
    signal: (bars, rsrp, rsrq) => `Signal: ${bars}/5 bars, RSRP ${rsrp} dBm, RSRQ ${rsrq} dB.`,
    dataOn: 'Mobile data: connected.',
    dataOff: 'Mobile data: not connected.',
    wanOn: 'Ethernet WAN: connected.',
    wanOff: 'Ethernet WAN: not connected.',
    sms: (count) => `Unread SMS: ${count}.`,
    smsOn: 'SMS sending allowed.',
    smsOff: 'SMS sending not allowed.',
  },
  fr: {
    connected: (name, firmware) => `Connecté à ${name} (firmware ${firmware}).`,
    network: (type, operator) => `Réseau : ${type}${operator ? `, ${operator}` : ''}.`,
    signal: (bars, rsrp, rsrq) => `Signal : ${bars}/5 barres, RSRP ${rsrp} dBm, RSRQ ${rsrq} dB.`,
    dataOn: 'Données mobiles : connectées.',
    dataOff: 'Données mobiles : non connectées.',
    wanOn: 'WAN Ethernet : connecté.',
    wanOff: 'WAN Ethernet : non connecté.',
    sms: (count) => `SMS non lus : ${count}.`,
    smsOn: 'Envoi de SMS autorisé.',
    smsOff: 'Envoi de SMS non autorisé.',
  },
  de: {
    connected: (name, firmware) => `Verbunden mit ${name} (Firmware ${firmware}).`,
    network: (type, operator) => `Netz: ${type}${operator ? `, ${operator}` : ''}.`,
    signal: (bars, rsrp, rsrq) => `Signal: ${bars}/5 Balken, RSRP ${rsrp} dBm, RSRQ ${rsrq} dB.`,
    dataOn: 'Mobile Daten: verbunden.',
    dataOff: 'Mobile Daten: nicht verbunden.',
    wanOn: 'Ethernet-WAN: verbunden.',
    wanOff: 'Ethernet-WAN: nicht verbunden.',
    sms: (count) => `Ungelesene SMS: ${count}.`,
    smsOn: 'SMS-Versand erlaubt.',
    smsOff: 'SMS-Versand nicht erlaubt.',
  },
  es: {
    connected: (name, firmware) => `Conectado a ${name} (firmware ${firmware}).`,
    network: (type, operator) => `Red: ${type}${operator ? `, ${operator}` : ''}.`,
    signal: (bars, rsrp, rsrq) => `Señal: ${bars}/5 barras, RSRP ${rsrp} dBm, RSRQ ${rsrq} dB.`,
    dataOn: 'Datos móviles: conectados.',
    dataOff: 'Datos móviles: no conectados.',
    wanOn: 'WAN Ethernet: conectada.',
    wanOff: 'WAN Ethernet: no conectada.',
    sms: (count) => `SMS no leídos: ${count}.`,
    smsOn: 'Envío de SMS permitido.',
    smsOff: 'Envío de SMS no permitido.',
  },
};

// The SMS scene action.
export const SMS_TEXT = {
  disabled: {
    en: 'SMS sending is not allowed: tick "Allow SMS sending" in the configuration.',
    fr: "L'envoi de SMS est interdit : cochez « Autoriser l'envoi de SMS » dans la configuration.",
    de: 'SMS-Versand ist nicht erlaubt: Aktiviere „SMS-Versand erlauben“ in der Konfiguration.',
    es: 'El envío de SMS no está permitido: marque «Permitir el envío de SMS» en la configuración.',
  },
  badNumber: {
    en: 'Invalid phone number: digits only, with an optional + in front.',
    fr: 'Numéro invalide : des chiffres seulement, avec un + devant au besoin.',
    de: 'Ungültige Nummer: nur Ziffern, bei Bedarf mit einem + davor.',
    es: 'Número no válido: solo cifras, con un + delante si hace falta.',
  },
  noMessage: {
    en: 'The message is empty.',
    fr: 'Le message est vide.',
    de: 'Die Nachricht ist leer.',
    es: 'El mensaje está vacío.',
  },
  tooLong: {
    en: 'The message is too long (335 characters at most).',
    fr: 'Le message est trop long (335 caractères au plus).',
    de: 'Die Nachricht ist zu lang (höchstens 335 Zeichen).',
    es: 'El mensaje es demasiado largo (335 caracteres como máximo).',
  },
  unsupported: {
    en: 'This modem does not allow SMS sending (turned off or not supported).',
    fr: "Ce modem n'autorise pas l'envoi de SMS (désactivé ou non pris en charge).",
    de: 'Dieses Modem erlaubt keinen SMS-Versand (ausgeschaltet oder nicht unterstützt).',
    es: 'Este módem no permite el envío de SMS (desactivado o no compatible).',
  },
};

export const LANGUAGE_FALLBACK = 'en';

/** The error text of a kind, as a sentence. */
export const errorMessage = (kind) => {
  const table = ERROR_TEXT[kind] ?? ERROR_TEXT[ERROR_KINDS.PROTOCOL];
  return Object.fromEntries(
    Object.entries(table).map(([language, text]) => [
      language,
      `${text.charAt(0).toUpperCase()}${text.slice(1)}.`,
    ]),
  );
};

export const pick = (table, language) => table?.[language] ?? table?.[LANGUAGE_FALLBACK] ?? '';
