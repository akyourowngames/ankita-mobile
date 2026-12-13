<div align="center">

<img src="docs/images/banner-mobile.jpg" alt="Ankita for Android — home, chat and call reasons" width="100%" />

# Ankita for Android

**Your personal AI companion, in your pocket — with a phone line to your computer.**
Chat, memory, tasks and notes on the phone; calls, live video, files and approvals from the paired desktop.

[![Stars](https://img.shields.io/github/stars/akyourowngames/ankita-mobile?style=flat-square&color=C3AEE6)](https://github.com/akyourowngames/ankita-mobile/stargazers)
[![APK](https://img.shields.io/github/v/release/akyourowngames/ankita-mobile?style=flat-square&label=APK&color=3DDC84)](https://github.com/akyourowngames/ankita-mobile/releases/latest)
[![Downloads](https://img.shields.io/github/downloads/akyourowngames/ankita-mobile/total?style=flat-square&color=8FD0A2)](https://github.com/akyourowngames/ankita-mobile/releases)
[![Android](https://img.shields.io/badge/Android-7%2B-3DDC84?style=flat-square&logo=android&logoColor=white)](#️-install)
[![Expo](https://img.shields.io/badge/Expo-SDK%2057-000020?style=flat-square&logo=expo&logoColor=white)](#-stack)
[![React Native](https://img.shields.io/badge/React_Native-New_Architecture-61DAFB?style=flat-square&logo=react&logoColor=white)](#-stack)
[![Issues](https://img.shields.io/github/issues/akyourowngames/ankita-mobile?style=flat-square&color=E0B05E)](https://github.com/akyourowngames/ankita-mobile/issues)
[![Last commit](https://img.shields.io/github/last-commit/akyourowngames/ankita-mobile?style=flat-square&color=8FD0A2)](https://github.com/akyourowngames/ankita-mobile/commits)

[⬇️ Download the APK](https://github.com/akyourowngames/ankita-mobile/releases/latest) · [🖥️ Desktop app](https://github.com/akyourowngames/A.N.K.I.T.A) · [🌐 Website](https://ankita-sable.vercel.app) · [📓 Changelog](CHANGELOG.md)

</div>

---

## 📖 Contents

- [✨ What it is](#-what-it-is)
- [🧭 Highlights](#-highlights)
- [📸 Screens](#-screens)
- [📞 Calls with reason cards](#-calls-with-reason-cards)
- [🔗 The phone ↔ desktop link](#-the-phone--desktop-link)
- [🏗️ How it works](#️-how-it-works)
- [🔐 Privacy](#-privacy)
- [⬇️ Install](#️-install)
- [🛠️ Build from source](#️-build-from-source)
- [🧱 Stack](#-stack)
- [🧪 Verification](#-verification)
- [⭐ Star history](#-star-history)

---

## ✨ What it is

Ankita for Android is the pocket half of [Ankita](https://github.com/akyourowngames/A.N.K.I.T.A), a local-first desktop companion. On its own, the phone is a full assistant: chat with your own model key, persistent memory, a task workspace, notes and documents, and tools that work with no computer and no third-party account.

Pair it with your desktop and it becomes a phone line to your computer: your teammates and their sessions, tool approvals, finished files, and **calls that tell you why they are calling** before you answer.

Nothing is routed through an Ankita server. The phone talks to your desktop over your own Wi-Fi, trusts only the certificate you scanned, and keeps secrets in Android secure storage.

## 🧭 Highlights

- 📞 **Calls that say why** — your computer rings this phone with a **reason card**: what happened, how urgent, which project or task, how long it has waited. Approve, snooze 15 minutes or ask for text **without answering** — and approving resolves the request on the desktop.
- 🎥 **Live video on a call** — the laptop camera or screen streams at about 12 fps over your local network (certificate-pinned), with duplex voice, mute, camera/screen swap and “show my phone” snapshots.
- 🧠 **On-phone memory, tasks and notes** — persistent memory, a task workspace, a notes library and phone tools that need no computer and no Composio account.
- 🖥️ **A real desktop link** — pair once with a code and a fingerprint; then see computer sessions, continue work, answer tool approvals and read receipts from the phone.
- 🔕 **Quiet by design** — silent reason cards group into one update, normal calls are capped per day, and the phone stays quiet while you are at the laptop.
- ⬆️ **Updates inside the app** — release checks, a verified download, SHA-256 checks and the same signing key since 2.2.1, so new versions install in place.
- 🎨 **Calm graphite UI** — mascots, reduced motion, a drawer instead of a tab bar, drafts per conversation and one root chat screen.

## 📸 Screens

<table>
  <tr>
    <td width="33%"><img src="docs/images/mobile-home.png" alt="Home" /><br /><sub><b>Home</b> — one calm place to start, with quick ways in.</sub></td>
    <td width="33%"><img src="docs/images/mobile-chat.png" alt="Chat" /><br /><sub><b>Chat</b> — tools and receipts roll into the conversation.</sub></td>
    <td width="33%"><img src="docs/images/mobile-reasons.png" alt="Call reasons" /><br /><sub><b>Call reasons</b> — why, how urgent, and what to do about it.</sub></td>
  </tr>
  <tr>
    <td width="33%"><img src="docs/images/mobile-conversations.png" alt="Conversations drawer" /><br /><sub><b>Drawer</b> — pinned, recent and drafts kept apart.</sub></td>
    <td width="33%"><img src="docs/images/mobile-assistant.png" alt="Assistant workspace" /><br /><sub><b>Assistant</b> — memory, tasks, notes, tools and call reasons.</sub></td>
    <td width="33%"><img src="docs/images/mobile-wide.png" alt="Two-pane layout" /><br /><sub><b>Large screens</b> — a two-pane layout when there is room.</sub></td>
  </tr>
</table>

## 📞 Calls with reason cards

Three tiers, so the phone is loud only when it has earned it:

| Tier | How it arrives | What it can do |
|---|---|---|
| 🔕 **Quiet card** | Silent channel, no sound | Groups into the card list; tap opens **Call reasons**. Never wakes you. |
| 📞 **Call** | Ringtone channel with a system call UI | **Answer** or **Decline** from the call screen, or **Approve / Snooze / Text me** from the reason card without answering. |
| 🚨 **Urgent call** | Alarm audio stream, repeating ring, full-screen when allowed | The only tier that can break through silent mode; asks once for Do-Not-Disturb access instead of assuming it. |

Every reason carries plain copy — *“Build failed on main”*, *“Toni replied to your email”* — plus chips for the project or job and how long it has waited. **Approve** resolves the real request on the desktop; **Snooze** re-arms the same call in fifteen minutes; **Never call for this rule** writes a rule so it stays quiet next time.

Calls are decided on the desktop by a single policy table — presence, quiet hours, urgency and a per-day budget — and the phone only renders the result. Answering or declining from a notification uses the same signed call link, so a tap does one thing and never guesses.

## 🔗 The phone ↔ desktop link

- **Pairing** — the desktop shows a short code and its certificate fingerprint; you scan or type it on the phone.
- **Pinning** — every later request goes through a native TLS module that trusts **only** that certificate. No system-trust fallback, no cloud relay.
- **Sessions** — teammates, messages, tool approvals and finished files travel over the pinned connection, so the phone can keep working while the laptop stays open at home.
- **Live video** — when you answer a call, the desktop captures the camera (about 12 fps) or the screen (about 6 fps) with ffmpeg and streams JPEG frames as newline-delimited JSON over the same pinned connection. The phone decodes the line stream natively; nothing is written to disk.
- **Secrets** — device tokens live in Android secure storage (Keystore-backed), and the pairing can be revoked from either side at any time.

## 🏗️ How it works

```mermaid
flowchart LR
    subgraph Phone["📱 Phone · Expo + React Native"]
        UI["Screens<br/>chat · workspace · call reasons"]
        Store["On-device store<br/>memory · tasks · notes · drafts"]
        TLS["AnkitaTls module<br/>certificate pinning"]
        Call["Call service<br/>CallStyle · alarm channel · ring repeat"]
    end
    subgraph Desktop["🖥️ Paired desktop · Electron"]
        Bridge["Phone bridge<br/>LAN HTTPS · NDJSON stream"]
        Engine["Assistant engine<br/>tools · approvals · jobs · calls"]
    end
    Push["🔔 Expo push<br/>quiet cards + ringing calls"]

    UI <--> Store
    UI <--> TLS <--> Bridge <--> Engine
    Push -.-> UI
    Call --- UI
```

A call, end to end:

1. **Desktop decides.** A job or rule produces a reason; the policy table checks presence, quiet hours, urgency and today's budget.
2. **Push, no message text.** Expo delivers a plain call wake-up. The phone reads the authoritative list over the pinned channel.
3. **Phone renders the reason.** Tier decides the channel: silent card, ringtone, or alarm stream with the full-screen intent gate.
4. **You act.** Approve, snooze, text or decline — even from the lock screen — and the desktop resolves the same request.
5. **You answer.** The call goes live: duplex voice plus the camera or screen stream until either side ends it.

## 🔐 Privacy

Pairing uses a short code on the computer and the certificate fingerprint scanned by this phone; the app pins that certificate for every request (native `AnkitaTls`, no system-trust fallback). Device tokens live in secure storage. Calls and video stay on your local network, frames are never written to disk, and reason cards carry no message text to Expo — the phone reads the authoritative list over the pinned channel.

## ⬇️ Install

1. Open [Releases](https://github.com/akyourowngames/ankita-mobile/releases/latest) and download the latest `Ankita-<version>-android.apk`.
2. Android 7.0+ — allow installing from this source once, then open the app.
3. Update from **Settings → App updates**; future releases install over the app with the same signing key.

The desktop companion lives in [A.N.K.I.T.A](https://github.com/akyourowngames/A.N.K.I.T.A). Pair it from the phone with the code and fingerprint shown on the desktop.

## 🛠️ Build from source

```powershell
npm ci
npm run web        # browser preview (also the UI harness target)
npm test           # node test suites
npm run typecheck
```

`npm run verify:reason-cards` renders the Call reasons screen in headless Chromium at 320 and 390 px. CI builds a signed APK on every push to `main` and publishes a GitHub Release for every `v*` tag.

## 🧱 Stack

| Layer | What it uses |
|---|---|
| App | Expo SDK 57, React Native (New Architecture) + Hermes, TypeScript |
| Native · TLS | `ankita-tls` — certificate-pinned HTTPS and the NDJSON call stream |
| Native · calls | `ankita-call` — CallStyle, full-screen intent gate, alarm-stream urgent channel, foreground call service, ring repeat |
| Native · updates | `ankita-updater` — verified APK download and install |
| Calls media | `react-native-webrtc` for duplex audio; `react-native-incall-manager` for speaker routing |
| Notifications | Expo push for quiet cards and call wake-ups, local channels for ring tiers |
| Tests | Pure node tests for clients, sanitizers, policies and release metadata; Playwright proofs for the call and reason screens |

## 🧪 Verification

- `npm test` — node suites covering call parsing, push-tap contracts, reason clients, delivery policy, release metadata and migrations.
- `npm run typecheck` — the whole app in strict TypeScript.
- `npm run verify:reason-cards` — screenshots the real Call reasons view at 320 and 390 px and fails on overflow or targets under 44 px.
- Release CI — every `v*` tag builds the signed APK, checks signer continuity and publishes the release with the checksum.

## ⭐ Star history

<p align="center">
  <a href="https://star-history.com/#akyourowngames/ankita-mobile&Date">
    <img src="https://api.star-history.com/svg?repos=akyourowngames/ankita-mobile&type=Date" alt="ankita-mobile star history" width="72%" />
  </a>
</p>

## 🔗 More

[Desktop app](https://github.com/akyourowngames/A.N.K.I.T.A) · [Releases](https://github.com/akyourowngames/ankita-mobile/releases) · [Changelog](CHANGELOG.md) · [Website](https://ankita-sable.vercel.app)

<sub>Built by <b>Krish Verma</b> · A little companion, a lot more possible.</sub>
