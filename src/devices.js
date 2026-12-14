// -----------------------------------------------------------------------------
// The Gladys device of the integration: the modem, with the category/type
// couples of the core table (see test/gladys-rules.test.js):
//
//   - signal: bars (0-5), RSRP, RSRQ, RSSI and radio quality (signal/integer:
//     the front knows no dBm unit, so the unit is in the name);
//   - network: type (5G, 4G+, 4G, 3G, 2G, no service) and operator
//     (text/text);
//   - mobile data connected, roaming, Ethernet WAN connected on the failover
//     models (input/binary, 1 = yes);
//   - data of the billing cycle, as the modem counts it (data/size, GB);
//   - unread SMS (counter-sensor/integer);
//   - temperature of the modem (device-temperature-sensor/decimal, °C).
//
// A feature appears once the modem has given its value at least once: a
// modem without Ethernet WAN never shows an empty WAN feature. Nothing is
// controllable as a device feature: the SMS sending is a scene action, off by
// default.
//
// Identity (external id, permanent): the serial number of the modem (FSN,
// as Home Assistant), else its IMEI, else the address typed in the
// configuration.
//
// The device is published with should_poll: false: the integration reads the
// modem on its own timer (src/hub.js).
// -----------------------------------------------------------------------------

import {
  DEVICE_FEATURE_CATEGORIES,
  DEVICE_FEATURE_TYPES,
  DEVICE_FEATURE_UNITS,
} from '@gladysassistant/integration-sdk';

export const DEVICE_TYPE = 'modem';

// Suffixes of the feature external ids: permanent once published.
export const FEATURE_KEYS = Object.freeze({
  BARS: 'signal_bars',
  RSRP: 'rsrp',
  RSRQ: 'rsrq',
  RSSI: 'rssi',
  QUALITY: 'radio_quality',
  NETWORK: 'network_type',
  OPERATOR: 'operator',
  CONNECTED: 'connected',
  ROAMING: 'roaming',
  WAN: 'wan_connected',
  DATA: 'cycle_data',
  SMS: 'unread_sms',
  TEMPERATURE: 'temperature',
});

