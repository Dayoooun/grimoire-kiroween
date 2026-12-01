---
inclusion: always
---
# Repository structure

```
grimoire/                 the skeleton template (copy this to start a new radar)
  core/
    model.js              Opportunity shape + normalize()
    judge.js              rule engine: rules + profile + item -> verdict
    rules.js              rule-file parser (small YAML subset) and validator
    board.js              deadline bucketing and sorting
  ui/                     static UI shell (index.html, app.js, style.css)
  scripts/build.js        run all sources -> data/opportunities.json
  new-app.js              scaffolds a new app folder from this template
app-grant-hunter/         app 1: Korean government support programs (bizinfo.go.kr)
app-hackathon-radar/      app 2: open online hackathons (devpost.com public list)
docs/                     GitHub Pages output (both apps), built by scripts
```

Each app folder has the same shape:
`app.config.js` (name, theme, profile fields), `rules.yaml`, `sources/*.js`,
`data/opportunities.json`, and a thin `index.html` that loads the shared UI.

An app may add files but must not edit `grimoire/core/`. If an app needs new core
behaviour, change the template and both apps together.
