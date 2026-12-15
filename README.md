# Roadcast

[Open the planner](https://roadcast-2598fa4d.netlify.app/) · [Watch the narrated walkthrough](Roadcast-walkthrough.mp4) (6 min 8 sec)

Roadcast compares US driving routes for a specified departure time and payload. The opening Chicago–Detroit example uses OSRM roads and synthetic weather. Select **Compare routes** for live results. Use a US city and state or ZIP. Times are displayed in the browser’s time zone. The chevron on a route opens all checkpoints, including endpoints.

## Local development

Use Python 3.12 and Node 22. From the repository root run

```sh
python3.12 -m venv .venv
source .venv/bin/activate
python -m pip install -r requirements.txt
python -m unittest discover
python server.py
```

In another terminal run `npm ci && npm run dev`. Open the Vite URL. Vite proxies POST /api/plan to Django on port 8000. No keys or database are required. Run `npm run build` for production assets.

## How planning works

1. Open-Meteo geocoding resolves cities. OSRM returns driving alternatives. When needed, the planner requests additional road routes via offset midpoints, rejects near-identical distances and caps detours at 1.8 times the first route. If fewer than three survive, the UI reports this.
2. Cumulative OSRM edge distances and durations locate each checkpoint, interpolate travel time inside the edge and include the final partial interval. Forecasts are batched for unique coordinates. The nearest UTC hour supplies sustained 10 m wind in mph and hourly rain plus showers and snowfall in inches. Missing forecasts prevent ranking.
3. For wind, risk rises at 25, 35, 45 and 55 mph. For rain it rises at 0.10, 0.25, 0.50 and above 1.00 in/h. For snow it rises at 0.5, 1, 2 and above 3 in/h. Shared boundaries take the higher class. Above 30,000 lb, 45 mph bars travel. Above 40,000 lb, 35 mph is already Severe. The highest condition wins.
4. The worse endpoint determines each interval’s class. The average is the distance-weighted mean of ranks 0–4. No Travel routes are excluded from recommendations. Eligible routes sort by Severe miles, High miles, mean rank and then duration, in that order.
5. The canvas shades the corridor around sampled points for each of 49 hourly frames starting at the current UTC hour. This is a smoothed visualization of checkpoint forecasts, not radar coverage. Dots and route rankings always reflect checkpoint arrival times.

## Deployment

Netlify builds the Vite site and serves the same Django WSGI application through a Node function. The packaging script verifies the pinned Astral CPython archive, adds Linux dependencies and bundles the runtime. The function unpacks it once per warm instance and runs Django in a fresh process per request. Use the provided Netlify configuration with Node 22 and Python 3.12. For a manual deploy, run `bash package-runtime.sh && npm run build` then `npx netlify-cli deploy --prod --dir dist` from a linked site.

## Limits and attribution

This is a planning prototype. OSRM’s public driving profile does not enforce truck height, weight, hazardous cargo or road restrictions. ETAs exclude traffic, mandatory stops and rest breaks. The load affects weather classification only. Verify restrictions and conditions independently. Public providers may throttle requests. Plan up to seven days ahead, in legs up to 3,000 miles. Production use needs appropriate provider capacity and terms.

[OSRM](https://project-osrm.org/) · [Open-Meteo](https://open-meteo.com/) · [OpenStreetMap contributors](https://www.openstreetmap.org/copyright)
