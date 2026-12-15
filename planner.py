"""Distances in miles, times in UTC epoch seconds, weather in US units."""
import math
import time
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime
from itertools import accumulate
from bisect import bisect_right
import requests

STATES = dict(zip("AL AK AZ AR CA CO CT DE FL GA HI ID IL IN IA KS KY LA ME MD MA MI MN MS MO MT NE NV NH NJ NM NY NC ND OH OK OR PA RI SC SD TN TX UT VT VA WA WV WI WY DC".split(),
                  "Alabama|Alaska|Arizona|Arkansas|California|Colorado|Connecticut|Delaware|Florida|Georgia|Hawaii|Idaho|Illinois|Indiana|Iowa|Kansas|Kentucky|Louisiana|Maine|Maryland|Massachusetts|Michigan|Minnesota|Mississippi|Missouri|Montana|Nebraska|Nevada|New Hampshire|New Jersey|New Mexico|New York|North Carolina|North Dakota|Ohio|Oklahoma|Oregon|Pennsylvania|Rhode Island|South Carolina|South Dakota|Tennessee|Texas|Utah|Vermont|Virginia|Washington|West Virginia|Wisconsin|Wyoming|District of Columbia".split('|')))


def risk(wind, rain, snow, load):
    if wind >= 55 or (wind >= 45 and load > 30000) or rain > 1 or snow > 3:
        return 4
    if (wind >= 45 or (wind >= 35 and load > 40000)
            or rain >= .5 or snow >= 2):
        return 3
    if wind >= 35 or rain >= .25 or snow >= 1:
        return 2
    return int(wind >= 25 or rain >= .1 or snow >= .5)


def get(url, **params):
    response = requests.get(url, params=params, timeout=10,
                            headers={'User-Agent': 'RoadcastPlanner/1.0'})
    response.raise_for_status()
    return response.json()


def locate(text):
    city, _, state = text.strip().partition(',')
    state = state.strip()
    region = STATES.get(state.upper(), state).lower()
    places = get('https://geocoding-api.open-meteo.com/v1/search',
                 name=city.strip(), count=100, countryCode='US').get('results', [])
    for p in places:
        if not region or p.get('admin1','').lower() == region:
            return [p['longitude'], p['latitude']], p['name']+', '+p.get('admin1','')
    raise ValueError('US location not found. Use a city and state or ZIP code.')


def roads(coords, alternatives=False):
    path = ';'.join(f'{x:.6f},{y:.6f}' for x,y in coords)
    return get('https://router.project-osrm.org/route/v1/driving/'+path,
               overview='full', geometries='geojson', annotations='distance,duration',
               alternatives='3' if alternatives else 'false',steps='true').get('routes', [])


