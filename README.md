# NETGEAR LTE for Gladys Assistant

An external integration for [Gladys Assistant](https://gladysassistant.com)
that follows a **NETGEAR 4G LTE modem** on the local network: signal,
operator, network type, mobile data and Ethernet WAN connections, data used
this billing cycle, unread SMS and temperature, with scene triggers on a
received SMS and on mobile data lost or restored, a scene action to send an
SMS (off by default) and a dashboard widget.

**Developed without the hardware: feedback welcome**, in the
[issues](https://github.com/guim31/gladys-netgear-lte/issues). This
integration is not affiliated with NETGEAR.

## Features

| Surface               | Content                                                                                                                                                                                                          |
| --------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Device                | Signal bars, RSRP, RSRQ, RSSI (when measured), radio quality, network type, operator, mobile data connected, roaming, Ethernet WAN connected (failover models), data this billing cycle, unread SMS, temperature |
| Scene triggers        | `sms_received` (filter on the sender), `connection_lost`, `connection_restored` (with the outage length)                                                                                                         |
| Scene actions         | `send_sms`, refused until "Allow SMS sending" is ticked                                                                                                                                                          |
| Dashboard widget      | `modem`: signal, data, unread SMS, connections, network, RSRP and RSRQ; each optional block can be hidden                                                                                                        |
| Configuration actions | Test the connection                                                                                                                                                                                              |

Transport: `local` only. Gladys 5.1.0 or later. User documentation in
[English](docs/en.md), [French](docs/fr.md), [German](docs/de.md) and
[Spanish](docs/es.md).

## Requirements

- A NETGEAR LTE modem or hotspot whose web interface answers `/model.json`:
  LB1120, LB2120, LM1200, AirCard 7xx and 8xx (AC785, AC790, AC810…),
  Nighthawk MR1100 (M1), the models Home Assistant's `netgear_lte`
  integration supports.
- The administrator password of its web interface.
- Gladys reaching the modem on the local network.

Not supported: the 5G Nighthawk M5/M6 (another web interface), the NETGEAR
Wi-Fi routers and Orbi.

## Installation

In Gladys: **Integrations → Install from GitHub**, with the address
`https://github.com/guim31/gladys-netgear-lte`. Then fill in the address of
the modem (often `192.168.5.1` or `192.168.1.1`) and its password, run **Test
the connection**, and add the modem from the Discovery tab.

## How it works

At the chosen interval (30 seconds by default), the container reads
`/model.json`, which holds every value and the SMS inbox. It logs in as the
modem's own page does: the security token (`secToken`) of `model.json`, then a
`POST /Forms/config` with the password, which gives a session cookie. The
cookie is kept between readings, and a login happens again only when
`model.json` shows a guest. SMS are sent by `POST /Forms/smsSendMsg`, and their
outcome is read back from the sent list of `model.json`. The device is
published with `should_poll: false`: the container reads the modem on its own
timer, and only the changes are sent to Gladys. Nothing leaves the local
network.

## Limits

- Developed without the hardware, from the `model.json` of Home Assistant's
  tests (an LM1200) and the `eternalegypt` library: some firmwares may name a
  value differently. The tests run against a fake modem built on that file,
  with a wrong password, an expired session, a modem that stops answering and
  another device at the address.
- The integration does not mark SMS as read, does not delete them and does not
  switch the modem (connection, failover mode, reboot).

## Development

```bash
npm ci
npm run format:check && npm run lint && npm test
npx -y github:GladysAssistant/integration-store --skip-image-check .
```

See [CLAUDE.md](CLAUDE.md) for the architecture and the protocol notes.

## Credits

The protocol knowledge comes from
[eternalegypt](https://github.com/amelchio/eternalegypt) by Anders Melchiorsen
(MIT) and the
[`netgear_lte` integration of Home Assistant](https://github.com/home-assistant/core/tree/dev/homeassistant/components/netgear_lte)
(Apache 2.0), whose `model.json` test fixture is reused, anonymized, in
`test/fixtures/netgear/lm1200.json`; `mr1100.json` is derived from it. The
structure follows [gladys-zte-router](https://github.com/guim31/gladys-zte-router).
The NETGEAR logo of the cover comes from
[Wikimedia Commons](https://commons.wikimedia.org/wiki/File:Netgear_logo_2014.svg)
(public domain). NETGEAR is a trademark of NETGEAR, Inc.

## License

[Apache-2.0](LICENSE)
