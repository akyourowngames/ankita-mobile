<div align="center">

<img src="docs/images/hero.jpg" alt="Ankita — a little companion, a lot more possible." width="100%" />

# 📱 Ankita for Android

**Your personal AI companion, in your pocket — with a phone line to your computer.**
Chat, memory, tasks and notes on the phone; calls, live video, files and approvals from the paired desktop.

[![Stars](https://img.shields.io/github/stars/akyourowngames/ankita-mobile?style=flat-square&color=C3AEE6)](https://github.com/akyourowngames/ankita-mobile/stargazers)
[![APK](https://img.shields.io/github/v/release/akyourowngames/ankita-mobile?style=flat-square&label=APK&color=3DDC84)](https://github.com/akyourowngames/ankita-mobile/releases/latest)
[![Downloads](https://img.shields.io/github/downloads/akyourowngames/ankita-mobile/total?style=flat-square&color=8FD0A2)](https://github.com/akyourowngames/ankita-mobile/releases)
[![Android](https://img.shields.io/badge/Android-7%2B-3DDC84?style=flat-square&logo=android&logoColor=white)](#-install)
[![Expo](https://img.shields.io/badge/Expo-SDK%2057-000020?style=flat-square&logo=expo&logoColor=white)](#-stack)
[![React Native](https://img.shields.io/badge/React_Native-New_Arch-61DAFB?style=flat-square&logo=react&logoColor=white)](#-stack)

[⬇️ Download the APK](https://github.com/akyourowngames/ankita-mobile/releases/latest) · [🖥️ Desktop app](https://github.com/akyourowngames/A.N.K.I.T.A) · [🌐 Website](https://ankita-sable.vercel.app) · [📓 Changelog](CHANGELOG.md)

</div>

## ✨ What it does

- 📞 **Calls that say why** — your computer can ring this phone with a **reason card**: what happened, how urgent, which project or task. Approve, snooze 15 minutes or ask for text **without answering**; approve even resolves the request. Urgent calls use the alarm stream and ask once for Do-Not-Disturb access.
- 🎥 **Live video on a call** — the laptop camera or screen streams at about 12 fps over your local network (certificate-pinned), plus duplex voice, mute, camera/screen swap and "show my phone" snapshots.
- 🧠 **On-phone memory, tasks and notes** — persistent memory, a task workspace, a notes/library, and phone tools that work with **no computer and no Composio account**.
- 🖥️ **A real desktop link** — pair once by code and fingerprint; then see computer sessions, continue work, answer tool approvals and read receipts from the phone.
- 🔕 **Quiet by design** — silent reason cards group into one update; normal calls are capped; the phone stays quiet while you are at the laptop.
- ⬆️ **Updates inside the app** — release checks, a verified download, SHA-256 checks and the same signing key since 2.2.1, so updates install in place.
- 🎨 **Calm graphite UI** — mascots, reduced motion, a drawer instead of a tab bar, drafts per conversation and one root chat screen.

## 📸 Screens

<table>
  <tr>
    <td width="50%"><img src="docs/images/mobile-chat.png" alt="Chat on the phone" /><br /><sub><b>Chat</b> — tools roll into the conversation.</sub></td>
    <td width="50%"><img src="docs/images/mobile-conversations.png" alt="Conversations" /><br /><sub><b>Conversations</b> — pinned, recent and drafts kept apart.</sub></td>
  </tr>
  <tr>
    <td width="50%"><img src="docs/images/mobile-assistant.png" alt="Assistant workspace" /><br /><sub><b>Assistant</b> — memory, tasks, notes and permissions.</sub></td>
    <td width="50%"><img src="docs/images/mobile-wide.png" alt="Wide layout" /><br /><sub><b>Large screens</b> — a two-pane layout when there is room.</sub></td>
  </tr>
</table>

## 🚀 Install

1. Open [Releases](https://github.com/akyourowngames/ankita-mobile/releases/latest) and download `Ankita-<version>-android.apk`.
2. Android 7.0+ — allow installing from this source once, then open it.
3. Update from **Settings → App updates**; future releases install over the app with the same key.

The desktop companion lives in [A.N.K.I.T.A](https://github.com/akyourowngames/A.N.K.I.T.A).

## 🛠️ Develop

```powershell
npm ci
npm run web        # browser preview (also the UI harness target)
npm test           # node test suites
npm run typecheck
```

`npm run verify:reason-cards` renders the Call reasons screen in headless Chromium at phone widths. CI builds a signed APK on every push to `main` and publishes a GitHub Release for every `v*` tag.

## 🔐 Pairing and privacy

Pairing uses a short code on the computer and the certificate fingerprint scanned by this phone; the app pins that certificate for every request (native `AnkitaTls`, no system-trust fallback). Device tokens live in secure storage. Calls and video stay on your local network, frames are never written to disk, and reason cards carry no message text to Expo — the phone reads the authoritative list over the pinned channel.

## 🧱 Stack

- **Expo SDK 57** + React Native (New Architecture) + Hermes, TypeScript.
- Native modules: `ankita-tls` (pinned HTTPS + NDJSON call stream), `ankita-call` (CallStyle, full-screen intent, alarm-stream urgent channel, foreground call service), `ankita-updater` (verified APK install).
- `react-native-webrtc` for duplex call audio; `react-native-incall-manager` for speaker routing.
- Pure node tests for clients, sanitizers, policies and release metadata; Playwright proofs for the call and reason screens.

## ⭐ Star history

<p align="center">
  <a href="https://star-history.com/#akyourowngames/ankita-mobile&Date">
    <img src="https://api.star-history.com/svg?repos=akyourowngames/ankita-mobile&type=Date" alt="ankita-mobile star history" width="72%" />
  </a>
</p>

## 🔗 More

[Desktop app](https://github.com/akyourowngames/A.N.K.I.T.A) · [Releases](https://github.com/akyourowngames/ankita-mobile/releases) · [Changelog](CHANGELOG.md) · [Website](https://ankita-sable.vercel.app)

<sub>Built by <b>Krish Verma</b> · A little companion, a lot more possible.</sub>
