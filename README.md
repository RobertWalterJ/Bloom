# Bloom

A notebook for curious brewers. Keep a shelf of coffee bags, work out the dose for pour over, French press or AeroPress, time the brew, rate the cup, and see what your own notes say about what you like.

- Bags with photos and full profiles, ground at the café or at home
- Dose and ratio calculator tied to the bag and method, with a guided timer
- A diagnosis after each cup: why it did or did not deliver the bag's notes, and one thing to change
- Insights: favourites, tasting notes, sweet spots for grind, ratio, bloom, time and temperature
- Learn: articles, an origin atlas, processes, varieties and a troubleshooting glossary
- Export, import and share; installable and works offline

## Run locally

```
python3 -m http.server 8790
```

Open http://localhost:8790/. It is plain HTML, CSS and JavaScript with no build step. The app is served from `/Bloom/` on GitHub Pages (https://robertwalterj.github.io/Bloom/), and every path is relative so it also runs from the root.

## Your data

Everything stays on your device in this browser's IndexedDB and localStorage. Nothing is sent anywhere. Export from Settings to back up or move to a new phone. Fonts come from Google Fonts when online and are cached for offline use.
