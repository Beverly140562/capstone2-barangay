import { useEffect, useMemo, useState } from 'react';
import { PageHeader, Spinner } from '../components/ui';

import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  ResponsiveContainer,
  PieChart,
  Pie,
  Cell,
  Legend,
} from 'recharts';

import { api } from '../lib/api';

/* =========================================================
   CONSTANTS
========================================================= */

const COLORS = ['#ef4444', '#f59e0b', '#10b981', '#3b82f6', '#8b5cf6'];

const ML_API_URL = (
  import.meta.env.VITE_ML_API_URL || 'http://127.0.0.1:5001'
).replace(/\/+$/, '');

const DATE_RANGES = ['All Time', 'This Month', 'Last Month', 'This Year'];

const PUROKS = [
  '1', '1-A', '2', '2-A', '3', '3-A',
  '4', '5', '5-A', '5-B', '5-C',
  '6', '6-A', '7', '7-A', '8', '8-A',
  '9', '9-A',
];

const CHARTS = [
  { title: 'Household Vulnerability', endpoint: 'vulnerability' },
  { title: 'Monthly Income Distribution', endpoint: 'income' },
  { title: 'Household Feature Relationships', endpoint: 'relationships' },
];

/* =========================================================
   HELPERS
========================================================= */

const toCount = (item) =>
  Number(item?.n ?? item?.count ?? item?.total ?? item?.households ?? 0) ||
  0;

function normalizePurokData(data) {
  if (!Array.isArray(data)) return [];

  return data.map((item) => ({
    purok: item?.purok ?? item?.Purok ?? item?.name ?? item?.label ?? 'Unknown',
    n: toCount(item),
  }));
}

function normalizeVulnerabilityData(data) {
  if (!Array.isArray(data)) return [];

  return data.map((item) => ({
    vulnerability:
      item?.vulnerability ?? item?.classification ?? item?.label ?? 'Unknown',
    n: toCount(item),
  }));
}

/* =========================================================
   ML CHART IMAGE
   Error state is per image and resets when the URL changes,
   so changing a filter after a failure shows the new chart.
========================================================= */

function ChartImage({ title, url }) {
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [url]);

  if (failed) {
    return (
      <div className="mt-4 flex min-h-[232px] items-center justify-center rounded-lg bg-gray-50 p-4 text-center text-gray-500">
        Unable to load this chart.
        <br />
        Please check whether the ML service is running.
      </div>
    );
  }

  return (
    <img
      src={url}
      alt={title}
      className="mt-4 min-h-[232px] w-full object-contain"
      loading="lazy"
      onError={() => {
        console.error(`Failed to load ${title}:`, url);
        setFailed(true);
      }}
    />
  );
}

function SeabornCharts({ dateRange, purok }) {
  const params = new URLSearchParams({ dateRange, purok }).toString();

  return (
    <section className="space-y-4">
      <h2 className="text-4xl font-bold text-ink">Data Analysis</h2>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        {CHARTS.map((chart) => (
          <article
            key={chart.endpoint}
            className="min-w-0 rounded-xl border border-gray-200 bg-white p-4 shadow-sm"
          >
            <h3 className="text-2xl font-bold text-ink">{chart.title}</h3>

            <ChartImage
              title={chart.title}
              url={`${ML_API_URL}/analytics/charts/${chart.endpoint}?${params}`}
            />
          </article>
        ))}
      </div>
    </section>
  );
}

/* =========================================================
   LIST BAR
   Width is relative to the largest value, not a percentage.
========================================================= */

function ListBar({ label, value, max, color }) {
  const count = Number(value) || 0;
  const width = max > 0 ? Math.min(100, (count / max) * 100) : 0;

  return (
    <div className="flex items-center gap-3 py-1.5">
      <span
        className="w-48 shrink-0 truncate text-xl text-black"
        title={label}
      >
        {label}
      </span>

      <div className="h-4 flex-1 overflow-hidden rounded-full bg-gray-200">
        <div
          className="h-full rounded-full"
          style={{ width: `${width}%`, background: color }}
        />
      </div>

      <span className="w-12 text-right text-xl font-bold text-ink">
        {count}
      </span>
    </div>
  );
}

const selectCls =
  'rounded-lg border border-gray-300 bg-white p-2 text-xl';

/* =========================================================
   ANALYTICS
========================================================= */

