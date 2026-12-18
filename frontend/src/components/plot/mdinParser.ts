/** Lê um arquivo de entrada de MD (Amber mdin/.in ou GROMACS .mdp) e deduz o intervalo entre frames gravados. */
export interface MdTimingResult {
  engine: 'amber' | 'gromacs';
  /** Passo de integração (ps) */
  stepPs: number;
  /** Passos entre frames gravados na trajetória (ntwx / nstxout-compressed) */
  writeEvery: number;
  /** Intervalo entre frames (ps) = stepPs × writeEvery */
  frameDtPs: number;
  /** Total de passos (nstlim / nsteps), se informado */
  totalSteps?: number;
  /** Frames esperados e duração (ns), se totalSteps conhecido */
  frames?: number;
  durationNs?: number;
}

function num(raw: string | undefined): number | undefined {
  if (raw === undefined) return undefined;
  const n = Number(raw.replace(/[dD]/, 'e'));
  return Number.isFinite(n) ? n : undefined;
}

function readPairs(text: string): Map<string, string> {
  const map = new Map<string, string>();
  const clean = text
    .split(/\r?\n/)
    .map((l) => l.replace(/[!;#].*$/, ''))
    .join('\n');
  // chave = valor (Amber aceita várias por linha, separadas por vírgula; mdp uma por linha)
  const re = /([A-Za-z_][\w-]*)\s*=\s*([-+0-9.eEdD]+)/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(clean)) !== null) map.set(m[1].toLowerCase(), m[2]);
  return map;
}

export function parseMdTiming(text: string): MdTimingResult {
  const kv = readPairs(text);
  let engine: 'amber' | 'gromacs';
  let stepPs: number | undefined;
  let writeEvery: number | undefined;
  let totalSteps: number | undefined;

  if (kv.has('ntwx') || kv.has('nstlim')) {
    engine = 'amber';
    stepPs = num(kv.get('dt')) ?? 0.001; // padrão do Amber: 1 fs
    writeEvery = num(kv.get('ntwx'));
    totalSteps = num(kv.get('nstlim'));
    if (writeEvery === undefined) throw new Error('ntwx não encontrado no arquivo (Amber).');
    if (writeEvery <= 0) throw new Error('ntwx = 0: esta simulação não grava trajetória.');
  } else if (kv.has('nsteps') || kv.has('nstxout-compressed') || kv.has('nstxtcout') || kv.has('nstxout')) {
    engine = 'gromacs';
    stepPs = num(kv.get('dt')) ?? 0.001;
    const compressed = num(kv.get('nstxout-compressed')) ?? num(kv.get('nstxtcout')) ?? 0;
    writeEvery = compressed > 0 ? compressed : num(kv.get('nstxout')) ?? 0;
    totalSteps = num(kv.get('nsteps'));
    if (writeEvery <= 0) throw new Error('nstxout-compressed/nstxout = 0: sem trajetória gravada no .mdp.');
  } else {
    throw new Error('Não encontrei ntwx/nstlim (Amber) nem nstxout-compressed/nsteps (GROMACS).');
  }
  if (!(stepPs > 0)) throw new Error('dt inválido no arquivo.');

  const frameDtPs = stepPs * writeEvery;
  const result: MdTimingResult = { engine, stepPs, writeEvery, frameDtPs };
  if (totalSteps && totalSteps > 0) {
    result.totalSteps = totalSteps;
    result.frames = Math.floor(totalSteps / writeEvery);
    result.durationNs = (totalSteps * stepPs) / 1000;
  }
  return result;
}
