export default {
  name: 'hackathon-radar',
  title: 'Hackathon Radar',
  tagline: 'Open online hackathons, sorted by deadline and judged by what you can actually enter.',
  lang: 'en',
  repo: 'https://github.com/Dayoooun/grimoire-kiroween',
  theme: { accent: '#c084fc', 'accent-2': '#fb923c' },
  profileFields: [
    {
      key: 'mode', label: 'Preferred format', type: 'select', options: ['Online', 'In-person'],
    },
    {
      key: 'travel', label: 'Can you travel?', type: 'select', options: ['Needs travel', 'yes'],
      help: '"Needs travel" = banish in-person-only events. Pick "yes" to keep them.',
    },
    {
      key: 'theme', label: 'Theme you love', type: 'select',
      options: ['Machine Learning/AI', 'Beginner Friendly', 'Open Ended', 'Social Good', 'Web', 'Education', 'Design', 'Productivity', 'Health', 'Blockchain', 'Gaming', 'Fintech'],
    },
    {
      key: 'minPrize', label: 'Smallest prize worth your weekend', type: 'select',
      options: ['Prize $50k+', 'Prize $10k+', 'Prize < $10k'],
    },
    { key: 'keyword', label: 'Keyword in the title', type: 'text', help: 'e.g. agent, Kiro, climate' },
    { key: 'threshold', label: 'Score to recommend', type: 'number' },
  ],
  defaultProfile: { mode: 'Online', travel: 'Needs travel', theme: 'Machine Learning/AI', minPrize: 'Prize $10k+', keyword: 'AI', threshold: 3 },
};
