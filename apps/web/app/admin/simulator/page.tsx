'use client';

import React from 'react';
import dynamic from 'next/dynamic';
import { AdminSidebar } from '@/components/AdminSidebar';
import { AdminDemoChip } from '@/components/admin/AdminDemoChip';

const SPOTSimulator = dynamic(() => import('@/components/admin/SPOTSimulator'), { ssr: false });

export default function SimulatorPage() {
  return (
    <div className="flex flex-col lg:flex-row h-screen bg-hanok text-hanok-ink font-sans overflow-hidden">
      {/* Sidebar */}
      <AdminSidebar />

      {/* Main Content */}
      <main className="flex-1 flex flex-col h-full overflow-hidden">
        {/* Top Header */}
        <header className="lg:h-20 bg-hanok-panel border-b border-hanok-line flex flex-wrap lg:flex-nowrap items-center justify-between gap-2 lg:gap-0 px-4 py-3 lg:px-8 lg:py-0 flex-shrink-0">
          <div>
            <div className="flex items-center gap-2">
              <h2 className="text-xl font-bold text-hanok-ink">SPOT 시뮬레이터</h2>
              <AdminDemoChip />
            </div>
            <p className="text-xs text-hanok-muted mt-0.5">취향·이동시간·혜택 가중치를 바꿔 추천 점수가 어떻게 달라지는지 미리 봅니다</p>
          </div>
        </header>

        {/* Simulator Content Area */}
        <div className="flex-1 min-h-0 p-4 lg:p-8 overflow-y-auto pb-20">
          <div className="max-w-7xl mx-auto space-y-6">
            <SPOTSimulator />
          </div>
        </div>
      </main>
    </div>
  );
}