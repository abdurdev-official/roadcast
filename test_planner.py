import unittest
from unittest.mock import patch
from planner import risk, rank, sample, plan
from datetime import datetime, timezone


class PlannerTests(unittest.TestCase):
    def test_thresholds(self):
        for axis,values in enumerate(((24.99,25,35,45,55),(.099,.1,.25,.5,1.001),(.499,.5,1,2,3.001))):
            for level,value in enumerate(values):
                readings = [0,0,0]
                readings[axis] = value
                self.assertEqual(risk(*readings,0),level)
        self.assertEqual(risk(0,1,3,0),3)

    def test_weights(self):
        for w,load,level in [(55,0,4),(45,30000,3),(45,30001,4),
                             (35,40000,2),(35,40001,3),(34.9,50000,1)]:
            self.assertEqual(risk(w,0,0,load),level)
        self.assertEqual(risk(36,1.5,0,45000),4)

    def test_edge_timing(self):
        route={'geometry':{'coordinates':[[1,2],[2,3],[3,4]]},
               'legs':[{'annotation':{'distance':[16093.44,32186.88],'duration':[600,2400]},
                        'steps':[{'distance':300,'name':'Test'}]}]}
        for spacing,count in [(10,4),(25,3),(50,2)]:
            points=sample(route,spacing,100)['points']
            self.assertEqual(len(points),count)
            self.assertEqual(points[-1]['eta'],3100)
        self.assertEqual(sample(route,25,100)['points'][1]['eta'],2500)

    def test_order(self):
        def route(level,duration):
            return dict(points=[dict(mile=0,level=0),dict(mile=5,level=level)],
                        miles=5,duration=duration)
        routes=[route(i,5-i) for i in range(4,-1,-1)]+[route(0,3)]
        rank(routes)
        self.assertEqual([r['peak'] for r in routes],[0,0,1,2,3,4])
        self.assertEqual(routes[0]['duration'],3)

    @patch('planner.time.time',return_value=360000)
    @patch('planner.locate',side_effect=lambda city:([len(city),0],city))
    @patch('planner.alternatives')
    @patch('planner.weather')
    def test_arrival_and_slider_are_independent(self,weather,alternatives,*_):
        alternatives.return_value=[dict(miles=7,duration=3600,points=[
            dict(pos=[1,2],mile=0,eta=360000),dict(pos=[1,3],mile=7,eta=363600)])]
        weather.return_value=[dict(time=[360000+3600*i for i in range(50)],
            wind_speed_10m=[10,55]+[10]*48,rain=[0]*50,showers=[0]*50,snowfall=[0]*50)]*2
        result=plan(dict(departure=datetime.fromtimestamp(360000,timezone.utc).isoformat(),
                         origin='A',destination='BB',load=1,spacing=25))
        route=result['routes'][0]
        self.assertEqual(route['totals'][4],7)
        self.assertEqual(route['points'][1]['heat'],[0,4]+[0]*47)
        self.assertEqual([p['level'] for p in route['points']],[0,4])
