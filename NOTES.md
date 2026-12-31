# Project notes

Read this first when picking the project up in a new chat. It holds what the code can't tell you: decisions, rules and what comes next. Update it with every version. This repository is public, so never put addresses, map backups, the signing key or anyone's private details here.

Last updated December 31, 2026, at version 3.7.

## How we work

- The owner is not a software person. Explain things in plain words and skip the code talk.
- Each request: change it, build it, test it, look at screenshots, push to `main`, check that the download matches, then reply briefly with the download link, what is new, where to find it, and what was not tried on a real phone.
- He installs `download/root-recorder.apk` on his Android phone from the README link. GitHub Releases were not available from the chat, so the app file lives in that folder.
- Keep the main screen uncluttered. Extras go in a menu.
- Buttons he needs must be in sight, not at the bottom of a long card. That has tripped him up twice, both times with a delete button.

## Never break these

- **Signing key.** `signing.keystore` is not in this repository. Every version must be signed with the same key or phones refuse the update. Its fingerprint starts `505f1004559f9139` and ends `779ab142`. If the file is missing, ask the owner for his copy. Do not let `build.sh` quietly make a new one.
- **Old name.** The package stays `com.gillslow.plantmap`, and saved data keeps the `plantmap` names. Changing either loses people's maps. The one planned exception is the package name, before going to a store (see the end).
- **Saved maps.** Anything new that gets saved must be handled in `core.js` (`cleanAll` and friends), or it is dropped the next time the app opens. Older backups must still open.

## Making a version

1. Raise the number in four places: `AndroidManifest.xml` (code and name), `RootRecorder/X.Y` in `MainActivity.java` (twice), "Root Recorder X.Y" in `app.js`, "Version X.Y" in `README.md`.
2. Run `./build.sh`, then every file in `test/` as `python3 test/NAME.py`. Any line starting with FAIL is a failure. `ids.py` catches form fields that share a name with a button, which has caused bugs more than once.
3. Check the key fingerprint, copy the app into `download/`, commit and push.

## Decisions and why

- **No Google satellite pictures.** Google does not allow marking up or tracing them. The app only offers "See in Google Maps". Screenshots of Google Maps are out for the same reason.
- **Photos** come from Maryland iMAP and Esri. Maryland's server is sometimes very slow, so Esri's photo stands in after 6 seconds and Maryland's keeps trying.
- **Own pictures** are lined up by matching two points. They sit in the same list as the other map photos. Press and hold deletes one.
- **Loading a landscaper's plan** works through any AI app: Root Recorder gives the instructions, and the AI makes a file the app can open. There is no AI inside the app.
- **Sharing** sends a copy of one property. It never replaces the other person's own map.
- **Hide everything but the photo** is not remembered, so the app never opens looking empty.
- **The photo credit** in the corner has to stay.
- **Problem reports** must never contain locations, plant names or notes.
- **Animations** stop by themselves and never run with the app closed. No picture or video files for them.
- **Surprises** (in `fun.js`): hold the logo at the bottom of the Menu for roots, tap the compost pile five times for a worm, fireflies on warm summer nights, party hats on planting anniversaries. The roots' speed is `PACE`.

## Confirmed on a real phone

Choosing a picture from the phone, opening a backup, placing a landscaper's plan, own pictures in the photo list, and the roots.

Not reported on yet: camera, sharing menus, notifications for frost and dry spells, crash reports.

## Ideas for later

- Place a plant by measuring from two corners of the house
- Walk the yard: stand at a plant and tap "I am standing here"
- Mark a whole vegetable row finished at once
- Fill pools with blue on the photo, like ponds

## If it goes to the stores

Checked December 30, 2026. Rules change, so check again before starting.

**Both stores**

- Weather: Open-Meteo's free service is for non-commercial use only. Charging money or showing ads means a paid plan or another service.
- Aerial photos: confirm that Esri's and Maryland's terms allow a public app, and whether charging changes that.
- Address search: OpenStreetMap's free search is meant for light use. Many users would need another service.
- Outside Maryland only Esri's photos are available, and the wording and tests assume Maryland in places.
- A privacy policy page is needed, since the app sends locations to those services.
- Crash reports only reach us if the user sends them.

**Google Play**

- New apps must target Android 16 (level 36). This one targets 34. `build.sh` uses old tools, so moving to the standard Android build setup is part of the job, as is the app bundle format Play asks for.
- A new personal developer account must run a closed test with at least 12 people for 14 days in a row before the app can go public.
- **Change the package name first.** Decided December 31, 2026: `com.gillslow.plantmap` stays for now, but it must be replaced before anything goes to any app store. It can never change once it is on Play. The new name is not picked yet.
- Phones will treat the renamed app as a separate one. People move over by saving a backup in the old app and opening it in the new one, so test that before release. Only the package name needs to change; keep the `plantmap` names inside saved data so old backups still open.

**Apple**

- Needs a new iPhone shell to replace the Java part. Leave the surprises out of the iPhone version. Most of `app/assets` should carry over.
- The map-turning part, leaflet-rotate, is GPL-3.0, and that license is widely seen as clashing with the App Store's terms. Replace it or get its author's permission first. Without it, the rest of the app would also be free to use a different license.
