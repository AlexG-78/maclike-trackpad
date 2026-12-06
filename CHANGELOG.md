# Changelog

## Unreleased

- Three-finger drag works however fast the fingers start. libinput took a quick start for a swipe, and the pointer did not move at all; the extension now drags with such a swipe itself. The drag ends 0.7 seconds after the fingers lift, like libinput's own, and goes on when the fingers come back in that time. `drag3_log=1` in `input.conf` writes to the journal what happens with each swipe.
- An update keeps the pointer curve, tracking speed and three-finger drag you chose; only the first install sets them. GNOME's "all extensions off" switch is only turned off when it was on, and the install says so.

## 1.0.0 – 2026-11-03

Initial release.
