# Offline map test fixtures

These files are used **only in tests**. No map data from OpenStreetMap or live tiles are included; the test generates a synthetic vector tile. The fixtures exercise real style, sprite and glyph formats without automatically collecting from OpenFreeMap's service. They are a pinned snapshot, not proof that the current live service is compatible.

- `styles/{liberty,dark}.json` and `sprites/*` come unchanged from [hyperknot/openfreemap-styles](https://github.com/hyperknot/openfreemap-styles), commit `006ea5796803ba2df4330888836cb0a8f17473b4` (2026-10-25). In the test the style's `__TILEJSON_DOMAIN__` placeholder is replaced with `tiles.openfreemap.org` at runtime. The repository's MIT notice is in `licenses/openfreemap-styles.LICENSE.md`; sprites include Maki icons (CC0) and a public-domain arrow.
- Liberty is derived from OSM Liberty and Mapbox Open Styles; code is BSD-3-Clause and design is CC BY 3.0 / CC BY 4.0. See `licenses/liberty.LICENSE.md` and `licenses/mapbox-open-styles.LICENSE.md`.
- Dark is © MapTiler.com and OpenMapTiles contributors, derived from CartoDB Basemaps designed by Stamen and Paul Norman (CC BY 3.0); code is BSD-3-Clause and design is CC BY 4.0. See `licenses/dark.LICENSE.md`.
- `fonts/{Regular,Bold,Italic}/*.pbf` are Noto Sans glyph ranges from [maplibre/demotiles](https://github.com/maplibre/demotiles), commit `601ae60796ceceda2cbd2ed3d2ea92d17a84be4b` (2026-08-21). Noto Sans is copyright Google Inc. / the Noto Project authors and licensed under SIL OFL 1.1; the full notice is `licenses/NotoSans.OFL.txt`. The demotiles BSD notice is `licenses/demotiles.LICENSE`.

The application displays OpenMapTiles and OpenStreetMap attribution alongside the interactive map. The source snapshots and third-party licences can change; verify the live provider and its terms before deployment.
