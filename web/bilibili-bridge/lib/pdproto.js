'use strict';
/**
 * Minimal protobuf wire-format reader + PineDrama feed item extraction.
 *
 * The mini-drama feed (/tiktok/md/mini_drama/feed/v1/) is application/x-protobuf.
 * We only need a handful of fields, so instead of shipping .proto files we walk
 * the wire format directly and pull urls / meta-json out of each item message.
 */

function readVarint(buf, i) {
  let result = 0n;
  let shift = 0n;
  while (true) {
    if (i >= buf.length) throw new Error('varint overrun');
    const b = BigInt(buf[i++]);
    result |= (b & 0x7fn) << shift;
    if ((b & 0x80n) === 0n) return [result, i];
    shift += 7n;
    if (shift > 70n) throw new Error('varint too long');
  }
}

function parseFields(buf) {
  const out = [];
  let i = 0;
  while (i < buf.length) {
    let key;
    try {
      [key, i] = readVarint(buf, i);
    } catch {
      break;
    }
    const fn = Number(key >> 3n);
    const wt = Number(key & 7n);
    if (fn === 0) break;
    try {
      if (wt === 0) {
        let v;
        [v, i] = readVarint(buf, i);
        out.push({ fn, wt, v });
      } else if (wt === 1) {
        out.push({ fn, wt, data: buf.subarray(i, i + 8) });
        i += 8;
      } else if (wt === 2) {
        let len;
        [len, i] = readVarint(buf, i);
        const l = Number(len);
        out.push({ fn, wt, data: buf.subarray(i, i + l) });
        i += l;
      } else if (wt === 5) {
        out.push({ fn, wt, data: buf.subarray(i, i + 4) });
        i += 4;
      } else {
        break;
      }
    } catch {
      break;
    }
  }
  return out;
}

const str = (b) => (b ? b.toString('utf8') : '');

/** pull every json object embedded in a buffer (the app stores some meta as json strings) */
function jsonBlobs(buf) {
  const out = [];
  let i = 0;
  while (i < buf.length) {
    const start = buf.indexOf('{"', i, 'utf8');
    if (start < 0) break;
    let depth = 0;
    let j = start;
    let ok = false;
    while (j < buf.length) {
      const c = buf[j];
      if (c === 0x7b) depth++;
      else if (c === 0x7d) {
        depth--;
        if (depth === 0) {
          ok = true;
          j++;
          break;
        }
      } else if (c === 0x22) {
        j++;
        while (j < buf.length) {
          if (buf[j] === 0x5c) {
            j += 2;
            continue;
          }
          if (buf[j] === 0x22) break;
          j++;
        }
      }
      j++;
      if (j - start > 400000) break;
    }
    if (ok) {
      try {
        out.push(JSON.parse(buf.toString('utf8', start, j)));
        i = j;
        continue;
      } catch {
        /* not json, keep scanning */
      }
    }
    i = start + 1;
  }
  return out;
}

