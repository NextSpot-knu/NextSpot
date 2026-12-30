'use client';

import { useState, useEffect } from 'react';
import { Settings, Plus, Edit2, EyeOff, X, ChevronLeft, ChevronRight, ChevronsLeft, ChevronsRight } from 'lucide-react';
import { toast } from 'sonner';
import { createPublicClient } from '@/lib/supabase';
import { adminApi, adminApiForbiddenDetail } from '@/lib/admin-api';
import { REGION } from '@/lib/region';
import { logSearchTyping } from '@/lib/actionLog';
import {
  countNameMatchesByType,
  fetchAdminFacilityRows,
  filterAdminFacilities,
  type AdminFacilityRow,
} from '@/lib/adminFacilityList';

// 읽기는 anon(RLS: anon_select_facilities 유지), 쓰기는 관리자 API(FastAPI service_role) 경유 —
// anon 직접 쓰기는 RLS 로 거부되며, 과거엔 0행 갱신이 성공으로 표시되는 무음 실패였다(WS-A-6).
const supabase = createPublicClient();

// is_active 는 '상태' 칸의 활성/비활성 배지에 쓴다. 비활성 시설도 목록에서 빼지 않는다.
type FacilityData = AdminFacilityRow;

// 시설 유형 목록(값=DB type, name=한글 라벨). 카테고리 탭·모달 select 가 공유한다.
const CATEGORIES = [
  { id: 'restaurant', name: '음식점' },
  { id: 'cafe', name: '카페' },
  { id: 'attraction', name: '관광지' },
  { id: 'culture', name: '문화시설' },
] as const;

type ModalMode = 'create' | 'edit';

