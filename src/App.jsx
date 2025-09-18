import React, { useMemo, useState } from "react";
import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid, Legend } from "recharts";

// Design System
function Card({ title, children, className = "" }) {
  return (
    <div className={`bg-white rounded-2xl shadow-md p-5 border border-gray-100 ${className}`}>
      <h2 className="font-serif text-xl text-slate-800 mb-3">{title}</h2>
      <div className="font-sans text-sm text-black/80">{children}</div>
    </div>
  );
}

function safeParseFloat(value, fallback = 0) {
  const parsed = parseFloat(value);
  return isNaN(parsed) ? fallback : parsed;
}

// RNG & Statistics
function randn() {
  let u = 0, v = 0;
  while (u === 0) u = Math.random();
  while (v === 0) v = Math.random();
  return Math.sqrt(-2.0 * Math.log(u)) * Math.cos(2.0 * Math.PI * v);
}

function generateReturns(n = 252) {
  return new Array(n).fill(0).map(() => {
    const shock = Math.random() < 0.06; // 6% tail events
    const mean = 0.0002; // 0.02% daily drift
    const sd = shock ? 0.03 : 0.008; // fat tails
    return mean + randn() * sd;
  });
}

function quantile(sortedArr, q) {
  if (sortedArr.length === 0) return 0;
  const pos = (sortedArr.length - 1) * q;
  const base = Math.floor(pos);
  const rest = pos - base;
  if (sortedArr[base + 1] !== undefined) {
    return sortedArr[base] + rest * (sortedArr[base + 1] - sortedArr[base]);
  }
  return sortedArr[base];
}

function winsorize(arr, alpha) {
  if (arr.length === 0) return [];
  const sorted = [...arr].sort((a, b) => a - b);
  const lo = quantile(sorted, alpha);
  const hi = quantile(sorted, 1 - alpha);
  return arr.map((x) => Math.min(Math.max(x, lo), hi));
}

function trimmedMean(arr, alpha) {
  if (arr.length === 0) return 0;
  const n = arr.length;
  const k = Math.floor(alpha * n);
  const sorted = [...arr].sort((a, b) => a - b);
  const slice = sorted.slice(k, n - k);
  if (slice.length === 0) return NaN;
  return slice.reduce((s, x) => s + x, 0) / slice.length;
}

function mean(arr) {
  if (arr.length === 0) return 0;
  return arr.reduce((s, x) => s + x, 0) / arr.length;
}

function median(arr) {
  if (arr.length === 0) return 0;
  const s = [...arr].sort((a, b) => a - b);
  const n = s.length;
  if (n % 2 === 1) return s[(n - 1) / 2];
  return (s[n / 2 - 1] + s[n / 2]) / 2;
}

function makeHistogram(data, binWidth) {
  if (!data || data.length === 0) return [];
  if (!isFinite(binWidth) || binWidth <= 0) return [];
  
  const min = Math.min(...data);
  const max = Math.max(...data);
  const start = Math.floor(min / binWidth) * binWidth;
  const end = Math.ceil(max / binWidth) * binWidth;
  
  const bins = [];
  for (let x = start; x < end + 1e-12; x += binWidth) {
    bins.push({ x0: x, x1: x + binWidth, count: 0 });
    if (bins.length > 1000) break; // safety
  }
  
  data.forEach((d) => {
    const idx = Math.min(Math.floor((d - start) / binWidth), bins.length - 1);
    if (idx >= 0 && idx < bins.length) bins[idx].count += 1;
  });
  
  return bins;
}

function modeFromHistogram(bins) {
  if (!bins || bins.length === 0) return 0;
  let maxCount = -Infinity;
  let center = 0;
  bins.forEach((b) => {
    if (b.count > maxCount) {
      maxCount = b.count;
      center = (b.x0 + b.x1) / 2;
    }
  });
  return center;
}

function formatPct(x, digits = 2) {
  return `${(x * 100).toFixed(digits)}%`;
}

// Custom tooltips
const HistTooltip = ({ active, payload }) => {
  if (active && payload && payload.length) {
    const b = payload[0].payload;
    return (
      <div className="bg-white/95 border border-gray-200 rounded-lg p-2 text-xs">
        <div className="font-semibold">Return Range</div>
        <div>{formatPct(b.x0)} to {formatPct(b.x1)}</div>
        <div className="mt-1">Count: <span className="font-mono">{b.count}</span></div>
      </div>
    );
  }
  return null;
};

