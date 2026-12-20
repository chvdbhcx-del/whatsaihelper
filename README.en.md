<p align="right"><a href="README.md">Русский</a> · <b>English</b></p>

<p align="center"><img src="docs/screens/icon.png" width="96" alt=""></p>

<h1 align="center">Hivo WA</h1>

<p align="center"><b>All your WhatsApp accounts in one window.</b><br>
5, 10, 20 accounts: all inbox messages in one list, auto-repeat for silent customers, AI replies, broadcasts, statuses, labels and templates.</p>

<p align="center">
<a href="https://github.com/chvdbhcx-del/whatsaihelper/releases/latest"><img src="https://img.shields.io/github/v/release/chvdbhcx-del/whatsaihelper?label=version&color=25d366&labelColor=3a3f47" alt="Version"></a>
<img src="https://img.shields.io/badge/Windows-10%20%7C%2011-0078d4?labelColor=3a3f47" alt="Windows 10 and 11">
<img src="https://img.shields.io/badge/Android-8%2B-3ddc84?labelColor=3a3f47" alt="Android 8+">
<img src="https://img.shields.io/badge/iPhone-Safari-999999?labelColor=3a3f47" alt="iPhone, Safari">
<img src="https://img.shields.io/badge/license-not%20specified-6e7681?labelColor=3a3f47" alt="License not specified">
</p>

<p align="center">
<a href="#download"><b>Download: Windows, Android, iPhone</b></a>
</p>

<p align="center">
<a href="#who-it-is-for">Who it is for</a> · <a href="#what-hivo-wa-adds-to-whatsapp">Features</a> · <a href="#versions">Versions</a> · <a href="#limitations">Limitations</a> · <a href="#license">License</a>
</p>

## Download

The links always lead to the latest build.