export function FacilityTable() {
  const [facilities, setFacilities] = useState<FacilityData[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedCategory, setSelectedCategory] = useState('restaurant');
  const [currentPage, setCurrentPage] = useState(1);
  const [query, setQuery] = useState('');
  const itemsPerPage = 10;

  // 단일 모달 폼 상태 — 네이티브 prompt()/confirm()/alert() 연쇄를 대체(B2G 관제 데모 신뢰도).
  const [modalOpen, setModalOpen] = useState(false);
  const [modalMode, setModalMode] = useState<ModalMode>('create');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [formName, setFormName] = useState('');
  const [formType, setFormType] = useState('restaurant');
  const [formCapacity, setFormCapacity] = useState('50'); // 제어 입력이라 문자열로 보관, 저장 시 파싱
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const categories = CATEGORIES;

  const fetchFacilities = async () => {
    try {
      // PostgREST 는 한 응답을 1000행으로 자른다 — (name, id) 전순서로 페이지를 넘겨 전량을 받는다.
      setFacilities(await fetchAdminFacilityRows(supabase));
    } catch (err) {
      console.error('Failed to fetch facilities in table:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchFacilities();
  }, []);

  // 모달이 열려 있을 때 Esc 로 닫기(저장 중에는 무시). 백드롭 클릭·취소 버튼과 함께 3중 이탈 경로.
  useEffect(() => {
    if (!modalOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !submitting) setModalOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [modalOpen, submitting]);

  const openCreateModal = () => {
    setModalMode('create');
    setEditingId(null);
    setFormName('');
    setFormType(selectedCategory); // 신규 유형 기본값 = 현재 선택된 카테고리 탭(기존 prompt 기본값과 동일)
    setFormCapacity('50');
    setFormError(null);
    setModalOpen(true);
  };

  const openEditModal = (fac: FacilityData) => {
    setModalMode('edit');
    setEditingId(fac.id);
    setFormName(fac.name);
    setFormType(fac.type);
    setFormCapacity(String(fac.capacity));
    setFormError(null);
    setModalOpen(true);
  };

  const handleSubmit = async () => {
    // 간단 검증: 빈 값·수용 인원 범위(백엔드 FacilityCreate/Update 와 동일한 1~100000 정수).
    const trimmedName = formName.trim();
    if (!trimmedName) {
      setFormError('장소명을 입력하세요.');
      return;
    }
    const cap = Number(formCapacity);
    if (!Number.isInteger(cap) || cap < 1 || cap > 100000) {
      setFormError('수용 인원은 1~100000 사이의 정수여야 합니다.');
      return;
    }
    if (modalMode === 'create' && !categories.some(c => c.id === formType)) {
      setFormError('올바른 유형을 선택하세요.');
      return;
    }

    setSubmitting(true);
    setFormError(null);
    try {
      if (modalMode === 'create') {
        // 신규 시설 기본좌표 = 지역 중심점(lib/region.ts). 기존 prompt 흐름과 동일한 페이로드.
        await adminApi.post('/api/v1/admin/facilities', {
          name: trimmedName,
          type: formType,
          capacity: cap,
          latitude: REGION.center.lat,
          longitude: REGION.center.lng,
        });
        toast.success('시설이 성공적으로 등록되었습니다.');
      } else if (editingId) {
        // 수정은 name/capacity 만 전송한다 — 백엔드 FacilityUpdate 는 type 을 받지 않으므로(무음 무시)
        // 모달의 유형 select 는 수정 모드에서 읽기 전용으로만 노출한다(회귀 방지).
        await adminApi.patch(`/api/v1/admin/facilities/${editingId}`, {
          name: trimmedName,
          capacity: cap,
        });
        toast.success('시설 정보가 수정되었습니다.');
      }
      await fetchFacilities();
      setModalOpen(false);
    } catch (err) {
      // 실패 시 모달은 열어 둔 채 토스트로 안내(사용자가 값 수정 후 재시도 가능).
      // 서버 응답 원문은 콘솔에만 남긴다.
      console.warn('시설 저장 실패:', err);
      toast.error(modalMode === 'create'
        ? '등록을 잠시 후 다시 시도해 주세요.'
        : '수정을 잠시 후 다시 시도해 주세요.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleHide = (id: string, name: string) => {
    // 손님 화면이 바뀌는 동작이므로 네이티브 confirm() 대신 전역 sonner 토스트의 action/cancel 로 인페이지 확인.
    toast(`'${name}' 시설을 숨길까요?`, {
      description: '손님 화면에서 사라집니다. 쿠폰·소유권·혼잡 기록은 남습니다. 다시 보이게 하려면 개발자에게 요청해 주세요.',
      duration: 8000,
      action: {
        label: '숨기기',
        onClick: () => {
          adminApi
            .delete(`/api/v1/admin/facilities/${id}`)
            .then(() => {
              void fetchFacilities(); // 저장과 같다 — 숨긴 행은 '비활성' 으로 남는다
              toast.success('시설을 숨겼습니다.');
            })
            .catch((err: unknown) => {
              console.error('Failed to hide facility:', err);
              // 서버가 이 계정의 숨기기를 거절한 경우(403)는 서버가 준 사유 문장을 그대로 보인다.
              toast.error(adminApiForbiddenDetail(err) ?? '숨기기를 잠시 후 다시 시도해 주세요.');
            });
        },
      },
      cancel: {
        label: '취소',
        onClick: () => {},
      },
    });
  };

  const getHoursText = (hours?: Record<string, string>) => {
    if (!hours) return '24시간';
    // TourAPI 인제스트 형태 {open: 영업시간, closed: 휴무일} — '24시간' 으로 뭉개지 않고 실데이터 표시.
    if (hours.open) return hours.closed ? `${hours.open} (휴무: ${hours.closed})` : hours.open;
    if (hours.weekday) return hours.weekday;
    if (hours.start && hours.end) return `${hours.start}-${hours.end}`;
    return '24시간';
  };

  // Filtering — 카테고리 탭 + 이름 검색(부분 일치, 대소문자·공백 무시). 수백 쪽을 넘기지 않고 한 곳을 바로 찾는다.
  // 지금 탭에 없으면 다른 탭에 몇 곳 있는지 알려 준다(카페를 음식점 탭에서 찾는 경우).
  const q = query.trim();
  const filteredFacilities = filterAdminFacilities(facilities, selectedCategory, q);
  const matchCounts = q && filteredFacilities.length === 0 ? countNameMatchesByType(facilities, q) : {};
  const otherTabMatches = categories
    .map((cat) => ({ ...cat, count: matchCounts[cat.id] ?? 0 }))
    .filter((cat) => cat.id !== selectedCategory && cat.count > 0);

  // Pagination
  const totalItems = filteredFacilities.length;
  const totalPages = Math.ceil(totalItems / itemsPerPage) || 1;
  const startIndex = (currentPage - 1) * itemsPerPage;
  const paginatedFacilities = filteredFacilities.slice(startIndex, startIndex + itemsPerPage);

  return (
    <>
      <div className="bg-hanok-panel rounded-2xl border border-hanok-line shadow-sm overflow-hidden min-[1800px]:col-span-2">
        <div className="p-6 border-b border-hanok-line flex justify-between items-center bg-hanok-card/30">
          <div className="flex items-center gap-2">
            <Settings className="text-hanok-muted" size={20} />
            <h3 className="text-lg font-bold text-hanok-ink">장소 관리</h3>
          </div>
          <button
            onClick={openCreateModal}
            className="flex items-center gap-2 bg-gold hover:bg-gold-deep text-white px-4 py-2 rounded-lg text-sm font-bold transition-colors"
          >
            <Plus size={16} /> 신규 장소 등록
          </button>
        </div>

        {/* Category Tabs + 이름 검색 — 폰에서는 검색창이 탭 아래 전체 폭, 넓은 화면에서는 오른쪽 */}
        <div className="flex flex-col sm:flex-row sm:items-center gap-3 p-4 border-b border-hanok-line bg-hanok-panel/50">
          <div className="flex flex-wrap gap-2">
            {categories.map((cat) => (
              <button
                key={cat.id}
                onClick={() => {
                  setSelectedCategory(cat.id);
                  setCurrentPage(1);
                }}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition-all ${
                  selectedCategory === cat.id
                    ? 'bg-gold/25 border-gold/50 text-gold-deep font-bold shadow-sm'
                    : 'bg-hanok-card/80 border-hanok-line/80 text-hanok-muted hover:bg-hanok-card hover:text-hanok-ink'
                }`}
              >
                {cat.name}
              </button>
            ))}
          </div>
          <input
            type="search"
            data-log-value="search"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setCurrentPage(1);
              logSearchTyping(e.target.value, 'admin-facilities');
            }}
            placeholder="장소 이름 검색"
            aria-label="장소 이름 검색"
            className="w-full sm:w-64 sm:ml-auto px-3 py-2 bg-hanok-card border border-hanok-line rounded-lg text-sm text-hanok-ink placeholder-hanok-muted focus:outline-none focus:border-gold/60"
          />
        </div>

        <div className="overflow-x-auto">
          {loading ? (
            // 회색 글자 한 줄 대신 대시보드와 같은 시머 스켈레톤 — dash-* 스타일은 이 컴포넌트가
            // 어느 페이지에 얹힐지 보장이 없어 fct-* 로 자족한다(<style> 인라인).
            <div className="p-6 flex flex-col gap-3">
              <style>{`
                @keyframes fct-shimmer { 100% { transform: translateX(100%); } }
                .fct-skel { position: relative; overflow: hidden; }
                .fct-skel::after {
                  content: "";
                  position: absolute;
                  inset: 0;
                  transform: translateX(-100%);
                  background: linear-gradient(90deg, transparent, rgba(255, 255, 255, 0.55), transparent);
                  animation: fct-shimmer 1.6s ease-in-out infinite;
                }
              `}</style>
              {[0, 1, 2].map((i) => (
                <div key={i} className="fct-skel h-12 rounded-xl bg-gradient-to-r from-hanok-line/50 via-gold/15 to-hanok-line/50" />
              ))}
            </div>
          ) : (
            <>
              {/* min-w-[880px]: 이 표는 6칸인데 카드가 grid-cols-3 의 2칸(col-span-2)이라, 좁은 폭에서
                  브라우저가 열 너비를 균등 압축한다. 그때 '상태' 칸이 배지 두 글자보다 좁아져 '활' / '성'
                  으로 쪼개졌다(사용자 보고). 표 자체에 최소 폭을 주면 그 아래에서는 부모의 overflow-x-auto
                  가 가로 스크롤을 맡으므로, 390px 에서도 어떤 칸도 찌그러지지 않는다.
                  table-fixed 를 쓰지 않는 이유: 고정 폭을 박으면 '운영 시간'(TourAPI 원문, 길이 제각각)이
                  잘리거나 다른 칸을 밀어낸다. 여기서는 '운영 시간' 만 줄바꿈을 허용하고 나머지는 nowrap 이다. */}
              <table className="w-full min-w-[880px] text-left border-collapse">
                <thead>
                  <tr className="bg-hanok-panel text-hanok-muted text-sm border-b border-hanok-line">
                    <th className="p-4 font-semibold whitespace-nowrap">시설명</th>
                    <th className="p-4 font-semibold whitespace-nowrap">유형</th>
                    <th className="p-4 font-semibold whitespace-nowrap">수용 인원</th>
                    <th className="p-4 font-semibold">운영 시간</th>
                    <th className="p-4 font-semibold whitespace-nowrap">상태</th>
                    {/* 관리 열은 오른쪽에 붙여 둔다 — 표가 가로로 밀려도 수정·숨기기가 화면 밖으로 나가지 않는다(I70). */}
                    <th className="sticky right-0 z-[1] bg-hanok-panel p-4 font-semibold text-right whitespace-nowrap shadow-[-8px_0_8px_-8px_rgba(37,29,21,0.18)]">관리</th>
                  </tr>
                </thead>
                <tbody className="text-sm">
                  {paginatedFacilities.map((fac) => (
                    <tr key={fac.id} className="group border-b border-hanok-line hover:bg-hanok-card transition-colors">
                      <td className="p-4 font-bold text-hanok-ink">{fac.name}</td>
                      <td className="p-4 whitespace-nowrap">
                        <span className="inline-block whitespace-nowrap px-2 py-1 bg-hanok-card text-hanok-muted rounded-md text-xs font-semibold uppercase">
                          {fac.type === 'restaurant' ? '음식점' : fac.type === 'cafe' ? '카페' : fac.type === 'attraction' ? '관광지' : fac.type === 'culture' ? '문화시설' : fac.type}
                        </span>
                      </td>
                      <td className="p-4 text-hanok-muted whitespace-nowrap">{fac.capacity}명/대</td>
                      {/* 운영 시간만 줄바꿈을 허용한다 — 원문 길이가 제각각이라 여기서 흡수한다. */}
                      <td className="p-4 text-hanok-muted">{getHoursText(fac.operating_hours)}</td>
                      <td className="p-4 whitespace-nowrap">
                        {/* inline-block + whitespace-nowrap: 배지 안의 두 글자가 칸 압박으로 쪼개지지 않게 한다.
                            (td 의 nowrap 만으로는 배지 내부 텍스트 줄바꿈을 막지 못하는 브라우저가 있다.) */}
                        {fac.is_active === false ? (
                          <span className="inline-block whitespace-nowrap px-2 py-1 bg-hanok-card text-hanok-muted text-xs font-bold rounded-md">비활성</span>
                        ) : (
                          <span className="inline-block whitespace-nowrap px-2 py-1 bg-emerald-500/15 text-emerald-700 text-xs font-bold rounded-md">활성</span>
                        )}
                      </td>
                      <td className="sticky right-0 z-[1] bg-hanok-panel p-4 whitespace-nowrap shadow-[-8px_0_8px_-8px_rgba(37,29,21,0.18)] transition-colors group-hover:bg-hanok-card">
                        <div className="flex justify-end gap-2">
                          <button
                            onClick={() => openEditModal(fac)}
                            aria-label={`${fac.name} 수정`}
                            className="flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-hanok-muted hover:text-gold-deep transition-colors bg-hanok-panel border border-hanok-line rounded-md"
                          >
                            <Edit2 size={14} aria-hidden="true" /> 수정
                          </button>
                          <button
                            onClick={() => handleHide(fac.id, fac.name)}
                            aria-label={`${fac.name} 숨기기`}
                            className="flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-hanok-muted hover:text-rose-600 transition-colors bg-hanok-panel border border-hanok-line rounded-md"
                          >
                            <EyeOff size={14} aria-hidden="true" /> 숨기기
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                  {filteredFacilities.length === 0 && (
                    <tr>
                      <td colSpan={6} className="p-8">
                        {/* 빈 목록 — 아이콘 + 다음 행동 안내로 '비어 있어도 관리되는 화면' 으로 보이게 한다. */}
                        <div className="flex flex-col items-center text-center gap-2">
                          <div className="w-11 h-11 rounded-2xl bg-gold/10 border border-gold/30 flex items-center justify-center">
                            <Settings size={20} className="text-gold-deep" />
                          </div>
                          {q && otherTabMatches.length > 0 ? (
                            <>
                              <p className="text-sm font-semibold text-hanok-ink">&lsquo;{q}&rsquo; 이름의 장소는 다른 유형에 있습니다.</p>
                              <div className="flex flex-wrap justify-center gap-2">
                                {otherTabMatches.map((cat) => (
                                  <button
                                    key={cat.id}
                                    type="button"
                                    onClick={() => {
                                      setSelectedCategory(cat.id);
                                      setCurrentPage(1);
                                    }}
                                    className="px-3 py-1.5 rounded-lg text-xs font-bold border bg-gold/15 border-gold/40 text-gold-deep hover:bg-gold/25 transition-colors"
                                  >
                                    {cat.name} 탭에 {cat.count}곳
                                  </button>
                                ))}
                              </div>
                            </>
                          ) : q ? (
                            <p className="text-sm font-semibold text-hanok-ink">&lsquo;{q}&rsquo; 이름의 장소를 찾지 못했습니다.</p>
                          ) : (
                            <p className="text-sm font-semibold text-hanok-ink">이 유형의 장소를 불러오는 중입니다.</p>
                          )}
                          <p className="text-xs text-hanok-muted">우측 상단 &lsquo;신규 장소 등록&rsquo; 버튼으로 새 장소를 바로 등록할 수도 있습니다.</p>
                        </div>
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>

              {/* Pagination Controls */}
              {totalPages > 1 && (
                <div className="flex items-center justify-between border-t border-hanok-line p-4 bg-hanok-panel/30">
                  <div className="text-xs text-hanok-muted font-medium">
                    총 {totalItems}개 중 {startIndex + 1}-{Math.min(startIndex + itemsPerPage, totalItems)}개 표시
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      onClick={() => setCurrentPage(prev => Math.max(prev - 10, 1))}
                      disabled={currentPage === 1}
                      title="10페이지 이전"
                      className="p-1 rounded border border-hanok-line text-hanok-muted hover:bg-hanok-card disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
                    >
                      <ChevronsLeft size={16} />
                    </button>
                    <button
                      onClick={() => setCurrentPage(prev => Math.max(prev - 1, 1))}
                      disabled={currentPage === 1}
                      title="이전 페이지"
                      className="p-1 rounded border border-hanok-line text-hanok-muted hover:bg-hanok-card disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
                    >
                      <ChevronLeft size={16} />
                    </button>
                    <span className="text-xs text-hanok-muted font-semibold px-2">
                      {currentPage} / {totalPages}
                    </span>
                    <button
                      onClick={() => setCurrentPage(prev => Math.min(prev + 1, totalPages))}
                      disabled={currentPage === totalPages}
                      title="다음 페이지"
                      className="p-1 rounded border border-hanok-line text-hanok-muted hover:bg-hanok-card disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
                    >
                      <ChevronRight size={16} />
                    </button>
                    <button
                      onClick={() => setCurrentPage(prev => Math.min(prev + 10, totalPages))}
                      disabled={currentPage === totalPages}
                      title="10페이지 다음"
                      className="p-1 rounded border border-hanok-line text-hanok-muted hover:bg-hanok-card disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
                    >
                      <ChevronsRight size={16} />
                    </button>
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      </div>

      {/* 신규 등록/수정 단일 모달 폼 — prompt() 3연속을 대체 */}
      {modalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4"
          onClick={() => { if (!submitting) setModalOpen(false); }} // 백드롭 클릭으로 닫기(저장 중 제외)
        >
          <div
            className="w-full max-w-md bg-hanok-panel border border-hanok-line rounded-2xl shadow-xl"
            onClick={(e) => e.stopPropagation()} // 카드 내부 클릭은 닫기로 전파되지 않게
          >
            <div className="flex items-center justify-between p-5 border-b border-hanok-line">
              <h4 className="text-base font-bold text-hanok-ink">
                {modalMode === 'create' ? '신규 장소 등록' : '장소 정보 수정'}
              </h4>
              <button
                onClick={() => setModalOpen(false)}
                disabled={submitting}
                className="p-1 text-hanok-muted hover:text-hanok-ink transition-colors disabled:opacity-50"
                aria-label="닫기"
              >
                <X size={18} />
              </button>
            </div>

            <form
              onSubmit={(e) => { e.preventDefault(); handleSubmit(); }}
              className="p-5 space-y-4"
            >
              {/* 장소명 */}
              <div>
                <label className="block text-xs font-semibold text-hanok-muted mb-1.5">장소명</label>
                <input
                  type="text"
                  value={formName}
                  onChange={(e) => setFormName(e.target.value)}
                  placeholder="예: 황리단길 카페"
                  autoFocus
                  className="w-full px-3 py-2 bg-hanok-card border border-hanok-line rounded-lg text-sm text-hanok-ink placeholder-hanok-muted focus:outline-none focus:border-gold/60"
                />
              </div>

              {/* 유형 — 수정 모드에서는 백엔드가 type 변경을 지원하지 않아 읽기 전용으로 노출 */}
              <div>
                <label className="block text-xs font-semibold text-hanok-muted mb-1.5">유형</label>
                <select
                  value={formType}
                  onChange={(e) => setFormType(e.target.value)}
                  disabled={modalMode === 'edit'}
                  className="w-full px-3 py-2 bg-hanok-card border border-hanok-line rounded-lg text-sm text-hanok-ink focus:outline-none focus:border-gold/60 disabled:opacity-60 disabled:cursor-not-allowed"
                >
                  {categories.map((cat) => (
                    <option key={cat.id} value={cat.id}>{cat.name}</option>
                  ))}
                </select>
                {modalMode === 'edit' && (
                  <p className="mt-1 text-[11px] text-hanok-muted">유형은 등록 시 지정한 값을 그대로 유지합니다.</p>
                )}
              </div>

              {/* 수용 인원 */}
              <div>
                <label className="block text-xs font-semibold text-hanok-muted mb-1.5">수용 인원(명/대)</label>
                <input
                  type="number"
                  min={1}
                  max={100000}
                  value={formCapacity}
                  onChange={(e) => setFormCapacity(e.target.value)}
                  placeholder="예: 50"
                  className="w-full px-3 py-2 bg-hanok-card border border-hanok-line rounded-lg text-sm text-hanok-ink placeholder-hanok-muted focus:outline-none focus:border-gold/60"
                />
              </div>

              {formError && (
                <p className="text-xs font-medium text-rose-700">{formError}</p>
              )}

              <div className="flex justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  disabled={submitting}
                  className="px-4 py-2 rounded-lg text-sm font-semibold text-hanok-muted bg-hanok-card border border-hanok-line hover:bg-hanok-line transition-colors disabled:opacity-50"
                >
                  취소
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="px-4 py-2 rounded-lg text-sm font-bold text-white bg-gold hover:bg-gold-deep transition-colors disabled:opacity-60 disabled:cursor-not-allowed"
                >
                  {submitting ? '저장 중...' : modalMode === 'create' ? '등록' : '저장'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </>
  );
}