const StatsTooltip = ({ active, payload, label }) => {
  if (active && payload && payload.length) {
    return (
      <div className="bg-white/95 border border-gray-200 rounded-lg p-2 text-xs">
        <div className="font-semibold mb-1">{label}</div>
        {payload.map((p, i) => (
          <div key={i} className="flex items-center gap-2">
            <span className="inline-block w-3 h-3 rounded" style={{ background: p.color }} />
            <span>{p.name}: <span className="font-mono">{formatPct(p.value)}</span></span>
          </div>
        ))}
      </div>
    );
  }
  return null;
};

export default function RobustMeasuresCalculator() {
  // Simplified inputs - match SME design
  const [robustnessLevel, setRobustnessLevel] = useState(2.5);
  const [data, setData] = useState(() => generateReturns(252));

  const regenerateData = () => {
    setData(generateReturns(252));
  };

  // Derived calculations
  const alpha = Math.max(0, Math.min(0.4, robustnessLevel / 100)); // clamp to reasonable range
  const winsorizedData = useMemo(() => winsorize(data, alpha), [data, alpha]);
  
  // Statistics
  const stats = useMemo(() => {
    const binWidth = 0.005; // 0.5% bins
    const rawHist = makeHistogram(data, binWidth);
    const winHist = makeHistogram(winsorizedData, binWidth);
    
    return {
      arithmeticMean: mean(data),
      trimmedMean: trimmedMean(data, alpha),
      winsorizedMean: mean(winsorizedData),
      median: median(data),
      mode: modeFromHistogram(rawHist),
      rawHistogram: rawHist,
      winsorizedHistogram: winHist
    };
  }, [data, winsorizedData, alpha]);

  // Chart data for comparison
  const comparisonData = useMemo(() => [
    {
      measure: "Arithmetic Mean",
      Raw: stats.arithmeticMean,
      Winsorized: stats.winsorizedMean,
    },
    {
      measure: "Trimmed Mean",
      Raw: stats.trimmedMean,
      Winsorized: stats.winsorizedMean,
    },
    {
      measure: "Median",
      Raw: stats.median,
      Winsorized: median(winsorizedData),
    },
    {
      measure: "Mode",
      Raw: stats.mode,
      Winsorized: modeFromHistogram(stats.winsorizedHistogram),
    },
  ], [stats, winsorizedData]);

  return (
    <div className="min-h-screen bg-gray-50">
      <main className="max-w-7xl mx-auto px-4 py-6">
        <div className="text-center mb-8">
          <h1 className="text-3xl font-serif text-slate-800 mb-2">Robust Measures of Location</h1>
          <p className="text-gray-600">Winsorization vs Trimming for Financial Returns Analysis</p>
        </div>

        <Card title="Robust Statistical Measures Analysis">
          {/* Simple inputs section - match SME */}
          <div className="bg-yellow-100 p-4 rounded-lg mb-6">
            <h3 className="font-semibold text-gray-800 mb-3">Inputs</h3>
            <div className="flex items-center gap-4">
              <label className="flex flex-col">
                <span className="text-sm font-medium">Winsorization / Trimming Level</span>
                <div className="flex items-center gap-2">
                  <input
                    type="number"
                    min="0"
                    max="25"
                    step="0.1"
                    value={robustnessLevel}
                    onChange={(e) => setRobustnessLevel(safeParseFloat(e.target.value, 2.5))}
                    className="w-20 rounded border px-2 py-1 text-center"
                  />
                  <span className="text-sm">% per tail</span>
                </div>
              </label>
              <button
                onClick={regenerateData}
                className="px-4 py-2 bg-blue-600 text-white rounded hover:bg-blue-700 text-sm"
              >
                Generate New Dataset
              </button>
            </div>
            <div className="text-xs text-gray-600 mt-2">
              Note: Random numbers are only regenerated when the "Generate New Dataset" button is pressed.
            </div>
          </div>

          {/* Results Grid */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 mb-6">
            
            {/* Histogram */}
            <div>
              <h3 className="text-sm font-semibold mb-3">Distribution of Daily Returns</h3>
              <div className="h-80">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={stats.rawHistogram} margin={{ top: 20, right: 30, left: 20, bottom: 60 }}>
                    <CartesianGrid strokeDasharray="3 3" />
                    <XAxis 
                      dataKey="label"
                      angle={-45}
                      textAnchor="end"
                      height={60}
                      interval="preserveStartEnd"
                      label={{ value: 'Return (%)', position: 'insideBottom', offset: -10 }}
                    />
                    <YAxis label={{ value: 'Frequency', angle: -90, position: 'insideLeft' }} />
                    <Tooltip content={<HistTooltip />} />
                    <Bar dataKey="count" fill="#1f2937" />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>

            {/* Measures Comparison */}
            <div>
              <h3 className="text-sm font-semibold mb-3">Measures of Central Tendency</h3>
              <div className="h-80">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={comparisonData} margin={{ top: 20, right: 30, left: 20, bottom: 60 }}>
                    <CartesianGrid strokeDasharray="3 3" />
                    <XAxis 
                      dataKey="measure" 
                      angle={-15} 
                      textAnchor="end" 
                      height={60}
                      interval={0}
                    />
                    <YAxis 
                      label={{ value: 'Value (%)', angle: -90, position: 'insideLeft' }}
                      tickFormatter={(v) => (v * 100).toFixed(2)}
                    />
                    <Tooltip content={<StatsTooltip />} />
                    <Legend />
                    <Bar dataKey="Raw" name="Raw Data" fill="#1f2937" />
                    <Bar dataKey="Winsorized" name={`${robustnessLevel}% Robust`} fill="#dc2626" />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>
          </div>

          {/* Results Table */}
          <div className="bg-gray-50 p-4 rounded-lg">
            <h3 className="font-semibold mb-3">Measures of Central Tendency</h3>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <table className="w-full border-collapse border border-gray-300 text-sm">
                <caption className="text-left font-medium mb-2">Raw Data Statistics</caption>
                <thead>
                  <tr className="bg-gray-100">
                    <th className="border border-gray-300 px-3 py-2 text-left">Measure</th>
                    <th className="border border-gray-300 px-3 py-2 text-right">Value</th>
                  </tr>
                </thead>
                <tbody>
                  <tr>
                    <td className="border border-gray-300 px-3 py-2 font-medium">Arithmetic Mean</td>
                    <td className="border border-gray-300 px-3 py-2 text-right font-mono">{formatPct(stats.arithmeticMean)}</td>
                  </tr>
                  <tr>
                    <td className="border border-gray-300 px-3 py-2 font-medium">Trimmed Mean</td>
                    <td className="border border-gray-300 px-3 py-2 text-right font-mono">{Number.isNaN(stats.trimmedMean) ? '—' : formatPct(stats.trimmedMean)}</td>
                  </tr>
                  <tr>
                    <td className="border border-gray-300 px-3 py-2 font-medium">Winsorized Mean</td>
                    <td className="border border-gray-300 px-3 py-2 text-right font-mono">{formatPct(stats.winsorizedMean)}</td>
                  </tr>
                  <tr>
                    <td className="border border-gray-300 px-3 py-2 font-medium">Median</td>
                    <td className="border border-gray-300 px-3 py-2 text-right font-mono">{formatPct(stats.median)}</td>
                  </tr>
                  <tr>
                    <td className="border border-gray-300 px-3 py-2 font-medium">Mode</td>
                    <td className="border border-gray-300 px-3 py-2 text-right font-mono">{formatPct(stats.mode)}</td>
                  </tr>
                </tbody>
              </table>

              <div className="space-y-3">
                <div className="p-3 bg-blue-50 rounded">
                  <div className="font-semibold text-blue-800 mb-1">Key Learning Points</div>
                  <ul className="text-sm text-blue-700 space-y-1">
                    <li>• <strong>Robust measures</strong> (median, mode) change little with outliers</li>
                    <li>• <strong>Arithmetic mean</strong> is sensitive to extreme values</li>
                    <li>• <strong>Winsorization</strong> caps outliers at percentiles</li>
                    <li>• <strong>Trimming</strong> removes outliers entirely</li>
                  </ul>
                </div>
                
                <div className="p-3 bg-green-50 rounded">
                  <div className="font-semibold text-green-800 mb-1">Current Settings</div>
                  <div className="text-sm text-green-700">
                    <div>Sample size: 252 observations</div>
                    <div>Robustness level: {robustnessLevel}% per tail</div>
                    <div>Winsorization caps: {Math.floor(252 * alpha)} observations each tail</div>
                    <div>Trimming removes: {Math.floor(252 * alpha)} observations each tail</div>
                  </div>
                </div>
              </div>
            </div>
          </div>

        </Card>
      </main>
    </div>
  );
}