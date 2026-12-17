import { useEffect, useMemo, useState } from 'react';
import { api } from '../../lib/api';
import { Badge, Button, Card, EmptyState, Input, Modal, PageLoading, Pagination } from '../../components/ui';
import { faDateTime, faNumber } from '../../lib/format';
import { useToast } from '../../lib/toast';
import { PAGE_SIZE, errText, type AuditRow } from './shared';

function toneForAction(action: string): 'danger' | 'warning' | 'success' | 'info' | 'muted' {
  if (/حذف|رد|لغو|خطا|مسدود/.test(action)) return 'danger';
  if (/تغییر|ویرایش|به‌روزرسانی|بروزرسانی/.test(action)) return 'warning';
  if (/ایجاد|افزودن|اتصال|موفق|فعال/.test(action)) return 'success';
  if (/ورود|مشاهده|گزارش/.test(action)) return 'info';
  return 'muted';
}

function glyphForAction(action: string): string {
  if (/حذف|رد|لغو/.test(action)) return '×';
  if (/ورود/.test(action)) return '↪';
  if (/اتصال/.test(action)) return '⌁';
  if (/پرداخت|مالی/.test(action)) return '₺';
  if (/قالب/.test(action)) return '▤';
  if (/کانال|ربات/.test(action)) return '◉';
  if (/تنظیم|ویرایش|تغییر|به‌روزرسانی|بروزرسانی/.test(action)) return '✦';
  return '•';
}

