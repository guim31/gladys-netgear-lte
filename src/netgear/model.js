// -----------------------------------------------------------------------------
// What the model.json of a NETGEAR LTE modem means: its identity, its signal
// (bars, RSRP, RSRQ, RSSI, radio quality), its operator, the generation of
// its network, its mobile and Ethernet WAN connections, the data of the
// billing cycle, its temperature and its SMS. The paths are those the
// `eternalegypt` library of Home Assistant reads (LB1120, LB2120, LM1200,
// MR1100, AirCard 7xx/8xx). A missing or implausible value becomes null,
// never 0, so Gladys is never told a wrong figure: an LTE modem answers
// `rssi: 0` when it has no RSSI to give.
// -----------------------------------------------------------------------------

/** -95, "-95", "-95.0" → a finite number, or null. */
export function toNumber(value) {
  if (typeof value === 'number') {
    return Number.isFinite(value) ? value : null;
  }
  if (typeof value !== 'string') {
    return null;
  }
  const text = value.trim().replace(',', '.');
  if (!/^[-+]?\d+(\.\d+)?$/.test(text)) {
    return null;
  }
  const number = Number(text);
  return Number.isFinite(number) ? number : null;
}

const text = (value) => (typeof value === 'string' ? value.trim() : '');
const object = (value) =>
  value && typeof value === 'object' && !Array.isArray(value) ? value : {};

/** A number within plausible bounds, rounded: null otherwise. */
function within(value, min, max) {
  const number = toNumber(value);
  if (number === null || number < min || number > max) {
    return null;
  }
  return Math.round(number);
}

// Plausible ranges (3GPP TS 36.133 with margin), 0 excluded where a modem
// writes 0 for "not measured".
export const RANGES = Object.freeze({
  rsrp: [-156, -31],
  rsrq: [-43, -1],
  rssi: [-125, -20],
  bars: [0, 5],
  quality: [0, 100],
  temperature: [-40, 125],
});

/** "NETGEAR LB2120", from general.model (else deviceName). */
export function modelOf(data) {
  const general = object(data?.general);
  return text(general.model) || text(general.deviceName) || null;
}

/** The firmware the web interface shows: the application version, else the modem's. */
export function firmwareOf(data) {
  const general = object(data?.general);
  return text(general.appVersion) || text(general.FWversion) || null;
}

/**
 * The permanent identity: the serial number (FSN, Home Assistant's unique
 * id), else the IMEI. Only letters, digits and dashes are kept.
 */
export function identityOf(data) {
  const general = object(data?.general);
  for (const raw of [general.FSN, general.IMEI]) {
    const value = text(raw)
      .replace(/[^A-Za-z0-9-]/g, '')
      .slice(0, 48);
    if (value.length >= 4 && !/^0+$/.test(value)) {
      return value;
    }
  }
  return null;
}

// currentPSserviceType (the radio access of the data session) → generation.
const PS_GENERATIONS = [
  [/^(5G|NR)/i, '5G'],
  [/^LTE/i, '4G'],
  [/^(UMTS|WCDMA|HSPA|HSDPA|HSUPA|HSPA\+|DC-?HSPA|TD-?SCDMA)/i, '3G'],
  [/^(GSM|GPRS|EDGE)/i, '2G'],
];

/**
 * The network generation (5G, 4G+, 4G, 3G, 2G), or null without service.
 * connectionText is what the modem's own page shows ("4G", "4G+", "3G");
 * else the data session's radio access type.
 */
export function generationOf(wwan) {
  const shown = text(wwan.connectionText).toUpperCase();
  if (/^[2-5]G\+?$/.test(shown)) {
    return shown;
  }
  if (/^LTE(-?A| ?\+)/.test(shown)) {
    return '4G+';
  }
  const ps = text(wwan.currentPSserviceType);
  for (const [pattern, generation] of PS_GENERATIONS) {
    if (pattern.test(ps)) {
      return generation;
    }
  }
  if (/^LTE/i.test(shown)) {
    return '4G';
  }
  return null;
}

/**
 * The data connection: true "Connected", false "Disconnected", null for a
 * transition ("Connecting", "Disconnecting") or an unknown word.
 */
export function connectedOf(wwan) {
  const state = text(wwan.connection).toLowerCase();
  if (state === 'connected') {
    return true;
  }
  if (state === 'disconnected') {
    return false;
  }
  return null;
}

const boolean = (value) => (typeof value === 'boolean' ? value : null);

/**
 * One reading of model.json: every value the devices, the widget and the
 * scene triggers need.
 */
