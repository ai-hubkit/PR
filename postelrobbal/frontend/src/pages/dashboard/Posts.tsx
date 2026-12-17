import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import DateObject from 'react-date-object';
import persian from 'react-date-object/calendars/persian';
import persian_fa from 'react-date-object/locales/persian_fa';
import { api, ApiRequestError, type ChannelDto, type Page, type PostDto } from '../../lib/api';
import { Badge, Button, EmptyState, Input, Modal, PageLoading, Pagination, Select, StatusBadge } from '../../components/ui';
import { useToast } from '../../lib/toast';
import { faDate, faDateTime, faLabel, faNumber, POST_SOURCE_FA, POST_STATE_FA, DELIVERY_STATE_FA, PLATFORM_FA } from '../../lib/format';
const telegramLogo = new URL('../../assets/platforms/telegram.png', import.meta.url).href;
const baleLogo = new URL('../../assets/platforms/bale.png', import.meta.url).href;
const rubikaLogo = new URL('../../assets/platforms/rubika.png', import.meta.url).href;

function exportPostsToCsv(postsToExport: PostDto[]) {
  if (postsToExport.length === 0) return;
  const headers = ['شناسه', 'عنوان', 'متن', 'وضعیت', 'منبع', 'کانال‌ها', 'زمان انتشار یا زمان‌بندی', 'تاریخ ایجاد'];
  const rows = postsToExport.map((p) => [
    p.id,
    `"${(p.title || '').replace(/"/g, '""')}"`,
    `"${(p.body || '').replace(/"/g, '""').replace(/\n/g, ' ')}"`,
    POST_STATE_FA[p.state] || p.state,
    POST_SOURCE_FA[p.source] || p.source,
    `"${(p.channelDetails ?? []).map((c) => c.title).join('، ')}"`,
    postTime(p),
    faDateTime(p.createdAt),
  ]);

  const csvContent = '\uFEFF' + [headers.join(','), ...rows.map((r) => r.join(','))].join('\n');
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.setAttribute('href', url);
  link.setAttribute('download', `postyar-posts-${new Date().toISOString().slice(0, 10)}.csv`);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

const SOURCE_TONE: Record<string, 'brand' | 'warning' | 'info' | 'muted'> = {
  MANUAL: 'brand',
  GOLD: 'warning',
  WORDPRESS: 'info',
  WORKFLOW: 'muted',
};

const STATE_KEYS = Object.keys(POST_STATE_FA);

const PLATFORM_LOGO: Record<string, string> = { telegram: telegramLogo, bale: baleLogo, rubika: rubikaLogo };

function PlatformCounts({ items, channels }: {
  items: NonNullable<PostDto['channelSummary']>;
  channels: NonNullable<PostDto['channelDetails']>;
}) {
  if (!items.length && !channels.length) return <span style={{ color: 'var(--text-3)', fontSize: 12 }}>—</span>;
  return <div style={{ display: 'grid', gap: 6, minWidth: 125, maxWidth: 340 }}>
    {items.length > 0 && (
      <div aria-label="تعداد کانال‌ها به تفکیک پلتفرم" style={{ display: 'flex', gap: 7, alignItems: 'center', flexWrap: 'wrap', minWidth: 0 }}>
        {items.map((item) => {
          const logo = PLATFORM_LOGO[item.platform];
          const label = PLATFORM_FA[item.platform] ?? item.platform;
          const title = label + ': ' + item.sentCount + ' ارسال موفق از ' + item.count + ' کانال' + (item.failedCount ? '، ' + item.failedCount + ' ناموفق' : '');
          return <span key={item.platform} title={title} style={{ display: 'inline-flex', alignItems: 'center', gap: 4, padding: '3px 6px', border: '1px solid var(--border)', borderRadius: 20, background: 'var(--surface-2)', whiteSpace: 'nowrap' }}>
            {logo ? <img src={logo} alt={label} width={19} height={19} loading="lazy" style={{ objectFit: 'contain', display: 'block' }} /> : <span style={{ fontSize: 10 }}>{label.slice(0, 2)}</span>}
            <strong style={{ fontSize: 11.5, fontVariantNumeric: 'tabular-nums' }}>{item.count}</strong>
          </span>;
        })}
      </div>
    )}
    {channels.length > 0 && (
      <div aria-label="نام کانال‌های مقصد" style={{ display: 'flex', gap: 4, alignItems: 'center', flexWrap: 'wrap', minWidth: 0 }}>
        {channels.map((channel) => {
          const logo = PLATFORM_LOGO[channel.platform];
          const platformLabel = PLATFORM_FA[channel.platform] ?? channel.platform;
          return <span key={channel.channelId} title={platformLabel + ' · ' + channel.state} style={{ display: 'inline-flex', alignItems: 'center', gap: 4, padding: '3px 6px', border: '1px solid var(--border)', borderRadius: 8, background: 'var(--surface)', maxWidth: '100%', minWidth: 0 }}>
            {logo ? <img src={logo} alt="" aria-hidden="true" width={15} height={15} loading="lazy" style={{ objectFit: 'contain', display: 'block', flexShrink: 0 }} /> : null}
            <span style={{ fontSize: 11.5, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', maxWidth: 180 }}>{channel.title}</span>
          </span>;
        })}
      </div>
    )}
  </div>;
}

function postTime(post: PostDto): string {
  const date = post.state === 'SCHEDULED' || post.state === 'QUEUED'
    ? post.scheduledAt ?? post.publishedAt ?? post.latestSentAt ?? post.createdAt
    : post.publishedAt ?? post.latestSentAt ?? post.scheduledAt ?? post.createdAt;
  return faDateTime(date);
}


type PostDetailPayload = {
  post: { id: string; title: string | null; body: string; state: string; source: string; scheduledAt: string | null; publishedAt: string | null; createdAt: string; mediaId: string | null };
  targets: Array<{ id: string; state: string; attempts: number; providerMessageId: string | null; errorCode: string | null; errorMessage: string | null; sentAt: string | null; nextRetryAt: string | null; platform: string; channelTitle: string; channelRef: string }>;
};

function snippet(text: string, max = 70): string {
  const clean = text.replace(/\s+/g, ' ').trim();
  return clean.length > max ? `${clean.slice(0, max)}…` : clean;
}

function errText(e: unknown): string {
  if (e instanceof ApiRequestError) return e.message;
  return 'خطای غیرمنتظره رخ داد. دوباره تلاش کنید.';
}

function canEditScheduledPost(post: PostDto): boolean {
  if (post.state !== 'SCHEDULED' || !post.scheduledAt) return false;
  const scheduledAt = new Date(post.scheduledAt).getTime();
  if (!Number.isFinite(scheduledAt) || scheduledAt <= Date.now()) return false;
  const activeTargets = (post.targetSummary ?? []).filter((target) => target.state !== 'CANCELLED' && target.count > 0);
  return activeTargets.length > 0 && activeTargets.every((target) => target.state === 'PENDING');
}

function getPostCalendarDate(p: PostDto): DateObject | null {
  const raw = p.scheduledAt || p.publishedAt || p.createdAt;
  if (!raw) return null;
  const d = new Date(raw);
  if (isNaN(d.getTime())) return null;
  return new DateObject({ date: d, calendar: persian, locale: persian_fa });
}

function getPostBadgeStyle(state: string): { bg: string; color: string; border: string; dot: string } {
  switch (state) {
    case 'PUBLISHED':
      return { bg: 'rgba(34, 197, 94, 0.1)', color: '#15803d', border: 'rgba(34, 197, 94, 0.3)', dot: '#22c55e' };
    case 'SCHEDULED':
      return { bg: 'rgba(37, 99, 235, 0.1)', color: '#1d4ed8', border: 'rgba(37, 99, 235, 0.3)', dot: '#2563eb' };
    case 'FAILED':
    case 'CANCELLED':
      return { bg: 'rgba(239, 68, 68, 0.1)', color: '#b91c1c', border: 'rgba(239, 68, 68, 0.3)', dot: '#ef4444' };
    default:
      return { bg: 'rgba(107, 114, 128, 0.1)', color: 'var(--text-2)', border: 'rgba(107, 114, 128, 0.3)', dot: '#9ca3af' };
  }
}

const CALENDAR_WEEKDAYS = [
  { name: 'شنبه', short: 'ش' },
  { name: 'یکشنبه', short: 'ی' },
  { name: 'دوشنبه', short: 'د' },
  { name: 'سه‌شنبه', short: 'س' },
  { name: 'چهارشنبه', short: 'چ' },
  { name: 'پنج‌شنبه', short: 'پ' },
  { name: 'جمعه', short: 'ج', isWeekend: true },
];

export default function Posts() {
  const toast = useToast();
  const navigate = useNavigate();
  const [items, setItems] = useState<PostDto[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [stateFilter, setStateFilter] = useState('');
  const [channelFilter, setChannelFilter] = useState('');
  const [channels, setChannels] = useState<ChannelDto[]>([]);
  const [searchInput, setSearchInput] = useState('');
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [detailId, setDetailId] = useState('');
  const [detail, setDetail] = useState<PostDetailPayload | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState('');
  const [retryingTargetId, setRetryingTargetId] = useState('');
  const [retryingAll, setRetryingAll] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [showPruneMenu, setShowPruneMenu] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [deleteModal, setDeleteModal] = useState<{
    mode: 'single' | 'bulk' | 'prune';
    title: string;
    description: string;
    singleId?: string;
    filter?: { ids?: string[]; state?: string; olderThanDays?: number };
  } | null>(null);
  const [viewMode, setViewMode] = useState<'table' | 'calendar'>('table');
  const [calendarDate, setCalendarDate] = useState(() => new DateObject({ calendar: persian, locale: persian_fa }));
  const pageSize = 10;

  useEffect(() => {
    let cancelled = false;
    api.get<{ channels: ChannelDto[] }>('/api/v1/channels')
      .then((data) => { if (!cancelled) setChannels(data.channels ?? []); })
      .catch((error: unknown) => { if (!cancelled) toast.error(errText(error)); });
    return () => { cancelled = true; };
  }, [toast]);

  // Debounced search (§ input latency): typing updates the query 350ms after the last keystroke.
  useEffect(() => {
    const t = window.setTimeout(() => {
      setSearch(searchInput.trim());
      setPage(1);
    }, 350);
    return () => window.clearTimeout(t);
  }, [searchInput]);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      params.set('page', String(page));
      params.set('pageSize', viewMode === 'calendar' ? '100' : String(pageSize));
      if (stateFilter) params.set('state', stateFilter);
      if (search) params.set('search', search);
      if (channelFilter) params.set('channelId', channelFilter);
      const data = await api.get<Page<PostDto>>(`/api/v1/posts?${params.toString()}`);
      setItems(data.items ?? []);
      setTotal(data.total ?? 0);
    } catch (e) {
      toast.error(errText(e));
    } finally {
      setLoading(false);
    }
  }, [page, pageSize, viewMode, stateFilter, channelFilter, search, toast]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    if (!detailId) { setDetail(null); setDetailError(''); setDetailLoading(false); return; }
    let active = true;
    setDetail(null); setDetailError(''); setDetailLoading(true);
    api.get<PostDetailPayload>(`/api/v1/posts/${encodeURIComponent(detailId)}`)
      .then((data) => { if (active) setDetail(data); })
      .catch((error: unknown) => { if (active) setDetailError(errText(error)); })
      .finally(() => { if (active) setDetailLoading(false); });
    return () => { active = false; };
  }, [detailId]);

  const handleRetryTarget = async (targetId: string) => {
    setRetryingTargetId(targetId);
    try {
      await api.post(`/api/v1/posts/targets/${targetId}/retry`);
      toast.success('ارسال مجدد این کانال آغاز شد.');
      if (detailId) {
        const data = await api.get<PostDetailPayload>(`/api/v1/posts/${encodeURIComponent(detailId)}`);
        setDetail(data);
      }
      void load();
    } catch (err) {
      toast.error(errText(err));
    } finally {
      setRetryingTargetId('');
    }
  };

  const handleRetryAllFailed = async () => {
    if (!detail || !detail.targets.length) return;
    const retryable = detail.targets.filter((t) => t.state === 'FAILED' || (t.state === 'CANCELLED' && detail.post.state !== 'CANCELLED'));
    if (!retryable.length) return;
    setRetryingAll(true);
    try {
      for (const t of retryable) {
        await api.post(`/api/v1/posts/targets/${t.id}/retry`);
      }
      toast.success(`${retryable.length} کانال برای ارسال مجدد در صف قرار گرفتند.`);
      if (detailId) {
        const data = await api.get<PostDetailPayload>(`/api/v1/posts/${encodeURIComponent(detailId)}`);
        setDetail(data);
      }
      void load();
    } catch (err) {
      toast.error(errText(err));
    } finally {
      setRetryingAll(false);
    }
  };

  const currentYear = calendarDate.year;
  const currentMonthNumber = calendarDate.month.number;

  const postsByDay = useMemo(() => {
    const map = new Map<number, PostDto[]>();
    for (const p of items) {
      const obj = getPostCalendarDate(p);
      if (obj && obj.year === currentYear && obj.month.number === currentMonthNumber) {
        const list = map.get(obj.day) ?? [];
        list.push(p);
        map.set(obj.day, list);
      }
    }
    return map;
  }, [items, currentYear, currentMonthNumber]);

  const monthStats = useMemo(() => {
    let scheduled = 0;
    let published = 0;
    let failed = 0;
    let total = 0;
    postsByDay.forEach((dayPosts) => {
      total += dayPosts.length;
      for (const p of dayPosts) {
        if (p.state === 'SCHEDULED') scheduled++;
        else if (p.state === 'PUBLISHED') published++;
        else if (p.state === 'FAILED' || p.state === 'CANCELLED') failed++;
      }
    });
    return { total, scheduled, published, failed };
  }, [postsByDay]);

  const nextMonth = () => {
    setCalendarDate((prev) => {
      const next = new DateObject(prev);
      next.add(1, 'month');
      return next;
    });
  };

  const prevMonth = () => {
    setCalendarDate((prev) => {
      const next = new DateObject(prev);
      next.subtract(1, 'month');
      return next;
    });
  };

  const goToToday = () => {
    setCalendarDate(new DateObject({ calendar: persian, locale: persian_fa }));
  };

  const handleScheduleOnDate = (dayNum: number) => {
    const targetDateObj = new DateObject({
      calendar: persian,
      locale: persian_fa,
      year: calendarDate.year,
      month: calendarDate.month.number,
      day: dayNum,
      hour: 10,
      minute: 0,
      second: 0,
    });
    const jsDate = targetDateObj.toDate();
    if (jsDate.getTime() <= Date.now()) {
      jsDate.setTime(Date.now() + 30 * 60 * 1000);
    }
    navigate(`/dashboard/posts/new?date=${encodeURIComponent(jsDate.toISOString())}`);
  };

  const firstDayObj = useMemo(() => new DateObject({
    calendar: persian,
    locale: persian_fa,
    year: currentYear,
    month: currentMonthNumber,
    day: 1,
  }), [currentYear, currentMonthNumber]);

  const firstDayWeekday = firstDayObj.weekDay.index;
  const daysInMonth = calendarDate.month.length;
  const totalCells = Math.ceil((firstDayWeekday + daysInMonth) / 7) * 7;
  const trailingCells = totalCells - (firstDayWeekday + daysInMonth);

  const todayObj = useMemo(() => new DateObject({ calendar: persian, locale: persian_fa }), []);
  const isCurrentPersianMonth = todayObj.year === currentYear && todayObj.month.number === currentMonthNumber;

  return (
    <div style={{ display: 'grid', gap: 18 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 14, flexWrap: 'wrap' }}>
          <div>
            <h1 style={{ fontSize: 20, fontWeight: 800, margin: '0 0 4px' }}>پست‌ها</h1>
            <p style={{ color: 'var(--text-2)', fontSize: 13, margin: 0 }}>مدیریت، زمان‌بندی و پیگیری پست‌های ساخته‌شده</p>
          </div>
          {/* View Mode Switcher */}
          <div style={{ display: 'inline-flex', background: 'var(--surface-2)', padding: 3, borderRadius: 10, border: '1px solid var(--border)' }}>
            <button
              type="button"
              onClick={() => setViewMode('table')}
              style={{
                padding: '5px 12px',
                borderRadius: 8,
                border: 0,
                background: viewMode === 'table' ? 'var(--surface)' : 'transparent',
                color: viewMode === 'table' ? 'var(--brand)' : 'var(--text-2)',
                fontWeight: viewMode === 'table' ? 700 : 500,
                fontSize: 12.5,
                cursor: 'pointer',
                boxShadow: viewMode === 'table' ? 'var(--shadow-sm)' : 'none',
                fontFamily: 'inherit',
                display: 'inline-flex',
                alignItems: 'center',
                gap: 6,
              }}
            >
              <span>📋 جدول</span>
            </button>
            <button
              type="button"
              onClick={() => setViewMode('calendar')}
              style={{
                padding: '5px 12px',
                borderRadius: 8,
                border: 0,
                background: viewMode === 'calendar' ? 'var(--surface)' : 'transparent',
                color: viewMode === 'calendar' ? 'var(--brand)' : 'var(--text-2)',
                fontWeight: viewMode === 'calendar' ? 700 : 500,
                fontSize: 12.5,
                cursor: 'pointer',
                boxShadow: viewMode === 'calendar' ? 'var(--shadow-sm)' : 'none',
                fontFamily: 'inherit',
                display: 'inline-flex',
                alignItems: 'center',
                gap: 6,
              }}
            >
              <span>📅 تقویم شمسی</span>
            </button>
          </div>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          <Button
            variant="ghost"
            onClick={() => exportPostsToCsv(items)}
            style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 13 }}
            title="دریافت فایل خروجی اکسل/CSV از پست‌ها"
          >
            <span>📥 خروجی اکسل</span>
          </Button>
          <div style={{ position: 'relative' }}>
            <Button
              variant="ghost"
              onClick={() => setShowPruneMenu((prev) => !prev)}
              style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 13 }}
              title="پاکسازی هوشمند پست‌ها بر اساس وضعیت یا تاریخ"
            >
              <span>🧹 پاکسازی هوشمند</span>
              <span style={{ fontSize: 10 }}>▼</span>
            </Button>
            {showPruneMenu && (
              <div
                style={{
                  position: 'absolute',
                  left: 0,
                  top: 'calc(100% + 6px)',
                  background: 'var(--surface)',
                  border: '1px solid var(--border)',
                  borderRadius: 12,
                  boxShadow: '0 8px 24px rgba(0,0,0,0.12)',
                  padding: 6,
                  zIndex: 80,
                  minWidth: 260,
                  display: 'grid',
                  gap: 4,
                }}
              >
                <button
                  type="button"
                  onClick={() => {
                    setShowPruneMenu(false);
                    setDeleteModal({
                      mode: 'prune',
                      title: 'پاکسازی پست‌های لغوشده و ناموفق',
                      description: 'تمام پست‌های با وضعیت لغوشده (CANCELLED) از حساب شما پاکسازی خواهند شد.',
                      filter: { state: 'CANCELLED' },
                    });
                  }}
                  style={{
                    textAlign: 'right',
                    padding: '9px 12px',
                    border: 0,
                    background: 'transparent',
                    borderRadius: 8,
                    cursor: 'pointer',
                    fontSize: 12.5,
                    color: 'var(--text)',
                    display: 'flex',
                    alignItems: 'center',
                    gap: 8,
                    fontFamily: 'inherit',
                  }}
                >
                  <span style={{ color: 'var(--danger)' }}>✕</span>
                  <span>پاکسازی پست‌های لغوشده (CANCELLED)</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setShowPruneMenu(false);
                    setDeleteModal({
                      mode: 'prune',
                      title: 'پاکسازی پست‌های قدیمی‌تر از ۳۰ روز',
                      description: 'تمام پست‌هایی که بیش از ۳۰ روز پیش ساخته شده‌اند پاکسازی خواهند شد.',
                      filter: { olderThanDays: 30 },
                    });
                  }}
                  style={{
                    textAlign: 'right',
                    padding: '9px 12px',
                    border: 0,
                    background: 'transparent',
                    borderRadius: 8,
                    cursor: 'pointer',
                    fontSize: 12.5,
                    color: 'var(--text)',
                    display: 'flex',
                    alignItems: 'center',
                    gap: 8,
                    fontFamily: 'inherit',
                  }}
                >
                  <span>📅</span>
                  <span>پاکسازی پست‌های قدیمی‌تر از ۳۰ روز</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setShowPruneMenu(false);
                    setDeleteModal({
                      mode: 'prune',
                      title: 'پاکسازی پست‌های قدیمی‌تر از ۹۰ روز',
                      description: 'تمام پست‌هایی که بیش از ۹۰ روز پیش ایجاد شده‌اند پاکسازی خواهند شد.',
                      filter: { olderThanDays: 90 },
                    });
                  }}
                  style={{
                    textAlign: 'right',
                    padding: '9px 12px',
                    border: 0,
                    background: 'transparent',
                    borderRadius: 8,
                    cursor: 'pointer',
                    fontSize: 12.5,
                    color: 'var(--text)',
                    display: 'flex',
                    alignItems: 'center',
                    gap: 8,
                    fontFamily: 'inherit',
                  }}
                >
                  <span>🗓️</span>
                  <span>پاکسازی پست‌های قدیمی‌تر از ۹۰ روز</span>
                </button>
              </div>
            )}
          </div>
          <Link to="/dashboard/posts/new" className="btn btn-primary">+ پست جدید</Link>
        </div>
      </div>

      <div className="posts-filter-row">
        <div className="post-search"><Input
          type="search"
          value={searchInput}
          onChange={(e) => setSearchInput(e.target.value)}
          placeholder="جست‌وجو در عنوان یا متن پست…"
          aria-label="جست‌وجوی پست"
          style={{ width: '100%' }}
        /></div>
        <Select
          value={stateFilter}
          onChange={(e) => {
            setStateFilter(e.target.value);
            setPage(1);
          }}
          aria-label="فیلتر وضعیت"
          style={{ minWidth: 180 }}
        >
          <option value="">همهٔ وضعیت‌ها</option>
          {STATE_KEYS.map((k) => (
            <option key={k} value={k}>{POST_STATE_FA[k]}</option>
          ))}
        </Select>
        <Select
          value={channelFilter}
          onChange={(e) => { setChannelFilter(e.target.value); setPage(1); }}
          aria-label="فیلتر کانال مقصد"
          style={{ minWidth: 210 }}
        >
          <option value="">همهٔ کانال‌ها</option>
          {channels.filter((channel) => channel.status === 'ACTIVE').map((channel) => (
            <option key={channel.id} value={channel.id}>{channel.title} — {channel.platform === 'telegram' ? 'تلگرام' : channel.platform === 'bale' ? 'بله' : 'روبیکا'}</option>
          ))}
        </Select>
      </div>

      {loading ? (
        <PageLoading />
      ) : viewMode === 'calendar' ? (
        <div style={{ display: 'grid', gap: 16 }}>
          {/* Calendar Header Toolbar */}
          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              flexWrap: 'wrap',
              gap: 12,
              background: 'var(--surface)',
              padding: '14px 18px',
              borderRadius: 14,
              border: '1px solid var(--border)',
              boxShadow: 'var(--shadow-sm)',
            }}
          >
            {/* Month & Navigation */}
            <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={prevMonth}
                  title="ماه قبل"
                  style={{ fontSize: 13, padding: '6px 10px' }}
                >
                  <span>►</span>
                </Button>
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={goToToday}
                  style={{ fontSize: 12, fontWeight: 700 }}
                >
                  امروز
                </Button>
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={nextMonth}
                  title="ماه بعد"
                  style={{ fontSize: 13, padding: '6px 10px' }}
                >
                  <span>◄</span>
                </Button>
              </div>
              <div style={{ fontSize: 18, fontWeight: 800, color: 'var(--text)' }}>
                {calendarDate.month.name} {faNumber(calendarDate.year)}
              </div>
            </div>

            {/* Month Statistics */}
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap', fontSize: 12.5 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 6, background: 'var(--surface-2)', padding: '5px 12px', borderRadius: 8 }}>
                <span>کل پست‌های ماه:</span>
                <strong>{faNumber(monthStats.total)}</strong>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 6, background: 'rgba(37, 99, 235, 0.08)', color: '#1d4ed8', padding: '5px 12px', borderRadius: 8 }}>
                <span>زمان‌بندی‌شده:</span>
                <strong>{faNumber(monthStats.scheduled)}</strong>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 6, background: 'rgba(34, 197, 94, 0.08)', color: '#15803d', padding: '5px 12px', borderRadius: 8 }}>
                <span>منتشرشده:</span>
                <strong>{faNumber(monthStats.published)}</strong>
              </div>
              {monthStats.failed > 0 && (
                <div style={{ display: 'flex', alignItems: 'center', gap: 6, background: 'rgba(239, 68, 68, 0.08)', color: '#b91c1c', padding: '5px 12px', borderRadius: 8 }}>
                  <span>ناموفق/لغو:</span>
                  <strong>{faNumber(monthStats.failed)}</strong>
                </div>
              )}
            </div>
          </div>

          {/* Calendar Grid Container */}
          <div
            style={{
              background: 'var(--surface)',
              borderRadius: 16,
              border: '1px solid var(--border)',
              padding: 16,
              boxShadow: 'var(--shadow-sm)',
              overflowX: 'auto',
            }}
          >
            <div style={{ minWidth: 780 }}>
              {/* Weekday Headers */}
              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(7, minmax(0, 1fr))',
                  gap: 8,
                  marginBottom: 10,
                  textAlign: 'center',
                }}
              >
                {CALENDAR_WEEKDAYS.map((wd) => (
                  <div
                    key={wd.name}
                    style={{
                      padding: '8px 4px',
                      borderRadius: 8,
                      background: wd.isWeekend ? 'var(--danger-soft, rgba(239, 68, 68, 0.08))' : 'var(--surface-2)',
                      color: wd.isWeekend ? 'var(--danger, #ef4444)' : 'var(--text-2)',
                      fontWeight: 700,
                      fontSize: 13,
                    }}
                  >
                    {wd.name}
                  </div>
                ))}
              </div>

              {/* Month Grid */}
              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(7, minmax(0, 1fr))',
                  gap: 8,
                }}
              >
                {/* Leading Empty Cells */}
                {Array.from({ length: firstDayWeekday }).map((_, i) => (
                  <div
                    key={`empty-lead-${i}`}
                    style={{
                      background: 'var(--surface-2, rgba(0,0,0,0.02))',
                      borderRadius: 12,
                      border: '1px dashed var(--border)',
                      opacity: 0.35,
                      minHeight: 125,
                    }}
                  />
                ))}

                {/* Day Cells */}
                {Array.from({ length: daysInMonth }).map((_, i) => {
                  const d = i + 1;
                  const isToday = isCurrentPersianMonth && todayObj.day === d;
                  const dayPosts = postsByDay.get(d) ?? [];

                  return (
                    <div
                      key={`day-${d}`}
                      style={{
                        background: isToday ? 'var(--brand-soft, rgba(37, 99, 235, 0.05))' : 'var(--surface)',
                        border: isToday ? '2px solid var(--brand)' : '1px solid var(--border)',
                        borderRadius: 12,
                        minHeight: 125,
                        padding: '8px 8px 6px',
                        display: 'flex',
                        flexDirection: 'column',
                        justifyContent: 'space-between',
                        transition: 'all 0.15s ease',
                        boxShadow: isToday ? '0 0 0 1px var(--brand-soft)' : undefined,
                      }}
                    >
                      {/* Day Header */}
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                          <span
                            style={{
                              fontWeight: isToday ? 800 : 700,
                              fontSize: 13.5,
                              color: isToday ? '#fff' : 'var(--text)',
                              width: 26,
                              height: 26,
                              borderRadius: 8,
                              display: 'grid',
                              placeItems: 'center',
                              background: isToday ? 'var(--brand)' : 'transparent',
                            }}
                          >
                            {faNumber(d)}
                          </span>
                          {isToday && (
                            <span style={{ fontSize: 10, color: 'var(--brand)', fontWeight: 700 }}>
                              امروز
                            </span>
                          )}
                        </div>
                        <button
                          type="button"
                          title={`زمان‌بندی پست جدید در ${faNumber(d)} ${calendarDate.month.name}`}
                          onClick={() => handleScheduleOnDate(d)}
                          style={{
                            width: 24,
                            height: 24,
                            borderRadius: 6,
                            border: '1px dashed var(--border)',
                            background: 'transparent',
                            color: 'var(--text-3)',
                            cursor: 'pointer',
                            display: 'grid',
                            placeItems: 'center',
                            fontSize: 14,
                            lineHeight: 1,
                            transition: 'all 0.15s',
                          }}
                          onMouseEnter={(e) => {
                            e.currentTarget.style.borderColor = 'var(--brand)';
                            e.currentTarget.style.color = 'var(--brand)';
                            e.currentTarget.style.background = 'var(--brand-soft)';
                          }}
                          onMouseLeave={(e) => {
                            e.currentTarget.style.borderColor = 'var(--border)';
                            e.currentTarget.style.color = 'var(--text-3)';
                            e.currentTarget.style.background = 'transparent';
                          }}
                        >
                          +
                        </button>
                      </div>

                      {/* Posts in this day */}
                      <div style={{ display: 'grid', gap: 5, flex: 1, alignContent: 'start' }}>
                        {dayPosts.slice(0, 3).map((p) => {
                          const bStyle = getPostBadgeStyle(p.state);
                          const postDateObj = getPostCalendarDate(p);
                          const timeStr = postDateObj ? postDateObj.format('HH:mm') : '';
                          return (
                            <div
                              key={p.id}
                              onClick={() => setDetailId(p.id)}
                              title={`پست: ${p.title || snippet(p.body, 40)} (${POST_STATE_FA[p.state] || p.state})`}
                              style={{
                                padding: '4px 6px',
                                borderRadius: 8,
                                border: `1px solid ${bStyle.border}`,
                                background: bStyle.bg,
                                color: bStyle.color,
                                fontSize: 11.5,
                                cursor: 'pointer',
                                display: 'flex',
                                alignItems: 'center',
                                justifyContent: 'space-between',
                                gap: 4,
                                overflow: 'hidden',
                                transition: 'transform 0.1s ease',
                              }}
                              onMouseEnter={(e) => (e.currentTarget.style.transform = 'translateY(-1px)')}
                              onMouseLeave={(e) => (e.currentTarget.style.transform = 'none')}
                            >
                              <div style={{ display: 'flex', alignItems: 'center', gap: 4, minWidth: 0, flex: 1 }}>
                                <span
                                  style={{
                                    width: 6,
                                    height: 6,
                                    borderRadius: '50%',
                                    background: bStyle.dot,
                                    flexShrink: 0,
                                  }}
                                />
                                <span
                                  style={{
                                    whiteSpace: 'nowrap',
                                    overflow: 'hidden',
                                    textOverflow: 'ellipsis',
                                    fontWeight: 600,
                                    lineHeight: 1.3,
                                  }}
                                >
                                  {p.title?.trim() || snippet(p.body, 14)}
                                </span>
                              </div>
                              {timeStr && (
                                <span style={{ fontSize: 10, opacity: 0.85, flexShrink: 0, direction: 'ltr' }}>
                                  {timeStr}
                                </span>
                              )}
                            </div>
                          );
                        })}

                        {dayPosts.length > 3 && (
                          <button
                            type="button"
                            onClick={() => setDetailId(dayPosts[3].id)}
                            style={{
                              border: 0,
                              background: 'var(--surface-2)',
                              color: 'var(--text-2)',
                              fontSize: 11,
                              fontWeight: 600,
                              borderRadius: 6,
                              padding: '2px 6px',
                              cursor: 'pointer',
                              textAlign: 'center',
                            }}
                          >
                            +{faNumber(dayPosts.length - 3)} پست دیگر…
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}

                {/* Trailing Empty Cells */}
                {Array.from({ length: trailingCells }).map((_, i) => (
                  <div
                    key={`empty-trail-${i}`}
                    style={{
                      background: 'var(--surface-2, rgba(0,0,0,0.02))',
                      borderRadius: 12,
                      border: '1px dashed var(--border)',
                      opacity: 0.35,
                      minHeight: 125,
                    }}
                  />
                ))}
              </div>
            </div>
          </div>

          {/* Calendar Status Legend */}
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 16,
              flexWrap: 'wrap',
              padding: '10px 16px',
              background: 'var(--surface)',
              borderRadius: 12,
              border: '1px solid var(--border)',
              fontSize: 12,
              color: 'var(--text-2)',
            }}
          >
            <span style={{ fontWeight: 600 }}>راهنمای وضعیت‌ها:</span>
            <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
              <span style={{ width: 8, height: 8, borderRadius: '50%', background: '#2563eb' }} />
              <span>زمان‌بندی‌شده (در صف ارسال)</span>
            </div>
            <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
              <span style={{ width: 8, height: 8, borderRadius: '50%', background: '#22c55e' }} />
              <span>منتشرشده</span>
            </div>
            <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
              <span style={{ width: 8, height: 8, borderRadius: '50%', background: '#ef4444' }} />
              <span>ناموفق یا لغوشده</span>
            </div>
            <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
              <span style={{ width: 8, height: 8, borderRadius: '50%', background: '#9ca3af' }} />
              <span>پیش‌نویس / در حال ارسال</span>
            </div>
          </div>
        </div>
      ) : items.length === 0 ? (
        <EmptyState
          icon="✉️"
          title={search || stateFilter || channelFilter ? 'پستی یافت نشد' : 'هنوز پستی نساخته‌اید'}
          description={
            search || stateFilter || channelFilter
              ? 'با این شرایط جست‌وجو، پستی پیدا نشد. عبارت یا فیلتر دیگری را امتحان کنید.'
              : 'اولین پست خود را بسازید و در کانال‌هایتان منتشر کنید.'
          }
          action={
            search || stateFilter || channelFilter ? (
              <Button variant="ghost" onClick={() => { setSearchInput(''); setStateFilter(''); setChannelFilter(''); setPage(1); }}>
                پاک کردن فیلترها
              </Button>
            ) : (
              <Link to="/dashboard/posts/new" className="btn btn-primary">ساخت پست جدید</Link>
            )
          }
        />
      ) : (
        <>
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th style={{ width: 44, textAlign: 'center' }}>
                    <input
                      type="checkbox"
                      checked={items.length > 0 && items.every((p) => selectedIds.has(p.id))}
                      onChange={(e) => {
                        if (e.target.checked) {
                          setSelectedIds(new Set(items.map((p) => p.id)));
                        } else {
                          setSelectedIds(new Set());
                        }
                      }}
                      aria-label="انتخاب همه پست‌های این صفحه"
                      style={{ width: 17, height: 17, accentColor: 'var(--brand)', cursor: 'pointer' }}
                    />
                  </th>
                  <th>پست</th>
                  <th>وضعیت</th>
                  <th>منبع</th>
                  <th>کانال‌ها</th>
                  <th>زمان انتشار/ارسال</th>
                  <th>تاریخ ایجاد</th>
                  <th style={{ textAlign: 'center' }}>اقدامات</th>
                </tr>
              </thead>
              <tbody>
                {items.map((p) => {
                  const isSelected = selectedIds.has(p.id);
                  return (
                    <tr
                      key={p.id}
                      onClick={() => setDetailId(p.id)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setDetailId(p.id); }
                      }}
                      style={{ cursor: 'pointer', background: isSelected ? 'var(--brand-soft, rgba(37,99,235,0.06))' : undefined }}
                      tabIndex={0}
                      aria-label={`مشاهده جزئیات پست ${p.title ?? 'بدون عنوان'}`}
                    >
                      <td style={{ textAlign: 'center' }} onClick={(e) => e.stopPropagation()}>
                        <input
                          type="checkbox"
                          checked={isSelected}
                          onChange={() => {
                            setSelectedIds((prev) => {
                              const next = new Set(prev);
                              if (next.has(p.id)) next.delete(p.id);
                              else next.add(p.id);
                              return next;
                            });
                          }}
                          aria-label={`انتخاب پست ${p.title ?? p.id}`}
                          style={{ width: 17, height: 17, accentColor: 'var(--brand)', cursor: 'pointer' }}
                        />
                      </td>
                      <td style={{ maxWidth: 340 }}>
                        <button type="button" onClick={(e) => { e.stopPropagation(); setDetailId(p.id); }} style={{ padding: 0, border: 0, background: 'transparent', color: 'var(--text)', font: 'inherit', fontWeight: 700, cursor: 'pointer', textAlign: 'right' }}>
                          {p.title?.trim() || 'بدون عنوان'}
                        </button>
                        <div style={{ color: 'var(--text-2)', fontSize: 12, marginTop: 2 }}>{snippet(p.body)}</div>
                      </td>
                      <td><StatusBadge state={p.state} labels={POST_STATE_FA} /></td>
                      <td><Badge tone={SOURCE_TONE[p.source] ?? 'muted'}>{faLabel(p.source, POST_SOURCE_FA)}</Badge></td>
                      <td><PlatformCounts items={p.channelSummary ?? []} channels={p.channelDetails ?? []} /></td>
                      <td style={{ whiteSpace: 'nowrap' }} title={p.scheduledAt ? `زمان‌بندی: ${faDateTime(p.scheduledAt)}` : undefined}>{postTime(p)}</td>
                      <td style={{ whiteSpace: 'nowrap' }}>{faDate(p.createdAt)}</td>
                      <td onClick={(e) => e.stopPropagation()} style={{ textAlign: 'center', whiteSpace: 'nowrap' }}>
                        <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                          {canEditScheduledPost(p) && (
                            <Button size="sm" variant="ghost" onClick={() => navigate(`/dashboard/posts/${p.id}/edit`)}>
                              ویرایش
                            </Button>
                          )}
                          <button
                            type="button"
                            title="تکثیر این پست"
                            aria-label={`تکثیر پست ${p.title ?? p.id}`}
                            onClick={() => navigate(`/dashboard/posts/new?clone=${p.id}`)}
                            style={{
                              display: 'inline-flex',
                              alignItems: 'center',
                              justifyContent: 'center',
                              width: 32,
                              height: 32,
                              borderRadius: 8,
                              border: '1px solid var(--border)',
                              background: 'var(--surface)',
                              color: 'var(--brand)',
                              cursor: 'pointer',
                              transition: 'all 0.15s ease',
                            }}
                          >
                            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                              <rect x="9" y="9" width="13" height="13" rx="2" ry="2" />
                              <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" />
                            </svg>
                          </button>
                          <button
                            type="button"
                            title="حذف پست"
                            aria-label={`حذف پست ${p.title ?? p.id}`}
                            onClick={() => {
                              setDeleteModal({
                                mode: 'single',
                                title: 'حذف پست',
                                description: `آیا از حذف پست «${p.title?.trim() || snippet(p.body, 35) || 'بدون عنوان'}» اطمینان دارید؟ تمام تاریخچه و رکوردهای ارسال آن پاکسازی خواهند شد.`,
                                singleId: p.id,
                              });
                            }}
                            style={{
                              display: 'inline-flex',
                              alignItems: 'center',
                              justifyContent: 'center',
                              width: 32,
                              height: 32,
                              borderRadius: 8,
                              border: '1px solid var(--border)',
                              background: 'var(--surface)',
                              color: 'var(--danger)',
                              cursor: 'pointer',
                              transition: 'all 0.15s ease',
                            }}
                          >
                            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                              <path d="M3 6h18M19 6v14a2 2 0 01-2 2H7a2 2 0 01-2-2V6m3 0V4a2 2 0 012-2h4a2 2 0 012 2v2M10 11v6M14 11v6" />
                            </svg>
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <Pagination page={page} pageSize={pageSize} total={total} onPage={setPage} />
        </>
      )}

      {selectedIds.size > 0 && (
        <div
          style={{
            position: 'fixed',
            bottom: 24,
            left: '50%',
            transform: 'translateX(-50%)',
            zIndex: 100,
            background: 'var(--surface)',
            border: '1.5px solid var(--brand)',
            borderRadius: 16,
            boxShadow: '0 14px 40px rgba(0,0,0,0.18)',
            padding: '10px 20px',
            display: 'flex',
            alignItems: 'center',
            gap: 16,
            backdropFilter: 'blur(12px)',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <span
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                background: 'var(--brand)',
                color: '#fff',
                borderRadius: '50%',
                width: 24,
                height: 24,
                fontSize: 12,
                fontWeight: 800,
              }}
            >
              {selectedIds.size.toLocaleString('fa-IR')}
            </span>
            <span style={{ fontSize: 13, fontWeight: 700 }}>پست انتخاب شده است</span>
          </div>
          <div style={{ height: 20, width: 1, background: 'var(--border)' }} />
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <Button
              variant="danger"
              size="sm"
              onClick={() => {
                setDeleteModal({
                  mode: 'bulk',
                  title: `حذف ${selectedIds.size.toLocaleString('fa-IR')} پست انتخاب‌شده`,
                  description: `آیا از حذف این ${selectedIds.size.toLocaleString('fa-IR')} پست اطمینان دارید؟ تمام اهداف انتشار و فایل‌های وابسته حذف خواهند شد و این عملیات غیرقابل بازگشت است.`,
                  filter: { ids: Array.from(selectedIds) },
                });
              }}
            >
              🗑️ حذف موارد انتخابی
            </Button>
            <Button variant="ghost" size="sm" onClick={() => setSelectedIds(new Set())}>
              انصراف / لغو انتخاب
            </Button>
          </div>
        </div>
      )}

      <Modal
        open={Boolean(deleteModal)}
        onClose={() => { if (!deleting) setDeleteModal(null); }}
        title={deleteModal?.title ?? 'تأیید حذف'}
      >
        <div style={{ display: 'grid', gap: 16, padding: '4px 0' }}>
          <div style={{ display: 'flex', alignItems: 'flex-start', gap: 14 }}>
            <div
              style={{
                width: 44,
                height: 44,
                borderRadius: 12,
                background: 'var(--danger-soft, #fee2e2)',
                color: 'var(--danger, #ef4444)',
                display: 'grid',
                placeItems: 'center',
                fontSize: 22,
                flexShrink: 0,
              }}
            >
              ⚠️
            </div>
            <div>
              <p style={{ margin: '0 0 8px', fontSize: 13.5, lineHeight: 1.8, color: 'var(--text)' }}>
                {deleteModal?.description}
              </p>
              <span style={{ fontSize: 12, color: 'var(--text-3)' }}>
                توجه: این عملیات بلافاصله اعمال شده و قابل بازگشت نیست.
              </span>
            </div>
          </div>
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10, marginTop: 8 }}>
            <Button
              variant="ghost"
              disabled={deleting}
              onClick={() => setDeleteModal(null)}
            >
              انصراف
            </Button>
            <Button
              variant="danger"
              loading={deleting}
              onClick={async () => {
                if (!deleteModal) return;
                setDeleting(true);
                try {
                  if (deleteModal.mode === 'single' && deleteModal.singleId) {
                    try {
                      await api.delete(`/api/v1/posts/${deleteModal.singleId}`);
                    } catch {
                      await api.post(`/api/v1/posts/${deleteModal.singleId}/delete`);
                    }
                    toast.success('پست با موفقیت حذف شد.');
                    setSelectedIds((prev) => {
                      const next = new Set(prev);
                      next.delete(deleteModal.singleId!);
                      return next;
                    });
                  } else if (deleteModal.filter) {
                    let res: { deletedCount: number };
                    try {
                      res = await api.post<{ deletedCount: number }>('/api/v1/posts/delete-bulk', deleteModal.filter);
                    } catch {
                      res = await api.post<{ deletedCount: number }>('/api/v1/posts/bulk-delete', deleteModal.filter);
                    }
                    toast.success(`${(res?.deletedCount || 0).toLocaleString('fa-IR')} پست با موفقیت پاکسازی شد.`);
                    setSelectedIds(new Set());
                  }
                  setDeleteModal(null);
                  void load();
                } catch (err) {
                  toast.error(errText(err));
                } finally {
                  setDeleting(false);
                }
              }}
            >
              بله، حذف کن
            </Button>
          </div>
        </div>
      </Modal>
      <Modal open={Boolean(detailId)} onClose={() => setDetailId('')} title={detail?.post.title?.trim() || 'جزئیات پست'} large>
        {detailLoading ? <div style={{ padding: 24, textAlign: 'center', color: 'var(--text-2)' }}>در حال دریافت جزئیات پست…</div> : detailError ? <div role="alert" style={{ padding: 14, borderRadius: 10, background: 'var(--danger-soft)', color: 'var(--danger)' }}>{detailError}</div> : detail ? <div style={{ display: 'grid', gap: 14 }}>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}><StatusBadge state={detail.post.state} labels={POST_STATE_FA} /><Badge tone={SOURCE_TONE[detail.post.source] ?? 'muted'}>{faLabel(detail.post.source, POST_SOURCE_FA)}</Badge><span style={{ color: 'var(--text-2)', fontSize: 12 }}>تاریخ ایجاد: {faDateTime(detail.post.createdAt)}</span>{detail.post.scheduledAt ? <span style={{ color: 'var(--text-2)', fontSize: 12 }}>زمان‌بندی: {faDateTime(detail.post.scheduledAt)}</span> : null}{detail.post.publishedAt ? <span style={{ color: 'var(--text-2)', fontSize: 12 }}>انتشار: {faDateTime(detail.post.publishedAt)}</span> : null}</div>
          <div style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere', lineHeight: 2, padding: 14, background: 'var(--surface-2)', borderRadius: 12 }}>{detail.post.body || 'متن خالی است.'}</div>
          <div>
            <strong style={{ fontSize: 13 }}>نتیجهٔ ارسال به کانال‌ها ({detail.targets.length})</strong>
            {detail.targets.length ? (
              <div style={{ display: 'grid', gap: 8, marginTop: 9 }}>
                {detail.targets.map((target) => (
                  <div key={target.id} style={{ display: 'grid', gridTemplateColumns: 'minmax(0,1fr) auto', gap: 8, alignItems: 'center', padding: 10, border: '1px solid var(--border)', borderRadius: 10 }}>
                    <div>
                      <strong style={{ fontSize: 12.5 }}>{target.channelTitle || target.channelRef || 'کانال'}</strong>
                      <div style={{ color: 'var(--text-2)', fontSize: 11.5, marginTop: 3 }}>
                        {PLATFORM_FA[target.platform] ?? target.platform} · تلاش: {target.attempts}
                      </div>
                      {target.errorMessage ? <div style={{ color: 'var(--danger)', fontSize: 12, marginTop: 5 }}>{target.errorMessage}</div> : null}
                      {target.sentAt ? <div style={{ color: 'var(--text-2)', fontSize: 11.5, marginTop: 3 }}>ارسال: {faDateTime(target.sentAt)}</div> : null}
                    </div>
                    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: 6 }}>
                      <Badge tone={target.state === 'SENT' || target.state === 'DELIVERED' ? 'success' : target.state === 'FAILED' ? 'danger' : 'muted'}>
                        {DELIVERY_STATE_FA[target.state] ?? target.state}
                      </Badge>
                      {(target.state === 'FAILED' || (target.state === 'CANCELLED' && detail.post.state !== 'CANCELLED')) && (
                        <Button
                          size="sm"
                          variant="soft"
                          loading={retryingTargetId === target.id}
                          onClick={(e) => {
                            e.stopPropagation();
                            void handleRetryTarget(target.id);
                          }}
                          style={{ padding: '3px 8px', fontSize: 11 }}
                        >
                          تلاش مجدد
                        </Button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            ) : <p style={{ color: 'var(--text-2)', fontSize: 12.5 }}>برای این پست مقصدی ثبت نشده است.</p>}
          </div>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
            {detail.targets.some((t) => t.state === 'FAILED' || (t.state === 'CANCELLED' && detail.post.state !== 'CANCELLED')) && (
              <Button size="sm" variant="primary" loading={retryingAll} onClick={handleRetryAllFailed}>
                ⚡ تلاش مجدد همهٔ کانال‌های ناموفق
              </Button>
            )}
            <Button size="sm" onClick={() => { const id = detailId; setDetailId(''); navigate(`/dashboard/posts/${id}`); }}>نمایش صفحهٔ کامل</Button>
            <Button size="sm" variant="soft" onClick={() => { const id = detailId; setDetailId(''); navigate(`/dashboard/posts/new?clone=${id}`); }}>✨ تکثیر این پست</Button>
            <Button size="sm" variant="ghost" onClick={() => setDetailId('')}>بستن</Button>
          </div>
        </div> : null}
      </Modal>
    </div>
  );
}
