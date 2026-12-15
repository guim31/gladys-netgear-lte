// -----------------------------------------------------------------------------
// Scene action handlers (manifest `scene_actions`, Gladys 5.1+): the SMS
// sending, refused unless "Allow SMS sending" is ticked in the configuration.
// A failure throws an ActionFailure (red in Gladys). The output `status` says
// whether the modem confirmed the sending ("sent") or only took the message
// ("pending").
// -----------------------------------------------------------------------------

export const SCENE_ACTIONS = {
  async send_sms(hub, { fields = {} }) {
    const status = await hub.sendSms(fields.number, fields.message);
    return { status };
  },
};