export function parseReading(data) {
  const wwan = object(data?.wwan);
  const signal = object(wwan.signalStrength);
  const adv = object(data?.wwanadv);
  const general = object(data?.general);
  const failover = object(data?.failover);
  const usage = object(object(wwan.dataUsage).generic);
  const sms = object(data?.sms);

  const rsrp = within(signal.rsrp, ...RANGES.rsrp);
  const used = toNumber(usage.dataTransferred);
  return {
    bars: within(signal.bars, ...RANGES.bars),
    rsrp,
    // RSRQ without RSRP is a firmware filling blanks.
    rsrq: rsrp === null ? null : within(signal.rsrq, ...RANGES.rsrq),
    rssi: within(signal.rssi, ...RANGES.rssi),
    radioQuality: within(adv.radioQuality, ...RANGES.quality),
    generation: generationOf(wwan),
    operator: text(wwan.registerNetworkDisplay).slice(0, 60) || null,
    band: text(adv.curBand).slice(0, 40) || null,
    connected: connectedOf(wwan),
    roaming: boolean(wwan.roaming),
    // The Ethernet WAN of the failover models (LB1120, LB2120): absent elsewhere.
    wanConnected: failover.supported === false ? null : boolean(failover.wanConnected),
    backhaul: text(failover.backhaul) || null,
    usageBytes: used !== null && used >= 0 ? used : null,
    temperature: within(general.devTemperature, ...RANGES.temperature),
    unreadSms: within(sms.unreadMsgs, 0, 100_000),
  };
}

// MR1100 firmwares write the SMS time month first (eternalegypt).
const MONTH_FIRST_MODELS = new Set(['MR1100']);

/**
 * The modem's SMS time, "dd/mm/yy hh:mm:ss AM" (month first on the MR1100),
 * → "2026-12-10 09:30:15", or "" when not understood.
 */
export function smsDate(raw, model = null) {
  const match = /^(\d{1,2})\/(\d{1,2})\/(\d{2,4})\s+(\d{1,2}):(\d{2}):(\d{2})\s*([AP]M)?$/i.exec(
    text(raw),
  );
  if (!match) {
    return '';
  }
  const numbers = match.slice(1, 7).map(Number);
  let [day, month] = numbers;
  if (MONTH_FIRST_MODELS.has(model)) {
    [month, day] = [day, month];
  }
  const [, , year, rawHour, minute, second] = numbers;
  let hour = rawHour;
  const meridiem = match[7]?.toUpperCase();
  if (meridiem) {
    if (hour < 1 || hour > 12) {
      return '';
    }
    hour = (hour % 12) + (meridiem === 'PM' ? 12 : 0);
  }
  if (month < 1 || month > 12 || day < 1 || day > 31 || hour > 23 || minute > 59 || second > 59) {
    return '';
  }
  const two = (n) => String(n).padStart(2, '0');
  return `${year < 100 ? 2000 + year : year}-${two(month)}-${two(day)} ${two(hour)}:${two(minute)}:${two(second)}`;
}

/**
 * The received messages of model.json: { id, sender, text, date, unread },
 * sorted by id; null when the inbox is not readable (no sms block, or
 * `sms.ready: false` while the modem starts). The modem pads its lists with
 * an empty object.
 */
export function parseMessages(data) {
  const sms = object(data?.sms);
  const list = sms.msgs;
  if (!Array.isArray(list) || sms.ready === false) {
    return null;
  }
  const model = modelOf(data);
  const messages = [];
  for (const row of list) {
    if (!row || typeof row !== 'object' || typeof row.text !== 'string') {
      continue;
    }
    const id = toNumber(row.id);
    if (id === null || !Number.isSafeInteger(id) || id < 0) {
      continue;
    }
    messages.push({
      id,
      sender: text(row.sender).slice(0, 40),
      text: row.text,
      date: smsDate(row.rxTime, model),
      unread: row.read === false,
    });
  }
  return messages.sort((a, b) => a.id - b.id);
}

/**
 * The SMS this integration sent, as the modem reports them in
 * sms.sendMsg: { msgId, status } for the given client id.
 */
export function sentMessages(data, clientId) {
  const list = object(data?.sms).sendMsg;
  if (!Array.isArray(list)) {
    return [];
  }
  return list
    .filter((row) => row && typeof row === 'object' && row.clientId === clientId)
    .map((row) => ({ msgId: toNumber(row.msgId), status: text(row.status) }))
    .filter((row) => row.msgId !== null);
}