export default function Analytics() {
  const [dateRange, setDateRange] = useState('All Time');
  const [purok, setPurok] = useState('All Puroks');

  const [summary, setSummary] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  /* =======================================================
     LOAD ANALYTICS (refetches when a filter changes)
     The response already contains the per-program
     distribution, filtered the same way as everything else.
  ======================================================= */

  useEffect(() => {
    let cancelled = false;

    async function loadData() {
      setLoading(true);
      setError('');

      try {
        const query = new URLSearchParams({ dateRange, purok }).toString();

        const response = await api.get(`/analytics/analytics?${query}`);
        const data = response?.data ?? response;

        if (cancelled) return;

        setSummary({
          ...data,
          by_purok: Array.isArray(data?.by_purok) ? data.by_purok : [],
          by_vulnerability: Array.isArray(data?.by_vulnerability)
            ? data.by_vulnerability
            : [],
          distribution: Array.isArray(data?.distribution)
            ? data.distribution
            : [],
        });
      } catch (e) {
        if (cancelled) return;

        console.error('Failed to load analytics:', e);

        setError(
          e?.response?.data?.error ||
            e?.response?.data?.message ||
            e?.message ||
            'Failed to load analytics data.'
        );
      } finally {
        if (!cancelled) setLoading(false);
      }
    }

    loadData();

    return () => {
      cancelled = true;
    };
  }, [dateRange, purok]);

  /* =======================================================
     DERIVED DATA
  ======================================================= */

  const byPurok = useMemo(
    () => normalizePurokData(summary?.by_purok),
    [summary]
  );

  const byVulnerability = useMemo(
    () => normalizeVulnerabilityData(summary?.by_vulnerability),
    [summary]
  );

  const totalHouseholds =
    Number(summary?.total_households) ||
    Number(summary?.summary?.total_households) ||
    0;

  const submittedHouseholdCount = Math.max(
    0,
    Number(summary?.submitted_household_count) || 0
  );

  // Submitted / total, computed here so the card text
  // ("X of Y households") always matches the percentage.
  const applicationCoverage =
    totalHouseholds > 0
      ? Math.min(
          100,
          Math.round((submittedHouseholdCount / totalHouseholds) * 100)
        )
      : 0;

  const highVulnerable = useMemo(() => {
    if (Number.isFinite(Number(summary?.highly_vulnerable))) {
      return Number(summary.highly_vulnerable);
    }

    return byVulnerability
      .filter((item) =>
        String(item.vulnerability).toLowerCase().includes('high')
      )
      .reduce((sum, item) => sum + item.n, 0);
  }, [summary, byVulnerability]);

  const distribution = useMemo(
    () =>
      (Array.isArray(summary?.distribution) ? summary.distribution : []).map(
        (item) => ({
          ...item,
          program_name:
            item?.program_name ||
            item?.program ||
            item?.name ||
            'Unknown Program',
          approved_households:
            Number(
              item?.approved_households ??
                item?.approved_count ??
                item?.count ??
                item?.total ??
                0
            ) || 0,
        })
      ),
    [summary]
  );

  const maxDist = distribution.reduce(
    (max, item) => Math.max(max, item.approved_households),
    0
  );

  /* =======================================================
     RENDER
  ======================================================= */

  const cards = [
    [
      'TOTAL HOUSEHOLDS',
      totalHouseholds,
      'Registered households',
      'text-success',
    ],
    [
      'HIGH PRIORITY',
      highVulnerable,
      'High vulnerable households',
      'text-amber-soft',
    ],
    [
      'SUBMITTED HOUSEHOLDS',
      submittedHouseholdCount,
      'Households submitted by staff',
      'text-success',
    ],
    [
      'APPLICATION COVERAGE',
      `${applicationCoverage}%`,
      `${submittedHouseholdCount} of ${totalHouseholds} households`,
      'text-success',
    ],
  ];

  return (
    <div className="space-y-6">
      <div className="mt-5">
        <PageHeader
          title="Analytics"
          subtitle="Statistical reports on household demographics and assistance distribution."
        />
      </div>

      {/* FILTERS (apply to the numbers, charts and ML images) */}

      <div className="flex flex-wrap items-center gap-3">
        <select
          value={dateRange}
          onChange={(e) => setDateRange(e.target.value)}
          className={selectCls}
          aria-label="Date range"
        >
          {DATE_RANGES.map((range) => (
            <option key={range} value={range}>
              {range}
            </option>
          ))}
        </select>

        <select
          value={purok}
          onChange={(e) => setPurok(e.target.value)}
          className={selectCls}
          aria-label="Purok"
        >
          <option value="All Puroks">All Puroks</option>

          {PUROKS.map((p) => (
            <option key={p} value={p}>
              Purok {p}
            </option>
          ))}
        </select>

        {loading && summary && <Spinner />}
      </div>

      {error && (
        <div
          role="alert"
          className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-red-700"
        >
          {error}
        </div>
      )}

      {!summary ? (
        !error && (
          <div className="flex justify-center py-16">
            <Spinner />
          </div>
        )
      ) : (
        <div
          className={`space-y-6 transition-opacity ${
            loading ? 'opacity-60' : 'opacity-100'
          }`}
        >
          {/* SUMMARY CARDS */}

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {cards.map(([label, value, note, tone]) => (
              <div
                key={label}
                className="rounded-lg border-l-4 border-black bg-white p-4 shadow-sm"
              >
                <div className="text-xl font-bold tracking-wide text-head">
                  {label}
                </div>

                <div className="text-[36px] font-extrabold leading-tight text-ink">
                  {value}
                </div>

                <div className={`text-xl font-semibold ${tone}`}>{note}</div>
              </div>
            ))}
          </div>

          {/* ML CHARTS */}

          <div className="text-2xl">
            <SeabornCharts dateRange={dateRange} purok={purok} />
          </div>

          {/* PROGRAMS + PUROK */}

          <div className="grid gap-5 md:grid-cols-2">
            <div className="rounded-lg border border-gray-200 bg-white p-6 shadow-sm">
              <h3 className="text-2xl font-bold text-ink">
                Approved Households by Program
              </h3>

              <div className="mt-4">
                {distribution.map((item, index) => (
                  <ListBar
                    key={item.program_id || item.program_name || index}
                    label={item.program_name}
                    value={item.approved_households}
                    max={maxDist}
                    color={
                      maxDist > 0 && item.approved_households === maxDist
                        ? '#db0023'
                        : '#c09a00'
                    }
                  />
                ))}

                {!distribution.length && (
                  <p className="text-sm text-gray-400">
                    No approved households found for any program.
                  </p>
                )}
              </div>
            </div>

            <div className="rounded-lg border border-gray-200 bg-white p-6 shadow-sm">
              <h3 className="text-2xl font-bold text-ink">
                Household Demographics by Purok
              </h3>

              {byPurok.length > 0 ? (
                <div className="mt-4 overflow-x-auto scrollbar-hide">
                  <div
                    style={{
                      minWidth:
                        byPurok.length > 7
                          ? `${byPurok.length * 80}px`
                          : '100%',
                    }}
                  >
                    <ResponsiveContainer width="100%" height={280}>
                      <BarChart
                        data={byPurok}
                        margin={{ top: 10, right: 20, left: 0, bottom: 10 }}
                      >
                        <XAxis dataKey="purok" tick={{ fontSize: 22 }} />
                        <YAxis allowDecimals={false} tick={{ fontSize: 22 }} />
                        <Tooltip
                          formatter={(value) => [value, 'Households']}
                        />
                        <Bar
                          dataKey="n"
                          name="Households"
                          fill="#db0023"
                          radius={[4, 4, 0, 0]}
                        />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                </div>
              ) : (
                <div className="flex h-[280px] items-center justify-center text-sm text-gray-400">
                  No Purok data available.
                </div>
              )}
            </div>
          </div>

          {/* CLASSIFICATION BREAKDOWN */}

          <div className="rounded-lg border border-gray-200 bg-white p-6 shadow-sm">
            <h3 className="text-2xl font-bold text-ink">
              Socio-Economic Classification Breakdown
            </h3>

            {byVulnerability.length > 0 ? (
              <div className="mt-4 grid items-center gap-8 text-xl md:grid-cols-2">
                <div className="flex justify-center">
                  <ResponsiveContainer width="100%" height={300}>
                    <PieChart>
                      <Pie
                        data={byVulnerability}
                        dataKey="n"
                        nameKey="vulnerability"
                        cx="50%"
                        cy="50%"
                        outerRadius={95}
                        labelLine
                        label={({ vulnerability, percent }) =>
                          `${vulnerability}: ${(percent * 100).toFixed(0)}%`
                        }
                      >
                        {byVulnerability.map((_, index) => (
                          <Cell
                            key={`cell-${index}`}
                            fill={COLORS[index % COLORS.length]}
                          />
                        ))}
                      </Pie>

                      <Tooltip formatter={(value, name) => [value, name]} />
                      <Legend />
                    </PieChart>
                  </ResponsiveContainer>
                </div>

                <div className="space-y-4">
                  {byVulnerability.map((item, index) => {
                    const count = Number(item?.n) || 0;
                    const color = COLORS[index % COLORS.length];

                    const percentage =
                      totalHouseholds > 0
                        ? Math.round((count / totalHouseholds) * 100)
                        : 0;

                    return (
                      <div
                        key={item?.vulnerability || `classification-${index}`}
                        className="rounded-lg border border-gray-100 p-3"
                      >
                        <div className="flex items-center justify-between gap-3">
                          <div className="flex items-center gap-2">
                            <span
                              className="h-5 w-5 rounded-full"
                              style={{ backgroundColor: color }}
                            />

                            <span className="text-xl font-semibold text-ink">
                              {item?.vulnerability || 'Unknown'}
                            </span>
                          </div>

                          <span className="text-xl font-bold text-ink">
                            {count}
                          </span>
                        </div>

                        <div className="mt-2 flex items-center gap-3">
                          <div className="h-3 flex-1 overflow-hidden rounded-full bg-gray-200">
                            <div
                              className="h-full rounded-full"
                              style={{
                                width: `${Math.min(100, percentage)}%`,
                                backgroundColor: color,
                              }}
                            />
                          </div>

                          <span className="w-16 text-right text-lg font-bold text-ink">
                            {percentage}%
                          </span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            ) : (
              <div className="flex h-[280px] items-center justify-center text-sm text-gray-400">
                No socio-economic classification data available.
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}