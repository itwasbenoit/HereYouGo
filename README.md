<p align="center">
  <a href="https://hereyougo.pages.dev">
    <img src="public/favicon.svg" width="72" height="72" alt="HereYouGo">
  </a>
</p>

<h1 align="center">HereYouGo</h1>

<p align="center">
  Convert, compress and edit photos, PDFs, video, sound and archives.<br>
  Free, no ads, and your files never leave your device.
</p>

<p align="center">
  <a href="https://hereyougo.pages.dev"><b>Open the app</b></a> ·
  <a href="#keeping-it-free">Support</a> ·
  <a href="DEVELOPMENT.md">Development</a> ·
  <a href="CONTRIBUTING.md">Contributing</a>
</p>

<p align="center">
  <a href="LICENSE"><img alt="MIT license" src="https://img.shields.io/badge/license-MIT-FDCD3A?labelColor=1a1a1a"></a>
  <a href="https://github.com/itwasbenoit/HereYouGo/stargazers"><img alt="GitHub stars" src="https://img.shields.io/github/stars/itwasbenoit/HereYouGo?style=flat&labelColor=1a1a1a&color=FDCD3A"></a>
  <a href="https://paypal.me/itwasbenoit"><img alt="Buy me a coffee" src="https://img.shields.io/badge/%E2%98%95-buy%20me%20a%20coffee-FDCD3A?labelColor=1a1a1a"></a>
</p>

<p align="center">
  <img src="docs/images/home.png" alt="HereYouGo home page" width="860">
</p>

Search for "HEIC to JPG" or "merge PDF" and you get sites that want your files uploaded, cap you at a couple of conversions, watermark the result, bury the button under ads or ask you to sign up first. Their privacy policies say your files are deleted after an hour. You can't check that.

HereYouGo does the same jobs in your browser tab. Nothing is sent anywhere, because there is no server to send it to.

## Keeping it free

HereYouGo is a side project. It has no ads, no premium plan and no limits, and it stays that way. There are no servers to pay for, since your computer does the work. The only costs are the domain and my time.

If it saved you some trouble, you can say thanks with a coffee. It's optional, and the app is the same for everyone.

<p align="center">
  <a href="https://paypal.me/itwasbenoit"><b>☕ Buy me a coffee</b></a>
</p>

Starring the repo helps too.

## What it does

- **Photos:** HEIC, WebP, AVIF, PNG, JPG, GIF and BMP to JPG, PNG or WebP. Resize, crop, rotate, compress.
- **PDF:** merge, split, reorder, rotate, delete pages, compress, PDF to images, images to PDF.
- **Video and sound:** MP4, WebM, GIF, MP3, M4A and WAV. Trim, crop, resize.
- **Archives:** open ZIP, RAR, 7z, TAR, GZ, ISO and CAB. Make ZIPs.
- **AI, on your device:** remove a background, make a picture 2x or 4x bigger. The models download once and are cached.
- **Drop anything:** drop a mix of files and it offers what fits each one. Common jobs also have their own URL (`/heic-to-jpg/`, `/merge-pdf/`, `/video-to-gif/`).

OCR and transcription are planned.

## Principles

- Nothing is uploaded. The page has a strict Content Security Policy, so the browser itself blocks requests to other origins.
- No accounts, no limits, no watermarks, no ads, no tracking.
- When a browser can't do something (Safari can't encode WebP, no browser makes HEIC), the app says so.

## Contributing

To run it locally, see [DEVELOPMENT.md](DEVELOPMENT.md). The rules are in [CONTRIBUTING.md](CONTRIBUTING.md). Report security issues through [SECURITY.md](SECURITY.md).

## Licence

[MIT](LICENSE). Dependencies keep their own licences (MIT, Apache-2.0, MPL-2.0, OFL-1.1, and LGPL-3.0 for `heic-to`). The models are BiRefNet-lite (MIT) and Real-ESRGAN (BSD-3-Clause).

By [@itwasbenoit](https://github.com/itwasbenoit).