function exportLogsToCsv(rows: AuditRow[]) {
  if (!rows || rows.length === 0) return;
  const headers = ['شناسه', 'کاربر/عامل', 'نقش', 'عملیات', 'موضوع', 'جزئیات موضوع', 'تاریخ و زمان'];
  const csvRows = [headers.join(',')];

  for (const r of rows) {
    const values = [
      `"${(r.id || '').replace(/"/g, '""')}"`,
      `"${(r.actorLabel || '').replace(/"/g, '""')}"`,
      `"${(r.actorRoleFa || '').replace(/"/g, '""')}"`,
      `"${(r.actionFa || '').replace(/"/g, '""')}"`,
      `"${(r.subjectTypeFa || '').replace(/"/g, '""')}"`,
      `"${(r.subjectLabel || '').replace(/"/g, '""')}"`,
      `"${r.createdAt ? faDateTime(r.createdAt) : ''}"`,
    ];
    csvRows.push(values.join(','));
  }

  const csvContent = '\uFEFF' + csvRows.join('\r\n');
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.setAttribute('href', url);
  link.setAttribute('download', `audit_logs_${new Date().toISOString().slice(0, 10)}.csv`);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export default function AdminLogs() {
  const toast = useToast();
  const [items, setItems] = useState<AuditRow[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [query, setQuery] = useState('');
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [showPruneMenu, setShowPruneMenu] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [deleteModal, setDeleteModal] = useState<{
    mode: 'single' | 'bulk' | 'prune';
    title: string;
    description: string;
    singleId?: string;
    filter?: { ids?: string[]; all?: boolean; olderThanDays?: number };
  } | null>(null);

  const load = async (nextPage: number) => {
    setLoading(true);
    try {
      const data = await api.get<{ items?: AuditRow[]; total?: number; page?: number }>(`/api/v1/admin/audit-logs?page=${nextPage}&pageSize=${PAGE_SIZE}`);
      setItems(data.items ?? []);
      setTotal(Number(data.total ?? 0));
      setPage(Number(data.page ?? nextPage));
    } catch (error) {
      toast.error(errText(error, 'دریافت گزارش رویداد ناموفق بود.'));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { void load(page); }, [page]);

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return items;
    return items.filter((audit) =>
      `${audit.actionFa ?? ''} ${audit.actorLabel ?? ''} ${audit.subjectTypeFa ?? ''} ${audit.subjectLabel ?? ''}`.toLowerCase().includes(q),
    );
  }, [items, query]);

  const admins = visible.filter((row) => row.actorRoleFa === 'مدیر ارشد' || row.actorRoleFa === 'پشتیبانی').length;
  const systems = visible.filter((row) => row.actorRoleFa === 'سامانه').length;
  const failures = visible.filter((row) => /حذف|رد|لغو|خطا|مسدود/.test(row.actionFa ?? '')).length;
  const latest = visible[0]?.createdAt ? faDateTime(visible[0].createdAt) : '—';

  return (
    <div className="adm-logs-page">
      <header className="adm-page-head adm-logs-hero">
        <div>
          <span className="adm-logs-eyebrow">AUDIT &amp; SECURITY</span>
          <h2>گزارش رویداد</h2>
          <p>خط زمانی دقیق عملیات مدیریتی، فعالیت سامانه و تغییرات حساس برای ممیزی و رهگیری سریع.</p>
        </div>
        <div className="adm-logs-hero-status"><span className="adm-logs-live-dot" /><div><strong>ثبت رویداد فعال</strong><small>آخرین رویداد: {latest}</small></div></div>
      </header>

      <section className="adm-logs-kpis" aria-label="خلاصه گزارش رویداد">
        <Card className="adm-logs-kpi"><span>کل رویدادهای صفحه</span><strong>{faNumber(visible.length)}</strong><small>از {faNumber(total)} رویداد</small></Card>
        <Card className="adm-logs-kpi adm-logs-kpi--admin"><span>مدیر و پشتیبانی</span><strong>{faNumber(admins)}</strong><small>عملیات انسانی</small></Card>
        <Card className="adm-logs-kpi adm-logs-kpi--system"><span>سامانه</span><strong>{faNumber(systems)}</strong><small>رویداد خودکار</small></Card>
        <Card className="adm-logs-kpi adm-logs-kpi--danger"><span>رویداد حساس</span><strong>{faNumber(failures)}</strong><small>نیازمند توجه</small></Card>
      </section>

      <Card className="adm-logs-shell">
        <div className="adm-logs-toolbar" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
            <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, cursor: 'pointer', fontSize: 13, userSelect: 'none' }}>
              <input
                type="checkbox"
                checked={visible.length > 0 && visible.every((item) => selectedIds.has(item.id))}
                onChange={(e) => {
                  if (e.target.checked) setSelectedIds(new Set(visible.map((i) => i.id)));
                  else setSelectedIds(new Set());
                }}
                style={{ width: 16, height: 16, accentColor: 'var(--brand)', cursor: 'pointer' }}
              />
              <span style={{ fontWeight: 600 }}>انتخاب همه</span>
            </label>
            <div style={{ height: 18, width: 1, background: 'var(--border)' }} />
            <div><strong>خط زمانی فعالیت</strong><span style={{ marginRight: 8, fontSize: 12, color: 'var(--text-3)' }}>آخرین رویدادها به‌ترتیب زمان</span></div>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
            <Button
              variant="ghost"
              size="sm"
              onClick={() => exportLogsToCsv(visible)}
              style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}
              title="دریافت خروجی اکسل/CSV از گزارش‌های ممیزی"
            >
              <span>📥 خروجی اکسل</span>
            </Button>
            <div style={{ position: 'relative' }}>
              <Button
                variant="ghost"
                size="sm"
                onClick={() => setShowPruneMenu((prev) => !prev)}
                style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}
              >
                <span>🧹 پاکسازی گزارشات</span>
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
                        title: 'پاکسازی گزارشات قدیمی‌تر از ۳۰ روز',
                        description: 'تمام رویدادها و گزارش‌های ممیزی سامانه که بیش از ۳۰ روز پیش ثبت شده‌اند حذف خواهند شد.',
                        filter: { olderThanDays: 30 },
                      });
                    }}
                    style={{ textAlign: 'right', padding: '9px 12px', border: 0, background: 'transparent', borderRadius: 8, cursor: 'pointer', fontSize: 12.5, color: 'var(--text)', display: 'flex', alignItems: 'center', gap: 8, fontFamily: 'inherit' }}
                  >
                    <span>📅</span>
                    <span>پاکسازی رویدادهای بیش از ۳۰ روز گذشته</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setShowPruneMenu(false);
                      setDeleteModal({
                        mode: 'prune',
                        title: 'پاکسازی گزارشات قدیمی‌تر از ۶۰ روز',
                        description: 'تمام رویدادهای ممیزی ثبت‌شده در بیش از ۲ ماه گذشته پاکسازی خواهند شد.',
                        filter: { olderThanDays: 60 },
                      });
                    }}
                    style={{ textAlign: 'right', padding: '9px 12px', border: 0, background: 'transparent', borderRadius: 8, cursor: 'pointer', fontSize: 12.5, color: 'var(--text)', display: 'flex', alignItems: 'center', gap: 8, fontFamily: 'inherit' }}
                  >
                    <span>🗓️</span>
                    <span>پاکسازی رویدادهای بیش از ۶۰ روز گذشته</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setShowPruneMenu(false);
                      setDeleteModal({
                        mode: 'prune',
                        title: 'پاکسازی گزارشات قدیمی‌تر از ۹۰ روز',
                        description: 'تمام رویدادهای ممیزی ثبت‌شده در بیش از ۳ ماه گذشته پاکسازی خواهند شد.',
                        filter: { olderThanDays: 90 },
                      });
                    }}
                    style={{ textAlign: 'right', padding: '9px 12px', border: 0, background: 'transparent', borderRadius: 8, cursor: 'pointer', fontSize: 12.5, color: 'var(--text)', display: 'flex', alignItems: 'center', gap: 8, fontFamily: 'inherit' }}
                  >
                    <span>📆</span>
                    <span>پاکسازی رویدادهای بیش از ۹۰ روز گذشته</span>
                  </button>
                  <div style={{ height: 1, background: 'var(--border)', margin: '4px 0' }} />
                  <button
                    type="button"
                    onClick={() => {
                      setShowPruneMenu(false);
                      setDeleteModal({
                        mode: 'prune',
                        title: 'پاکسازی کامل تمام گزارشات سامانه',
                        description: 'توجه ویژه: تمام تاریخچه و رکوردهای ممیزی و رویدادهای سیستمی به‌طور کامل پاکسازی خواهد شد. این اقدام غیرقابل بازگشت است.',
                        filter: { all: true },
                      });
                    }}
                    style={{ textAlign: 'right', padding: '9px 12px', border: 0, background: 'transparent', borderRadius: 8, cursor: 'pointer', fontSize: 12.5, color: 'var(--danger)', fontWeight: 700, display: 'flex', alignItems: 'center', gap: 8, fontFamily: 'inherit' }}
                  >
                    <span>⚠️</span>
                    <span>پاکسازی کامل تمام گزارشات سامانه</span>
                  </button>
                </div>
              )}
            </div>
            <Input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="جست‌وجوی اقدام، کاربر یا موضوع…" aria-label="جست‌وجوی گزارش رویداد" style={{ minWidth: 220 }} />
          </div>
        </div>

        {loading ? <PageLoading /> : visible.length === 0 ? (
          <EmptyState icon="⌁" title="رویدادی پیدا نشد" description="عبارت جست‌وجو را تغییر دهید یا با ثبت فعالیت جدید، گزارش را بررسی کنید." />
        ) : (
          <div className="adm-logs-timeline">
            {visible.map((audit, index) => {
              const action = audit.actionFa || 'رویداد سامانه';
              const tone = toneForAction(action);
              const actor = audit.actorLabel || 'سامانه';
              const role = audit.actorRoleFa || 'سامانه';
              const subject = audit.subjectTypeFa || '—';
              const subjectLabel = audit.subjectLabel && audit.subjectLabel !== '—' ? audit.subjectLabel : '';
              const isSelected = selectedIds.has(audit.id);
              return (
                <article
                  key={audit.id}
                  className={`adm-logs-event adm-logs-event--${tone}`}
                  style={{
                    background: isSelected ? 'var(--brand-soft, rgba(37,99,235,0.06))' : undefined,
                    borderRadius: 12,
                    position: 'relative',
                    transition: 'background 0.15s ease',
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', position: 'absolute', top: 12, left: 12, gap: 8, zIndex: 2 }}>
                    <button
                      type="button"
                      title="حذف این رویداد"
                      aria-label="حذف این رویداد"
                      onClick={() => {
                        setDeleteModal({
                          mode: 'single',
                          title: 'حذف گزارش رویداد',
                          description: `آیا از حذف رویداد «${action}» اطمینان دارید؟`,
                          singleId: audit.id,
                        });
                      }}
                      style={{
                        border: '1px solid var(--border)',
                        background: 'var(--surface)',
                        color: 'var(--danger)',
                        cursor: 'pointer',
                        padding: 5,
                        borderRadius: 6,
                        display: 'inline-flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                      }}
                    >
                      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                        <path d="M3 6h18M19 6v14a2 2 0 01-2 2H7a2 2 0 01-2-2V6m3 0V4a2 2 0 012-2h4a2 2 0 012 2v2M10 11v6M14 11v6" />
                      </svg>
                    </button>
                    <input
                      type="checkbox"
                      checked={isSelected}
                      onChange={() => {
                        setSelectedIds((prev) => {
                          const next = new Set(prev);
                          if (next.has(audit.id)) next.delete(audit.id);
                          else next.add(audit.id);
                          return next;
                        });
                      }}
                      aria-label={`انتخاب گزارش ${action}`}
                      style={{ width: 16, height: 16, accentColor: 'var(--brand)', cursor: 'pointer' }}
                    />
                  </div>
                  <div className="adm-logs-event__rail" aria-hidden="true"><span>{glyphForAction(action)}</span>{index < visible.length - 1 ? <i /> : null}</div>
                  <div className="adm-logs-event__body">
                    <div className="adm-logs-event__head">
                      <div><strong>{action}</strong><span>{subject}{subjectLabel ? ` · ${subjectLabel}` : ''}</span></div>
                      <time style={{ marginLeft: 64 }}>{faDateTime(audit.createdAt)}</time>
                    </div>
                    <div className="adm-logs-event__meta">
                      <span className="adm-logs-actor">{actor}</span>
                      <Badge tone={role === 'مدیر ارشد' || role === 'پشتیبانی' ? 'brand' : role === 'سامانه' ? 'info' : 'muted'}>{role}</Badge>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        )}
        <Pagination page={page} pageSize={PAGE_SIZE} total={total} onPage={setPage} />
      </Card>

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
            <span style={{ fontSize: 13, fontWeight: 700 }}>گزارش انتخاب شده است</span>
          </div>
          <div style={{ height: 20, width: 1, background: 'var(--border)' }} />
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <Button
              variant="danger"
              size="sm"
              onClick={() => {
                setDeleteModal({
                  mode: 'bulk',
                  title: `حذف ${selectedIds.size.toLocaleString('fa-IR')} گزارش انتخاب‌شده`,
                  description: `آیا از حذف این ${selectedIds.size.toLocaleString('fa-IR')} گزارش اطمینان دارید؟ این عملیات قابل بازگشت نیست.`,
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
                توجه: این عملیات فوراً در پایگاه‌داده اعمال شده و غیرقابل بازگشت است.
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
                      await api.delete(`/api/v1/admin/audit-logs/${deleteModal.singleId}`);
                    } catch {
                      await api.post(`/api/v1/admin/audit-logs/${deleteModal.singleId}/delete`);
                    }
                    toast.success('گزارش رویداد با موفقیت حذف شد.');
                    setSelectedIds((prev) => {
                      const next = new Set(prev);
                      next.delete(deleteModal.singleId!);
                      return next;
                    });
                  } else if (deleteModal.filter) {
                    let res: { deletedCount: number };
                    try {
                      res = await api.post<{ deletedCount: number }>('/api/v1/admin/audit-logs/delete-bulk', deleteModal.filter);
                    } catch {
                      res = await api.post<{ deletedCount: number }>('/api/v1/admin/audit-logs/bulk-delete', deleteModal.filter);
                    }
                    toast.success(`${(res?.deletedCount || 0).toLocaleString('fa-IR')} گزارش با موفقیت پاکسازی شد.`);
                    setSelectedIds(new Set());
                  }
                  setDeleteModal(null);
                  void load(page);
                } catch (err) {
                  toast.error(errText(err, 'حذف گزارش‌ها ناموفق بود.'));
                } finally {
                  setDeleting(false);
                }
              }}
            >
              بله، پاکسازی کن
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
