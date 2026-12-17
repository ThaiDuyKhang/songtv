export interface Stream {
  u: string
  q: string
  r: string
  a: string
}

export interface Channel {
  id: string
  n: string
  l: string
  g: string[]
  c: string
  s: Stream[]
  w: string
  x: number
  o: number
  custom?: boolean
}

export interface CountryInfo {
  code: string
  name: string
  flag: string
  count: number
}

export interface CategoryInfo {
  id: string
  name: string
  count: number
}

export interface CatalogIndex {
  generated: string
  total_channels: number
  total_streams: number
  countries: CountryInfo[]
  categories: CategoryInfo[]
}

export type SearchRow = [string, string, string, number]

export const CATEGORY_LABEL: Record<string, string> = {
  general: 'Tổng hợp',
  news: 'Tin tức',
  sports: 'Thể thao',
  movies: 'Phim',
  series: 'Phim bộ',
  kids: 'Thiếu nhi',
  music: 'Âm nhạc',
  entertainment: 'Giải trí',
  culture: 'Văn hoá',
  documentary: 'Tài liệu',
  education: 'Giáo dục',
  lifestyle: 'Đời sống',
  comedy: 'Hài',
  animation: 'Hoạt hình',
  religious: 'Tôn giáo',
  business: 'Kinh doanh',
  shop: 'Mua sắm',
  travel: 'Du lịch',
  legislative: 'Nghị viện',
  weather: 'Thời tiết',
  family: 'Gia đình',
  auto: 'Xe cộ',
  cooking: 'Ẩm thực',
  science: 'Khoa học',
  tech: 'Công nghệ',
  xxx: '18+',
}

export const catLabel = (id: string) => CATEGORY_LABEL[id] || id
