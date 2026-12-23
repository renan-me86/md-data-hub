/** Nome de uma série a partir do caminho: até duas pastas + arquivo (ex.: "300K / rep1 / rmsd"). */
export function seriesName(path: string, fileName: string): string {
  const stem = fileName.replace(/\.[^.]+$/, '');
  const folders = (path || '').split('/').filter(Boolean).slice(0, -1).slice(-2);
  return [...folders, stem].join(' / ');
}
