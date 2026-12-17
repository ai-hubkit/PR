import { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import {
  api,
  ApiRequestError,
  getCsrfToken,
  type ApiError,
  type ChannelDto,
} from '../../lib/api';
import { Button, Card, EmptyState, Field, Input, Modal, PageLoading, Select, Spinner } from '../../components/ui';
import { ContentComposerTextarea } from '../../components/ContentComposerTextarea';
import { JalaliDateTimePicker } from '../../components/JalaliDateTimePicker';
import { useToast } from '../../lib/toast';
import { faDigits, faNumber, PLATFORM_FA } from '../../lib/format';
import { ChannelButtonEditor } from '../../components/ChannelButtonEditor';
import { ChannelFooterEditor } from '../../components/ChannelFooterEditor';
import { PlatformBadge } from '../../components/PlatformBadge';
import { WebsiteContentPicker, type WebsiteDraftItem } from '../../components/WebsiteContentPicker';
import { buttonTargetPreview, normalizeButtonTarget, type ButtonRow } from '../../lib/channelButtons';

const POST_TEMPLATES = [
  {
    id: 'sale',
    icon: '🏷️',
    title: 'پیشنهاد شگفت‌انگیز و تخفیف ویژه',
    desc: 'مناسب معرفی حراج، تخفیف‌های مناسبتی و پیشنهادهای محدود',
    content: `🔥 پیشنهاد شگفت‌انگیز و تخفیف ویژه! 🔥

✨ محصول/خدمت: [نام کالا یا خدمت]
💰 قیمت قبلی: [قیمت عادی] تومان
🎁 قیمت با تخفیف: [قیمت ویژه] تومان

⏳ مهلت استفاده: تا پایان امشب
🛒 جهت ثبت سفارش، روی دکمه زیر کلیک کنید یا به پشتیبانی پیام دهید.

#تخفیف #حراج #پیشنهاد_ویژه #خرید_آنلاین`,
  },
  {
    id: 'announcement',
    icon: '📢',
    title: 'اطلاعیه مهم و رسمی',
    desc: 'مناسب تغییر ساعات کاری، اطلاعیه‌های عمومی و اخبار مجموعه',
    content: `📢 اطلاعیه مهم برای همراهان گرامی

بدین‌وسیله به اطلاع می‌رساند:
[متن اطلاعیه شما در این قسمت درج می‌شود...]

🗓 زمان اجرا: [تاریخ یا ساعت شروع]
📞 جهت کسب اطلاعات بیشتر با پشتیبانی در ارتباط باشید.

#اطلاعیه #پست_یار #اخبار #همراهان`,
  },
  {
    id: 'product',
    icon: '🛍️',
    title: 'معرفی محصول جدید',
    desc: 'مناسب رونمایی کالا با مشخصات، گارانتی و روش‌های ارسال',
    content: `🌟 رونمایی از محصول جدید! 🌟

نام محصول: [نام محصول جدید]

🔹 مشخصات و ویژگی‌های برجسته:
• کیفیت ساخت درجه یک
• طراحی اختصاصی و شیک
• دارای ضمانت تعویض و اصالت کالا

📦 ارسال سریع به سراسر کشور
👇 برای مشاهده گالری تصاویر و ثبت خرید روی لینک زیر بزنید:

#محصول_جدید #فروشگاه #خرید_مطمئن`,
  },
  {
    id: 'daily_rates',
    icon: '📊',
    title: 'گزارش نرخ و قیمت‌های روز',
    desc: 'مناسب کانال‌های صرافی، طلا، خودرو و کالاهای اساسی',
    content: `📊 گزارش نرخ و قیمت‌های روز بازار

📅 تاریخ: [امروز]
🔸 قیمت: [مبلغ روز]
🔹 وضعیت نوسان: [آرام / صعودی / نزولی]

💡 تحلیل کوتاه بازار:
[توضیحات و چشم‌انداز روزانه]

#نرخ_روز #قیمت #بازار #طلا_ارز`,
  },
  {
    id: 'poll',
    icon: '❓',
    title: 'نظرسنجی و تعامل با مخاطبان',
    desc: 'مناسب افزایش تعامل (Engagement) و پرسش نظر اعضا',
    content: `🤔 نظر شما چیست؟

دوستان و همراهان عزیز، مایلیم نظر شما را درباره [موضوع نظرسنجی] بدانیم:

گزینه ۱: [گزینه اول]
گزینه ۲: [گزینه دوم]
گزینه ۳: [گزینه سوم]

👇 نظرات و دیدگاه‌های خود را در بخش کامنت‌ها با ما درمیان بگذارید!

#نظرسنجی #تعامل #همفکری #دیدگاه`,
  },
];

const MAX_BODY = 4000;
const MAX_CHANNEL_FOOTER = 500;

interface MediaDto {
  id: string;
  filename: string;
  mime: string;
  sizeBytes: number;
}

/** Upload response is `{media}` — tolerant of a flat shape too. */
type MediaResponse = { media?: MediaDto; id?: string; filename?: string; mime?: string; sizeBytes?: number };

type EditablePostButton = {
  label: string;
  target?: { type: string; value: string };
  url?: string;
  callback?: string;
};

type EditablePostButtons = {
  byChannel?: Record<string, EditablePostButton[]>;
  footerByChannel?: Record<string, string>;
  baleDisplayMode?: 'inline_keyboard' | 'caption_links';
  byPlatform?: Record<string, EditablePostButton[] | undefined>;
  inline?: EditablePostButton[];
  links?: Array<{ label: string; url: string }>;
} | null;

type EditablePostResponse = {
  post: {
    id: string;
    title: string | null;
    body: string;
    parseMode: 'NONE' | 'HTML' | 'MARKDOWN';
    state: string;
    source: string;
    scheduledAt: string | null;
    mediaId: string | null;
    mediaIds?: string[] | null;
    buttonsJson: EditablePostButtons;
  };
  targets: Array<{ channelId: string; state: string }>;
  media: MediaDto | null;
  mediaItems?: MediaDto[];
};

function errText(e: unknown): string {
  if (e instanceof ApiRequestError) return e.message;
  return 'خطای غیرمنتظره رخ داد. دوباره تلاش کنید.';
}

/** Describe the actual destination semantics without issuing a provider request. */
function previewButtonDestination(platform: ChannelDto['platform'], row: ButtonRow): string {
  const value = normalizeButtonTarget(row.targetType, row.value);
  if (!value) return '';
  if (row.targetType === 'PHONE') {
    if (platform === 'telegram') return `tg://resolve?phone=${encodeURIComponent(value.replace(/^\+/, ''))}`;
    return `پیوند واسط تماس پُست‌یار ← ${value}`;
  }
  return buttonTargetPreview(row.targetType, value);
}

/** api.post cannot carry multipart FormData, so media upload uses fetch directly (same CSRF/cookie contract). */
async function uploadMedia(file: File): Promise<MediaDto | null> {
  const fd = new FormData();
  fd.append('file', file);
  const headers: Record<string, string> = { accept: 'application/json' };
  const csrf = getCsrfToken();
  if (csrf) headers['x-csrf-token'] = csrf;
  const res = await fetch('/api/v1/media', { method: 'POST', headers, credentials: 'include', body: fd });
  const payload: unknown = await res.json().catch(() => null);
  if (!res.ok) {
    const err = (payload as { error?: ApiError } | null)?.error;
    throw new ApiRequestError(err?.code ?? 'UNKNOWN', err?.message ?? 'بارگذاری رسانه ناموفق بود.', res.status);
  }
  const data = (payload as { data: MediaResponse }).data;
  if (data.media) return data.media;
  if (data.id) return { id: data.id, filename: data.filename ?? '', mime: data.mime ?? '', sizeBytes: data.sizeBytes ?? 0 };
  return null;
}

export default function PostNew() {
  const toast = useToast();
  const navigate = useNavigate();
  const { id: editPostId } = useParams<{ id?: string }>();
  const [searchParams] = useSearchParams();
  const cloneId = searchParams.get('clone');
  const dateParam = searchParams.get('date');
  const editMode = Boolean(editPostId);
  const [showTemplatesModal, setShowTemplatesModal] = useState(false);

  const [channels, setChannels] = useState<ChannelDto[] | null>(null);
  const [channelsLoadError, setChannelsLoadError] = useState('');
  const [channelsReloadKey, setChannelsReloadKey] = useState(0);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [websiteDraftItems, setWebsiteDraftItems] = useState<WebsiteDraftItem[]>([]);

  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [parseMode, setParseMode] = useState<'NONE' | 'HTML' | 'MARKDOWN'>('NONE');
  const [editHydrated, setEditHydrated] = useState(false);
  const [editLoading, setEditLoading] = useState(false);

  const [mediaItems, setMediaItems] = useState<MediaDto[]>([]);
  const [previewUrls, setPreviewUrls] = useState<Record<string, string>>({});
  const [uploading, setUploading] = useState(false);

  const [buttonsByChannel, setButtonsByChannel] = useState<Record<string, ButtonRow[]>>({});
  const [footerTextByChannel, setFooterTextByChannel] = useState<Record<string, string>>({});
  const [baleDisplayMode, setBaleDisplayMode] = useState<'inline_keyboard' | 'caption_links'>('caption_links');
  const [rowsError, setRowsError] = useState('');

  const [scheduledAt, setScheduledAt] = useState<Date | null>(null);
  // P1-2: weekly recurrence (intervalDays fixed at 7, occurrences 1..52)
  const [recurrenceEnabled, setRecurrenceEnabled] = useState(false);
  const [recurrenceTotal, setRecurrenceTotal] = useState(4);
  const [publishing, setPublishing] = useState(false);
  const [scheduling, setScheduling] = useState(false);
  const [activePreviewPlatform, setActivePreviewPlatform] = useState<string>('all');

  const schedulePresets = useMemo(() => {
    const now = new Date();
    const presets: Array<{ label: string; date: Date }> = [];

    const t19 = new Date(now);
    t19.setHours(19, 0, 0, 0);
    if (t19.getTime() > now.getTime() + 10 * 60_000) {
      presets.push({ label: 'امروز ۱۹:۰۰', date: t19 });
    } else {
      const tomorrow19 = new Date(t19);
      tomorrow19.setDate(tomorrow19.getDate() + 1);
      presets.push({ label: 'فردا ۱۹:۰۰', date: tomorrow19 });
    }

    const t2130 = new Date(now);
    t2130.setHours(21, 30, 0, 0);
    if (t2130.getTime() > now.getTime() + 10 * 60_000) {
      presets.push({ label: 'امشب ۲۱:۳۰', date: t2130 });
    } else {
      const tomorrow2130 = new Date(t2130);
      tomorrow2130.setDate(tomorrow2130.getDate() + 1);
      presets.push({ label: 'فردا ۲۱:۳۰', date: tomorrow2130 });
    }

    const tm10 = new Date(now);
    tm10.setDate(tm10.getDate() + 1);
    tm10.setHours(10, 0, 0, 0);
    presets.push({ label: 'فردا ۱۰:۰۰', date: tm10 });

    const tm17 = new Date(now);
    tm17.setDate(tm17.getDate() + 1);
    tm17.setHours(17, 0, 0, 0);
    presets.push({ label: 'فردا ۱۷:۰۰', date: tm17 });

    const dayAfter = new Date(now);
    dayAfter.setDate(dayAfter.getDate() + 2);
    dayAfter.setHours(11, 0, 0, 0);
    presets.push({ label: 'پس‌فردا ۱۱:۰۰', date: dayAfter });

    return presets;
  }, []);

  useEffect(() => {
    let cancelled = false;
    api
      .get<{ channels: ChannelDto[] }>('/api/v1/channels')
      .then((d) => {
        if (cancelled) return;
        const active = (d.channels ?? []).filter((c) => c.status === 'ACTIVE');
        setChannelsLoadError('');
        setChannels(active);
      })
      .catch((e) => {
        if (!cancelled) {
          setChannels([]);
          setChannelsLoadError(errText(e));
        }
      });
    return () => {
      cancelled = true;
    };
  }, [channelsReloadKey]);

  useEffect(() => {
    if (!editPostId || channels === null) return;
    let cancelled = false;
    setEditLoading(true);
    api.get<EditablePostResponse>(`/api/v1/posts/${editPostId}`)
      .then(async (data) => {
        if (cancelled) return;
        const post = data.post;
        const scheduledTime = post.scheduledAt ? new Date(post.scheduledAt) : null;
        const activeTargets = data.targets.filter((target) => target.state !== 'CANCELLED');
        const editable = post.state === 'SCHEDULED'
          && scheduledTime !== null
          && !Number.isNaN(scheduledTime.getTime())
          && scheduledTime.getTime() > Date.now()
          && activeTargets.length > 0
          && activeTargets.every((target) => target.state === 'PENDING');
        if (!editable) {
          toast.error('فقط پست زمان‌بندی‌شدهٔ آینده که همهٔ مقصدهای آن هنوز در انتظار ارسال هستند قابل ویرایش است.');
          navigate(`/dashboard/posts/${editPostId}`, { replace: true });
          return;
        }

        const channelIds = activeTargets.map((target) => target.channelId);
        if (channelIds.some((channelId) => !channels.some((channel) => channel.id === channelId))) {
          toast.error('یکی از کانال‌های این زمان‌بندی دیگر فعال یا در دسترس نیست؛ برای جلوگیری از تغییر ناخواسته، ویرایش باز نشد.');
          navigate(`/dashboard/posts/${editPostId}`, { replace: true });
          return;
        }

        const hydratedMedia = data.mediaItems?.length ? data.mediaItems : data.media ? [data.media] : [];
        const expectedMediaIds = Array.isArray(post.mediaIds) && post.mediaIds.length
          ? post.mediaIds
          : post.mediaId ? [post.mediaId] : [];
        if (expectedMediaIds.length !== hydratedMedia.length || expectedMediaIds.some((mediaId) => !hydratedMedia.some((item) => item.id === mediaId))) {
          toast.error('رسانه‌های متصل به این پست کامل بازیابی نشدند؛ برای جلوگیری از حذف ناخواسته، ویرایش باز نشد.');
          navigate(`/dashboard/posts/${editPostId}`, { replace: true });
          return;
        }

        const buttons = post.buttonsJson;
        const legacyButtonsExist = Boolean(
          buttons && (
            Object.values(buttons.byPlatform ?? {}).some((rows) => Boolean(rows?.length))
            || buttons.inline?.length
            || buttons.links?.length
          )
        );
        if (legacyButtonsExist) {
          toast.error('ساختار دکمه‌های این پست با ویرایشگر کانال‌محور یکسان نیست؛ برای جلوگیری از حذف ناخواستهٔ دکمه‌ها، ویرایش باز نشد.');
          navigate('/dashboard/posts/' + editPostId, { replace: true });
          return;
        }
        const footerChannelIds = Object.keys(buttons?.footerByChannel ?? {});
        if (footerChannelIds.some((channelId) => !channelIds.includes(channelId))) {
          toast.error('متن انتهایی یکی از کانال‌های این پست دیگر قابل بازیابی در مقصدهای فعال نیست؛ برای جلوگیری از حذف ناخواسته، ویرایش باز نشد.');
          navigate('/dashboard/posts/' + editPostId, { replace: true });
          return;
        }

        const nextButtons: Record<string, ButtonRow[]> = {};
        for (const [channelId, rows] of Object.entries(buttons?.byChannel ?? {})) {
          const mapped: ButtonRow[] = [];
          for (const row of rows) {
            if (row.target && ['URL', 'PHONE', 'TELEGRAM_ID', 'BALE_ID', 'RUBIKA_ID'].includes(row.target.type)) {
              mapped.push({ label: row.label, targetType: row.target.type as ButtonRow['targetType'], value: row.target.value });
            } else if (row.url) {
              mapped.push({ label: row.label, targetType: 'URL', value: row.url });
            } else {
              toast.error('یکی از دکمه‌های قدیمی قابل بازسازی امن در ویرایشگر نیست؛ برای جلوگیری از حذف آن، ویرایش باز نشد.');
              navigate(`/dashboard/posts/${editPostId}`, { replace: true });
              return;
            }
          }
          nextButtons[channelId] = mapped;
        }

        setTitle(post.title ?? '');
        setBody(post.body ?? '');
        setParseMode(post.parseMode ?? 'NONE');
        setSelectedIds(channelIds);
        setButtonsByChannel(nextButtons);
        setFooterTextByChannel({ ...(buttons?.footerByChannel ?? {}) });
        setBaleDisplayMode(buttons?.baleDisplayMode === 'inline_keyboard' ? 'inline_keyboard' : 'caption_links');
        setScheduledAt(scheduledTime);
        setMediaItems(hydratedMedia);
        const nextPreviewUrls: Record<string, string> = {};
        await Promise.all(hydratedMedia.filter((item) => item.mime.startsWith('image/')).map(async (item) => {
          try {
            const access = await api.get<{ url: string }>(`/api/v1/media/${item.id}/token`);
            nextPreviewUrls[item.id] = access.url;
          } catch {
            // Preview is optional; preserve the attached media even if token retrieval fails.
          }
        }));
        if (!cancelled) {
          setPreviewUrls(nextPreviewUrls);
          setEditHydrated(true);
        }
      })
      .catch((error: unknown) => {
        if (cancelled) return;
        toast.error(errText(error));
        navigate('/dashboard/posts', { replace: true });
      })
      .finally(() => {
        if (!cancelled) setEditLoading(false);
      });
    return () => { cancelled = true; };
  }, [editPostId, channels, navigate, toast]);

  useEffect(() => {
    if (!cloneId || editPostId || channels === null) return;
    let cancelled = false;
    api.get<EditablePostResponse>(`/api/v1/posts/${cloneId}`)
      .then(async (data) => {
        if (cancelled) return;
        const post = data.post;
        setTitle(post.title ? `${post.title} (کپی)` : '');
        setBody(post.body ?? '');
        setParseMode(post.parseMode ?? 'NONE');

        const activeTargets = data.targets.filter((target) => target.state !== 'CANCELLED');
        const channelIds = activeTargets
          .map((target) => target.channelId)
          .filter((cid) => channels.some((c) => c.id === cid));
        setSelectedIds(channelIds);

        const buttons = post.buttonsJson;
        const nextButtons: Record<string, ButtonRow[]> = {};
        for (const [channelId, rows] of Object.entries(buttons?.byChannel ?? {})) {
          if (channels.some((c) => c.id === channelId)) {
            nextButtons[channelId] = rows.map((r) => ({
              label: r.label,
              targetType: (r.target?.type || 'URL') as ButtonRow['targetType'],
              value: r.target?.value || r.url || '',
            }));
          }
        }
        setButtonsByChannel(nextButtons);
        setFooterTextByChannel({ ...(buttons?.footerByChannel ?? {}) });
        setBaleDisplayMode(buttons?.baleDisplayMode === 'inline_keyboard' ? 'inline_keyboard' : 'caption_links');

        const hydratedMedia = data.mediaItems?.length ? data.mediaItems : data.media ? [data.media] : [];
        setMediaItems(hydratedMedia);
        const nextPreviewUrls: Record<string, string> = {};
        await Promise.all(hydratedMedia.filter((item) => item.mime.startsWith('image/')).map(async (item) => {
          try {
            const access = await api.get<{ url: string }>(`/api/v1/media/${item.id}/token`);
            nextPreviewUrls[item.id] = access.url;
          } catch {
            // Preview is optional
          }
        }));
        if (!cancelled) {
          setPreviewUrls(nextPreviewUrls);
          toast.success('محتوای پست پیشین با موفقیت برای ساخت پست جدید بارگذاری شد.');
        }
      })
      .catch((error: unknown) => {
        if (!cancelled) toast.error('بارگذاری اطلاعات پست جهت تکثیر ناموفق بود: ' + errText(error));
      });
    return () => { cancelled = true; };
  }, [cloneId, editPostId, channels, toast]);

  useEffect(() => {
    if (dateParam && !scheduledAt) {
      const parsed = new Date(dateParam);
      if (!Number.isNaN(parsed.getTime())) {
        if (parsed.getTime() > Date.now()) {
          setScheduledAt(parsed);
        } else {
          const adjusted = new Date();
          adjusted.setMinutes(adjusted.getMinutes() + 30);
          setScheduledAt(adjusted);
        }
      }
    }
  }, [dateParam, scheduledAt]);

  const retryChannelsLoad = () => {
    setChannelsLoadError('');
    setChannels(null);
    setChannelsReloadKey((current) => current + 1);
  };

  const activeChannels = channels ?? [];
  const selectedChannels = useMemo(
    () => activeChannels.filter((c) => selectedIds.includes(c.id)),
    [activeChannels, selectedIds]
  );
  const toggleChannel = (id: string) => {
    setSelectedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const onFilesPicked = async (files: File[]) => {
    if (files.length === 0) return;
    const MAX_MEDIA_COUNT = 10;
    const MAX_MEDIA_FILE_BYTES = 8 * 1024 * 1024;
    const MAX_MEDIA_TOTAL_BYTES = 20 * 1024 * 1024;
    if (files.length + mediaItems.length > MAX_MEDIA_COUNT) {
      toast.error('برای هر پست حداکثر ۱۰ تصویر قابل انتخاب است.');
      return;
    }
    if (files.some((file) => file.size <= 0 || file.size > MAX_MEDIA_FILE_BYTES)) {
      toast.error('حجم هر فایل باید بیشتر از صفر و حداکثر ۸ مگابایت باشد.');
      return;
    }
    const hasExistingVideo = mediaItems.some((item) => item.mime === 'video/mp4');
    const hasNewVideo = files.some((file) => file.type === 'video/mp4');
    const hasNewNonImage = files.some((file) => !file.type.startsWith('image/') && file.type !== 'video/mp4');
    if (hasNewNonImage || (hasNewVideo && (files.length !== 1 || mediaItems.length > 0)) || (hasExistingVideo && files.length > 0)) {
      toast.error('یک ویدئوی MP4 باید به‌تنهایی انتخاب شود؛ ارسال همزمان چند فایل فقط برای تصاویر است.');
      return;
    }
    const existingSize = mediaItems.reduce((sum, item) => sum + item.sizeBytes, 0);
    if (existingSize + files.reduce((sum, file) => sum + file.size, 0) > MAX_MEDIA_TOTAL_BYTES) {
      toast.error('حجم مجموع رسانه‌های یک پست نباید بیشتر از ۲۰ مگابایت باشد.');
      return;
    }
    setUploading(true);
    const uploaded: MediaDto[] = [];
    const refreshPreviews = async (items: MediaDto[]) => {
      const nextPreviews: Record<string, string> = {};
      await Promise.all(items.filter((item) => item.mime.startsWith('image/')).map(async (item) => {
        try {
          const access = await api.get<{ url: string }>(`/api/v1/media/${item.id}/token`);
          nextPreviews[item.id] = access.url;
        } catch {
          // Preview is optional; uploaded media remains attached.
        }
      }));
      setPreviewUrls((current) => ({ ...current, ...nextPreviews }));
    };
    try {
      for (const file of files) {
        const item = await uploadMedia(file);
        if (!item) throw new ApiRequestError('MEDIA_UPLOAD_FAILED', 'بارگذاری یکی از فایل‌ها ناموفق بود.', 422);
        uploaded.push(item);
      }
      setMediaItems((current) => [...current, ...uploaded]);
      await refreshPreviews(uploaded);
      toast.success(`${faNumber(uploaded.length)} رسانه پیوست شد.`);
    } catch (error) {
      if (uploaded.length > 0) {
        setMediaItems((current) => [...current, ...uploaded]);
        await refreshPreviews(uploaded);
        toast.error(`${faNumber(uploaded.length)} فایل از ${faNumber(files.length)} فایل بارگذاری شد؛ بقیه ناموفق بود. ${errText(error)}`);
      } else {
        toast.error(errText(error));
      }
    } finally {
      setUploading(false);
    }
  };

  const removeMedia = (mediaId: string) => {
    setMediaItems((current) => current.filter((item) => item.id !== mediaId));
    setPreviewUrls((current) => {
      const next = { ...current };
      delete next[mediaId];
      return next;
    });
  };

  const validateRows = (): boolean => {
    for (const channel of selectedChannels) {
      const rows = buttonsByChannel[channel.id] ?? [];
      for (const row of rows) {
        const raw = row.value.trim();
        const value = normalizeButtonTarget(row.targetType, raw);
        if (row.label.trim() === '' && raw === '') continue;
        if (row.label.trim() === '' || raw === '') {
          setRowsError(`برای کانال «${channel.title}»، عنوان و مقصد هر دکمه را کامل کنید یا ردیف خالی را حذف کنید.`);
          return false;
        }
        if (row.targetType === 'URL' && !value) {
          setRowsError(`لینک دکمهٔ «${row.label.trim()}» برای کانال «${channel.title}» معتبر نیست. لینک را با http:// یا https:// وارد کنید؛ دامنهٔ ساده هم به‌صورت خودکار با https:// تکمیل می‌شود.`);
          return false;
        }
        if (row.targetType === 'PHONE' && !/^\+?[1-9]\d{6,14}$/.test(value)) {
          setRowsError(`شمارهٔ تلفن دکمهٔ «${row.label.trim()}» معتبر نیست.`);
          return false;
        }
        if (['TELEGRAM_ID', 'BALE_ID', 'RUBIKA_ID'].includes(row.targetType) && !/^[A-Za-z0-9_\u200c\u0600-\u06ff.]{2,190}$/.test(value)) {
          setRowsError(`شناسهٔ دکمهٔ «${row.label.trim()}» معتبر نیست. فقط شناسه را وارد کنید؛ @ در ابتدای شناسه اختیاری است.`);
          return false;
        }
      }
    }
    setRowsError('');
    return true;
  };

  const buildPayload = useCallback((forUpdate = false): Record<string, unknown> => {
    const payload: Record<string, unknown> = { body: body.trim(), parseMode };
    if (title.trim()) payload.title = title.trim();
    else if (forUpdate) payload.title = null;
    const selectedMediaIds = mediaItems.map((item) => item.id);
    payload.mediaIds = selectedMediaIds;
    if (selectedMediaIds.length > 0) payload.mediaId = selectedMediaIds[0];
    else if (forUpdate) payload.mediaId = null;
    const byChannel = selectedChannels.reduce<Record<string, Array<{ label: string; target: { type: ButtonRow['targetType']; value: string } }>>>((acc, channel) => {
      const rows = (buttonsByChannel[channel.id] ?? [])
        .map((row) => ({ label: row.label.trim(), target: { type: row.targetType, value: normalizeButtonTarget(row.targetType, row.value) } }))
        .filter((row) => row.label && row.target.value);
      if (rows.length > 0) acc[channel.id] = rows;
      return acc;
    }, {});
    const footerByChannel = selectedChannels.reduce<Record<string, string>>((acc, channel) => {
      const footer = (footerTextByChannel[channel.id] ?? '').trim();
      if (footer) acc[channel.id] = footer;
      return acc;
    }, {});
    const buttonsPayload: Record<string, unknown> = {};
    if (Object.keys(byChannel).length > 0) buttonsPayload.byChannel = byChannel;
    if (Object.keys(footerByChannel).length > 0) buttonsPayload.footerByChannel = footerByChannel;
    if (selectedChannels.some((c) => c.platform === 'bale')) {
      buttonsPayload.baleDisplayMode = baleDisplayMode;
    }
    if (Object.keys(buttonsPayload).length > 0) payload.buttons = buttonsPayload;
    else if (forUpdate) payload.buttons = null;
    return payload;
  }, [body, parseMode, title, mediaItems, selectedChannels, buttonsByChannel, footerTextByChannel, baleDisplayMode]);

  const buildWebsitePayload = async (item: WebsiteDraftItem): Promise<Record<string, unknown>> => {
    const payload = buildPayload();
    if (item.title.trim()) payload.title = item.title.trim();
    else delete payload.title;
    payload.body = item.body.trim();
    payload.parseMode = 'NONE';
    // Remote WordPress/WooCommerce image URLs cannot be sent reliably to every
    // provider. Import the database-owned source image into private Postyar
    // media first, then use the normal delivery worker's mediaId path.
    delete payload.mediaId;
    delete payload.mediaIds;
    if (item.imageUrl.trim()) {
      const imported = await api.post<{ media: MediaDto }>('/api/v1/wordpress/import-featured-image', {
        siteId: item.siteId,
        itemType: item.type,
        sourceId: item.sourceId,
      });
      if (!imported.media?.id) throw new ApiRequestError('MEDIA_IMPORT_FAILED', `دریافت تصویر شاخص «${item.title || 'محتوای انتخاب‌شده'}» کامل نشد.`, 422);
      payload.mediaId = imported.media.id;
      payload.mediaIds = [imported.media.id];
    }
    const currentButtons = (payload.buttons && typeof payload.buttons === 'object' ? payload.buttons : {}) as { byChannel?: Record<string, Array<{ label: string; target: { type: string; value: string } }>>; footerByChannel?: Record<string, string> };
    const byChannel = { ...(currentButtons.byChannel ?? {}) };
    const targetValue = item.buttonUrl.trim() ? normalizeButtonTarget('URL', item.buttonUrl) : '';
    if (item.buttonLabel.trim() && targetValue) {
      for (const channel of selectedChannels) {
        const rows = [...(byChannel[channel.id] ?? [])];
        const alreadyHasTarget = rows.some((row) => row.target?.type === 'URL' && normalizeButtonTarget('URL', row.target.value) === targetValue);
        if (!alreadyHasTarget) rows.push({ label: item.buttonLabel.trim().slice(0, 64), target: { type: 'URL', value: targetValue } });
        byChannel[channel.id] = rows;
      }
    }
    const nextButtons: Record<string, unknown> = {};
    if (Object.keys(byChannel).length > 0) nextButtons.byChannel = byChannel;
    if (Object.keys(currentButtons.footerByChannel ?? {}).length > 0) nextButtons.footerByChannel = currentButtons.footerByChannel;
    if (selectedChannels.some((c) => c.platform === 'bale')) {
      nextButtons.baleDisplayMode = baleDisplayMode;
    }
    if (Object.keys(nextButtons).length > 0) payload.buttons = nextButtons;
    else delete payload.buttons;
    return payload;
  };

  const createPost = useCallback(async (payload?: Record<string, unknown>): Promise<string | null> => {
    const data = await api.post<{ post: { id: string } }>('/api/v1/posts', payload ?? buildPayload());
    return data.post?.id ?? null;
  }, [buildPayload]);

  const guard = (): boolean => {
    if (websiteDraftItems.length === 0 && body.trim() === '' && mediaItems.length === 0) {
      toast.error('پست باید حداقل متن یا رسانه داشته باشد؛ یا از بخش انتخاب محصول/مقاله محتوا انتخاب کنید.');
      return false;
    }
    if (selectedIds.length === 0) {
      toast.error('حداقل یک کانال برای انتشار انتخاب کنید.');
      return false;
    }
    const footerBodies = websiteDraftItems.length > 0 ? websiteDraftItems.map((item) => item.body.trim()) : [body.trim()];
    for (const channel of selectedChannels) {
      const footer = (footerTextByChannel[channel.id] ?? '').trim();
      if (footer.length > MAX_CHANNEL_FOOTER) {
        toast.error('متن انتهایی کانال «' + channel.title + '» نباید بیشتر از ' + MAX_CHANNEL_FOOTER + ' نویسه باشد.');
        return false;
      }
      if (footer && footerBodies.some((base) => base.length + (base ? 2 : 0) + footer.length > MAX_BODY)) {
        toast.error('مجموع متن پایه و متن انتهایی کانال «' + channel.title + '» نباید از ' + MAX_BODY + ' نویسه بیشتر شود.');
        return false;
      }
    }
    if (websiteDraftItems.length > 20) {
      toast.error('در هر نوبت حداکثر ۲۰ محصول یا مقاله انتخاب کنید.');
      return false;
    }
    if (websiteDraftItems.length > 0) {
      for (const item of websiteDraftItems) {
        if (!item.body.trim()) {
          toast.error(`متن پست «${item.title || 'مورد انتخاب‌شده'}» خالی است؛ برای انتشار یا زمان‌بندی، متن را وارد کنید.`);
          return false;
        }
        const label = item.buttonLabel.trim();
        const rawUrl = item.buttonUrl.trim();
        if (Boolean(label) !== Boolean(rawUrl)) {
          toast.error(`عنوان و پیوند دکمه برای «${item.title || 'مورد انتخاب‌شده'}» باید هر دو تکمیل یا هر دو خالی باشند.`);
          return false;
        }
        if (rawUrl && !normalizeButtonTarget('URL', rawUrl)) {
          toast.error(`پیوند دکمهٔ «${item.title}» معتبر نیست.`);
          return false;
        }
        if (rawUrl && selectedChannels.some((channel) => (buttonsByChannel[channel.id] ?? []).filter((row) => row.label.trim() && normalizeButtonTarget(row.targetType, row.value)).length >= 8)) {
          toast.error('برای هر کانال حداکثر ۸ دکمه قابل ارسال است. یک دکمه از تنظیمات کانال حذف کنید یا دکمهٔ محصول را خالی بگذارید.');
          return false;
        }
      }
    }
    if (!validateRows()) return false;
    return true;
  };

  const publishNow = async () => {
    if (!guard()) return;
    setPublishing(true);
    try {
      if (websiteDraftItems.length > 0) {
        let created = 0;
        let queued = 0;
        const ids: string[] = [];
        try {
          for (const item of websiteDraftItems) {
            const id = await createPost(await buildWebsitePayload(item));
            if (!id) throw new ApiRequestError('UNKNOWN', 'ساخت یکی از پست‌ها ناموفق بود.', 500);
            created++;
            ids.push(id);
            await api.post(`/api/v1/posts/${id}/publish`, { channelIds: selectedIds });
            queued++;
          }
        } catch (error) {
          if (created === 0) throw error;
          toast.error(`اجرای گروهی متوقف شد: ${faNumber(queued)} مورد در صف قرار گرفت و ${faNumber(created - queued)} پست ایجاد شد اما پذیرش انتشار آن تأیید نشد. از اجرای دوباره خودداری کنید؛ وضعیت را در فهرست پست‌ها بررسی کنید. ${errText(error)}`);
          navigate('/dashboard/posts');
          return;
        }
        toast.success(`${faNumber(queued)} پست مستقل برای انتشار در صف قرار گرفت.`);
        navigate(queued === 1 && ids[0] ? `/dashboard/posts/${ids[0]}` : '/dashboard/posts');
        return;
      }
      const id = await createPost();
      if (!id) throw new ApiRequestError('UNKNOWN', 'ساخت پست ناموفق بود.', 500);
      await api.post(`/api/v1/posts/${id}/publish`, { channelIds: selectedIds });
      toast.success('پست برای انتشار ارسال شد و در صف پردازش قرار گرفت.');
      navigate(`/dashboard/posts/${id}`);
    } catch (e) {
      toast.error(errText(e));
    } finally {
      setPublishing(false);
    }
  };

  const schedule = async () => {
    if (!guard()) return;
    if (!scheduledAt) {
      toast.error('تاریخ و ساعت انتشار را مشخص کنید.');
      return;
    }
    const when = scheduledAt;
    if (!when || Number.isNaN(when.getTime()) || when.getTime() <= Date.now()) {
      toast.error('زمان انتشار باید در آینده باشد.');
      return;
    }
    setScheduling(true);
    try {
      const recurrencePayload = recurrenceEnabled ? { intervalDays: 7, total: recurrenceTotal } : null;
      if (editPostId) {
        const payload = buildPayload(true);
        payload.channelIds = selectedIds;
        payload.scheduledAt = when.toISOString();
        (payload as Record<string, unknown>).recurrence = recurrencePayload;
        await api.put(`/api/v1/posts/${editPostId}/schedule`, payload);
        toast.success('تغییرات زمان‌بندی با موفقیت ذخیره شد.');
        navigate(`/dashboard/posts/${editPostId}`);
      } else if (websiteDraftItems.length > 0) {
        let created = 0;
        let scheduled = 0;
        const ids: string[] = [];
        try {
          for (const item of websiteDraftItems) {
            const id = await createPost(await buildWebsitePayload(item));
            if (!id) throw new ApiRequestError('UNKNOWN', 'ساخت یکی از پست‌ها ناموفق بود.', 500);
            created++;
            ids.push(id);
            await api.post(`/api/v1/posts/${id}/schedule`, { channelIds: selectedIds, scheduledAt: when.toISOString() });
            scheduled++;
          }
        } catch (error) {
          if (created === 0) throw error;
          toast.error(`زمان‌بندی گروهی متوقف شد: ${faNumber(scheduled)} مورد زمان‌بندی شد و ${faNumber(created - scheduled)} پست ایجاد شد اما پذیرش زمان‌بندی آن تأیید نشد. از اجرای دوباره خودداری کنید؛ وضعیت را در فهرست پست‌ها بررسی کنید. ${errText(error)}`);
          navigate('/dashboard/posts');
          return;
        }
        toast.success(`${faNumber(scheduled)} پست مستقل برای زمان ${faDigits(when.toLocaleTimeString('fa-IR', { hour: '2-digit', minute: '2-digit' }))} زمان‌بندی شد.`);
        navigate(scheduled === 1 && ids[0] ? `/dashboard/posts/${ids[0]}` : '/dashboard/posts');
      } else {
        const id = await createPost();
        if (!id) throw new ApiRequestError('UNKNOWN', 'ساخت پست ناموفق بود.', 500);
        await api.post(`/api/v1/posts/${id}/schedule`, {
          channelIds: selectedIds,
          scheduledAt: when.toISOString(),
          ...(recurrencePayload ? { recurrence: recurrencePayload } : {}),
        });
        toast.success(recurrenceEnabled
          ? `نخستین نوبت زمان‌بندی شد؛ ${faNumber(recurrenceTotal)} نوبت هفتگی ثبت شد.`
          : 'پست با موفقیت زمان‌بندی شد.');
        navigate(`/dashboard/posts/${id}`);
      }
    } catch (e) {
      toast.error(errText(e));
    } finally {
      setScheduling(false);
    }
  };

  if (channels === null || editLoading || (editMode && !editHydrated)) return <PageLoading />;

  if (channelsLoadError) {
    return (
      <EmptyState
        icon="⚠️"
        title="بارگذاری کانال‌ها ناموفق بود"
        description={`فهرست کانال‌ها دریافت نشد. ${channelsLoadError} اتصال را بررسی کنید و دوباره تلاش کنید.`}
        action={<Button onClick={retryChannelsLoad}>تلاش مجدد</Button>}
      />
    );
  }

  if (activeChannels.length === 0) {
    return (
      <EmptyState
        icon="📻"
        title="کانال فعالی ندارید"
        description="برای ساخت و انتشار پست، ابتدا یک کانال فعال در بخش مدیریت کانال‌ها ثبت کنید."
        action={<a href="/dashboard/channels" className="btn btn-primary">رفتن به مدیریت کانال‌ها</a>}
      />
    );
  }

  return (
    <div className="py-post-new-layout">
      <div className="py-post-new-heading">
        <h1 style={{ fontSize: 20, fontWeight: 800, margin: '0 0 4px' }}>{editMode ? 'ویرایش زمان‌بندی' : 'ساخت پست جدید'}</h1>
        <p style={{ color: 'var(--text-2)', fontSize: 13, margin: 0 }}>{editMode ? 'متن، رسانه، دکمه‌ها، کانال‌های مقصد و زمان انتشار را تغییر دهید؛ فقط تا پیش از شروع ارسال.' : 'متن پست را بنویسید، رسانه پیوست کنید و کانال‌های مقصد را انتخاب کنید.'}</p>
      </div>

      <div className="py-post-new-webcontent">
        <WebsiteContentPicker selectedItems={websiteDraftItems} onChange={setWebsiteDraftItems} disabled={editMode || publishing || scheduling} />
      </div>

      <div className="py-post-new-columns">
        <div className="py-post-new-primary-column">
          <div className="py-post-new-body">
      {websiteDraftItems.length > 0 ? (
        <Card pad="lg"><strong>{faNumber(websiteDraftItems.length)} مورد انتخاب شده</strong><p style={{ margin: '6px 0 0', color: 'var(--text-2)', fontSize: 13, lineHeight: 1.9 }}>هر مورد به‌صورت یک پست جداگانه با عنوان، متن و دکمهٔ اختصاصی ارسال می‌شود. دکمه‌های کانال‌محور پایین در کنار دکمهٔ هر مورد قرار می‌گیرند.</p><Button size="sm" variant="ghost" onClick={() => setWebsiteDraftItems([])}>لغو انتخاب و ساخت پست معمولی</Button></Card>
      ) : (
      <Card pad="lg">
        <Field label="عنوان (اختیاری)">
          <Input value={title} onChange={(e) => setTitle(e.target.value)} maxLength={190} placeholder="عنوان پست" />
        </Field>
        <Field
          label={
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', width: '100%' }}>
              <span>متن پست <span style={{ color: 'var(--danger)' }}>*</span></span>
              <button
                type="button"
                onClick={() => setShowTemplatesModal(true)}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 4,
                  fontSize: 12,
                  fontWeight: 700,
                  color: 'var(--brand)',
                  background: 'var(--brand-soft, rgba(37,99,235,0.08))',
                  border: '1px solid var(--brand)',
                  borderRadius: 8,
                  padding: '3px 8px',
                  cursor: 'pointer',
                  fontFamily: 'inherit',
                }}
              >
                <span>✨ قالب‌های آماده محتوا</span>
              </button>
            </div>
          }
          hint={`${faDigits(body.length)} از ${faDigits(MAX_BODY)} نویسه`}
        >
          <ContentComposerTextarea
            value={body}
            onChange={(e) => setBody(e.target.value.slice(0, MAX_BODY))}
            maxLength={MAX_BODY}
            placeholder="متن پست را اینجا بنویسید…"
            aria-label="متن پست"
          />
        </Field>

        <Field label="رسانه (تصاویر یا یک ویدیو)" hint="حداکثر ۱۰ تصویر، ۸ مگابایت برای هر فایل و ۲۰ مگابایت برای مجموع رسانه‌ها؛ ویدیو باید به‌تنهایی باشد.">
          {mediaItems.length > 0 && (
            <div style={{ display: 'grid', gap: 10 }}>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(115px, 1fr))', gap: 10 }}>
                {mediaItems.map((item, index) => (
                  <div key={item.id} style={{ minWidth: 0, border: '1px solid var(--border)', borderRadius: 10, padding: 8, display: 'grid', gap: 6 }}>
                    {previewUrls[item.id] ? (
                      <img
                        src={previewUrls[item.id]}
                        alt={`پیش‌نمایش تصویر ${faNumber(index + 1)}`}
                        style={{ width: '100%', height: 82, objectFit: 'cover', borderRadius: 6 }}
                      />
                    ) : (
                      <div style={{ height: 82, display: 'grid', placeItems: 'center', borderRadius: 6, background: 'var(--surface-2, var(--border))', color: 'var(--text-2)', fontSize: 12 }}>
                        {item.mime === 'video/mp4' ? 'ویدیو' : 'پیش‌نمایش در دسترس نیست'}
                      </div>
                    )}
                    <span dir="ltr" style={{ color: 'var(--text-2)', fontSize: 12, overflowWrap: 'anywhere' }}>{item.filename}</span>
                    <span style={{ color: 'var(--text-2)', fontSize: 11 }}>({faNumber(item.sizeBytes)} بایت)</span>
                    <Button size="sm" variant="ghost" disabled={uploading} onClick={() => removeMedia(item.id)}>حذف</Button>
                  </div>
                ))}
              </div>
            </div>
          )}
          {mediaItems.length < 10 && !mediaItems.some((item) => item.mime === 'video/mp4') && (
            <label className="btn btn-ghost" style={{ justifyContent: 'center', cursor: uploading ? 'wait' : 'pointer', marginTop: mediaItems.length ? 10 : 0 }}>
              {uploading ? <Spinner /> : mediaItems.length ? 'افزودن تصویر' : '📎 انتخاب تصویر یا ویدیو'}
              <input
                type="file"
                accept={mediaItems.length ? 'image/*' : 'image/*,video/mp4'}
                multiple
                style={{ display: 'none' }}
                disabled={uploading}
                onChange={(e) => {
                  void onFilesPicked(Array.from(e.target.files ?? []));
                  e.target.value = '';
                }}
              />
            </label>
          )}
        </Field>
      </Card>
      )}
          </div>
          <div className="py-post-new-channels">
      <Card pad="lg">
        <h3 style={{ margin: '0 0 12px', fontSize: 15, fontWeight: 700 }}>انتخاب کانال‌های مقصد</h3>
        <div role="group" aria-label="کانال‌های مقصد" style={{ display: 'grid', gap: 10, gridTemplateColumns: 'minmax(0, 1fr)' }}>
          {activeChannels.map((ch) => (
            <label
              key={ch.id}
              style={{
                display: 'flex', alignItems: 'center', gap: 10, padding: '10px 12px',
                border: `1px solid ${selectedIds.includes(ch.id) ? 'var(--brand)' : 'var(--border)'}`,
                borderRadius: 10, cursor: 'pointer', background: selectedIds.includes(ch.id) ? 'var(--brand-soft)' : 'var(--surface)',
              }}
            >
              <input
                type="checkbox"
                checked={selectedIds.includes(ch.id)}
                onChange={() => toggleChannel(ch.id)}
                style={{ width: 16, height: 16, accentColor: 'var(--brand)' }}
              />
              <span style={{ minWidth: 0, display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                <PlatformBadge platform={ch.platform} />
                <span style={{ fontWeight: 600, fontSize: 13.5, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{ch.title}</span>
              </span>
            </label>
          ))}
        </div>
      </Card>
          </div>
        </div>
        <div className="py-post-new-secondary-column">
          <div className="py-post-new-channel-settings">
      <Card pad="lg">
        <h3 style={{ margin: '0 0 4px', fontSize: 15, fontWeight: 700 }}>دکمه‌ها و متن انتهایی اختصاصی کانال‌ها</h3>
        <p style={{ margin: '0 0 12px', fontSize: 12.5, color: 'var(--text-2)', lineHeight: 1.9 }}>
          متن اصلی را یک‌بار بنویسید؛ سپس برای هر کانال، متن یا لینک انتهایی جداگانه تنظیم کنید. متن انتهایی فقط به همان کانال افزوده می‌شود. دکمه‌ها و کتابخانهٔ ذخیره‌شدهٔ هر کانال هم مثل قبل مستقل هستند. برای تشخیص بهتر لینک، واردکردن نشانی کامل مانند https://example.com پیشنهاد می‌شود.
        </p>
        {selectedChannels.length > 0 && (
          <div style={{ display: 'grid', gap: 10, marginBottom: 14 }}>
            {selectedChannels.map((channel) => (
              <ChannelFooterEditor
                key={channel.id}
                channel={channel}
                value={footerTextByChannel[channel.id] ?? ''}
                maxLength={MAX_CHANNEL_FOOTER}
                disabled={publishing || scheduling}
                onChange={(value) => setFooterTextByChannel((current) => ({ ...current, [channel.id]: value }))}
              />
            ))}
          </div>
        )}
        {selectedChannels.length === 0 ? (
          <div style={{ background: 'var(--surface-2)', color: 'var(--text-2)', borderRadius: 10, padding: '9px 12px', fontSize: 12.5 }}>
            ابتدا حداقل یک کانال مقصد را انتخاب کنید.
          </div>
        ) : (
          <div style={{ display: 'grid', gap: 12 }}>
            {selectedChannels.map((channel) => (
              <ChannelButtonEditor
                key={channel.id}
                channel={channel}
                rows={buttonsByChannel[channel.id] ?? []}
                onRowsChange={(rows) => setButtonsByChannel((current) => ({ ...current, [channel.id]: rows }))}
                onValidationError={setRowsError}
              />
            ))}
          </div>
        )}
        {selectedChannels.some((c) => c.platform === 'bale') && (
          <div style={{ marginTop: 14, padding: 12, borderRadius: 10, border: '1px solid var(--border)', background: 'var(--surface-2)', display: 'grid', gap: 8 }}>
            <strong style={{ fontSize: 13 }}>⚙️ شیوهٔ نمایش دکمه‌ها و منوهای کانال در بله:</strong>
            <div style={{ display: 'grid', gap: 8 }}>
              <label style={{ display: 'flex', alignItems: 'flex-start', gap: 8, cursor: 'pointer', fontSize: 12.5, lineHeight: 1.7 }}>
                <input
                  type="radio"
                  name="baleDisplayMode"
                  checked={baleDisplayMode === 'caption_links'}
                  onChange={() => setBaleDisplayMode('caption_links')}
                  disabled={publishing || scheduling}
                  style={{ marginTop: 4 }}
                />
                <span>
                  <strong>لینک‌های کلیکی استاندارد درون کپشن بله (پیش‌فرض؛ سازگار با ویرایش، ماجرا، مجله و آلبوم یکپارچه)</strong>
                  <span style={{ display: 'block', color: 'var(--text-2)', fontSize: 11.5 }}>
                    دکمه‌ها با فرمت رسمی Markdown بله در انتهای متن یا کپشن درج می‌شوند تا پیام بدون قفل قالب بماند؛ هم آلبوم چندتصویری (تا ۱۰۲۴ نویسه) یکپارچه ارسال می‌شود و هم منوهای «ویرایش»، «افزودن به ماجرا» و «پیشنهاد برای مجله» در بله فعال می‌مانند.
                  </span>
                </span>
              </label>
              <label style={{ display: 'flex', alignItems: 'flex-start', gap: 8, cursor: 'pointer', fontSize: 12.5, lineHeight: 1.7 }}>
                <input
                  type="radio"
                  name="baleDisplayMode"
                  checked={baleDisplayMode === 'inline_keyboard'}
                  onChange={() => setBaleDisplayMode('inline_keyboard')}
                  disabled={publishing || scheduling}
                  style={{ marginTop: 4 }}
                />
                <span>
                  <strong>دکمه‌های شیشه‌ای زیر پیام (کلاسیک)</strong>
                  <span style={{ display: 'block', color: 'var(--text-2)', fontSize: 11.5 }}>
                    باکس دکمه‌ها زیر پیام تک‌تصویر یا متنی قرار می‌گیرد (و در آلبوم چندتصویری زیر گالری ارسال می‌شود). توجه: در نسخهٔ وب بله (web.bale.ai) روی پیام‌های دارای دکمهٔ شیشه‌ای، گزینه‌های «ویرایش»، «افزودن به ماجرا» و «پیشنهاد برای مجله» توسط خود بله مخفی می‌شوند.
                  </span>
                </span>
              </label>
            </div>
          </div>
        )}
        {rowsError && <div className="field-error" role="alert" style={{ marginTop: 8 }}>{rowsError}</div>}
      </Card>
          </div>

      {selectedChannels.length > 0 && (
        <div className="py-post-new-preview">
          <Card pad="lg">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10, marginBottom: 12 }}>
            <div>
              <h3 style={{ margin: 0, fontSize: 15, fontWeight: 800 }}>پیش‌نمایش زنده در پلتفرم‌ها</h3>
              <p style={{ margin: '4px 0 0', color: 'var(--text-2)', fontSize: 12 }}>
                شبیه‌سازی دقیق نمایش پیام در پیام‌رسان‌ها به همراه رسانه و دکمه‌های شیشه‌ای
              </p>
            </div>
            <div style={{ display: 'flex', gap: 4, background: 'var(--surface-2)', padding: 3, borderRadius: 10 }}>
              <button
                type="button"
                onClick={() => setActivePreviewPlatform('all')}
                style={{
                  padding: '4px 10px',
                  borderRadius: 7,
                  border: 0,
                  background: activePreviewPlatform === 'all' ? 'var(--surface)' : 'transparent',
                  color: activePreviewPlatform === 'all' ? 'var(--brand)' : 'var(--text-2)',
                  fontWeight: activePreviewPlatform === 'all' ? 700 : 500,
                  fontSize: 12,
                  cursor: 'pointer',
                  boxShadow: activePreviewPlatform === 'all' ? 'var(--shadow-sm)' : 'none',
                  fontFamily: 'inherit',
                }}
              >
                همه کانال‌ها ({selectedChannels.length})
              </button>
              {['telegram', 'bale', 'rubika'].map((plat) => {
                const count = selectedChannels.filter((c) => c.platform === plat).length;
                if (count === 0) return null;
                return (
                  <button
                    key={plat}
                    type="button"
                    onClick={() => setActivePreviewPlatform(plat)}
                    style={{
                      padding: '4px 10px',
                      borderRadius: 7,
                      border: 0,
                      background: activePreviewPlatform === plat ? 'var(--surface)' : 'transparent',
                      color: activePreviewPlatform === plat ? 'var(--brand)' : 'var(--text-2)',
                      fontWeight: activePreviewPlatform === plat ? 700 : 500,
                      fontSize: 12,
                      cursor: 'pointer',
                      boxShadow: activePreviewPlatform === plat ? 'var(--shadow-sm)' : 'none',
                      fontFamily: 'inherit',
                    }}
                  >
                    {PLATFORM_FA[plat]} ({count})
                  </button>
                );
              })}
            </div>
          </div>

          <div style={{ display: 'grid', gap: 16 }}>
            {selectedChannels
              .filter((ch) => activePreviewPlatform === 'all' || ch.platform === activePreviewPlatform)
              .map((channel) => {
                const previewRows = (buttonsByChannel[channel.id] ?? [])
                  .filter((row) => row.label.trim() && normalizeButtonTarget(row.targetType, row.value));
                const isTelegram = channel.platform === 'telegram';
                const isBale = channel.platform === 'bale';
                const isRubika = channel.platform === 'rubika';
                const platformTheme = isTelegram ? '#2481cc' : isBale ? '#2eb872' : '#8a2be2';

                return (
                  <div
                    key={`preview-${channel.id}`}
                    style={{
                      border: '1px solid var(--border)',
                      borderRadius: 14,
                      background: 'var(--surface)',
                      overflow: 'hidden',
                      boxShadow: '0 2px 8px rgba(0,0,0,0.04)',
                    }}
                  >
                    {/* Channel Header Bar */}
                    <div
                      style={{
                        padding: '10px 14px',
                        background: 'var(--surface-2)',
                        borderBottom: '1px solid var(--border)',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                      }}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                        <span
                          style={{
                            width: 10,
                            height: 10,
                            borderRadius: '50%',
                            background: platformTheme,
                            display: 'inline-block',
                          }}
                        />
                        <strong style={{ fontSize: 13 }}>{channel.title}</strong>
                        <span style={{ fontSize: 11, color: 'var(--text-3)' }}>({channel.channelRef || 'کانال'})</span>
                      </div>
                      <span
                        style={{
                          fontSize: 11,
                          fontWeight: 700,
                          padding: '2px 8px',
                          borderRadius: 20,
                          background: `${platformTheme}18`,
                          color: platformTheme,
                        }}
                      >
                        {PLATFORM_FA[channel.platform]}
                      </span>
                    </div>

                    {/* Chat Bubble Simulation */}
                    <div style={{ padding: 16, background: 'var(--surface-3, var(--surface-2))' }}>
                      <div
                        style={{
                          maxWidth: 440,
                          margin: '0 auto',
                          background: 'var(--surface)',
                          borderRadius: '16px 16px 4px 16px',
                          border: '1px solid var(--border)',
                          padding: 12,
                          display: 'grid',
                          gap: 10,
                          boxShadow: '0 4px 14px rgba(0,0,0,0.06)',
                        }}
                      >
                        {/* Media Preview in Bubble */}
                        {mediaItems.length > 0 && (
                          <div style={{ position: 'relative', borderRadius: 10, overflow: 'hidden' }}>
                            {mediaItems[0].mime.startsWith('image/') && previewUrls[mediaItems[0].id] ? (
                              <img
                                src={previewUrls[mediaItems[0].id]}
                                alt="پیش‌نمایش تصویر"
                                style={{ width: '100%', maxHeight: 240, objectFit: 'cover', display: 'block', borderRadius: 10 }}
                              />
                            ) : (
                              <div
                                style={{
                                  height: 140,
                                  background: 'var(--surface-2)',
                                  borderRadius: 10,
                                  display: 'grid',
                                  placeItems: 'center',
                                  color: 'var(--text-2)',
                                  fontSize: 13,
                                }}
                              >
                                {mediaItems[0].mime.startsWith('video/') ? '🎬 فایل ویدیو پیوست شده' : '📎 فایل رسانه'}
                              </div>
                            )}
                            {mediaItems.length > 1 && (
                              <span
                                style={{
                                  position: 'absolute',
                                  bottom: 8,
                                  left: 8,
                                  background: 'rgba(0,0,0,0.7)',
                                  color: '#fff',
                                  fontSize: 11,
                                  padding: '3px 8px',
                                  borderRadius: 12,
                                  backdropFilter: 'blur(4px)',
                                }}
                              >
                                +{mediaItems.length - 1} تصویر دیگر
                              </span>
                            )}
                          </div>
                        )}

                        {/* Title (if any) */}
                        {title.trim() && (
                          <div style={{ fontWeight: 800, fontSize: 14, color: 'var(--text)', borderBottom: '1px dashed var(--border)', paddingBottom: 6 }}>
                            {title.trim()}
                          </div>
                        )}

                        {/* Body Text */}
                        <div
                          dir="auto"
                          style={{
                            whiteSpace: 'pre-wrap',
                            overflowWrap: 'anywhere',
                            fontSize: 13,
                            lineHeight: 1.9,
                            color: 'var(--text)',
                          }}
                        >
                          {websiteDraftItems.length > 0 ? (
                            <span>{faNumber(websiteDraftItems.length)} پست مجزا از وب‌سایت در این کانال منتشر خواهد شد.</span>
                          ) : body.trim() ? (
                            body.trim()
                          ) : (
                            <span style={{ color: 'var(--text-3)', fontStyle: 'italic' }}>متن پست در اینجا قرار می‌گیرد…</span>
                          )}
                        </div>

                        {/* Channel Specific Footer */}
                        {(footerTextByChannel[channel.id] ?? '').trim() && (
                          <div
                            style={{
                              paddingTop: 8,
                              borderTop: '1px dashed var(--border)',
                              fontSize: 12,
                              color: 'var(--text-2)',
                              whiteSpace: 'pre-wrap',
                              overflowWrap: 'anywhere',
                            }}
                          >
                            {(footerTextByChannel[channel.id] ?? '').trim()}
                          </div>
                        )}

                        {/* Bottom timestamp simulation */}
                        <div style={{ display: 'flex', justifyContent: 'flex-end', alignItems: 'center', gap: 4, marginTop: 2 }}>
                          <span style={{ fontSize: 10, color: 'var(--text-3)' }}>
                            {new Date().toLocaleTimeString('fa-IR', { hour: '2-digit', minute: '2-digit' })}
                          </span>
                          <span style={{ fontSize: 10, color: platformTheme }}>✓✓</span>
                        </div>

                        {/* Glass / Inline Buttons for Telegram & Bale (inline_keyboard mode) */}
                        {((isTelegram || (isBale && baleDisplayMode === 'inline_keyboard'))) && previewRows.length > 0 && (
                          <div
                            style={{
                              display: 'grid',
                              gridTemplateColumns: previewRows.length === 1 ? '1fr' : 'repeat(2, 1fr)',
                              gap: 6,
                              marginTop: 4,
                            }}
                          >
                            {previewRows.map((row, index) => (
                              <div
                                key={`${channel.id}-btn-${index}`}
                                style={{
                                  background: `${platformTheme}12`,
                                  border: `1px solid ${platformTheme}33`,
                                  borderRadius: 8,
                                  padding: '8px 10px',
                                  textAlign: 'center',
                                  color: platformTheme,
                                  fontWeight: 700,
                                  fontSize: 12,
                                  overflow: 'hidden',
                                  textOverflow: 'ellipsis',
                                  whiteSpace: 'nowrap',
                                }}
                              >
                                {row.label.trim()}
                              </div>
                            ))}
                          </div>
                        )}

                        {isBale && baleDisplayMode === 'inline_keyboard' && previewRows.length > 0 && (
                          <div style={{ fontSize: 11.5, color: 'var(--warning-text, #92400e)', background: 'rgba(245, 158, 11, 0.12)', borderRadius: 8, padding: '6px 10px', lineHeight: 1.7 }}>
                            {mediaItems.length >= 2
                              ? 'ℹ️ در آلبوم چندتصویری با دکمه شیشه‌ای، گالری و متن+دکمه در ۲ پیام متوالی ارسال می‌شوند و در web.bale.ai منوهای «ویرایش/ماجرا/مجله» روی پیام دکمه‌دار مخفی است.'
                              : 'ℹ️ در web.bale.ai روی پیام‌های دارای دکمه شیشه‌ای، منوهای «ویرایش»، «افزودن به ماجرا» و «پیشنهاد مجله» توسط بله مخفی می‌شوند؛ برای فعال‌سازی آن‌ها حالت «لینک‌های کلیکی درون کپشن» را انتخاب کنید.'}
                          </div>
                        )}

                        {isBale && baleDisplayMode === 'caption_links' && previewRows.length > 0 && (
                          <div style={{ borderTop: '1px solid var(--border)', paddingTop: 8, display: 'grid', gap: 4 }}>
                            <span style={{ fontSize: 11, color: '#059669', fontWeight: 700 }}>✅ لینک‌های کلیکی درون کپشن بله (ویرایش، ماجرا، مجله و ارسال یکپارچه فعال):</span>
                            {previewRows.map((row, index) => (
                              <div key={`${channel.id}-bale-md-${index}`} style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12 }}>
                                <span style={{ color: platformTheme, fontWeight: 700 }}>🔹 {row.label.trim()}</span>
                                <span dir="ltr" style={{ color: 'var(--text-3)', fontSize: 11 }}>({previewButtonDestination(channel.platform, row)})</span>
                              </div>
                            ))}
                          </div>
                        )}

                        {isTelegram && mediaItems.length >= 2 && previewRows.length > 0 && (
                          <div style={{ fontSize: 11.5, color: 'var(--text-2)', background: 'var(--surface-2)', borderRadius: 8, padding: '6px 10px', lineHeight: 1.7 }}>
                            ℹ️ در تلگرام (طبق محدودیت Bot API برای آلبوم)، گالری تصاویر ابتدا و متن همراه دکمه‌های شیشه‌ای بلافاصله زیر آن ارسال می‌شود.
                          </div>
                        )}

                        {/* Rubika links preview */}
                        {isRubika && previewRows.length > 0 && (
                          <div style={{ borderTop: '1px solid var(--border)', paddingTop: 8, display: 'grid', gap: 4 }}>
                            <span style={{ fontSize: 11, color: 'var(--text-3)' }}>پیوندهای شیشه‌ای روبیکا:</span>
                            {previewRows.map((row, index) => (
                              <div key={`${channel.id}-rubika-${index}`} style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12 }}>
                                <span style={{ color: platformTheme, fontWeight: 700 }}>🔗 {row.label.trim()}</span>
                                <span dir="ltr" style={{ color: 'var(--text-3)', fontSize: 11 }}>({previewButtonDestination(channel.platform, row)})</span>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
          </div>
          </Card>
        </div>
      )}
        </div>
      </div>

      <div className="py-post-new-schedule">
      <Card pad="lg">
        <Field label="تاریخ و ساعت انتشار (برای زمان‌بندی)" hint="تقویم شمسی — این فیلد فقط برای «زمان‌بندی» استفاده می‌شود.">
          <div style={{ display: 'grid', gap: 12 }}>
            {/* Quick schedule preset chips */}
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
              <span style={{ fontSize: 12, fontWeight: 700, color: 'var(--text-2)' }}>⚡ گزینه‌های سریع:</span>
              {schedulePresets.map((preset) => {
                const isSelected = scheduledAt && Math.abs(scheduledAt.getTime() - preset.date.getTime()) < 60_000;
                return (
                  <button
                    key={preset.label}
                    type="button"
                    onClick={() => {
                      setScheduledAt(new Date(preset.date));
                      toast.success(`زمان انتشار روی «${preset.label}» تنظیم شد.`);
                    }}
                    style={{
                      padding: '5px 12px',
                      borderRadius: 20,
                      border: `1px solid ${isSelected ? 'var(--brand)' : 'var(--border)'}`,
                      background: isSelected ? 'var(--brand-soft, rgba(37,99,235,0.08))' : 'var(--surface)',
                      color: isSelected ? 'var(--brand)' : 'var(--text)',
                      fontWeight: isSelected ? 700 : 500,
                      fontSize: 12,
                      cursor: 'pointer',
                      transition: 'all 0.15s ease',
                      fontFamily: 'inherit',
                    }}
                  >
                    {preset.label}
                  </button>
                );
              })}
            </div>
            <JalaliDateTimePicker value={scheduledAt} onChange={setScheduledAt} restrictToFuture />
          </div>
        </Field>
        <div style={{ background: 'var(--surface-2)', border: '1px solid var(--border)', borderRadius: 10, padding: '11px 13px', marginTop: 12 }}>
          <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13, fontWeight: 700, cursor: 'pointer' }}>
            <input type="checkbox" checked={recurrenceEnabled} onChange={(e) => setRecurrenceEnabled(e.target.checked)} />
            تکرار هفتگی (هر هفته در همین روز و ساعت)
          </label>
          {recurrenceEnabled && (
            <div style={{ marginTop: 8 }}>
              <Select value={String(recurrenceTotal)} onChange={(e) => setRecurrenceTotal(Number(e.target.value))}>
                {[2, 4, 6, 8, 12, 26, 52].map((n) => (
                  <option key={n} value={n}>{faNumber(n)} نوبت هفتگی</option>
                ))}
              </Select>
              <div style={{ fontSize: 11.5, color: 'var(--text-2)', lineHeight: 1.8, marginTop: 6 }}>
                در هر نوبت، نسخهٔ مستقل پست ساخته و با وضعیت و تلاش مجدد جداگانه منتشر می‌شود؛ نوبت بعدی هنگام انتشار نوبت جاری خودکار ایجاد می‌گردد و پس از ری‌استارت سرور هم تکراری یا گم نمی‌شود. لغو نوبت‌های آینده از صفحهٔ جزئیات پست انجام می‌شود.
              </div>
            </div>
          )}
        </div>
        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', marginTop: 10 }}>
          {!editMode && <Button data-tour="post-publish" onClick={() => void publishNow()} loading={publishing}>🚀 انتشار فوری</Button>}
          <Button data-tour="post-schedule" variant="soft" onClick={() => void schedule()} loading={scheduling}>{editMode ? 'ذخیره تغییرات زمان‌بندی' : '⏰ زمان‌بندی'}</Button>
          {editMode && <Button variant="ghost" onClick={() => navigate(`/dashboard/posts/${editPostId}`)}>انصراف</Button>}
        </div>
      </Card>
      </div>

      <Modal
        open={showTemplatesModal}
        onClose={() => setShowTemplatesModal(false)}
        title="✨ انتخاب قالب آماده محتوا"
        large
      >
        <div style={{ display: 'grid', gap: 14, padding: '4px 0' }}>
          <p style={{ margin: 0, fontSize: 13, color: 'var(--text-2)', lineHeight: 1.8 }}>
            یکی از ساختارهای استاندارد زیر را برای پست خود انتخاب کنید. با انتخاب هر قالب، متن آن به‌صورت آماده در ویرایشگر قرار می‌گیرد:
          </p>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(280px, 1fr))', gap: 12 }}>
            {POST_TEMPLATES.map((tmpl) => (
              <div
                key={tmpl.id}
                onClick={() => {
                  if (body.trim() && !window.confirm('متن فعلی شما با این قالب جایگزین خواهد شد. آیا ادامه می‌دهید؟')) {
                    return;
                  }
                  setBody(tmpl.content);
                  setShowTemplatesModal(false);
                  toast.success(`قالب «${tmpl.title}» اعمال شد.`);
                }}
                style={{
                  border: '1px solid var(--border)',
                  borderRadius: 12,
                  padding: 14,
                  cursor: 'pointer',
                  background: 'var(--surface)',
                  display: 'grid',
                  gap: 6,
                  transition: 'all 0.15s ease',
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <span style={{ fontSize: 22 }}>{tmpl.icon}</span>
                  <strong style={{ fontSize: 13.5 }}>{tmpl.title}</strong>
                </div>
                <p style={{ margin: 0, fontSize: 12, color: 'var(--text-3)', lineHeight: 1.6 }}>{tmpl.desc}</p>
              </div>
            ))}
          </div>
        </div>
      </Modal>
    </div>
  );
}