// Feature names and the "no service" network type, in the language chosen in
// the configuration (Gladys does not tell a device integration the user's
// language). Frozen at creation in Gladys.
export const NAMES = {
  en: {
    [FEATURE_KEYS.BARS]: 'Signal bars',
    [FEATURE_KEYS.RSRP]: 'RSRP (dBm)',
    [FEATURE_KEYS.RSRQ]: 'RSRQ (dB)',
    [FEATURE_KEYS.RSSI]: 'RSSI (dBm)',
    [FEATURE_KEYS.QUALITY]: 'Radio quality',
    [FEATURE_KEYS.NETWORK]: 'Network type',
    [FEATURE_KEYS.OPERATOR]: 'Operator',
    [FEATURE_KEYS.CONNECTED]: 'Mobile data connected',
    [FEATURE_KEYS.ROAMING]: 'Roaming',
    [FEATURE_KEYS.WAN]: 'Ethernet WAN connected',
    [FEATURE_KEYS.DATA]: 'Data this billing cycle',
    [FEATURE_KEYS.SMS]: 'Unread SMS',
    [FEATURE_KEYS.TEMPERATURE]: 'Modem temperature',
    noService: 'No service',
  },
  fr: {
    [FEATURE_KEYS.BARS]: 'Barres de signal',
    [FEATURE_KEYS.RSRP]: 'RSRP (dBm)',
    [FEATURE_KEYS.RSRQ]: 'RSRQ (dB)',
    [FEATURE_KEYS.RSSI]: 'RSSI (dBm)',
    [FEATURE_KEYS.QUALITY]: 'Qualité radio',
    [FEATURE_KEYS.NETWORK]: 'Type de réseau',
    [FEATURE_KEYS.OPERATOR]: 'Opérateur',
    [FEATURE_KEYS.CONNECTED]: 'Données mobiles connectées',
    [FEATURE_KEYS.ROAMING]: 'Itinérance',
    [FEATURE_KEYS.WAN]: 'WAN Ethernet connecté',
    [FEATURE_KEYS.DATA]: 'Données du cycle de facturation',
    [FEATURE_KEYS.SMS]: 'SMS non lus',
    [FEATURE_KEYS.TEMPERATURE]: 'Température du modem',
    noService: 'Pas de service',
  },
  de: {
    [FEATURE_KEYS.BARS]: 'Signalbalken',
    [FEATURE_KEYS.RSRP]: 'RSRP (dBm)',
    [FEATURE_KEYS.RSRQ]: 'RSRQ (dB)',
    [FEATURE_KEYS.RSSI]: 'RSSI (dBm)',
    [FEATURE_KEYS.QUALITY]: 'Funkqualität',
    [FEATURE_KEYS.NETWORK]: 'Netztyp',
    [FEATURE_KEYS.OPERATOR]: 'Netzbetreiber',
    [FEATURE_KEYS.CONNECTED]: 'Mobile Daten verbunden',
    [FEATURE_KEYS.ROAMING]: 'Roaming',
    [FEATURE_KEYS.WAN]: 'Ethernet-WAN verbunden',
    [FEATURE_KEYS.DATA]: 'Daten im Abrechnungszeitraum',
    [FEATURE_KEYS.SMS]: 'Ungelesene SMS',
    [FEATURE_KEYS.TEMPERATURE]: 'Modemtemperatur',
    noService: 'Kein Netz',
  },
  es: {
    [FEATURE_KEYS.BARS]: 'Barras de señal',
    [FEATURE_KEYS.RSRP]: 'RSRP (dBm)',
    [FEATURE_KEYS.RSRQ]: 'RSRQ (dB)',
    [FEATURE_KEYS.RSSI]: 'RSSI (dBm)',
    [FEATURE_KEYS.QUALITY]: 'Calidad de radio',
    [FEATURE_KEYS.NETWORK]: 'Tipo de red',
    [FEATURE_KEYS.OPERATOR]: 'Operador',
    [FEATURE_KEYS.CONNECTED]: 'Datos móviles conectados',
    [FEATURE_KEYS.ROAMING]: 'Itinerancia',
    [FEATURE_KEYS.WAN]: 'WAN Ethernet conectada',
    [FEATURE_KEYS.DATA]: 'Datos del ciclo de facturación',
    [FEATURE_KEYS.SMS]: 'SMS no leídos',
    [FEATURE_KEYS.TEMPERATURE]: 'Temperatura del módem',
    noService: 'Sin servicio',
  },
};

export const names = (language) => NAMES[language] ?? NAMES.en;

// Display bounds (the core never applies them on write), wider than the
// ranges of src/netgear/model.js so a value read never falls outside.
export const BOUNDS = Object.freeze({
  [FEATURE_KEYS.BARS]: [0, 5],
  [FEATURE_KEYS.RSRP]: [-160, -30],
  [FEATURE_KEYS.RSRQ]: [-45, 20],
  [FEATURE_KEYS.RSSI]: [-130, -10],
  [FEATURE_KEYS.QUALITY]: [0, 100],
  [FEATURE_KEYS.DATA]: [0, 1_000_000],
  [FEATURE_KEYS.SMS]: [0, 100_000],
  [FEATURE_KEYS.TEMPERATURE]: [-40, 125],
});

// The capability flag of the modem (src/hub.js) each feature waits for.
const FEATURES = [
  [FEATURE_KEYS.BARS, 'hasBars', 'signal'],
  [FEATURE_KEYS.RSRP, 'hasRsrp', 'signal'],
  [FEATURE_KEYS.RSRQ, 'hasRsrq', 'signal'],
  [FEATURE_KEYS.RSSI, 'hasRssi', 'signal'],
  [FEATURE_KEYS.QUALITY, 'hasQuality', 'percent'],
  [FEATURE_KEYS.NETWORK, null, 'text'],
  [FEATURE_KEYS.OPERATOR, 'hasOperator', 'text'],
  [FEATURE_KEYS.CONNECTED, 'hasConnection', 'binary'],
  [FEATURE_KEYS.ROAMING, 'hasRoaming', 'binary'],
  [FEATURE_KEYS.WAN, 'hasWan', 'binary'],
  [FEATURE_KEYS.DATA, 'hasData', 'data'],
  [FEATURE_KEYS.SMS, 'hasSms', 'counter'],
  [FEATURE_KEYS.TEMPERATURE, 'hasTemperature', 'temperature'],
];