def sample(route, spacing, start):
    xy = route['geometry']['coordinates']
    def cumulative(key):
        return list(accumulate((n for leg in route['legs'] for n in leg['annotation'][key]), initial=0))
    distances, seconds = cumulative('distance'), cumulative('duration')
    miles = distances[-1]/1609.344
    if miles < 0.1 or len(xy) != len(seconds):
        raise ValueError('Choose two different towns connected by road.')
    if miles > 3000:
        raise ValueError('Split this trip into legs under 3,000 miles.')
    points = []
    for mile in [*range(0, math.ceil(miles), spacing), miles]:
        i = min(len(xy)-2, bisect_right(distances, mile*1609.344)-1)
        f = (mile*1609.344-distances[i]) / max(1e-8, distances[i+1]-distances[i])
        def interp(a,b):
            return a+(b-a)*f
        points.append(dict(mile=mile, pos=[round(interp(a,b),5) for a,b in zip(xy[i],xy[i+1])][::-1],
                           eta=round(start+interp(seconds[i],seconds[i+1]))))
    steps = [s for leg in route['legs'] for s in leg['steps']]
    longest = max(steps,key=lambda s:s['distance'])
    name = (longest.get('ref') or longest.get('name') or 'Local roads').split(';')[0]
    line = [p[::-1] for p in xy[::max(1,len(xy)//2200)]]+[xy[-1][::-1]]
    return dict(name=name, miles=miles, duration=seconds[-1], points=points,line=line)


def alternatives(a,b,spacing,start):
    results = []
    def add(routes):
        for r in routes:
            if len(results)==3:
                break
            item = sample(r, spacing, start)
            if all(abs(item['miles']-old['miles']) > max(.15,old['miles']*.002)
                   for old in results):
                results.append(item)
    add(roads([a,b], True))
    # Ask for real driving paths through offset waypoints if alternatives are scarce.
    dx,dy = b[0]-a[0],b[1]-a[1]
    c = max(.25,math.cos(math.radians((a[1]+b[1])/2)))
    for offset in (.14,-.14,.26,-.26):
        if len(results)==3:
            break
        via = [(a[0]+b[0])/2-offset*dy/c,(a[1]+b[1])/2+offset*dx*c]
        try:
            extra = roads([a,via,b])
        except requests.HTTPError:
            continue
        if extra and results and extra[0]['distance'] < results[0]['miles']*1609.344*1.8:
            add(extra)
    if not results:
        raise ValueError('No driving route found.')
    return results


def weather(batch, hours):
    lat,lon = zip(*batch)
    data = get('https://api.open-meteo.com/v1/forecast',
               latitude=','.join(map(str,lat)),longitude=','.join(map(str,lon)),
               hourly='wind_speed_10m,rain,showers,snowfall',precipitation_unit='inch',
               wind_speed_unit='mph',timeformat='unixtime',forecast_hours=hours)
    return [row['hourly'] for row in (data if isinstance(data,list) else [data])]


def summarize(route):
    totals = [0.]*5
    pts = route['points']
    for left,right in zip(pts,pts[1:]):
        totals[max(left['level'],right['level'])] += right['mile']-left['mile']
    route.update(totals=totals,average=sum(i*m for i,m in enumerate(totals))/route['miles'],
                 peak=max(p['level'] for p in pts))


def rank(routes):
    for r in routes:
        summarize(r)
    routes.sort(key=lambda r:(r['peak']==4,r['totals'][4],r['totals'][3],
                              r['totals'][2],r['average'],r['duration']))


def plan(data):
    start = datetime.fromisoformat(data['departure'])
    now = int(time.time())
    if not start.tzinfo or not now-300 <= start.timestamp() <= now+7*86400:
        raise ValueError('Depart within the next seven days.')
    start = int(start.timestamp())
    spacing,load = data['spacing'],data['load']
    if spacing not in (10,25,50) or not isinstance(load,(float,int)) or not 0 <= load <= 1000000:
        raise ValueError('Check load weight and spacing.')
    with ThreadPoolExecutor(2) as pool:
        (a,origin),(b,destination) = pool.map(locate,[data['origin'],data['destination']])
    if a==b:
        raise ValueError('Choose different locations.')
    routes = alternatives(a,b,spacing,start)
    pts = [p for r in routes for p in r['points']]
    locations = list(dict.fromkeys(tuple(p['pos']) for p in pts))
    hours = max(50,math.ceil((max(p['eta'] for p in pts)-now)/3600)+3)
    if hours > 380:
        raise ValueError('Arrival is outside the forecast window.')
    with ThreadPoolExecutor(3) as pool:
        batches = pool.map(lambda i: weather(locations[i:i+40],hours),range(0,len(locations),40))
        forecasts = dict(zip(locations,[h for group in batches for h in group],strict=True))
    base = now//3600*3600
    for p in pts:
        h = forecasts[tuple(p['pos'])]
        def read(t):
            i = (t-h['time'][0]+1800)//3600
            if not 0 <= i < len(h['time']):
                raise ValueError('Forecast unavailable for this trip.')
            vals = [h[k][i] for k in ('wind_speed_10m','rain','showers','snowfall')]
            if None in vals:
                raise ValueError('Incomplete forecast. Try a different departure.')
            wind,rain,showers,snow = vals
            return [wind,round(rain+showers,4),snow]
        conditions = read(p['eta'])
        p.update(conditions=conditions,level=risk(*conditions,load),
                 heat=[risk(*read(base+i*3600),load) for i in range(49)])
    rank(routes)
    return dict(routes=routes,origin=origin,destination=destination,base=base,
                departure=start,load=load,spacing=spacing)
