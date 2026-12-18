import { useEffect, useState } from "react";
import {
  Check,
  ImageUp,
  Loader2,
  Lock,
  Palette,
  RotateCcw,
  Trash2,
} from "lucide-react";
import {
  brandName,
  loadSite,
  saveSite,
  siteAsset,
  uploadSiteImage,
  useSite,
  useSiteEditable,
  type SiteConfig,
} from "../lib/site";
import { useSync } from "../lib/sync";

const field =
  "w-full rounded-lg border border-white/[0.09] bg-ink-950 px-3 py-2.5 text-[13.5px] text-chalk-100 outline-none placeholder:text-chalk-500 focus:border-gold-500/40";

function Label({
  text,
  hint,
  count,
  max,
  children,
}: {
  text: string;
  hint?: string;
  count?: number;
  max?: number;
  children: React.ReactNode;
}) {
  return (
    <label className="block">
      <span className="mb-1 flex items-baseline justify-between gap-2 text-[12.5px] font-medium text-chalk-300">
        {text}
        {max !== undefined && (
          <span
            className={`font-mono text-[11px] ${count! > max ? "text-gold-400" : "text-chalk-500"}`}
          >
            {count}/{max}
          </span>
        )}
      </span>
      {children}
      {hint && (
        <span className="mt-1 block text-[11.5px] leading-snug text-chalk-500">
          {hint}
        </span>
      )}
    </label>
  );
}

function ImageField({
  label,
  hint,
  kind,
  value,
  onChange,
}: {
  label: string;
  hint: string;
  kind: "logo" | "favicon" | "og";
  value: string;
  onChange: (v: string) => void;
}) {
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  return (
    <Label text={label} hint={err || hint}>
      <div className="flex items-center gap-2">
        <div
          className={`flex shrink-0 items-center justify-center overflow-hidden rounded-lg border border-white/[0.09] bg-ink-950 ${kind === "og" ? "h-11 w-[84px]" : "h-11 w-11"}`}
        >
          {value ? (
            <img
              src={siteAsset(value)}
              alt=""
              className="h-full w-full object-cover"
            />
          ) : (
            <ImageUp size={16} className="text-chalk-500" />
          )}
        </div>
        <input
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder="https://… hoặc tải ảnh lên"
          className={`${field} min-w-0 flex-1 font-mono text-[12px]`}
        />
        <label className="flex shrink-0 cursor-pointer items-center gap-1.5 rounded-lg bg-white/[0.07] px-3 py-2.5 text-[12.5px] text-chalk-200 hover:bg-white/[0.12]">
          {busy ? (
            <Loader2 size={14} className="animate-spin" />
          ) : (
            <ImageUp size={14} />
          )}
          <span className="hidden sm:inline">Tải lên</span>
          <input
            type="file"
            accept="image/png,image/jpeg,image/webp,image/svg+xml,image/x-icon,image/gif"
            className="hidden"
            onChange={async (e) => {
              const f = e.target.files?.[0];
              e.target.value = "";
              if (!f) return;
              setErr("");
              setBusy(true);
              try {
                onChange(await uploadSiteImage(kind, f));
              } catch (x) {
                setErr(x instanceof Error ? x.message : String(x));
              } finally {
                setBusy(false);
              }
            }}
          />
        </label>
        {value && (
          <button
            type="button"
            onClick={() => onChange("")}
            aria-label="Bỏ ảnh"
            className="shrink-0 rounded-lg bg-white/[0.07] p-2.5 text-chalk-300 hover:bg-white/[0.12]"
          >
            <Trash2 size={14} />
          </button>
        )}
      </div>
    </Label>
  );
}

