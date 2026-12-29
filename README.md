# Root Recorder

An Android app for mapping perennial and permaculture plantings on an overhead photo of your property. The app currently shows its working name, Plant Map. Version 1.4.

## What it does

- Pin plants on a clean map or an aerial photo, with planting dates, notes and the history of each spot
- Add many of the same plant at once, one by one or as an evenly spaced row
- Track rain since planting, with dry-spell alerts for young plants
- Show sun and shade by month and time, including the slope of the ground
- Show slope, contours and where water runs
- Draw buildings, greenhouses, beds, ponds, fences and property lines
- Add rain barrels, swales, hugelkultur mounds, rain gardens, herb spirals, compost and more
- Keep several properties, each with its own plants

Your map is saved on your phone. The app sends locations to the services below to get photos, rain and ground heights.

## Building it

On Ubuntu, install `aapt apksigner zipalign dalvik-exchange libandroid-23-java` and a JDK, then run `./build.sh`. It makes `plant-map.apk`.

The first build creates `signing.keystore` if there isn't one. Android only installs an update over an older copy if both were signed with the same key, so keep that file backed up and private. It is left out of this repository on purpose.

## What is where

- `app/assets`: the app itself. `app.js` is the screens, `core.js` the data and rain math, `shade.js` the sun, `ground.js` slope and water, `photos.js` the aerial photos.
- `app/src`: a small Android shell for saving, backups and notifications
- `test`: checks that run the app in a phone-sized browser. They need Python, Playwright and Google Chrome.

## Outside services

- Aerial photos: Maryland iMAP and Esri World Imagery
- Rain: [Open-Meteo](https://open-meteo.com), free for non-commercial use
- Address search: Nominatim, from OpenStreetMap
- Ground heights: USGS 3D Elevation Program

## Ideas for later

- Load your own picture (drone photo, old aerial, survey) and line it up with the map
- Place a plant by measuring from two corners of the house
- Walk the yard: stand at a plant, tap "I am standing here" and name it

## License

GPL-3.0, because the app includes leaflet-rotate, which uses that license. It also includes Leaflet (BSD), polygon-clipping (MIT) and geotiff.js (MIT). Their licenses are in `app/assets`.
