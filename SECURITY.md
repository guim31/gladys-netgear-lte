# Security policy

## Reporting a vulnerability

Please do **not** report a security problem in a public issue, pull request or
forum post.

Report it privately through GitHub instead: open the **Security** tab of this
repository, then **Report a vulnerability**.

No such button? Private reporting is not enabled yet: open an issue that only
asks the maintainers for a private contact, without any detail of the problem,
and send the report there.

Include, when you can:

- the version of the integration and of Gladys;
- what an attacker can do, and the steps to reproduce it;
- the log lines that help (remove tokens, passwords and addresses first).

The fix ships as a new version of the integration, and the advisory is
published once users can update.

## Supported versions

Only the latest release receives security fixes: update the integration from
Gladys before reporting a problem.

## Scope

In scope: the code of this repository and the Docker image it publishes.

The integration stores nothing in `/data`. The address and the password of
the modem are kept by Gladys in the integration configuration; the password
never appears in the logs, nor the security token (`secToken`) of the modem,
its session cookie, or the phone numbers and texts of the SMS. As with the
modem's own web page, the password is sent in a form over HTTP on the local
network (HTTPS without certificate check if you type an `https://` address,
a local modem only having a self-signed certificate). The integration only
talks to the modem. It writes nothing to the modem but its login and the SMS
a scene sends, and only when "Allow SMS sending" is ticked.

Out of scope: Gladys Assistant itself (see its
[security policy](https://github.com/GladysAssistant/Gladys/security/policy)),
and the firmware of the NETGEAR modems.
