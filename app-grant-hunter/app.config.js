export default {
  name: 'grant-hunter',
  title: 'Grant Hunter · 지원사업 사냥꾼',
  tagline: 'Korean government support programs, judged against your business. 내 회사에 맞는 공고만.',
  lang: 'ko',
  repo: 'https://github.com/Dayoooun/grimoire-kiroween',
  theme: { accent: '#34d399', 'accent-2': '#fb923c', bg: '#0b1210', 'bg-2': '#111c18', card: '#14231e', line: '#22382f' },
  profileFields: [
    {
      key: 'region', label: 'Region 지역', type: 'select',
      options: ['서울', '부산', '대구', '인천', '광주', '대전', '울산', '세종', '경기', '강원', '충북', '충남', '전북', '전남', '경북', '경남', '제주'],
      help: 'Programs reserved for another region are banished.',
    },
    {
      key: 'stage', label: 'Stage 단계', type: 'select',
      options: ['예비창업', '창업', '기존'],
      help: '예비창업 = not yet registered, 창업 = under 7 years, 기존 = established.',
    },
    { key: 'focus', label: 'Main keyword 핵심 키워드', type: 'text', help: 'e.g. AI, 수출, 디자인 — boosts titles that mention it.' },
    {
      key: 'hide', label: 'Hide kind 숨길 유형', type: 'select', options: ['Loan', 'Training', 'Event', 'Export', '—'],
      help: 'Loan = 융자·보증. Many founders want grants, not debt.',
    },
    { key: 'threshold', label: 'Score to recommend', type: 'number' },
  ],
  defaultProfile: { region: '부산', stage: '창업', focus: 'AI', hide: 'Loan', threshold: 2 },
};