// Capability flags, in the order of FEATURES (src/hub.js sets them).
export const CAPABILITY_FLAGS = FEATURES.map(([, flag]) => flag).filter(Boolean);

const sensor = (definition) => ({
  read_only: true,
  has_feedback: false,
  keep_history: true,
  ...definition,
});

const definitions = {
  signal: (key) =>
    sensor({
      category: DEVICE_FEATURE_CATEGORIES.SIGNAL,
      type: DEVICE_FEATURE_TYPES.SENSOR.INTEGER,
      min: BOUNDS[key][0],
      max: BOUNDS[key][1],
    }),
  text: () =>
    sensor({
      category: DEVICE_FEATURE_CATEGORIES.TEXT,
      type: DEVICE_FEATURE_TYPES.TEXT.TEXT,
      min: 0,
      max: 0,
    }),
  binary: () =>
    sensor({
      category: DEVICE_FEATURE_CATEGORIES.INPUT,
      type: DEVICE_FEATURE_TYPES.SENSOR.BINARY,
      min: 0,
      max: 1,
    }),
  data: (key) =>
    sensor({
      category: DEVICE_FEATURE_CATEGORIES.DATA,
      type: DEVICE_FEATURE_TYPES.DATA.SIZE,
      unit: DEVICE_FEATURE_UNITS.GIGABYTE,
      min: BOUNDS[key][0],
      max: BOUNDS[key][1],
    }),
  percent: (key) =>
    sensor({
      category: DEVICE_FEATURE_CATEGORIES.SIGNAL,
      type: DEVICE_FEATURE_TYPES.SENSOR.INTEGER,
      unit: DEVICE_FEATURE_UNITS.PERCENT,
      min: BOUNDS[key][0],
      max: BOUNDS[key][1],
    }),
  temperature: (key) =>
    sensor({
      category: DEVICE_FEATURE_CATEGORIES.DEVICE_TEMPERATURE_SENSOR,
      type: DEVICE_FEATURE_TYPES.SENSOR.DECIMAL,
      unit: DEVICE_FEATURE_UNITS.CELSIUS,
      min: BOUNDS[key][0],
      max: BOUNDS[key][1],
    }),
  counter: (key) =>
    sensor({
      category: DEVICE_FEATURE_CATEGORIES.COUNTER_SENSOR,
      type: DEVICE_FEATURE_TYPES.SENSOR.INTEGER,
      min: BOUNDS[key][0],
      max: BOUNDS[key][1],
    }),
};

/** A text usable in an external id: lowercase letters, digits and dashes. */
export function slugify(value) {
  return String(value)
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48);
}

export const modemIds = (gladys, modemId) => gladys.externalIds(DEVICE_TYPE, modemId);

/** The platform id of an external id of the integration, or null. */
export function parseModemId(gladys, externalId) {
  if (typeof externalId !== 'string') {
    return null;
  }
  const prefix = gladys.externalIds(DEVICE_TYPE, '').device;
  return externalId.startsWith(prefix) && externalId.length > prefix.length
    ? externalId.slice(prefix.length)
    : null;
}

/** "NETGEAR LB2120", from the model the modem gives. */
export function modemName(modem) {
  const model = modem?.model;
  if (!model) {
    return 'NETGEAR LTE modem';
  }
  return (/^netgear\b/i.test(model) ? model : `NETGEAR ${model}`).slice(0, 60);
}

/** The features of the modem device. */
export function modemFeatures(gladys, modem, language) {
  const ids = modemIds(gladys, modem.id);
  const n = names(language);
  return FEATURES.filter(([, flag]) => flag === null || modem[flag]).map(([key, , kind]) => ({
    ...definitions[kind](key),
    name: n[key],
    external_id: ids.feature(key),
  }));
}

/** The discovery payload of the modem. */
export function buildModemDevice(gladys, modem, language) {
  return {
    name: modemName(modem),
    external_id: modemIds(gladys, modem.id).device,
    model: modem.model ?? undefined,
    should_poll: false,
    params: [
      { name: 'MODEM_ADDRESS', value: modem.host },
      ...(modem.firmware ? [{ name: 'FIRMWARE', value: modem.firmware }] : []),
    ],
    features: modemFeatures(gladys, modem, language),
  };
}
