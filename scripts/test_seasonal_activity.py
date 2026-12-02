import json
import tempfile
import unittest
from math import ceil, log
from pathlib import Path
from unittest.mock import patch
from hashlib import sha256

import h3
import numpy as np
import pandas as pd
from fastapi import FastAPI
from fastapi.testclient import TestClient
from seasonal_activity import SeasonalStore, seasonal_router, ECOTYPE_SCHEMA, SCHEMA, records, summarize_periods, PERIOD_METHOD, ARCHIVE_KEY, validate_archive
from seasonal_blend import DISTRIBUTION_FILE, METHOD as BLEND_INTERVAL_METHOD, WEEK, blend_interval_rows, validate_research_distributions
from seasonal_diagnostics import observed_interval_coverage, positive_week_scores, study_peak_diagnostics, weighted_weekly
from scipy.stats import nbinom


class SeasonalTests(unittest.TestCase):
    def setUp(self):
        self.tmp=tempfile.TemporaryDirectory(); self.root=Path(self.tmp.name)
        self.run='fixture';self.directory=self.root/self.run;self.directory.mkdir()
        self.cell=h3.latlng_to_cell(48.5,-123.2,4)
        rows=[]
        for model,rate in [('A0',0.),('A5',1.)]:
            for region,scope in [('study','study'),(self.cell,'regional')]:
                for start in pd.date_range('2027-01-01','2028-01-01',freq='7D',inclusive='left'):
                    end=min(start+pd.Timedelta(days=7),pd.Timestamp('2028-01-01'));days=(end-start).days
                    rows.append(dict(run_id=self.run,model_id=model,forecast_origin=pd.Timestamp('2027-01-01'),
                        training_cutoff=pd.Timestamp('2026-01-01'),channel='all_reports',scope=scope,region=region,
                        valid_start=start,valid_end=end,calendar_days=days,prediction_kind='research_projection',
                        expected_count=rate*days,expected_rate=rate,lower_count=0.,upper_count=2*days,lower_rate=0.,upper_rate=2.,
                        observed_count=np.nan,seasonal_index=1. if rate else np.nan,interval_coverage=.9,
                        support_group_days=20,history_years=5,support_status='archive_reports_only',
                        coverage_status='source_availability_unverified',interval_type='central_predictive_conditional_on_fitted_parameters',
                        positive_week_probability=.5 if model=='A5' else np.nan,
                        conditional_positive_count=2*days if model=='A5' else np.nan))
        self.table=pd.DataFrame(rows);self.table.to_parquet(self.directory/'predictions.parquet',index=False)
        cat=dict(schema=SCHEMA,run_id=self.run,channel='all_reports',models=[dict(id=m,name=m,metrics=['expected_rate']) for m in ['A0','A5']],backtest_origins=[],projection_origin='2027-01-01',projection_training_cutoff='2026-01-01')
        (self.directory/'catalog.json').write_text(json.dumps(cat))
        boundary=h3.cell_to_boundary(self.cell)
        geo=dict(type='FeatureCollection',features=[dict(type='Feature',properties=dict(region=self.cell),geometry=dict(type='Polygon',coordinates=[[[lon,lat] for lat,lon in (*boundary,boundary[0])]]))])
        (self.directory/'support.geojson').write_text(json.dumps(geo))
        (self.directory/'metrics.csv').write_text('model_id,mean_nll\nA0,1.0\n')
        self.bind();self.store=SeasonalStore(self.root)

    def test_multiple_origins_keep_map_on_one_year(self):
        extra=self.table.copy()
        for col in ['forecast_origin','valid_start','valid_end']:
            extra[col]=extra[col]-pd.DateOffset(years=1)
        pd.concat([self.table,extra],ignore_index=True).to_parquet(self.directory/'predictions.parquet',index=False)
        path=self.directory/'catalog.json';cat=json.loads(path.read_text())
        cat['additional_projections']=[dict(origin='2026-01-01',training_cutoff='2026-01-01')]
        path.write_text(json.dumps(cat));self.bind()
        self.assertEqual([o['date'] for o in self.store.metadata(self.run)['origins']],['2026-01-01','2027-01-01'])
        for grain,count in [('weekly',106),('monthly',24),('yearly',2)]:
            rows=self.store.series(self.run,'A5','2026-01-01,2027-01-01',granularity=grain)['rows']
            self.assertEqual(len(rows),count)
            self.assertTrue(all(r['observed_count'] is None for r in rows))
        with self.assertRaises(KeyError): self.store.series(self.run,'A5','2026-01-01,2026-01-01')
        with self.assertRaises(KeyError): self.store.series(self.run,'A5','2023-01-01,2027-01-01')
        with self.assertRaises(KeyError): self.store.map(self.run,'A5','2026-01-01,2027-01-01','2027-01-01')
        result=self.store.map(self.run,'A5','2026-01-01','2026-01-01')
        self.assertEqual(result['origin'],'2026-01-01')

    def test_validation_checks_each_model_and_interval_with_unsorted_rows(self):
        table = self.table.sample(frac=1, random_state=11)
        catalog = json.loads((self.directory/'catalog.json').read_text())
        geometry = json.loads((self.directory/'support.geojson').read_text())
        def validate(frame):
            self.store.validate(frame.copy(), catalog, geometry, self.run)
        validate(table)
        regional = table.model_id.eq('A0') & table.scope.eq('regional')
        with self.assertRaisesRegex(ValueError, 'supports are incompatible'):
            validate(table.loc[~regional])
        with self.assertRaisesRegex(ValueError, 'Incomplete/overlapping'):
            validate(table.loc[~(regional & table.valid_start.eq('2027-03-05'))])
        with self.assertRaisesRegex(ValueError, 'Invalid seasonal index'):
            validate(table.assign(seasonal_index=table.seasonal_index.fillna(0) + 1))

    def test_ecotype_catalog_and_series_require_matching_channels(self):
        path = self.directory/'catalog.json'
        catalog = json.loads(path.read_text())
        catalog.update(schema=ECOTYPE_SCHEMA,channel='known_srkw')
        path.write_text(json.dumps(catalog))
        forecasts = self.directory/'predictions.parquet'
        self.table.assign(channel='known_srkw').to_parquet(forecasts,index=False)
        self.bind(ECOTYPE_SCHEMA)
        self.assertEqual(self.store.catalog()['runs'][0]['channel'],'known_srkw')
        results = self.store.series(self.run,'A0','2027-01-01')
        self.assertEqual({row['channel'] for row in results['rows']},{'known_srkw'})
        self.table.assign(channel='known_transient').to_parquet(forecasts,index=False)
        self.bind(ECOTYPE_SCHEMA)
        with self.assertRaisesRegex(ValueError,'Unsupported seasonal channel'):
            self.store.series(self.run,'A0','2027-01-01')

    def test_series_accepts_checked_models_and_rejects_invalid_selection(self):
        app=FastAPI();app.include_router(seasonal_router(self.root));client=TestClient(app)
        query=dict(run=self.run,model='A0',origin='2027-01-01')
        response=client.get('/api/seasonal-activity/series',params={**query, 'models':'A0,A5'})
        self.assertEqual(response.status_code,200)
        self.assertEqual({row['model_id'] for row in response.json()['rows']},{'A0','A5'})
        for models in ('A0,A0','A0,A9'):
            self.assertEqual(client.get('/api/seasonal-activity/series',params={**query, 'models':models}).status_code,404)

    def test_period_api_and_map_share_values(self):
        app=FastAPI();app.include_router(seasonal_router(self.root));client=TestClient(app)
        query=dict(run=self.run,model='A5',origin='2027-01-01',granularity='monthly',region=self.cell)
        series=client.get('/api/seasonal-activity/series',params=query)
        self.assertEqual(series.status_code,200)
        rows=series.json()['rows'];self.assertEqual(len(rows),12)
        self.assertEqual(rows[1]['calendar_days'],28)
        self.assertIsNone(rows[1]['lower_rate'])
        result=client.get('/api/seasonal-activity/map',params={k:v for k,v in query.items() if k!='region'}|dict(week='2027-02-01'))
        self.assertEqual(result.status_code,200)
        self.assertEqual(result.json()['rows'][0]['expected_rate'],rows[1]['expected_rate'])
        self.assertEqual(result.json()['rows'][0]['value'],rows[1]['expected_rate'])
        self.assertEqual(self.store.series(self.run,'A5','2027-01-01',granularity='yearly')['rows'][0]['calendar_days'],365)
        with self.assertRaises(ValueError): self.store.map(self.run,'A5','2027-01-01','2027-01-01',metric='interval_width',granularity='monthly')

    def test_weighted_map_normalizes_values_and_retains_native_periods(self):
        app = FastAPI()
        app.include_router(seasonal_router(self.root))
        client = TestClient(app)
        base = dict(run=self.run, model='A0', origin='2027-01-01', blend='A0:1,A5:3')
        for grain, start, days in [('weekly', '2027-01-08', 7), ('monthly', '2027-02-01', 28), ('yearly', '2027-01-01', 365)]:
            response = client.get('/api/seasonal-activity/map', params={**base, 'week': start, 'granularity': grain})
            self.assertEqual(response.status_code, 200, response.text)
            result = response.json()
            self.assertEqual(result['blend'], {'A0': .25, 'A5': .75})
            self.assertIsNone(result['model'])
            self.assertEqual(result['scale'], [0, .75])
            row = result['rows'][0]
            self.assertEqual(row['region'], self.cell)
            self.assertEqual(row['valid_start'][:10], start)
            self.assertEqual(row['calendar_days'], days)
            self.assertEqual(row['value'], .75)
            self.assertNotIn('lower_rate', row)
        for blend in ['A0:0,A5:0', 'A0:1,A5:-1', 'A0:1,A5:inf', 'A0:1,A0:2', 'A0:1']:
            response = client.get('/api/seasonal-activity/map', params={**base, 'week': '2027-01-01', 'blend': blend})
            self.assertEqual(response.status_code, 503)
        with self.assertRaises(KeyError):
            self.store.map(self.run, 'A0', '2027-01-01', '2027-01-01', blend='A0:1,A9:1')
        with self.assertRaisesRegex(ValueError, 'Metric unavailable'):
            self.store.map(self.run, 'A0', '2027-01-01', '2027-01-01', metric='interval_width', blend='A0:1,A5:1')

    def test_weighted_map_propagates_missing_values_and_ignores_zero_weights(self):
        path = self.directory/'catalog.json'
        catalog = json.loads(path.read_text())
        for model in catalog['models']:
            model['metrics'].append('seasonal_index')
        path.write_text(json.dumps(catalog))
        self.bind()
        args = (self.run, 'A0', '2027-01-01', '2027-01-01')
        missing = self.store.map(*args, metric='seasonal_index', blend='A0:1,A5:3')
        self.assertIsNone(missing['rows'][0]['value'])
        weighted = self.store.map(*args, metric='seasonal_index', blend='A0:0,A5:3')
        self.assertEqual(weighted['rows'][0]['value'], 1)
        self.assertEqual(weighted['blend'], {'A0': 0, 'A5': 1})

    def test_diagnostics_use_only_matched_backtests_and_discrete_distribution(self):
        backtest = self.table.copy()
        for field in ('forecast_origin', 'valid_start', 'valid_end'):
            backtest[field] -= pd.DateOffset(years=2)
        backtest['training_cutoff'] = backtest.forecast_origin
        backtest['prediction_kind'] = 'retrospective_backtest'
        backtest['observed_count'] = 0.
        backtest['negative_log_score'] = np.where(backtest.model_id.eq('A5'), log(2), 0.)
        table = pd.concat([backtest, self.table], ignore_index=True)
        table.to_parquet(self.directory/'predictions.parquet', index=False)
        catalog_path = self.directory/'catalog.json'
        catalog = json.loads(catalog_path.read_text())
        catalog['backtest_origins'] = ['2025-01-01']
        catalog_path.write_text(json.dumps(catalog))
        metrics = backtest[['model_id', 'forecast_origin', 'scope']].drop_duplicates().assign(mean_nll=0.)
        metrics.to_csv(self.directory/'metrics.csv', index=False)
        self.bind()
        app = FastAPI()
        app.include_router(seasonal_router(self.root))
        client = TestClient(app)
        endpoint = '/api/seasonal-activity/diagnostics'
        params = {'run': self.run}
        response = client.get(endpoint, params=params)
        self.assertEqual(response.status_code, 200, response.text)
        self.assertEqual(len(response.json()['loss_rows']), 2*2*53)
        self.assertEqual(response.json()['calibration_rows'], [])
        unbound = client.get('/api/seasonal-activity/evaluation', params=params).json()['rows']
        self.assertIsNone(next(row for row in unbound if row['model_id']=='A0')['positive_week_brier'])
        coverage = client.get('/api/seasonal-activity/coverage', params=params).json()['rows']
        self.assertEqual(len(coverage), 4)
        for row in coverage:
            self.assertTrue(row['forecast_origin'].startswith('2025'))
            self.assertEqual((row['interval_hits'], row['interval_cases'], row['positive_cases']), (53, 53, 0))

        parameters = table[WEEK].copy()
        parameters['mu'] = np.where(table.model_id.eq('A5'), 2*table.calendar_days - 1, 0.)
        parameters['size'] = 1.
        parameters['positive'] = table.positive_week_probability
        parameters.to_parquet(self.directory/DISTRIBUTION_FILE, index=False)
        self.bind()
        response = client.get(endpoint, params=params)
        self.assertEqual(response.status_code, 200, response.text)
        result = response.json()
        self.assertTrue(all(row['forecast_origin'].startswith('2025') for row in result['loss_rows']))
        self.assertEqual(len(result['calibration_rows']), 2*2*21)
        self.assertEqual(len(result['peak_rows']), 2)
        for row in result['peak_rows']:
            self.assertEqual(row['scope'], 'study')
            self.assertTrue(row['forecast_origin'].startswith('2025'))
            self.assertEqual(row['observed_peak_rate'], 0.)
            self.assertIsNone(row['observed_peak_date'])
            self.assertIsNone(row['timing_error_days'])
            self.assertIsNone(row['size_error_pct'])
        midpoint = {row['model_id']: row['observed'] for row in result['calibration_rows']
                    if row['nominal']==.5 and row['scope']=='study'}
        # Zero is certain under A0 (PIT uniform on [0,1]). Under A5 its
        # probability is one half (PIT uniform on [0,.5]).
        self.assertEqual(midpoint, {'A0': .5, 'A5': 1.})
        scored = client.get('/api/seasonal-activity/evaluation', params=params).json()['rows']
        self.assertEqual({row['model_id']: row['positive_week_brier'] for row in scored}, {'A0': 0., 'A5': .25})

    def test_coverage_excludes_missing_bounds_and_counts_positive_weeks(self):
        cases = self.table.iloc[:5].copy()
        cases['observed_count'] = [0., 2., 16., 1., np.nan]
        cases['lower_count'], cases['upper_count'] = 0., [14., 14., 14., np.nan, 14.]
        cases['prediction_kind'] = 'retrospective_backtest'
        projection = cases.iloc[:1].assign(prediction_kind='research_projection', observed_count=1.)
        row = observed_interval_coverage(pd.concat([cases, projection]), 'weekly').iloc[0]
        self.assertEqual((row.interval_hits, row.interval_cases), (2, 3))
        self.assertEqual((row.positive_hits, row.positive_cases), (1, 2))

    def test_positive_week_score_pools_timing_probabilities_and_requires_complete_folds(self):
        weeks = self.table.iloc[:2].assign(model_id='A8', prediction_kind='retrospective_backtest',
                                           observed_count=[0., 1.], positive_week_probability=np.nan)
        parameters = pd.concat([
            weeks[WEEK].assign(mu=1., size=1., positive=np.nan, component_weight=.25),
            weeks[WEEK].assign(mu=3., size=1., positive=np.nan, component_weight=.75),
        ])
        score = positive_week_scores(weeks, parameters).iloc[0].positive_week_brier
        probability = .25*.5 + .75*.75
        self.assertAlmostEqual(score, (probability**2 + (1-probability)**2)/2)
        partial = parameters[parameters.valid_start.eq(weeks.valid_start.iloc[0])]
        self.assertTrue(np.isnan(positive_week_scores(weeks, partial).iloc[0].positive_week_brier))

    def test_seasonal_peaks_wrap_the_calendar_and_require_paired_years(self):
        start, end = pd.Timestamp('2024-01-01'), pd.Timestamp('2025-01-01')
        starts = pd.date_range(start, end, freq='7D', inclusive='left')
        stops = [min(day + pd.Timedelta(days=7), end) for day in starts]
        durations = [(stop - day).days for day, stop in zip(starts, stops)]
        weeks = pd.DataFrame(dict(forecast_origin=start, scope='study', region='study',
            valid_start=starts, valid_end=stops, calendar_days=durations,
            prediction_kind='retrospective_backtest', observed_count=0.))
        weeks.loc[0,'observed_count'] = 14.
        a = weeks.assign(model_id='A0', expected_count=0.)
        a.loc[len(a)-2,'expected_count'] = 7.
        b = weeks.assign(model_id='A8', expected_count=0.)
        b.loc[1,'expected_count'] = 21.
        peaks = study_peak_diagnostics(pd.concat([a,b]))
        self.assertEqual(peaks[0]['observed_peak_date'], '2024-01-04')
        self.assertEqual(peaks[0]['forecast_peak_date'], '2024-12-26')
        self.assertEqual(peaks[0]['timing_error_days'], 9)
        self.assertAlmostEqual(peaks[0]['size_error_pct'], -50.)
        self.assertEqual(peaks[1]['forecast_peak_date'], '2024-01-11')
        self.assertEqual(peaks[1]['timing_error_days'], 7)
        self.assertAlmostEqual(peaks[1]['size_error_pct'], 50.)
        blend = study_peak_diagnostics(pd.concat([a,b]), {'A0':.25,'A8':.75})
        self.assertEqual([row['model_id'] for row in blend], ['weighted-average'])
        self.assertGreater(blend[0]['forecast_peak_rate'], peaks[0]['forecast_peak_rate'])
        self.assertLess(blend[0]['forecast_peak_rate'], peaks[1]['forecast_peak_rate'])
        self.assertEqual(study_peak_diagnostics(pd.concat([a,b.iloc[:-1]]), {'A0':.25,'A8':.75}), [])

    def test_blended_intervals_pool_distributions_over_native_periods(self):
        parameters = self.table[['model_id', 'forecast_origin', 'scope', 'region', 'valid_start']].copy()
        hurdle = parameters.model_id.eq('A5')
        # Geometric NB2 with mean 2*days-1 has positive-conditional mean 2*days.
        parameters['mu'] = np.where(hurdle, 2*self.table.calendar_days - 1, 0)
        parameters['size'] = 1.
        parameters['positive'] = self.table.positive_week_probability
        parameters.to_parquet(self.directory/DISTRIBUTION_FILE, index=False)
        self.bind()
        app = FastAPI()
        app.include_router(seasonal_router(self.root))
        client = TestClient(app)
        query = dict(run=self.run, origin='2027-01-01', region=self.cell, blend='A0:1,A5:3')
        for grain, count, first_days in [('weekly', 53, 7), ('monthly', 12, 31), ('yearly', 1, 365)]:
            response = client.get('/api/seasonal-activity/blend-intervals', params={**query, 'granularity': grain})
            self.assertEqual(response.status_code, 200, response.text)
            result = response.json()
            self.assertEqual(result['method'], BLEND_INTERVAL_METHOD)
            self.assertEqual(result['blend'], {'A0': .25, 'A5': .75})
            self.assertEqual(len(result['rows']), count)
            first = result['rows'][0]
            self.assertEqual(first['region'], self.cell)
            self.assertEqual(first['calendar_days'], first_days)
            self.assertEqual(first['lower_rate'], 0)
            self.assertGreater(first['upper_rate'], 0)
            if grain == 'weekly':
                # P(Y > k) = .75 * .5 * (13/14)**k for the mixture.
                self.assertEqual(first['upper_rate'], ceil(log(.05/.375)/log(13/14))/7)
        one = self.store.blend_intervals(self.run, '2027-01-01', 'A0:1,A5:0', granularity='yearly')
        self.assertEqual(one['rows'][0]['lower_rate'], 0)
        self.assertEqual(one['rows'][0]['upper_rate'], 0)

    def test_blended_intervals_require_bound_and_matching_distributions(self):
        query = (self.run, '2027-01-01', 'A0:1,A5:3')
        self.assertEqual(self.store.blend_intervals(*query)['rows'], [])
        invalid = self.table[['model_id', 'forecast_origin', 'scope', 'region', 'valid_start']].assign(mu=7., size=1., positive=self.table.positive_week_probability)
        invalid.to_parquet(self.directory/DISTRIBUTION_FILE, index=False)
        self.bind()
        with self.assertRaisesRegex(ValueError, 'distribution means differ'):
            self.store.blend_intervals(*query)
        self.assertTrue(self.store.series(self.run, 'A0', '2027-01-01')['rows'])

    def test_blend_preserves_one_timing_component_across_weeks(self):
        origin = pd.Timestamp('2027-01-01')
        week = pd.DataFrame(dict(model_id='A8',forecast_origin=origin,scope='study',region='study',
            valid_start=[origin,origin+pd.Timedelta(days=7)],calendar_days=7,expected_count=3.5,
            positive_week_probability=np.nan))
        week['valid_end'] = week.valid_start+pd.Timedelta(days=7)
        timing = pd.concat([week[WEEK].assign(mu=mu,size=1.,positive=np.nan,component=i,component_weight=.5)
                            for i,mu in enumerate([0.,7.])],ignore_index=True)
        validate_research_distributions(timing,week)
        base = week.assign(model_id='A0',expected_count=0.)
        parameters = pd.concat([timing,base[WEEK].assign(mu=0.,size=1.,positive=np.nan,
                                                        component=0,component_weight=1.)])
        periods = pd.concat([week.iloc[:1],base.iloc[:1]]).assign(valid_end=origin+pd.Timedelta(days=14),calendar_days=14)
        blend = blend_interval_rows(pd.concat([week,base]),parameters,periods,{'A0':.2,'A8':.8}).iloc[0]
        # The high-count component applies to both weeks with probability .8 * .5.
        self.assertEqual(blend.lower_rate,0.)
        self.assertEqual(blend.upper_rate,nbinom.ppf(1-.05/.4,2,1/8)/14)

    def test_weighted_weekly_scores_the_mixture_probability(self):
        start = pd.Timestamp('2024-01-01')
        weekly = pd.DataFrame(dict(model_id=['A0','A3'],forecast_origin=start,scope='study',region='study',
            valid_start=start,valid_end=start+pd.Timedelta(days=7),calendar_days=7,
            expected_count=[1.,3.],observed_count=2))
        parameters = weekly[WEEK].assign(mu=[1.,3.],size=1.,positive=np.nan,component_weight=1.)
        scores,loss,calibration = weighted_weekly(weekly,parameters,{'A0':.25,'A3':.75})
        expected_loss = -log(.25*.5*.5**2 + .75*.25*.75**2)
        self.assertAlmostEqual(scores.iloc[0].mean_nll,expected_loss)
        self.assertAlmostEqual(loss[0]['mean_nll'],expected_loss)
        self.assertAlmostEqual(scores.iloc[0].mae,.5)
        self.assertAlmostEqual(scores.iloc[0].hurdle_brier,(.25*.5+.75*.75-1)**2)
        self.assertEqual(scores.iloc[0].positive_week_brier, scores.iloc[0].hurdle_brier)
        self.assertEqual((scores.iloc[0].positive_hits, scores.iloc[0].positive_cases), (1, 1))
        self.assertEqual(next(r for r in calibration if r['nominal']==.5)['observed'],0)

    def test_supplied_period_intervals_are_validated_and_served(self):
        p=pd.concat([summarize_periods(self.table,g) for g in ['monthly','yearly']],ignore_index=True)
        p['lower_count']=0.;p['upper_count']=p.calendar_days*2.
        p['lower_rate']=0.;p['upper_rate']=2.;p['interval_coverage']=.9
        p['interval_type']=PERIOD_METHOD;p['probability_mass_error']=0.
        p['aggregation_method']='independent_week_count_convolution_uniform_day_allocation'
        p.to_parquet(self.directory/'period-predictions.parquet',index=False)
        (self.directory/'period-metrics.csv').write_text('model_id,forecast_origin,scope,granularity,periods,coverage,count_mae\nA0,2024-01-01,study,monthly,12,0.5,3\n')
        path=self.directory/'catalog.json';c=json.loads(path.read_text())
        c['period_intervals']=dict(file='period-predictions.parquet',schema='orcacast.seasonal_periods.v1',method=PERIOD_METHOD,granularities=['monthly','yearly'])
        for m in c['models']: m['metrics'].append('interval_width')
        path.write_text(json.dumps(c));self.bind()
        rows=self.store.series(self.run,'A5','2027-01-01',granularity='monthly')['rows']
        self.assertEqual(rows[1]['upper_rate'],2.)
        self.assertEqual(rows[1]['upper_count'],56.)
        mapped=self.store.map(self.run,'A5','2027-01-01','2027-01-01',metric='interval_width',granularity='yearly')
        self.assertEqual(mapped['rows'][0]['value'],2.)
        self.assertEqual(len(self.store.evaluation(self.run)['period_rows']),1)
        p.loc[0,'expected_rate']=99.;p.to_parquet(self.directory/'period-predictions.parquet',index=False);self.bind()
        with self.assertRaisesRegex(ValueError,'Period mean'): self.store.load(self.run)

    def test_archive_overlay_rejects_days_beyond_cutoff(self):
        periods=pd.concat([summarize_periods(self.table,g) for g in ['monthly','yearly']],ignore_index=True)
        end=pd.Timestamp('2027-11-07')
        support=pd.concat([self.table.assign(granularity='weekly'),periods],ignore_index=True)
        support=support.loc[support.valid_start.lt(end),ARCHIVE_KEY+['valid_end']].drop_duplicates()
        archive=support[ARCHIVE_KEY].copy()
        archive['archive_valid_end']=support.valid_end.clip(upper=end)
        archive['archive_calendar_days']=(archive.archive_valid_end-archive.valid_start).dt.days
        archive['archive_observed_count']=0
        contract={'origin':'2027-01-01','through':'2027-11-06'}
        validate_archive(archive,self.table,periods,contract)
        archive.loc[archive.granularity.eq('yearly'),'archive_calendar_days']=365
        with self.assertRaisesRegex(ValueError,'Invalid archive date support'):
            validate_archive(archive,self.table,periods,contract)

    def tearDown(self): self.tmp.cleanup()

    def bind(self, schema=SCHEMA):
        artifacts=[dict(name=p.name,sha256=sha256(p.read_bytes()).hexdigest()) for p in self.directory.iterdir() if p.name!='manifest.json']
        (self.directory/'manifest.json').write_text(json.dumps(dict(schema=schema,status='complete',run_id=self.run,artifacts=artifacts)))

    def test_catalog_defers_prediction_read_and_series_preserves_zero_null(self):
        with patch('seasonal_activity.pd.read_parquet',side_effect=AssertionError('eager read')):
            self.assertEqual(len(self.store.catalog()['runs']),1)
        rows=self.store.series(self.run,'A0','2027-01-01')['rows']
        self.assertEqual(len(rows),53);self.assertEqual(rows[0]['expected_rate'],0)
        self.assertIsNone(rows[0]['observed_count']);self.assertIsNone(rows[0]['positive_week_probability'])
        self.assertEqual(rows[-1]['calendar_days'],1)

    def test_difference_sign_fixed_scale_and_capability(self):
        data=self.store.map(self.run,'A0','2027-01-01','2027-01-01',compare='A5',difference=True)
        self.assertEqual(data['rows'][0]['value'],-1.)
        self.assertEqual(data['scale'],[-1.,1.])
        later=self.store.map(self.run,'A0','2027-01-01','2027-12-31',compare='A5',difference=True)
        self.assertEqual(data['scale'],later['scale'])
        with self.assertRaises(ValueError):self.store.map(self.run,'A0','2027-01-01','2027-01-01',metric='positive_week_probability')
        with self.assertRaises(KeyError):self.store.series('../secret','A0','2027-01-01')
        with self.assertRaises(KeyError):self.store.series(self.run,'A0','2025-01-01')

    def test_changed_artifact_invalidates_cache_and_checksum_fails_closed(self):
        self.store.load(self.run)
        (self.directory/'metrics.csv').write_text('changed')
        with self.assertRaisesRegex(ValueError,'checksum'):self.store.load(self.run)

    def test_invalid_schema_and_geometry_rejected_even_when_rebound(self):
        self.table.loc[0,'expected_rate']=99
        self.table.to_parquet(self.directory/'predictions.parquet',index=False);self.bind()
        with self.assertRaisesRegex(ValueError,'rate'):self.store.load(self.run)

    def test_unsafe_manifest_and_api_error(self):
        app=FastAPI();app.include_router(seasonal_router(self.root));client=TestClient(app)
        self.assertEqual(client.get('/api/seasonal-activity/series',params=dict(run='../secret',model='A0',origin='2027-01-01')).status_code,404)
        response=client.get('/api/seasonal-activity/series',params=dict(run=self.run,model='A0',origin='2027-01-01'))
        self.assertEqual(response.status_code,200)
        self.assertIsNone(response.json()['rows'][0]['observed_count'])
        p=self.directory/'manifest.json';m=json.loads(p.read_text());m['artifacts'][0]['name']='../secret';p.write_text(json.dumps(m))
        self.assertEqual(client.get('/api/seasonal-activity/series',params=dict(run=self.run,model='A0',origin='2027-01-01')).status_code,503)

    def test_json_preserves_full_float_precision(self):
        value=1.2345678901234567
        self.assertEqual(records(pd.DataFrame({'value':[value,np.nan]})),[{'value':value},{'value':None}])


