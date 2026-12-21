# Costa Rica chikungunya map

Interactive map of chikungunya cases reported in Costa Rica, with searchable, pinnable destinations.

Case counts come from the Ministry of Health's weekly epidemiological bulletins (PDFs). `scripts/update.py` finds new
bulletins, extracts the chikungunya section, and checks it against the published totals and rates before replacing
`data.json`. The container runs it at startup and every 12 hours.

## Run locally

    ./build.sh cr-chikungunya-map
    docker run --rm -p 8790:8080 -v cr-chik-data:/data cr-chikungunya-map

## Deploy (Railway)

`./deploy.sh` builds, pushes and redeploys. It needs `RAILWAY_TOKEN`, `RAILWAY_CR_CHIK_ENVIRONMENT_ID`, `RAILWAY_CR_CHIK_IMAGE`
and `RAILWAY_CR_CHIK_SERVICE_ID`. **Add a volume mounted at `/data`**: it holds the shared
profiles (`profiles.db`), which are otherwise lost on every redeploy.

### When the Ministry's site refuses the web host

It returns 403 to some cloud providers, Railway included. Run the publisher somewhere it does accept:

    TARGET=publisher ./build.sh cr-chik-publisher
    docker run -d -v cr-chik-pub:/data -v /path/to/deploy_key:/key:ro \
      -e DATA_REPO=git@github.com:OWNER/REPO.git -e DATA_BRANCH=data cr-chik-publisher

It checks twice a day and pushes the data to that branch. The web container then reads it with
`DATA_URL=https://raw.githubusercontent.com/OWNER/REPO/data`, every 30 minutes.

## Staying current

- A bulletin that can't be read, or whose numbers don't add up, is skipped and the map keeps its last good data.
- The page shows a yellow notice if that happens, if the newest data is over 28 days old, or if the Ministry's site can't be reached.
- Set `ALERT_WEBHOOK` to also POST `{"title", "message"}` there, once per problem and once when it clears. `/status.json` lists the same
  problems, for a monitor that polls instead.
- A new year appears by itself. The map opens on it once it has five weeks of data; earlier years stay at `/?y=2026`.
- Tests: `python3 tests/test_update.py`

## Shared profiles

`scripts/profiles.py` stores named destination lists. Anyone with the link (`/?p=<id>`) can view one; editing needs the
key kept in the creator's browser, so a profile can't be edited from another device. Profiles are not listed anywhere.

## The mosquito

One flies at the screen every 1 to 5 minutes (`site/mosquito.js`). Add `?mosquito` to the address to see one
after another, or `?mosquito=visit`, `buzz`, `return` or `circle` for one kind. It stays away for visitors who ask for reduced motion, and a button at the bottom of the page turns it off.

## Limits

- Named outbreaks (`outbreaks` in `update.py`) come from news reports and are maintained by hand.
- Populations are INEC's 2026 projections, close enough for 2027 rates. Outbreaks are shown only for their own year.
- `scripts/build_places.py` rebuilds the search index and is only needed if the place list changes.
