'use client';

// 장소 상세의 시간대별 혼잡도 차트 — recharts 를 필요할 때만 내려받도록 화면에서 떼어 둔다. 높이는 부모가 정한다.
import { LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer } from 'recharts';

export interface ChartDataPoint {
  time: string;
  demand: number;
}

export function CongestionTrendChart({ data }: { data: ChartDataPoint[] }) {
  return (
    <ResponsiveContainer width="100%" height="100%">
      <LineChart data={data} margin={{ top: 5, right: 20, bottom: 5, left: 0 }}>
        {/* recharts 는 SVG 속성이라 var(--color-*) 를 못 읽는다 — 라이트 한옥 토큰의 hex 미러
            (line=#d8cab2 · muted=#63533f · card=#fffdf7 · ink=#251d15). 다크 시절 hex 잔재 교체. */}
        <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#d8cab2" />
        <XAxis dataKey="time" axisLine={false} tickLine={false} tick={{fill: '#63533f', fontSize: 12}} />
        <YAxis axisLine={false} tickLine={false} tick={{fill: '#63533f', fontSize: 12}} />
        <Tooltip contentStyle={{ borderRadius: '8px', backgroundColor: '#fffdf7', border: '1px solid #d8cab2', color: '#251d15', boxShadow: '0 4px 6px -1px rgb(0 0 0 / 0.1)' }} />
        <Line type="monotone" dataKey="demand" stroke="#0ea5e9" strokeWidth={3} dot={{r: 4, strokeWidth: 2}} activeDot={{r: 6}} fill="url(#colorDemand)" />
      </LineChart>
    </ResponsiveContainer>
  );
}