class PeriodSummaryTests(unittest.TestCase):
    def frame(self, year=2027):
        rows=[]
        for start in pd.date_range(f'{year}-01-01',f'{year+1}-01-01',freq='7D',inclusive='left'):
            end=min(start+pd.Timedelta(days=7),pd.Timestamp(year+1,1,1))
            days=(end-start).days
            rate=10. if start.month==1 and start.day==29 else 1.
            rows.append(dict(model_id='A0',forecast_origin=pd.Timestamp(year,1,1),scope='study',region='study',
                valid_start=start,valid_end=end,calendar_days=days,expected_rate=rate,expected_count=rate*days,
                observed_count=days,support_group_days=99))
        return pd.DataFrame(rows)

    def test_calendar_overlap_conservation_and_unavailable_intervals(self):
        t=self.frame();months=summarize_periods(t,'monthly');year=summarize_periods(t,'yearly')
        self.assertEqual(len(months),12)
        self.assertEqual(months.iloc[0].expected_count,58.)
        self.assertEqual(months.iloc[1].expected_count,64.)
        self.assertEqual(months.calendar_days.sum(),365)
        self.assertAlmostEqual(months.expected_count.sum(),t.expected_count.sum())
        self.assertAlmostEqual(months.iloc[0].expected_rate,58/31)
        self.assertTrue(months.lower_rate.isna().all())
        self.assertTrue(months.positive_week_probability.isna().all())
        self.assertTrue(months.observed_count.isna().all())
        self.assertEqual(year.iloc[0].observed_count,365)
        self.assertEqual(year.iloc[0].support_group_days,99)
        self.assertAlmostEqual(year.iloc[0].seasonal_index,1.)
        t.loc[0,'observed_count']=np.nan
        self.assertTrue(pd.isna(summarize_periods(t,'yearly').iloc[0].observed_count))

    def test_leap_year_and_invalid_support(self):
        t=self.frame(2028);months=summarize_periods(t,'monthly')
        self.assertEqual(months.iloc[1].calendar_days,29)
        self.assertEqual(months.calendar_days.sum(),366)
        self.assertEqual(summarize_periods(t,'yearly').iloc[0].calendar_days,366)
        with self.assertRaises(ValueError): summarize_periods(t,'daily')
        with self.assertRaises(ValueError): summarize_periods(t.iloc[:-1],'yearly')
