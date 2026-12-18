// Đổi icon Lucide (lucide-react) → Android VectorDrawable (nét 2, đầu tròn)
import fs from 'node:fs'
const ICONS = '/home/claude/songtv/web/node_modules/lucide-react/dist/esm/icons'
const map = {
  ic_home: 'house', ic_apps: 'layout-grid', ic_heart: 'heart*', ic_heart_outline: 'heart', ic_settings: 'settings',
  ic_search: 'search', ic_back: 'arrow-left', ic_fullscreen: 'maximize', ic_fullscreen_exit: 'minimize',
  ic_play: 'play*', ic_pause: 'pause*', ic_prev: 'skip-back', ic_next: 'skip-forward', ic_hd: 'gauge',
  ic_aspect: 'ratio', ic_pip: 'picture-in-picture-2', ic_source: 'arrow-left-right', ic_list: 'list',
  ic_refresh: 'refresh-cw', ic_open: 'external-link', ic_add: 'plus', ic_close: 'x', ic_globe: 'globe',
  ic_drop: 'chevron-down', ic_volume: 'volume-2', ic_brightness: 'sun', ic_audio: 'audio-lines',
  ic_history: 'history', ic_library: 'library', ic_tv: 'tv', ic_bili: 'tv-minimal-play', ic_login: 'log-in',
  ic_news: 'newspaper', ic_sports: 'trophy', ic_movie: 'clapperboard', ic_kids: 'smile', ic_music: 'music', ic_star: 'star',
}
const n = (v) => Number(v || 0)
function toPath([tag, a]) {
  switch (tag) {
    case 'path': return a.d
    case 'circle': { const [cx, cy, r] = [n(a.cx), n(a.cy), n(a.r)]; return `M${cx - r},${cy}a${r},${r} 0 1,0 ${2 * r},0a${r},${r} 0 1,0 ${-2 * r},0` }
    case 'ellipse': { const [cx, cy, rx, ry] = [n(a.cx), n(a.cy), n(a.rx), n(a.ry)]; return `M${cx - rx},${cy}a${rx},${ry} 0 1,0 ${2 * rx},0a${rx},${ry} 0 1,0 ${-2 * rx},0` }
    case 'line': return `M${a.x1},${a.y1}L${a.x2},${a.y2}`
    case 'polyline': case 'polygon': {
      const p = String(a.points).trim().split(/[\s,]+/).map(Number)
      let d = `M${p[0]},${p[1]}`
      for (let i = 2; i < p.length; i += 2) d += `L${p[i]},${p[i + 1]}`
      return tag === 'polygon' ? d + 'Z' : d
    }
    case 'rect': {
      const [x, y, w, h] = [n(a.x), n(a.y), n(a.width), n(a.height)]
      const r = Math.min(n(a.rx ?? a.ry), w / 2, h / 2)
      if (!r) return `M${x},${y}h${w}v${h}h${-w}Z`
      return `M${x + r},${y}h${w - 2 * r}a${r},${r} 0 0 1 ${r},${r}v${h - 2 * r}a${r},${r} 0 0 1 ${-r},${r}h${-(w - 2 * r)}a${r},${r} 0 0 1 ${-r},${-r}v${-(h - 2 * r)}a${r},${r} 0 0 1 ${r},${-r}Z`
    }
    default: throw new Error('không hỗ trợ ' + tag)
  }
}
for (const [file, spec] of Object.entries(map)) {
  const filled = spec.endsWith('*')
  const name = spec.replace('*', '')
  const nodes = (await import(`${ICONS}/${name}.mjs`)).__iconNode
  const paths = nodes.map((node) => {
    const fill = filled ? '@android:color/white' : '@android:color/transparent'
    return `    <path android:pathData="${toPath(node)}" android:fillColor="${fill}" android:strokeColor="@android:color/white" android:strokeWidth="2" android:strokeLineCap="round" android:strokeLineJoin="round" />`
  }).join('\n')
  fs.writeFileSync(`${file}.xml`, `<?xml version="1.0" encoding="utf-8"?>
<!-- Lucide "${name}" (ISC licence) -->
<vector xmlns:android="http://schemas.android.com/apk/res/android"
    android:width="24dp" android:height="24dp" android:viewportWidth="24" android:viewportHeight="24"
    android:tint="?attr/colorControlNormal">
${paths}
</vector>
`)
}
console.log('ok', Object.keys(map).length)
