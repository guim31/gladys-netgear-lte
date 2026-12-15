# NETGEAR LTE

Follow your **NETGEAR 4G LTE modem** from Gladys Assistant: the strength and quality of the mobile
signal, the operator and the network type, whether mobile data and the Ethernet WAN are connected,
the data used this billing cycle and the unread SMS, with scenes on a received SMS. Everything stays
on your local network: the integration reads the `model.json` of the modem, the API of its own web
pages, without any cloud.

Developed without the hardware: feedback welcome, on
[the issues of the project](https://github.com/guim31/gladys-netgear-lte/issues). This integration
is not affiliated with NETGEAR.

## Overview

- **Signal**: signal bars (0 to 5), RSRP, RSRQ, RSSI when the modem measures it, and radio quality.
- **Network**: network type (5G, 4G+, 4G, 3G, 2G or No service), operator and roaming.
- **Connections**: whether mobile data is connected and, on the models with Ethernet failover
  (LB1120, LB2120, LM1200), whether the Ethernet WAN is.
- **Data**: the data used this billing cycle, as the modem counts it.
- **SMS**: the number of unread SMS, and a scene trigger for every SMS received.
- **SMS sending, disabled by default**: a scene action, once you allow it.
- **Widget**: the modem at a glance.

## Requirements

- A NETGEAR LTE modem or hotspot whose web interface answers `/model.json`, reachable from Gladys on
  the local network.
- The administrator password of its web interface.
- Gladys Assistant 5.1 or later.

### Supported models

The NETGEAR modems the `netgear_lte` integration of Home Assistant supports: LB1120 and LB2120 (LTE
modems with Ethernet failover), LM1200, AirCard 7xx and 8xx mobile hotspots (AC785, AC790, AC810…),
Nighthawk MR1100 (M1). Not supported: the 5G Nighthawk M5/M6 (another interface), the NETGEAR Wi-Fi
routers and Orbi.

## Configuration

- **Modem address**: the local address of the web interface, for example `192.168.5.1` (LB1120,
  LB2120, LM1200) or `192.168.1.1` (AirCard, Nighthawk). Add `:port` if needed.
- **Password**: the administrator password of the web interface.
- **Refresh interval**: 15 seconds to 5 minutes (30 seconds by default).
- **Allow SMS sending**: off by default. On, the "Send an SMS" scene action may send messages from the
  SIM of the modem; your plan may charge them.
- **Language of the names**: the language of the feature names and of the network type, set when the
  device is added to Gladys (French by default).

Then run **Test the connection**, and add the modem from the **Discovery** tab.

## Devices

### The modem

One device per modem, named after its model (for example "NETGEAR LB2120"), identified by its serial
number. A feature appears once the modem has given its value at least once: a modem without Ethernet
failover shows no Ethernet WAN feature.

| Feature                 | Type                | Notes                                         |
| ----------------------- | ------------------- | --------------------------------------------- |
| Signal bars             | signal, 0 to 5      | as shown by the modem                         |
| RSRP (dBm)              | signal, integer     | received power, -80 is good, -110 is weak     |
| RSRQ (dB)               | signal, integer     | quality, -10 is good, -15 is poor             |
| RSSI (dBm)              | signal, integer     | only when the modem measures it               |
| Radio quality           | signal, %           | the quality the modem computes                |
| Network type            | text                | 5G, 4G+, 4G, 3G, 2G, No service               |
| Operator                | text                | the network the modem uses                    |
| Mobile data connected   | binary, 1 connected | the data connection of the modem              |
| Roaming                 | binary, 1 roaming   | the modem uses a foreign network              |
| Ethernet WAN connected  | binary, 1 connected | failover models: the wired Internet link      |
| Data this billing cycle | size, GB            | as the modem counts it, reset on its own date |
| Unread SMS              | counter             | messages of the modem not yet read            |
| Modem temperature       | temperature, °C     | the temperature the modem reports             |

The values are read at the chosen interval and only the changes are sent to Gladys.

## Widgets

**NETGEAR LTE modem**: the signal bars, the data this billing cycle, the unread SMS, then a status
list with the mobile data, the Ethernet WAN (failover models), the network and operator, and the
RSRP and RSRQ. Each block but the connections can be hidden in the widget settings. The widget works
before the device is added to Gladys.

## Scene triggers

- **SMS received**: the modem received an SMS. Variables: sender, text, date. Leave the sender filter
  empty for any number, or type it as the modem shows it (often with the country code, `+33…`). The
  text of the SMS is never written in the logs of the integration. Old messages, present before the
  integration started, trigger nothing.
- **Mobile data lost**: the mobile data connection of the modem drops. Variable: last network type.
  A modem that is off or unreachable fires nothing: the integration status and the device show it as
  unreachable.
- **Mobile data restored**: it is back. Variables: network type, outage length (minutes).

For a signal threshold (RSRP below -110 dBm, for example) or the Ethernet WAN going down, use the
usual device trigger of Gladys on the corresponding feature: it already offers thresholds.

## Scene actions

**Send an SMS**: sends an SMS from the SIM of the modem, to a phone number (digits, with `+` and the
country code) with a message of up to 335 characters; scene variables may be used in both. It needs
**Allow SMS sending** in the configuration, otherwise the action fails in red. Output: `status`,
`sent` when the modem reported the SMS as sent, `pending` when the modem listed the message without an outcome after about ten seconds. A message the modem never lists fails in red.

## Configuration actions

**Test the connection**: reads the modem now (even after a refused password), and shows its model,
firmware, network, signal, mobile data, Ethernet WAN, unread SMS and whether SMS sending is allowed.

## Scene examples

- Receive the SMS of your alarm or of your gate opener on Telegram: trigger **SMS received** with the
  sender of the alarm, action "Send a message" with `{{triggerEvent.data.text}}`.
- Warned when the 4G backup link drops: trigger **Mobile data lost**, then a notification.
- Warned when the LB2120 fails over to 4G: device trigger on **Ethernet WAN connected** at 0.

## Network use

Everything stays local, between Gladys and the modem. At each reading, the integration reads
`/model.json` once: it holds every value and the SMS inbox. The session cookie is kept from one
reading to the next; a login (one more `model.json` and one form) happens only at the start and when
the modem forgot the session. Nothing is written to the modem, apart from the SMS you send.

## Troubleshooting

- **The modem does not answer at this address**: check the address, and that Gladys reaches the
  modem (the modem is often a gateway on another subnet than your main network).
- **No NETGEAR LTE web interface (model.json) at this address**: another device answers, or a model
  this integration does not support (see Supported models).
- **Password refused by the modem**: check the password; the integration then waits half an hour
  before trying again, or tries at once when you save the configuration or run Test the connection.
- **This modem does not allow SMS sending**: turn the SMS on in the web interface of the modem, if
  the model allows it.
- More details with `LOG_LEVEL=debug` in the logs of the integration (never the password, the
  token, the numbers nor the texts of the SMS).

## Limits

- Developed without the hardware, from the `model.json` of Home Assistant's tests and the
  `eternalegypt` library: some firmwares may name a value differently.
- The data this billing cycle is the counter of the modem, reset on the billing day set in its web
  interface.
- The integration does not mark the SMS as read, does not delete them, and does not switch the
  modem (connection, failover mode, reboot). Delete the old SMS in the web interface of the modem from time to time: a full inbox may block new messages, and the SMS received trigger with them.

## Feedback

Questions, models that work or not, missing values: open an issue on
[github.com/guim31/gladys-netgear-lte/issues](https://github.com/guim31/gladys-netgear-lte/issues).
The protocol knowledge comes from the `eternalegypt` library by Anders Melchiorsen and the
`netgear_lte` integration of Home Assistant (Apache 2.0).
