# Root Recorder

<img src="docs/logo.png" alt="Root Recorder logo" width="240">

An Android app for mapping perennial and permaculture plantings on an overhead photo of your property. Version 3.5.

**[Download the app](https://github.com/GillSLOW/Root-recorder-/raw/main/download/root-recorder.apk)** (Android 8 or newer)

## What it does

- Use your own picture, such as a drone photo or survey, as the map's photo
- Pin trees, shrubs, vines, vegetables, herbs, flowers and ground cover on a clean map or an aerial photo, with planting dates, notes and the history of each spot
- Keep general notes and plant notes together, with search
- Add many of the same plant at once, one by one or as an evenly spaced row
- Add dated photos to each plant, log harvests with yearly totals, and set reminders
- Name your garden beds and open one by itself, up close on a one-foot grid, to place plants
- Browse plants by type, with search, sorting and filters, and choose your own icon colors
- Track rain since planting, with alerts for frost and for young plants in a dry spell
- Show sun and shade by month and time, including the slope of the ground
- Show slope, contours and where water runs
- Draw buildings, greenhouses, beds, ponds, fences and property lines
- Add rain barrels, swales, hugelkultur mounds, rain gardens, herb spirals, compost and more
- Load a planting plan and line it up on the map, all plants at once. The app has instructions to give an AI so it can make one from a landscaper's drawing or plant list
- Send your plant list as plain text
- Share a copy of one property with a friend who has the app, choosing what goes along
- Keep several properties, each with its own plants

Your map and photos are saved on your phone. Backups are a zip file holding both. The app sends locations to the services below to get photos, rain and ground heights.

If something goes wrong, use Menu > Report a problem. The report leaves out locations, plant names and notes.

## Building it

On Ubuntu, install `aapt apksigner zipalign dalvik-exchange libandroid-23-java` and a JDK, then run `./build.sh`. It makes `root-recorder.apk`. The copy in `download` is the one people install.

The first build creates `signing.keystore` if there isn't one. Android only installs an update over an older copy if both were signed with the same key, so keep that file backed up and private. It is left out of this repository on purpose.

## What is where

- `app/assets`: the app itself. `app.js` is the screens, `core.js` the data and rain math, `shade.js` the sun, `ground.js` slope and water, `photos.js` the aerial photos.
- `app/src`: a small Android shell for saving, backups and notifications
- `test`: checks that run the app in a phone-sized browser. They need Python, Playwright and Google Chrome.

The code still uses the old name `plantmap` in the Android package and in saved files. Leave those alone: changing them would make the phone treat it as a different app and lose the saved map.

## Outside services

- Aerial photos: Maryland iMAP and Esri World Imagery
- Rain and current weather: [Open-Meteo](https://open-meteo.com), free for non-commercial use
- Address search: Nominatim, from OpenStreetMap
- Ground heights: USGS 3D Elevation Program

## Ideas for later

- Load your own picture (drone photo, old aerial, survey) and line it up with the map
- Place a plant by measuring from two corners of the house
- Walk the yard: stand at a plant, tap "I am standing here" and name it

## License

GPL-3.0, because the app includes leaflet-rotate, which uses that license. It also includes Leaflet (BSD), polygon-clipping (MIT) and geotiff.js (MIT). Their licenses are in `app/assets`.
