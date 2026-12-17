import { useCallback, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { api, ApiRequestError } from '../../lib/api';
import { deliveryErrorGuide } from '../../lib/deliveryErrors';
import { Badge, Button, Card, ConfirmDialog, EmptyState, PageLoading, StatusBadge } from '../../components/ui';
import { useToast } from '../../lib/toast';
import { faDateTime, faDigits, faLabel, faRelative, DELIVERY_STATE_FA, EVENT_TYPE_FA, PLATFORM_FA, POST_SOURCE_FA, POST_STATE_FA } from '../../lib/format';

interface PostMediaDto {
  id: string;
  filename: string;
  mime: string;
  sizeBytes: number;
}

interface PostFullDto {
  id: string;
  title: string | null;
  body: string;
  state: string;
  source: string;
  scheduledAt: string | null;
  publishedAt: string | null;
  createdAt: string;
  mediaId: string | null;
  mediaIds?: string[] | null;
}

interface PostAnalyticsDto {
  days: number;
  postId: string;
  events: Array<{ eventType: string; platform: string | null; count: number; value: number }>;
  deliveries: { total: number; attempts: number; sent: number; failed: number; successRate: number | null; targets: Array<{ id: string; platform: string; channelTitle: string; channelRef: string; state: string; attempts: number; errorCode: string | null; errorMessage: string | null; analytics: { started: number; sent: number; failed: number; lastAt: string | null } }> };
}

interface TargetViewDto {
  id: string;
  channelId: string;
  state: string;
  attempts: number;
  providerMessageId: string | null;
  errorCode: string | null;
  errorMessage: string | null;
  sentAt: string | null;
  nextRetryAt: string | null;
  platform: string;
  channelTitle: string;
  channelRef: string;
}

function errText(e: unknown): string {
  if (e instanceof ApiRequestError) return e.message;
  return 'خطای غیرمنتظره رخ داد. دوباره تلاش کنید.';
}

export default function PostDetail() {
  const { id } = useParams<{ id: string }>();
  const toast = useToast();
  const [post, setPost] = useState<PostFullDto | null>(null);
  const [targets, setTargets] = useState<TargetViewDto[]>([]);
  const [loading, setLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);
  const [busyTargetId, setBusyTargetId] = useState('');
  const [cancelOpen, setCancelOpen] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  // P1-2: future occurrences of the recurring series this post belongs to
  const [recurrenceInstances, setRecurrenceInstances] = useState<Array<{ id: string; state: string; scheduledAt: string | null; recurrenceIndex: number | null }>>([]);
  const [cancellingRecurrence, setCancellingRecurrence] = useState(false);
  const [recurrenceCancelOpen, setRecurrenceCancelOpen] = useState(false);
  const [mediaItems, setMediaItems] = useState<PostMediaDto[]>([]);
  const [mediaUrls, setMediaUrls] = useState<Record<string, string>>({});
  const [analytics, setAnalytics] = useState<PostAnalyticsDto | null>(null);

  const load = useCallback(async (silent = false) => {
    if (!id) return;
    if (!silent) setLoading(true);
    try {
      const data = await api.get<{
        post: PostFullDto;
        targets: TargetViewDto[];
        media?: PostMediaDto | null;
        mediaItems?: PostMediaDto[];
      }>(`/api/v1/posts/${id}`);
      setPost(data.post);
      const nextMediaItems = data.mediaItems?.length ? data.mediaItems : data.media ? [data.media] : [];
      setMediaItems((current) => (
        current.length === nextMediaItems.length &&
        current.every((item, index) => {
          const next = nextMediaItems[index];
          return next && item.id === next.id && item.filename === next.filename && item.mime === next.mime && item.sizeBytes === next.sizeBytes;
        })
          ? current
          : nextMediaItems
      ));
      setTargets(data.targets ?? []);
      setNotFound(false);
    } catch (e) {
      if (e instanceof ApiRequestError && e.status === 404) {
        if (!silent) setNotFound(true);
      }
      else if (!silent) toast.error(errText(e));
    } finally {
      if (!silent) setLoading(false);
    }
  }, [id, toast]);

  const loadAnalytics = useCallback(async () => {
    if (!id) return;
    try {
      const data = await api.get<PostAnalyticsDto>(`/api/v1/analytics/posts/${id}?days=30`);
      setAnalytics(data);
    } catch {
      setAnalytics(null);
    }
  }, [id]);

  useEffect(() => {
    let alive = true;
    setMediaUrls({});
    void Promise.all(mediaItems.filter((item) => item.mime.startsWith('image/')).map(async (item) => {
      try {
        const access = await api.get<{ url: string }>(`/api/v1/media/${item.id}/token`);
        return [item.id, access.url] as const;
      } catch {
        return null;
      }
    })).then((entries) => {
      if (alive) setMediaUrls(Object.fromEntries(entries.filter((entry): entry is readonly [string, string] => entry !== null)));
    });
    return () => { alive = false; };
  }, [mediaItems]);

  useEffect(() => {
    void load();
    void loadAnalytics();
  }, [load, loadAnalytics]);

  useEffect(() => {
    if (!id || !post) return;
    const activeStates = new Set(['QUEUED', 'PUBLISHING']);
    const hasPendingTarget = targets.some((t) => ['PENDING', 'PROCESSING', 'RETRYING'].includes(t.state));
    const isScheduled = post.state === 'SCHEDULED';
    if (!activeStates.has(post.state) && !hasPendingTarget && !isScheduled) return;
    const intervalMs = isScheduled && !hasPendingTarget ? 15000 : 4000;
    const timer = window.setInterval(() => { void load(true); }, intervalMs);
    return () => window.clearInterval(timer);
  }, [id, post?.state, targets, load]);

  useEffect(() => {
    if (!id || !post) return;
    const liveStates = new Set(['SCHEDULED', 'QUEUED', 'PUBLISHING', 'PARTIAL']);
    if (!liveStates.has(post.state)) return;
    let stopped = false;
    let timer: number | null = null;

    const poll = async () => {
      try {
        const data = await api.get<{ post: PostFullDto; targets: TargetViewDto[] }>(`/api/v1/posts/${id}`);
        if (stopped) return;
        setPost(data.post);
        setTargets(data.targets ?? []);
        if (liveStates.has(data.post.state)) {
          timer = window.setTimeout(() => void poll(), 5_000);
        }
      } catch {
        if (!stopped) timer = window.setTimeout(() => void poll(), 10_000);
      }
    };

    timer = window.setTimeout(() => void poll(), 5_000);
    return () => {
      stopped = true;
      if (timer !== null) window.clearTimeout(timer);
    };
  }, [id, post?.state]);

  const retryTarget = async (targetId: string) => {
    setBusyTargetId(targetId);
    try {
      await api.post(`/api/v1/posts/targets/${targetId}/retry`);
      toast.success('ارسال مجدد در صف قرار گرفت.');
      await load();
    } catch (e) {
      toast.error(errText(e));
    } finally {
      setBusyTargetId('');
    }
  };

  const cancelPost = async () => {
    if (!id) return;
    setCancelling(true);
    try {
      await api.post(`/api/v1/posts/${id}/cancel`);
      toast.success('پست لغو شد.');
      setCancelOpen(false);
      await load();
    } catch (e) {
      toast.error(errText(e));
    } finally {
      setCancelling(false);
    }
  };

  const loadRecurrenceInstances = useCallback(async () => {
    if (!id) return;
    try {
      const d = await api.get<{ instances: typeof recurrenceInstances }>(`/api/v1/posts/${id}/recurrence-instances`);
      setRecurrenceInstances(d.instances ?? []);
    } catch {
      setRecurrenceInstances([]);
    }
  }, [id]);

  useEffect(() => {
    void loadRecurrenceInstances();
  }, [loadRecurrenceInstances, post?.state]);

  const cancelRecurrenceFuture = async () => {
    if (!id) return;
    setCancellingRecurrence(true);
    try {
      const d = await api.post<{ cancelled: number }>(`/api/v1/posts/${id}/recurrence-cancel-future`, {});
      toast.success(d.cancelled > 0 ? `${faDigits(d.cancelled)} نوبت آیندهٔ این برنامه لغو شد.` : 'نوبت آینده‌ای برای لغو وجود نداشت.');
      setRecurrenceCancelOpen(false);
      await load();
      await loadRecurrenceInstances();
    } catch (e) {
      toast.error(errText(e));
    } finally {
      setCancellingRecurrence(false);
    }
  };

  if (loading) return <PageLoading />;

  if (notFound || !post) {
    return (
      <EmptyState
        icon="🔍"
        title="پست یافت نشد"
        description="این پست وجود ندارد یا به حساب شما تعلق ندارد."
        action={<Link to="/dashboard/posts" className="btn btn-primary">بازگشت به فهرست پست‌ها</Link>}
      />
    );
  }

  const cancellable = post.state === 'SCHEDULED' || post.state === 'QUEUED';

  return (
    <div style={{ display: 'grid', gap: 18 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
        <div>
          <Link to="/dashboard/posts" style={{ fontSize: 12.5 }}>← بازگشت به پست‌ها</Link>
          <h1 style={{ fontSize: 20, fontWeight: 800, margin: '6px 0 0' }}>{post.title?.trim() || 'پست بدون عنوان'}</h1>
        </div>
        <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
          <StatusBadge state={post.state} labels={POST_STATE_FA} />
          <Badge tone="brand">{faLabel(post.source, POST_SOURCE_FA)}</Badge>
          {cancellable && (
            <Button variant="ghost" size="sm" onClick={() => setCancelOpen(true)}>لغو پست</Button>
          )}
        </div>
      </div>

      <Card pad="lg">
        <div style={{ display: 'grid', gap: 8, fontSize: 13, color: 'var(--text-2)', marginBottom: 14, gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))' }}>
          <div>تاریخ ایجاد: <strong style={{ color: 'var(--text)' }}>{faDateTime(post.createdAt)}</strong></div>
          {post.scheduledAt && (
            <div>زمان‌بندی انتشار: <strong style={{ color: 'var(--text)' }}>{faDateTime(post.scheduledAt)}</strong></div>
          )}
          {post.publishedAt && (
            <div>زمان انتشار: <strong style={{ color: 'var(--text)' }}>{faDateTime(post.publishedAt)}</strong></div>
          )}
        </div>

        <div style={{ whiteSpace: 'pre-wrap', fontSize: 14, lineHeight: 2, borderTop: '1px solid var(--border)', paddingTop: 14 }}>
          {post.body}
        </div>

        {recurrenceInstances.length > 0 && (
          <div style={{ marginTop: 14, paddingTop: 12, borderTop: '1px solid var(--border)', display: 'grid', gap: 8 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
              <div style={{ fontSize: 13, fontWeight: 700 }}>نوبت‌های آیندهٔ این برنامهٔ هفتگی ({faDigits(recurrenceInstances.length)})</div>
              <Button size="sm" variant="ghost" loading={cancellingRecurrence} onClick={() => setRecurrenceCancelOpen(true)}>لغو همهٔ نوبت‌های آینده</Button>
            </div>
            <ul style={{ margin: 0, paddingInlineStart: 20, fontSize: 12.5, color: 'var(--text-2)', lineHeight: 1.9 }}>
              {recurrenceInstances.map((instance) => (
                <li key={instance.id}>
                  {instance.scheduledAt ? faDateTime(instance.scheduledAt) : '—'}
                  {' — '}
                  <Link to={`/dashboard/posts/${instance.id}`}>مشاهده و لغو تک‌نوبت</Link>
                </li>
              ))}
            </ul>
          </div>
        )}

        {(mediaItems.length > 0 || post.mediaId) && (
          <div style={{ marginTop: 14, paddingTop: 12, borderTop: '1px solid var(--border)', display: 'grid', gap: 10 }}>
            <div style={{ fontSize: 13, color: 'var(--text-2)' }}>
              {faDigits(mediaItems.length || (post.mediaIds?.length ?? 0) || 1)} رسانه به این پست پیوست شده است.
            </div>
            {mediaItems.length > 0 && (
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(125px, 1fr))', gap: 10 }}>
                {mediaItems.map((item) => (
                  <div key={item.id} style={{ minWidth: 0, border: '1px solid var(--border)', borderRadius: 10, padding: 8, display: 'grid', gap: 6 }}>
                    {mediaUrls[item.id] ? (
                      <img src={mediaUrls[item.id]} alt={item.filename} style={{ width: '100%', height: 96, objectFit: 'cover', borderRadius: 6 }} />
                    ) : (
                      <div style={{ height: 96, display: 'grid', placeItems: 'center', background: 'var(--surface-2)', borderRadius: 6, color: 'var(--text-2)', fontSize: 12 }}>
                        {item.mime === 'video/mp4' ? 'ویدیو' : 'پیش‌نمایش در دسترس نیست'}
                      </div>
                    )}
                    <span dir="ltr" style={{ fontSize: 12, overflowWrap: 'anywhere' }}>{item.filename}</span>
                    {mediaUrls[item.id] && <a href={mediaUrls[item.id]} target="_blank" rel="noreferrer" style={{ fontSize: 12 }}>مشاهده رسانه</a>}
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </Card>

      <Card pad="lg">
        <h3 style={{ margin: '0 0 12px', fontSize: 15, fontWeight: 700 }}>
          وضعیت ارسال به کانال‌ها ({faDigits(targets.length)})
        </h3>
        {targets.length === 0 ? (
          <p style={{ color: 'var(--text-2)', fontSize: 13.5, margin: 0 }}>این پست هنوز برای هیچ کانالی ارسال نشده است.</p>
        ) : (
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>کانال</th>
                  <th>وضعیت</th>
                  <th>تلاش‌ها</th>
                  <th>زمان ارسال</th>
                  <th>عملیات</th>
                </tr>
              </thead>
              <tbody>
                {targets.map((t) => (
                  <tr key={t.id}>
                    <td>
                      <div style={{ fontWeight: 600 }}>{t.channelTitle}</div>
                      <div style={{ fontSize: 12, color: 'var(--text-2)' }}>
                        {faLabel(t.platform, PLATFORM_FA)} — <span dir="ltr">{t.channelRef}</span>
                      </div>
                      {t.errorMessage && (() => {
                        const guide = deliveryErrorGuide(t.errorCode);
                        return (
                          <div style={{ marginTop: 3, fontSize: 12, display: 'grid', gap: 3 }}>
                            <div style={{ color: 'var(--danger)', fontWeight: 600 }}>
                              {guide ? `${guide.title}:` : 'دلیل:'} {t.errorMessage}
                            </div>
                            {guide && (
                              <div style={{ color: 'var(--text-2)', background: 'var(--surface-2)', border: '1px solid var(--border)', borderRadius: 8, padding: '6px 9px', lineHeight: 1.8 }}>
                                <strong>چه کنم؟</strong> {guide.guidance}
                              </div>
                            )}
                          </div>
                        );
                      })()}
                    </td>
                    <td><StatusBadge state={t.state} labels={DELIVERY_STATE_FA} /></td>
                    <td>{faDigits(t.attempts)}</td>
                    <td style={{ whiteSpace: 'nowrap' }}>
                      {t.sentAt
                        ? faRelative(t.sentAt)
                        : t.nextRetryAt
                          ? new Date(t.nextRetryAt).getTime() > Date.now()
                            ? `تلاش بعدی: ${faRelative(t.nextRetryAt)}`
                            : 'موعد تلاش مجدد گذشته است؛ سامانه در حال بازیابی خودکار است.'
                          : '—'}
                    </td>
                    <td>
                      {(t.state === 'FAILED' || (t.state === 'CANCELLED' && post.state !== 'CANCELLED')) && (
                        <Button size="sm" variant="soft" loading={busyTargetId === t.id} onClick={() => void retryTarget(t.id)}>
                          تلاش مجدد
                        </Button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      {analytics?.deliveries && (
        <Card pad="lg">
          <div className="adm-card-head"><strong>تحلیل ارسال به تفکیک کانال</strong><span className="adm-card-head__meta">{analytics.deliveries.successRate != null ? `نرخ موفقیت: ${faDigits(analytics.deliveries.successRate)}٪` : 'بدون نتیجه کافی'}</span></div>
          {analytics.deliveries.targets.length === 0 ? (
            <p style={{ margin: 0, color: 'var(--text-2)', fontSize: 13 }}>برای این پست هنوز مقصدی ثبت نشده است.</p>
          ) : (
            <div className="table-wrap">
              <table className="table">
                <thead><tr><th>کانال</th><th>پلتفرم</th><th>تلاش</th><th>موفق</th><th>ناموفق</th></tr></thead>
                <tbody>{analytics.deliveries.targets.map((t) => (
                  <tr key={`analytics-${t.id}`}>
                    <td><strong>{t.channelTitle}</strong><div style={{ fontSize: 12, color: 'var(--text-2)' }} dir="ltr">{t.channelRef}</div></td>
                    <td>{faLabel(t.platform, PLATFORM_FA)}</td>
                    <td>{faDigits(t.analytics.started || t.attempts)}</td>
                    <td>{faDigits(t.analytics.sent)}</td>
                    <td>{faDigits(t.analytics.failed)}</td>
                  </tr>
                ))}</tbody>
              </table>
            </div>
          )}
        </Card>
      )}

      <Card pad="lg">
        <h3 style={{ margin: '0 0 12px', fontSize: 15, fontWeight: 700 }}>تحلیل همین پست · ۳۰ روز اخیر</h3>
        {!analytics || analytics.events.length === 0 ? (
          <p style={{ color: 'var(--text-2)', fontSize: 13.5, margin: 0 }}>رویداد تحلیلی ثبت نشده است.</p>
        ) : (
          <div className="table-wrap">
            <table className="table">
              <thead><tr><th>رویداد</th><th>پلتفرم</th><th>تعداد</th></tr></thead>
              <tbody>
                {analytics.events.map((row) => (
                  <tr key={`${row.eventType}-${row.platform ?? 'all'}`}><td>{faLabel(row.eventType, EVENT_TYPE_FA)}</td><td>{faLabel(row.platform, PLATFORM_FA, 'همه')}</td><td>{faDigits(row.count)}</td></tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <ConfirmDialog
        open={cancelOpen}
        onClose={() => setCancelOpen(false)}
        onConfirm={() => void cancelPost()}
        busy={cancelling}
        danger
        title="لغو انتشار پست"
        message="آیا از لغو این پست مطمئن هستید؟ ارسال به کانال‌هایی که هنوز ارسال نشده‌اند متوقف می‌شود."
      />

      <ConfirmDialog
        open={recurrenceCancelOpen}
        onClose={() => setRecurrenceCancelOpen(false)}
        onConfirm={() => void cancelRecurrenceFuture()}
        busy={cancellingRecurrence}
        danger
        title="لغو نوبت‌های آیندهٔ برنامه هفتگی"
        message={`آیا از لغو ${faDigits(recurrenceInstances.length)} نوبت آیندهٔ این برنامه مطمئن هستید؟ نوبت جاری و نوبت‌های منتشرشده دست‌نخورده می‌مانند.`}
      />
    </div>
  );
}