const URL_RE = /https:\/\/[^\x00-\x20"\\\x7f]{20,900}/g;

function classifyUrls(buf) {
  const urls = String(buf).match(URL_RE) || [];
  const uniq = [...new Set(urls)];
  const mp4 = [];
  let vtt = '';
  let play = '';
  let cover = '';
  for (const u of uniq) {
    if (u.includes('format=webvtt')) {
      vtt = vtt || u;
    } else if (u.includes('mime_type=video_mp4')) {
      mp4.push(u);
    } else if (u.includes('/aweme/v1/play/') && u.includes('signaturev3=')) {
      play = play || u;
    } else if (u.includes('.jpeg') && u.includes('cropcenter')) {
      cover = cover || u;
    }
  }
  return { mp4, vtt, play, cover };
}

/** gom mọi chuỗi bắt đầu bằng https:// trong các trường length-delimited (đệ quy) */
function collectStrings(buf, out, depth) {
  if (depth > 8) return;
  for (const f of parseFields(buf)) {
    if (f.wt !== 2 || !f.data.length) continue;
    if (f.data.length > 12 && f.data[0] === 0x68 && f.data.toString('latin1', 0, 8) === 'https://') {
      const t = f.data.toString('utf8');
      if (!/[\x00-\x20"\\]/.test(t)) {
        out.push(t);
        continue;
      }
    }
    collectStrings(f.data, out, depth + 1);
  }
}

function btOf(u) {
  const m = u.match(/[?&]bt=(\d+)/);
  return m ? Number(m[1]) : 0;
}

function bestMp4(list) {
  return [...list].sort((a, b) => btOf(b) - btOf(a))[0] || '';
}

/** Parse the whole feed proto into item objects. */
function parseFeed(buf) {
  const top = parseFields(buf);
  const itemBufs = top.filter((f) => f.fn === 4 && f.wt === 2).map((f) => f.data);
  return itemBufs.map(parseItem).filter(Boolean);
}

function parseItem(buf) {
  const fields = parseFields(buf);
  const item = {
    aweme_id: '',
    desc: '',
    create_time: 0,
    author_uid: '',
    author: '',
    sec_uid: '',
    collection_id: '',
    episode: null,
    total_episodes: null,
    vid: '',
    duration_ms: null,
    mp4: '',
    mp4_all: [],
    hls: '',
    subtitles: '',
    cover: '',
    play_url: '',
  };

  for (const f of fields) {
    if (f.fn === 1 && f.wt === 2) item.aweme_id = str(f.data);
    else if (f.fn === 2 && f.wt === 2) item.desc = str(f.data);
    else if (f.fn === 3 && f.wt === 0) item.create_time = Number(f.v);
    else if (f.fn === 4 && f.wt === 2) {
      for (const af of parseFields(f.data)) {
        if (af.fn === 1 && af.wt === 2) item.author_uid = str(af.data);
        else if (af.fn === 3 && af.wt === 2) item.author = str(af.data);
        else if (af.fn === 191 && af.wt === 2) item.sec_uid = str(af.data);
      }
    }
  }

  // đọc URL theo đúng ranh giới trường protobuf (quét chuỗi thô dễ dính byte của trường kế tiếp)
  const exact = [];
  collectStrings(buf, exact, 0);
  const urls = exact.length ? classifyUrls(exact.join('\n')) : classifyUrls(buf);
  item.mp4_all = urls.mp4;
  item.mp4 = bestMp4(urls.mp4);
  item.subtitles = urls.vtt;
  item.play_url = urls.play;
  item.cover = urls.cover;

  // field 63 = collection_id (id bộ phim). App 48.3.3 không còn gửi collection_id trong
  // meta JSON, và field này là STRING (wire type 2) chứ không phải varint — đọc sai kiểu
  // là mọi tập bị loại sạch, /pd/status trả withFree = 0.
  const cidField = fields.find((f) => f.fn === 63 && (f.wt === 2 || f.wt === 0))
  if (cidField) {
    const cid = cidField.wt === 2 ? str(cidField.data) : String(cidField.v)
    if (/^\d{15,}$/.test(cid.trim())) item.collection_id = cid.trim()
  }

  for (const j of jsonBlobs(buf)) {
    if (j.episode_num_in_list !== undefined) item.episode = Number(j.episode_num_in_list);
    if (j.video_total_nums !== undefined) item.total_episodes = Number(j.video_total_nums);
    if (j.collection_id_str) item.collection_id = String(j.collection_id_str);
    if (j.log_extra && j.log_extra.vid) item.vid = j.log_extra.vid;
    if (j.duration && !item.duration_ms) item.duration_ms = Math.round(Number(j.duration) * 1000);
  }

  if (!item.aweme_id) return null;
  return item;
}

module.exports = { parseFields, parseFeed, parseItem, jsonBlobs, readVarint };
