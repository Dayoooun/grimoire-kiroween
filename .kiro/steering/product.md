---
inclusion: always
---
# Product: Grimoire

Grimoire is a skeleton template for **"opportunity radar" apps**: software that pulls a
public list of opportunities (grants, hackathons, calls for proposals), normalizes every
item into one shape, judges each item against a reader's profile with human-readable
rules, and shows a deadline board.

## Who it is for
- A developer who wants to stand up a new radar for a new data source in an afternoon.
- The end users of each app built on it:
  - **Grant Hunter** — Korean small-business owners and solo founders who must find the
    few government support programs they qualify for among hundreds posted every week
    on the public portal 기업마당 (bizinfo.go.kr).
  - **Hackathon Radar** — builders who want open online hackathons sorted by deadline,
    prize and theme, with the ones they cannot enter filtered out.

## Product rules
- A judgment must always say **why**: every verdict carries the list of rules that fired.
- Never hide an item silently. Excluded items stay reachable under an "excluded" filter.
- Deadlines are shown in the reader's local time with a days-left countdown.
- Each app is a static site: no server, no login, no tracking. Data is a JSON file
  rebuilt by a script and committed or published by CI.
- English UI for Hackathon Radar; Korean UI with English labels for Grant Hunter.
