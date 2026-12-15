# Changelog

All notable changes to this integration are documented in this file. The format
follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and the project
uses [semantic versioning](https://semver.org/).

Describe each change under `## [Unreleased]` as you make it. The Release
workflow moves that section under the version it ships, and the section becomes
the notes of the version's GitHub Release.

## [Unreleased]

## [1.0.0] - 2026-12-15

### Added

- First version of the NETGEAR LTE integration, on the local `model.json` web
  API of the modem (LB1120, LB2120, LM1200, AirCard 7xx/8xx, Nighthawk
  MR1100), the one Home Assistant's `netgear_lte` uses. The session is kept
  between readings: one request per reading.
- The modem as a device: signal bars, RSRP, RSRQ, RSSI when measured, radio
  quality, network type, operator, mobile data connected, roaming, Ethernet
  WAN connected (failover models), data this billing cycle, unread SMS,
  modem temperature.
- Scene triggers: SMS received (sender, text, date; the text is never
  logged), mobile data lost and restored.
- Scene action: send an SMS, off until "Allow SMS sending" is ticked; its
  output tells whether the modem reported it sent.
- Widget: the modem at a glance.
- "Test the connection" action, documentation in English, French, German and
  Spanish.

[Unreleased]: https://github.com/guim31/gladys-netgear-lte/compare/v1.0.0...HEAD
[1.0.0]: https://github.com/guim31/gladys-netgear-lte/releases/tag/v1.0.0
