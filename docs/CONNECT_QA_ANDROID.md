# Connect Android QA evidence

The Android QA workflow builds debug-signed assets with reserved `.test` endpoints
and placeholder credentials. It verifies bundling, Capacitor sync, Gradle assembly
and the available debug unit tests. Use the same run and attempt for the job
conclusion and APK. The artifact is a synthetic debug candidate for install and
launch inspection. Its configured services cannot deliver real app data.

## Emulator

After uploading the APK, the workflow boots an API 36 emulator, disables Wi-Fi
and mobile data, installs the APK and checks that the foreground activity is
Connect. The separate emulator artifact carries the APK SHA-256, API level and
a screenshot. Open the image before claiming the web shell rendered. Back
navigation, custom schemes and authenticated journeys need separate checks.
An authenticated test needs an isolated QA backend and synthetic accounts.

## Physical devices

Use the [mobile launch runbook](../apps/connect/docs/MOBILE_LAUNCH_RUNBOOK.md)
for a candidate with the intended application ID and certificate. Record the
candidate hash, device model, OS, network condition and result for each check.

- Fresh install, upgrade, launch, background and foreground, offline launch,
  and Android system Back.
- Verified HTTPS links from a separate app when Connect is closed and open.
  Compare the installed signing fingerprint to the site association and verify
  at least Explore and one synthetic listing destination. Include the browser
  fallback when Connect is absent.
- Geolocation allow, approximate, deny and retry. Verify settings recovery and
  the ability to use discovery without granting permission.
- On-screen keyboard, safe areas, touch reach, pinch, pan, overscroll and
  gestures over the map and panels. Check haptics on hardware.
- Push permission, receipt and notification tap on an isolated Firebase-enabled
  candidate when that configuration is available.
- Auth callbacks and external Maps/share handoffs using synthetic accounts and
  safe targets. Keep production public navigation read-only.
