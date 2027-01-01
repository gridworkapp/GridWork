# GridWork

GridWork turns an Android tablet into a dashboard for your desk or wall. It starts almost empty: you pick what you want from a library of plugins, such as weather, to-dos, calendar, lights, music or a 3D printer.

- [Install it on your tablet](#install-it-on-your-tablet)
- [What's new](#whats-new)
- [Build a plugin](#build-a-plugin)
- [Terms](#terms)

## Install it on your tablet

You need an Android tablet with Android 10 or newer, held sideways, and Wi-Fi.

1. On the tablet, open the [latest release](https://github.com/gridworkapp/GridWork/releases/latest) and tap **gridwork.apk**.
2. Open the downloaded file. Android asks if your browser may install apps: allow it for this one time, then tap **Install**. Google Play Protect may say **App scan recommended**, because it does not know the app yet: tap **Scan app** and wait for the result.
3. Open the app. **Choose your plugins** shows the library; pick a few and tap **Add plugins**.
4. A short hands-on tour shows you around. Press and hold the clock to open Settings. You unlock it with the tablet's own PIN or fingerprint, so set one in Android first.
5. If you want it to be the tablet's Home screen, pick it under Android's **Default home app**.

**Updates.** The app looks for a new version once a day and shows it in Settings. A new version never installs by itself: you tap **Update**, and Android asks you once more. GridWork's own plugins can update by themselves at night, if you switch that on in Settings › Updates. If the app does not come back by itself afterwards, open it again. The first time, Android also asks to allow the app to install updates.

**Is it the real one?** Only download it from this page. The app checks every update's signature, and refuses one that isn't from GridWork.

**Plugins from other people** are marked "3rd-party". A plugin runs inside the app and can do what the app can do, so only approve ones you trust.

Something not working? [Open an issue](https://github.com/gridworkapp/GridWork/issues). Don't post passwords, keys or home addresses there.

## What's new

Plugins have their own list, on each [plugin's page](https://github.com/gridworkapp/gridwork-plugins).

### 1.5 (January 1, 2027)

- Routines: one button in Quick routines can do several things in order. You give it a name and an icon, and a step that fails is named.
- Buttons for timers count down on the button itself, with a clock ring or an hourglass.
- Choose how many tabs stay in the tab bar. The grid button at the end opens the others.
- When you add plugins, you can show only the ones you don't have yet.
- Plugins can ring alarms and timers, also at night, while GridWork is running.
- Numbers keep their width, so clocks and timers don't jump while they count.
- Payday shows nothing until you save a pay schedule. If you already used it, your paydays stay.
- The morning brief says snow instead of rain on snow days.

### 1.4 (December 30, 2026)

- Plugins can do more: charts, saved data, alerts, sounds, Bluetooth and the microphone.
- You choose what each community plugin may use. Alerts, sounds, Bluetooth and the microphone each have their own switch, off at first.
- See what's new after each update, for the app and for plugins.
- Safer phone links, backups and AI connections, after a full security check. Only use them on Wi-Fi you trust.
- After restoring a backup on a new tablet, allow it on your Fire TV once more.

### 1.3 (December 29, 2026)

- A hands-on tour shows you around on a new tablet. Take it again anytime in Settings › Setup & status › Tutorial.
- The Tutorial page has a short list of tips.
- GridWork's own plugins can update by themselves at night, three days after a release. Off until you switch it on.
- Return to Home no longer interrupts an update.

### 1.2.2 (December 29, 2026)

- The same app as 1.2.1, with a new number to try the progress bar.

### 1.2.1 (December 29, 2026)

- Updates show a progress bar, for the app and for plugins.
- Tapping Update a second time no longer stops an app update that is still installing.

### 1.2 (December 29, 2026)

- The dashboard shows when a newer GridWork or plugin is out.
- Settings › Updates checks everything at once and updates all GridWork plugins with one tap.

### 1.1 (December 29, 2026)

- The first public version.

## Build a plugin

Start from the [plugin template](https://github.com/gridworkapp/gridwork-plugin-template). Publish it in your own GitHub repository, add the topic `gridwork-plugin`, and it can be found in the app's library. You can also install it right away by typing `owner/repo` in the library's search box.

The rest of this page is about the setup page: a plugin describes the settings it needs (device addresses, tokens, accounts) in one small JSON file, `deskdash-plugin.json`. The setup page reads that file, shows a friendly form, and turns what you typed into a QR code. The tablet scans the code and fills in its settings, so nobody has to type IP addresses on a tablet keyboard.

## Terms

The app itself (`gridwork.apk`) is free to install and use, but it is **not** open source: see [APP-TERMS.md](APP-TERMS.md). The files in this repository (the setup page, the manifest format and these docs) are under the MIT license, see `LICENSE`.

## How setup works

1. Open the setup page (for the built-in settings: `https://gridworkapp.github.io/GridWork/setup/`).
2. Fill in what you know. Anything you leave blank stays exactly as it is on the tablet.
3. Tap **Show code**. The QR code stays hidden until you do, and hides again after 30 seconds (or tap **Hide code**).
4. On the tablet open Settings > Setup & status > Setup code and point the camera at the code.
5. The tablet shows a list of what will change. Check it, then press **Apply**.

Nothing is sent anywhere. The page works out the code in your browser; the tablet reads it only when its camera scans it.

## Add a setup link to your plugin's README

Put a `deskdash-plugin.json` at the top of your repository, then link to:

```
https://gridworkapp.github.io/GridWork/setup/?plugin=owner/repo
```

Optionally add `&ref=<branch-or-tag>` (default `HEAD`). The page loads `https://raw.githubusercontent.com/<owner>/<repo>/<ref>/deskdash-plugin.json` and builds its form from it.

Values can be pre-filled from the link's hash (after the `#`), URL-encoded, for example `#PRINTER_IP=192.168.1.50`. Secret fields are never pre-filled, and keys the manifest does not list are ignored. Never put values in the query part of the link.

## Manifest format (format 1)

A manifest is one JSON object. Properties the page and tablet do not know are ignored, so newer manifests keep working on older readers (unless they raise `format`).

### Top level

| Property | Required | Meaning |
| --- | --- | --- |
| `format` | yes | Must be the whole number `1`. A higher number shows "Needs a newer setup page". |
| `id` | yes | Permanent id such as `example.lights`: lowercase letters and digits, then one or more `.parts` (parts may contain `-`). Regex `^[a-z0-9]+(\.[a-z0-9-]+)+$`. |
| `name` | yes | Name shown to people. |
| `version` | yes | Version text, such as `1.0.0`. |
| `description` | no | One line shown under the name. |
| `dependsOn` | no | List of other plugin ids this one needs. Shown as "Also needs: ...". A plugin cannot depend on itself. |
| `setup` | no | List of steps, each `{ "title": "...", "text": "..." }`. `text` is required, `title` is optional. Shown as a numbered list. |
| `sections` | yes | At least one section. |

### Sections

| Property | Required | Meaning |
| --- | --- | --- |
| `id` | yes | Unique within the manifest. Lowercase letters, digits and `-`. |
| `title` | yes | Card heading. |
| `help` | no | A line of help under the heading. |
| `fields` | yes | At least one field. |
| `repeat` | no | `{ "max": 1-20, "label": "Light {n}" }`. Makes the section a list the person can grow ("Add another") up to `max` rows. The label must contain `{n}`. |

### Fields

| Property | Required | Meaning |
| --- | --- | --- |
| `key` | yes | Permanent saved-setting name: uppercase letters, digits and `_`, starting with a letter (`^[A-Z][A-Z0-9_]*$`). Unique across the manifest. |
| `label` | yes | Label shown above the box. |
| `kind` | yes | `ip`, `mac` or `text` (see below). |
| `secret` | no | `true` hides the box like a password and never pre-fills it. Default `false`. |
| `required` | no | `true` marks the field "(required)". Default `false`. |
| `help` | no | A line of help under the box. |
| `example` | no | A hint shown faintly inside the empty box. It is never used as a value. |
| `pattern` | no | A regular expression the whole value must match, up to 100 characters, for example `[A-Za-z0-9]{1,32}`. It must compile, and it may not use backreferences (`\1`, `\k<`), lookaround (`(?=`, `(?!`, `(?<=`, `(?<!`) or a repeated group such as `(a+)+`; those are refused as "pattern is too complex" (the tablet applies the same rule). |

In a `repeat` section every key must contain `{n}` exactly once (for example `LIGHT{n}_IP`), and it becomes `LIGHT1_IP`, `LIGHT2_IP`... In any other section `{n}` is not allowed.

### What the page shows for other people's plugins

- A plugin loaded with `?plugin=owner/repo` gets a permanent banner: the form comes from that repository, not from GridWork, and the values must only be shown to your tablet. Ids starting with `gridwork.` are refused for these plugins.
- Boxes filled from the link (`#KEY=value`) are marked "Filled in from the link - check this" until edited, and are listed above the QR code. They still go into the code.

### Kinds and what is accepted

- `ip`: a home-network IPv4 address only. Four numbers 0 to 255 with no leading zeros, inside 10.0.0.0/8, 172.16.0.0/12, 192.168.0.0/16 or 169.254.0.0/16, and the last number is not 0 or 255. Reasons: "Not a valid IP address", "Must be a home-network address".
- `mac`: six hex pairs separated by all `:` or all `-`. Saved as uppercase with colons. Reason: "Not a valid MAC address".
- `text`: trimmed, at most 64 characters, no control characters, no spaces inside. Reasons: "Too long", "Has hidden characters", "Has spaces".
- After the kind check, a `pattern` (if any) must match the whole value. Reason: "Not in the right format".
- A blank value is left out of the code, and the tablet leaves that setting unchanged.

Ids and keys are permanent. They are stored on tablets and inside codes people have scanned, so never rename them: add new ones instead.

### Minimal example

```json
{
  "format": 1,
  "id": "example.garden",
  "name": "Garden Sensors",
  "version": "1.0.0",
  "description": "Soil sensors for the garden screen.",
  "dependsOn": [],
  "setup": [
    { "title": "Find the address", "text": "Look up the hub's IP address in your router's device list." }
  ],
  "sections": [
    {
      "id": "hub",
      "title": "Hub",
      "fields": [
        { "key": "GARDEN_HUB_IP", "label": "Hub IP", "kind": "ip", "example": "192.168.1.40" },
        { "key": "GARDEN_HUB_TOKEN", "label": "Hub token", "kind": "text", "secret": true }
      ]
    },
    {
      "id": "sensors",
      "title": "Sensors",
      "repeat": { "max": 4, "label": "Sensor {n}" },
      "fields": [
        { "key": "GARDEN_SENSOR{n}_MAC", "label": "MAC address", "kind": "mac", "example": "AA:BB:CC:DD:EE:FF" }
      ]
    }
  ]
}
```

## Setup code format (for implementers)

```
gridwork://setup?d=<data>
```

`data` is the base64url encoding (no `=` padding) of the raw DEFLATE (no zlib header) compression of this UTF-8 JSON:

```json
{"format":1,"plugins":[{"id":"example.garden","values":{"GARDEN_HUB_IP":"192.168.1.40"}}]}
```

- Browsers can produce it with `new CompressionStream('deflate-raw')`.
- `values` holds only valid, non-blank values, keyed by the saved key (repeat keys use the real number, such as `GARDEN_SENSOR2_MAC`).
- Readers ignore unknown properties and re-check every value with the rules above, so a code can never carry a value the tablet would not accept by hand.
- The reader refuses codes over 8000 characters or over 4096 bytes once unpacked.

## Privacy

- Everything you type stays in your browser. The only request that leaves GitHub Pages is the manifest fetch from raw.githubusercontent.com when `?plugin` is used.
- No cookies, no local storage, no analytics, no external fonts or scripts.
- Values are never written back into the page address.
- The QR code is only drawn while you have tapped **Show code** (30 seconds at most), and the code's text is never shown or copyable.
- Leaving the page, or tapping **Clear all**, empties every box.

## Self-tests

Serve this folder with any static web server (for example `python -m http.server`) and open `/setup/test.html`. The last line reads `ALL PASS` when everything works.

## Third-party code

The QR drawing library in `setup/vendor/qrcode-generator` is MIT-licensed. See `setup/vendor/qrcode-generator/LICENSE` and `SOURCE.md` there.
