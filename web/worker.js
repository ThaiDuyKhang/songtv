/**
 * Worker Cloudflare của SóngTV: phục vụ file tĩnh như cũ, riêng trang chủ (/), robots.txt và sitemap.xml thì
 * chèn thương hiệu / meta / SEO lấy từ cầu nối (Cài đặt → Thương hiệu & SEO) — Google, Facebook, Zalo đọc HTML
 * mà không chạy JavaScript nên phải chèn sẵn ở đây. Cầu nối lỗi thì vẫn trả trang gốc.
 * Chỉ các đường dẫn trong "run_worker_first" (wrangler.jsonc) mới chạy Worker, file khác không tốn lượt.
 */
const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

async function loadSite(env) {
  const base = String(env.BRIDGE_URL || '').replace(/\/+$/, '')
  if (!base) return null
  try {
    const r = await fetch(`${base}/site`, { cf: { cacheTtl: 300, cacheEverything: true }, signal: AbortSignal.timeout(4000) })
    if (!r.ok) return null
    const j = await r.json()
    if (j.code !== 0 || !j.data) return null
    const abs = (u) => (u && u.startsWith('/site/file/') ? base + u : u || '')
    return { ...j.data, logo: abs(j.data.logo), favicon: abs(j.data.favicon), ogImage: abs(j.data.ogImage) }
  } catch {
    return null
  }
}

function headTags(s, origin) {
  const url = s.siteUrl || origin
  const name = `${s.name || ''}${s.nameAccent || ''}` || 'SóngTV'
  const tags = [
    `<meta name="description" content="${esc(s.description)}" />`,
    s.keywords && `<meta name="keywords" content="${esc(s.keywords)}" />`,
    `<meta name="robots" content="${esc(s.robots || 'index, follow')}" />`,
    `<meta name="theme-color" content="${esc(s.themeColor || '#05070e')}" />`,
    `<link rel="canonical" href="${esc(url)}/" />`,
    s.favicon && `<link rel="icon" href="${esc(s.favicon)}" />`,
    s.favicon && `<link rel="apple-touch-icon" href="${esc(s.favicon)}" />`,
    `<meta property="og:type" content="website" />`,
    `<meta property="og:site_name" content="${esc(name)}" />`,
    `<meta property="og:title" content="${esc(s.title)}" />`,
    `<meta property="og:description" content="${esc(s.description)}" />`,
    `<meta property="og:url" content="${esc(url)}/" />`,
    `<meta property="og:locale" content="vi_VN" />`,
    s.ogImage && `<meta property="og:image" content="${esc(s.ogImage)}" />`,
    `<meta name="twitter:card" content="${s.ogImage ? 'summary_large_image' : 'summary'}" />`,
    `<meta name="twitter:title" content="${esc(s.title)}" />`,
    `<meta name="twitter:description" content="${esc(s.description)}" />`,
    s.ogImage && `<meta name="twitter:image" content="${esc(s.ogImage)}" />`,
    s.googleVerification && `<meta name="google-site-verification" content="${esc(s.googleVerification)}" />`,
    s.bingVerification && `<meta name="msvalidate.01" content="${esc(s.bingVerification)}" />`,
    `<script type="application/ld+json">${JSON.stringify({
      '@context': 'https://schema.org',
      '@type': 'WebSite',
      name,
      alternateName: s.title,
      description: s.description,
      url: `${url}/`,
      inLanguage: 'vi',
    }).replace(/</g, '\\u003c')}</script>`,
  ]
  return tags.filter(Boolean).join('\n    ')
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url)

    if (url.pathname === '/robots.txt' || url.pathname === '/sitemap.xml') {
      const s = (await loadSite(env)) || {}
      const origin = s.siteUrl || url.origin
      if (url.pathname === '/robots.txt') {
        const allow = !/noindex/i.test(s.robots || '')
        return new Response(`User-agent: *\n${allow ? 'Allow: /' : 'Disallow: /'}\n\nSitemap: ${origin}/sitemap.xml\n`, {
          headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'public, max-age=3600' },
        })
      }
      return new Response(
        `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n  <url><loc>${esc(origin)}/</loc><changefreq>daily</changefreq><priority>1.0</priority></url>\n</urlset>\n`,
        { headers: { 'Content-Type': 'application/xml; charset=utf-8', 'Cache-Control': 'public, max-age=3600' } },
      )
    }

    const res = await env.ASSETS.fetch(request)
    if (!(res.headers.get('content-type') || '').includes('text/html')) return res
    const s = await loadSite(env)
    if (!s) return res

    return new HTMLRewriter()
      .on('title', { element: (e) => e.setInnerContent(s.title || 'SóngTV') })
      .on('meta[name="description"]', { element: (e) => e.remove() })
      .on('meta[property^="og:"]', { element: (e) => e.remove() })
      .on('meta[name^="twitter:"]', { element: (e) => e.remove() })
      .on('meta[name="theme-color"]', { element: (e) => (s.themeColor ? e.remove() : undefined) })
      .on('link[rel="icon"]', { element: (e) => (s.favicon ? e.remove() : undefined) })
      .on('head', { element: (e) => e.append(`\n    ${headTags(s, url.origin)}\n  `, { html: true }) })
      .transform(res)
  },
}
