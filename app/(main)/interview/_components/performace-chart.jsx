"use client";

import {
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
} from "recharts";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { useEffect, useState } from "react";
import { format } from "date-fns";
import { detailedPoints, aggregateByDate } from '@/lib/chart-utils';

export default function PerformanceChart({ assessments }) {
  const [chartData, setChartData] = useState([]);
  const [mode, setMode] = useState('per-attempt'); // 'per-attempt' | 'daily'

  useEffect(() => {
    if (assessments) {
      if (mode === 'per-attempt') {
        const detailed = detailedPoints(assessments).map((d) => ({
          ts: d.ts,
          date: d.label,
          score: d.score,
        }));
        setChartData(detailed);
      } else {
        const aggregated = aggregateByDate(assessments).map((d) => ({
          ts: d.ts,
          date: d.date,
          score: d.score,
          count: d.count,
        }));
        setChartData(aggregated);
      }
    } else {
      setChartData([]);
    }
  }, [assessments, mode]);

  return (
    <Card>
      <CardHeader className="flex items-center justify-between gap-4">
        <div>
          <CardTitle className="gradient-title text-3xl md:text-4xl">Performance Trend</CardTitle>
          <CardDescription>Your quiz scores over time</CardDescription>
        </div>
        <div className="flex items-center space-x-2">
          <button
            type="button"
            aria-pressed={mode === 'per-attempt'}
            className={`px-3 py-1 rounded-md text-sm transition-colors ${mode === 'per-attempt' ? 'text-white border border-white/8' : 'text-muted-foreground'} focus:outline-none focus:ring-0`}
            style={mode === 'per-attempt' ? { backgroundColor: '#0b1220', color: '#fff', boxShadow: '0 2px 8px rgba(0,0,0,0.6)', outline: 'none' } : { backgroundColor: 'transparent' }}
            onClick={() => setMode('per-attempt')}
          >
            Per attempt
          </button>
          <button
            type="button"
            aria-pressed={mode === 'daily'}
            className={`px-3 py-1 rounded-md text-sm transition-colors ${mode === 'daily' ? 'text-white border border-white/8' : 'text-muted-foreground'} focus:outline-none focus:ring-0`}
            style={mode === 'daily' ? { backgroundColor: '#0b1220', color: '#fff', boxShadow: '0 2px 8px rgba(0,0,0,0.6)', outline: 'none' } : { backgroundColor: 'transparent' }}
            onClick={() => setMode('daily')}
          >
            Daily average
          </button>
        </div>
      </CardHeader>
      <CardContent>
        <div className="h-[300px]">
          {chartData.length === 0 ? (
            <div className="flex items-center justify-center h-full text-muted-foreground">No quiz data yet — take a quiz to populate your performance trend.</div>
          ) : (
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={chartData}>
                <CartesianGrid strokeDasharray="3 3" />
                <XAxis dataKey="date" />
                <YAxis domain={[0, 100]} />
                <Tooltip
                  content={({ active, payload }) => {
                    if (active && payload?.length) {
                      const p = payload[0].payload;
                      return (
                        <div className="bg-background border rounded-lg p-2 shadow-md">
                          <p className="text-sm font-medium">Score: {p.score}%</p>
                          <p className="text-xs text-muted-foreground">{p.date}</p>
                          {mode === 'daily' && p.count > 1 && (
                            <p className="text-xs text-muted-foreground">Avg of {p.count} attempts</p>
                          )}
                        </div>
                      );
                    }
                    return null;
                  }}
                />
                <Line
                  type="natural"
                  dataKey="score"
                  stroke="#ffffff"
                  strokeWidth={3}
                  strokeOpacity={1}
                  dot={{ r: 5, stroke: '#fff', strokeWidth: 1, fill: '#fff' }}
                  activeDot={{ r: 6 }}
                  connectNulls
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  isAnimationActive={false}
                />
              </LineChart>
            </ResponsiveContainer>
          )}
        </div>
      </CardContent>
    </Card>
  );
}