| | What | File | Version |
|---|---|---|---|
| **Windows** | Windows 10/11 x64 | [Download](https://github.com/chvdbhcx-del/whatsaihelper/releases/latest/download/HivoWA-setup.exe) | ![version](https://img.shields.io/github/v/release/chvdbhcx-del/whatsaihelper?display_name=release&label=&color=25d366) |
| **Android** | Android 8+ | [Download](https://github.com/chvdbhcx-del/whatsaihelper/releases/latest/download/HivoWA.apk) | ![version](https://img.shields.io/github/v/release/chvdbhcx-del/whatsaihelper?display_name=release&label=&color=25d366) |
| **iPhone** | iPhone and iPad, Safari | [Your own site on Cloudflare](#iphone) | always up to date |

- **Windows** — if SmartScreen shows a warning: "More info" → "Run anyway". It installs into the user folder, no administrator rights needed.
- **Android** — allow installs from unknown sources. Several accounts need Android System WebView from 2024 or newer (it updates through Google Play); on an older one, only one account works.
- **iPhone** — Hivo WA for iPhone works as your own site on Cloudflare. Open it in Safari → "Share" → "Add to Home Screen".

After that, Windows and Android update themselves. Older builds: [all releases](https://github.com/chvdbhcx-del/whatsaihelper/releases).

<p align="center"><img src="docs/screens/desktop-main.png" width="100%" alt="Hivo WA on Windows: the Hivo rail on the left, WhatsApp chats with labels and statuses"></p>

<p align="center"><img src="docs/screens/grid-desktop-main.png" width="100%" alt="Windows: Inbox, All chats, Broadcast, Auto-replies"></p>

<p align="center"><img src="docs/screens/grid-phone-main.png" width="100%" alt="Phone: Android chat and Auto-replies, iPhone Inbox and Broadcast"></p>

<sub>Screenshots are in demo mode, the accounts and chats are made up. Where WhatsApp appears, it is a demo copy of its web version with made-up chats; in the app, the real one opens there. PC: 1440×900 window. Phone: 390×844 screen. Updated 20.12.2026.</sub>

## Who it is for

People who run several WhatsApp numbers at once: sales and support, shops, delivery, agencies, managers. Instead of several phones, browsers and constant logging out and in, you get one app where all accounts sit side by side and each one is already signed in.

Inside, the regular WhatsApp web version, [web.whatsapp.com](https://web.whatsapp.com/), opens: chats, files, voice messages and calls work as in a browser. Hivo WA keeps several copies of it side by side, each with its own separate storage, and adds its own modules. You sign in as usual: with the QR code from WhatsApp on your phone (Settings → Linked devices).

## What Hivo WA adds to WhatsApp

Everything the WhatsApp web version does not have, in one list. Where a feature is not in every version, the versions that have it are given in brackets: **Windows**, **Android**, **iPhone**. No note means all of them.

### Many accounts

- **All accounts in one window.** An account strip: color, initials, a label and an unread counter. Switching is instant, with no reload and no signing in again. `Ctrl+K` jumps to an account by name (Windows).
- **"All chats"**: chats of all open accounts in one list, newest first, with the same filters; tapping opens the chat in its own account.
- **"Inbox"**: unread chats and chats with a status from all accounts in one list, with filters by status and label. Tapping opens the chat in its own account.
- **Sleep mode**: only the most recently opened accounts are loaded, the rest sleep and take no memory, but remember their counters. Sleeping accounts wake up briefly in turn and pick up anything new. The open account and those marked "Don't sleep" never sleep.
- **Accounts do not get in each other's way**: each has its own storage and its own sign-in, as if they were different browsers. A frozen account reloads itself, the others keep working.
- **"Personal messages only"** in the account menu: the counter and notifications come only from personal chats, without groups and channels.
- **Backup** of accounts and settings to a file, in a format shared by Windows, Android and iPhone.

### Auto-repeat

- **A reminder for a silent customer.** You wrote to a new customer first and they did not answer: after the set time (a day by default), your message goes out once more, as it is, with photos and files, or with your own reminder text.
- **Only where needed**: personal chats started after you turned it on, with one message from you and no replies. If the customer answers or you write again yourself — the repeat is cancelled.
- **Gentle**: "Don't send at night", a daily limit on repeats, a repeat happens only once. A "Waiting to repeat" list with "Repeat now" and "Don't repeat" buttons, and a log. Off by default.

<p align="center"><img src="docs/screens/grid-desktop-repeat.png" width="100%" alt="Auto-repeat: settings, 'Waiting to repeat', repeat in a chat; auto-reply outside working hours"></p>

### Working with clients

- **"AI replies"** (off by default): a bot answers people in private chats from your knowledge base using your own key (OpenAI, Claude, Gemini, OpenRouter, Groq, DeepSeek, Mistral and others, the service is detected from the key). It says honestly that it is an AI, and what it does not know — it hands the chat over to you and goes silent. A pause for each account and chat, a log, a daily limit on replies.
- **Auto-reply outside working hours**: for example, from 19:00 to 09:00 your text goes to the customer while you are offline.
- **Broadcast to a number base**: to a list of numbers, with text variants, pauses and limits, and a report; numbers without WhatsApp are saved to a .txt file. Photos and files (Windows, Android).
- **Chat statuses, labels and notes**: "New", "In progress", "Waiting for customer", "Done", colored labels and a note about the contact, visible only to you.
- **Chat list sorting** by your own rules: pinned, unread, by status, with labels.
- **Reply templates**: type `/` in the input field, pick a template, and the name, date and time are filled in.

<p align="center"><img src="docs/screens/grid-desktop-clients.png" width="100%" alt="Working with clients: chat status and labels, templates via '/', Auto-reply chats, quick jump with Ctrl+K"></p>

### Proxy, calls and privacy

- **Proxy**: SOCKS5 or HTTP with a login, and on Windows also WireGuard — for the whole app or for any account, even before signing in to WhatsApp. On Android there is one proxy for the whole app. Access to WhatsApp is checked before saving.
- **WhatsApp calls** right in the window, with the microphone and camera set for each account: "Ask", "Allow" or "Deny" (Windows, Android).
- **Closed access to device storage**: WhatsApp pages cannot see folders and files, only the files you pick yourself (Windows, Android).
- **Signed updates**: the app checks them itself and installs only those signed with the Hivo WA key (Windows, Android).

<p align="center"><img src="docs/screens/grid-desktop-accounts.png" width="100%" alt="Settings, a new account with a proxy, proxy and WireGuard, calls and microphone"></p>

## Versions

### Windows

A program built on Tauri 2 and WebView2: each account is a separate browser profile, and the sign-in is kept after the PC restarts. The modules work while the program is open (it can be minimized, autostart is available). More details: [hivowa/README.md](hivowa/README.md).

### Android

A Kotlin app, each account is a separate WebView profile. It works in the background (a quiet notification), with notifications about new messages for each account and private notifications on the lock screen. More details: [hivowa-android/README.md](hivowa-android/README.md).

<p align="center"><img src="docs/screens/grid-phone-android.png" width="100%" alt="Android: auto-repeat, repeat in a chat, AI replies, broadcast, non-working hours, proxy, settings, dark theme"></p>

### iPhone

You cannot install your own app for WhatsApp Web on iPhone, so Hivo WA for iPhone is your own site on Cloudflare Workers (the free plan is enough), protected by a password. It shows the real web.whatsapp.com, fitted to the phone screen, with the same modules. More details: [hivowa-ios/README.md](hivowa-ios/README.md).

<p align="center"><img src="docs/screens/grid-phone-iphone.png" width="100%" alt="iPhone: chat, account menu, waiting to repeat, AI replies, 'Inbox', labels, broadcast, dark theme"></p>

## Limitations

<details>
<summary>What to know before you start</summary>

- **All clients:** this is WhatsApp Web, not the official API. Automatic replies, repeats and broadcasts break the WhatsApp rules and can get a number banned, especially broadcasts to strangers. Start with small limits. If WhatsApp changes the web version, some modules may stop working until a fix.
- **Windows:** the modules work while the program is open (it can be minimized, autostart is available).
- **Android:** the system may unload the app when memory is low; notifications come from the counters, not from Web Notifications.
- **iPhone:** sites do not run in the background, so repeat, AI replies and broadcasts run while Hivo WA is open; an overdue repeat goes out the next time you open it (within 3 days at most). 1–4 accounts are loaded at a time, all traffic goes through Cloudflare (no per-account proxy), and photos in broadcasts are not supported yet. If iOS clears the site data, you have to sign in again.

</details>

## The Hivo family

All Hivo clients share one look: a honeycomb hexagon with the messenger’s symbol.

<table><tr>
<td align="center" width="25%"><a href="https://github.com/chvdbhcx-del/hivogram-builds"><img src="docs/brand/hivogram.png" width="72" alt="Hivogram"><br><b>Hivogram</b></a><br><sub>Telegram client</sub></td>
<td align="center" width="25%"><a href="https://github.com/chvdbhcx-del/gemspaceallinone"><img src="docs/brand/hovi.png" width="72" alt="Hivo Space"><br><b>Hivo Space</b></a><br><sub>GemSpace client</sub></td>
<td align="center" width="25%"><a href="https://github.com/chvdbhcx-del/maxpatcher"><img src="docs/brand/hivomax.png" width="72" alt="Hivo Max"><br><b>Hivo Max</b></a><br><sub>Max client</sub></td>
<td align="center" width="25%"><a href="#"><img src="docs/brand/hivowa.png" width="72" alt="Hivo WA"><br><b>Hivo WA</b></a><br><sub>WhatsApp client · <b>this one</b></sub></td>
</tr></table>

## License

The license is not specified yet.

## Archive

This repository used to hold a separate app, "WhatsApp AI Assistant" (Electron, Baileys, versions up to 1.10.1). Its functions — AI replies, the log, operator takeover — now live in Hivo WA, and the code has been removed from `main`. The old `v1.x` releases remain on the releases page, and the code is in the git history (tag `v1.10.1`). Installed copies of the old app no longer update.