/** Cài đặt → Thương hiệu & SEO: tên, logo, favicon, tiêu đề, mô tả, ảnh chia sẻ, mã xác minh. */
export function BrandSettings({
  Card,
}: {
  Card: (p: {
    title: string;
    icon: React.ReactNode;
    children: React.ReactNode;
  }) => React.ReactElement;
}) {
  const site = useSite();
  const { canEdit } = useSiteEditable();
  const sync = useSync();
  const [form, setForm] = useState<SiteConfig>(site);
  const [dirty, setDirty] = useState(false);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  // đăng nhập / đăng xuất thì hỏi lại quyền sửa
  useEffect(() => {
    void loadSite();
  }, [sync.user]);
  // cấu hình trên cầu nối về thì cập nhật form (khi chưa sửa dở)
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (!dirty) setForm(site);
  }, [site, dirty]);

  const up = <K extends keyof SiteConfig>(k: K, v: SiteConfig[K]) => {
    setForm((f) => ({ ...f, [k]: v }));
    setDirty(true);
    setMsg(null);
  };

  const save = async () => {
    setBusy(true);
    setMsg(null);
    try {
      await saveSite(form);
      setDirty(false);
      setMsg({
        ok: true,
        text: "Đã lưu. Web cập nhật ngay; Google / Facebook đọc bản mới sau tối đa 5 phút.",
      });
    } catch (e) {
      setMsg({ ok: false, text: e instanceof Error ? e.message : String(e) });
    } finally {
      setBusy(false);
    }
  };

  const url = (form.siteUrl || location.origin).replace(/\/+$/, "");
  const host = url.replace(/^https?:\/\//, "");

  return (
    <Card
      title="Thương hiệu & SEO"
      icon={<Palette size={16} className="text-gold-500" />}
    >
      {!canEdit && (
        <p className="mb-3 flex items-start gap-2 rounded-lg bg-white/[0.05] px-3 py-2 text-[12.5px] leading-relaxed text-chalk-400">
          <Lock size={14} className="mt-0.5 shrink-0 text-gold-500" />
          {sync.user
            ? `Tài khoản "${sync.user}" không phải quản trị nên chỉ xem được. Quản trị là tài khoản SóngTV tạo đầu tiên (hoặc đặt SITE_ADMINS trên cầu nối).`
            : "Đăng nhập tài khoản SóngTV quản trị (ở thẻ Tài khoản SóngTV phía trên) để sửa. Quản trị là tài khoản tạo đầu tiên trên cầu nối."}
        </p>
      )}
      {canEdit && (
        <>
          <fieldset className="grid gap-4">
            <div className="grid gap-3 sm:grid-cols-[1fr_1fr_1.4fr]">
              <Label text="Tên thương hiệu">
                <input
                  value={form.name}
                  onChange={(e) => up("name", e.target.value)}
                  placeholder="Sóng"
                  className={field}
                />
              </Label>
              <Label text="Phần tô màu" hint="Chữ màu vàng sau tên">
                <input
                  value={form.nameAccent}
                  onChange={(e) => up("nameAccent", e.target.value)}
                  placeholder="TV"
                  className={field}
                />
              </Label>
              <Label
                text="Dòng dưới tên"
                hint="Để trống: hiện số kênh, quốc gia"
              >
                <input
                  value={form.tagline}
                  onChange={(e) => up("tagline", e.target.value)}
                  placeholder="3.300+ kênh · 22 quốc gia"
                  className={field}
                />
              </Label>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <ImageField
                label="Logo"
                hint="Ảnh vuông, hiện ở góc trái. Để trống: biểu tượng TV"
                kind="logo"
                value={form.logo}
                onChange={(v) => up("logo", v)}
              />
              <ImageField
                label="Favicon"
                hint="Biểu tượng tab trình duyệt, vuông 512×512 (PNG/SVG)"
                kind="favicon"
                value={form.favicon}
                onChange={(v) => up("favicon", v)}
              />
            </div>

            <Label
              text="Tiêu đề trang (title)"
              hint="Nên 50–60 ký tự, có từ khoá chính"
              count={form.title.length}
              max={60}
            >
              <input
                value={form.title}
                onChange={(e) => up("title", e.target.value)}
                className={field}
              />
            </Label>
            <Label
              text="Mô tả (meta description)"
              hint="Nên 140–160 ký tự; Google và mạng xã hội hiện dưới tiêu đề"
              count={form.description.length}
              max={160}
            >
              <textarea
                value={form.description}
                onChange={(e) => up("description", e.target.value)}
                rows={3}
                className={`${field} resize-y`}
              />
            </Label>
            <Label text="Từ khoá (keywords)" hint="Cách nhau bằng dấu phẩy">
              <input
                value={form.keywords}
                onChange={(e) => up("keywords", e.target.value)}
                className={field}
              />
            </Label>

            <div className="grid gap-3 sm:grid-cols-[1fr_auto]">
              <ImageField
                label="Ảnh chia sẻ (og:image)"
                hint="1200×630, hiện khi gửi link qua Facebook, Zalo, Messenger"
                kind="og"
                value={form.ogImage}
                onChange={(v) => up("ogImage", v)}
              />
              <Label text="Màu thanh trình duyệt">
                <div className="flex items-center gap-2">
                  <input
                    type="color"
                    value={
                      /^#[0-9a-f]{6}$/i.test(form.themeColor)
                        ? form.themeColor
                        : "#05070e"
                    }
                    onChange={(e) => up("themeColor", e.target.value)}
                    className="h-11 w-11 cursor-pointer rounded-lg border border-white/[0.09] bg-ink-950 p-1"
                  />
                  <input
                    value={form.themeColor}
                    onChange={(e) => up("themeColor", e.target.value)}
                    className={`${field} w-28 font-mono text-[12px]`}
                  />
                </div>
              </Label>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <Label
                text="Địa chỉ chính thức của web"
                hint="Dùng cho canonical, sitemap. Để trống: địa chỉ đang mở"
              >
                <input
                  value={form.siteUrl}
                  onChange={(e) => up("siteUrl", e.target.value)}
                  placeholder="https://tv.thaiduykhang.com"
                  className={`${field} font-mono text-[12px]`}
                />
              </Label>
              <Label text="Cho máy tìm kiếm">
                <select
                  value={
                    /noindex/.test(form.robots)
                      ? "noindex, nofollow"
                      : "index, follow"
                  }
                  onChange={(e) => up("robots", e.target.value)}
                  className={field}
                >
                  <option value="index, follow">
                    Cho phép Google hiển thị web
                  </option>
                  <option value="noindex, nofollow">
                    Ẩn khỏi Google (noindex)
                  </option>
                </select>
              </Label>
              <Label
                text="Mã xác minh Google Search Console"
                hint='Chỉ phần content trong thẻ meta "google-site-verification"'
              >
                <input
                  value={form.googleVerification}
                  onChange={(e) => up("googleVerification", e.target.value)}
                  className={`${field} font-mono text-[12px]`}
                />
              </Label>
              <Label
                text="Mã xác minh Bing Webmaster"
                hint='Phần content trong thẻ meta "msvalidate.01"'
              >
                <input
                  value={form.bingVerification}
                  onChange={(e) => up("bingVerification", e.target.value)}
                  className={`${field} font-mono text-[12px]`}
                />
              </Label>
            </div>
          </fieldset>

          {/* Xem trước */}
          <div className="mt-5 grid items-start gap-3 lg:grid-cols-2">
            <div className="rounded-xl bg-white p-4 text-left">
              <p className="mb-2 font-mono text-[10px] uppercase tracking-[0.16em] text-neutral-400">
                Kết quả Google
              </p>
              <div className="flex items-center gap-2">
                <span className="flex h-7 w-7 items-center justify-center overflow-hidden rounded-full bg-neutral-100">
                  {form.favicon ? (
                    <img
                      src={siteAsset(form.favicon)}
                      alt=""
                      className="h-4 w-4 object-contain"
                    />
                  ) : (
                    <span className="text-[11px] font-bold text-neutral-500">
                      {(form.name || "S")[0]}
                    </span>
                  )}
                </span>
                <div className="min-w-0 leading-tight">
                  <p className="truncate text-[13px] text-neutral-800">
                    {brandName(form)}
                  </p>
                  <p className="truncate text-[11.5px] text-neutral-500">
                    {host}
                  </p>
                </div>
              </div>
              <p className="mt-1.5 line-clamp-1 text-[17px] leading-snug text-[#1a0dab]">
                {form.title || "Tiêu đề trang"}
              </p>
              <p className="mt-0.5 line-clamp-2 text-[13px] leading-snug text-neutral-600">
                {form.description || "Mô tả trang…"}
              </p>
            </div>
            <div className="overflow-hidden rounded-xl border border-white/[0.09] bg-[#242526] text-left">
              <div className="flex aspect-[1200/630] items-center justify-center bg-ink-950">
                {form.ogImage ? (
                  <img
                    src={siteAsset(form.ogImage)}
                    alt=""
                    className="h-full w-full object-cover"
                  />
                ) : (
                  <span className="font-title text-2xl font-extrabold text-chalk-100">
                    {form.name}
                    <span className="text-gold-500">{form.nameAccent}</span>
                  </span>
                )}
              </div>
              <div className="px-3 py-2.5">
                <p className="truncate font-mono text-[10.5px] uppercase text-[#b0b3b8]">
                  {host}
                </p>
                <p className="line-clamp-1 text-[14px] font-semibold text-[#e4e6eb]">
                  {form.title}
                </p>
                <p className="line-clamp-1 text-[12.5px] text-[#b0b3b8]">
                  {form.description}
                </p>
              </div>
            </div>
          </div>

          <div className="mt-4 flex flex-wrap items-center gap-2">
            <button
              onClick={() => void save()}
              disabled={busy || !dirty}
              className="flex items-center gap-1.5 rounded-lg bg-gold-500 px-4 py-2.5 text-[13px] font-semibold text-ink-950 disabled:opacity-50"
            >
              {busy ? (
                <Loader2 size={14} className="animate-spin" />
              ) : (
                <Check size={14} />
              )}{" "}
              Lưu thương hiệu & SEO
            </button>
            {dirty && (
              <button
                onClick={() => {
                  setForm(site);
                  setDirty(false);
                  setMsg(null);
                }}
                className="flex items-center gap-1.5 rounded-lg bg-white/[0.07] px-3.5 py-2.5 text-[13px] text-chalk-200 hover:bg-white/[0.12]"
              >
                <RotateCcw size={14} /> Huỷ thay đổi
              </button>
            )}
          </div>
        </>
      )}
      {msg && (
        <p
          className={`mt-2 text-[12.5px] ${msg.ok ? "text-jade-500" : "text-red-300"}`}
        >
          {msg.text}
        </p>
      )}
      <p className="mt-3 text-[11.5px] leading-relaxed text-chalk-500">
        Google, Facebook, Zalo không chạy JavaScript nên SóngTV chèn sẵn tiêu
        đề, mô tả, ảnh vào trang khi phục vụ (Worker Cloudflare), kèm robots.txt
        và sitemap.xml tự tạo.
      </p>
    </Card>
  );
}
