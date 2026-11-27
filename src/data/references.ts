export interface Reference {
  id: string;
  authors: string;
  year: string;
  title: string;
  venue: string;
  doi?: string;
  url?: string;
}

/** Mirrors the README Bibliography section — keep both in sync. */
export const REFERENCES: Reference[] = [
  {
    id: 'verhagen2026',
    authors: 'Verhagen, R., Kox, E., Norén, A., Lingam, N., & van Doorn, E.',
    year: '2026',
    title: 'Modular Testbed for Human-Autonomy Teaming: A Drone Swarm Firefighting Demonstration',
    venue: 'Proceedings of the Human Factors and Ergonomics Society Annual Meeting',
    doi: '10.1177/10711813261498720',
  },
  {
    id: 'olapade2026',
    authors: 'Olapade, M., & Flores, H.',
    year: '2026',
    title: 'Human-Centered Autonomous Drone Deployments: A Comprehensive Survey on Applications, Challenges, and Future Directions',
    venue: 'ResearchGate preprint',
    url: 'https://doi.org/10.21203/rs.3.rs-9971201/v1',
  },
  {
    id: 'barca2026',
    authors: 'Barca, J. C.',
    year: '2026',
    title: 'A review of human swarm interaction',
    venue: 'IJRA, 15(1), 80–88',
    url: 'https://doi.org/10.11591/ijra.v15i1.pp80-88',
  },
  {
    id: 'dasilva2024',
    authors: 'da Silva Tchilian, R., Moreno, U. F., & Netto, M.',
    year: '2024',
    title: 'Human–swarm interaction simulation platform to assess sense of agency',
    venue: 'Journal of Control, Automation and Electrical Systems, 35(2), 235–251',
    doi: '10.1007/s40313-023-01058-6',
  },
];

export function cite(id: string): string {
  const r = REFERENCES.find((x) => x.id === id);
  if (!r) return '';
  const first = r.authors.split(',')[0].trim();
  return `${first} et al., ${r.year}`;
}
