export interface AuthUser {
  id: number;
  username: string;
  display_name: string;
  role: 'admin' | 'user';
  is_active: boolean;
  must_change_password: boolean;
  home_workspace_id: number;
}

export interface UserDirectoryItem {
  id: number;
  username: string;
  display_name: string;
}

export interface UserAdminItem {
  id: number;
  username: string;
  display_name: string;
  role: 'admin' | 'user';
  is_active: boolean;
  must_change_password: boolean;
  created_at: string;
}

export interface WorkspaceMember {
  user_id: number;
  username: string;
  display_name: string;
  role: 'viewer' | 'editor';
}

export interface WorkspaceItem {
  id: number;
  name: string;
  kind: 'private' | 'shared';
  owner_id: number;
  owner_name: string;
  my_role: 'owner' | 'editor' | 'viewer';
  members: WorkspaceMember[];
  created_at: string;
}

export interface NodeItem {
  id: number;
  workspace_id: number;
  parent_id: number | null;
  name: string;
  node_type: 'folder' | 'file';
  size_bytes: number;
  mime_type: string | null;
  is_tabular: boolean;
  path: string;
  created_at: string;
  updated_at: string;
}

export interface BreadcrumbItem {
  id: number;
  name: string;
}

export interface NodeListResponse {
  workspace_id: number;
  parent_id: number | null;
  breadcrumbs: BreadcrumbItem[];
  items: NodeItem[];
}

export interface BlockInfo {
  index: number;
  label: string;
  row_count: number;
}

export interface ColumnStat {
  key: string;
  label: string;
  dtype: string;
  is_numeric: boolean;
  count: number;
  min: number | null;
  max: number | null;
  mean: number | null;
  std: number | null;
}

export interface TableStatsResponse {
  path: string;
  node_id: number;
  name: string;
  workspace_id: number;
  can_edit: boolean;
  total_rows: number;
  block_index: number;
  blocks: BlockInfo[];
  metadata: Record<string, string>;
  parse_config: {
    delimiter: 'auto' | 'whitespace' | 'comma' | 'semicolon' | 'tab';
    skip_rows: number;
    comment_chars: string[];
    has_header: 'auto' | 'true' | 'false';
    column_labels: Record<string, string>;
  };
  columns: ColumnStat[];
}

export interface TableRowsResponse {
  node_id: number;
  page: number;
  page_size: number;
  total_rows: number;
  columns: { key: string; label: string }[];
  rows: Record<string, unknown>[];
}

export type ChartType = 'line' | 'markers' | 'scatter' | 'area' | 'histogram' | 'box' | 'violin';
export type LineDash = 'solid' | 'dash' | 'dot' | 'dashdot';
export type MarkerSymbol = 'circle' | 'square' | 'diamond' | 'triangle-up' | 'cross' | 'x';
export type ThemeName = 'publication' | 'minimal' | 'dark';
export type PaletteName = 'okabe-ito' | 'nature' | 'viridis' | 'plasma' | 'tab10' | 'md-script';

export interface SeriesConfig {
  id: string;
  nodeId: number;
  nodeName: string;
  nodePath?: string;
  blockIndex: number;
  name: string;
  xCol: string;
  yCol: string;
  xScale: number;
  xOffset: number;
  yScale: number;
  yOffset: number;
  /** Acompanha o cartão Tempo? Indefinido = automático (ver timeFollow.ts) */
  useTimeAxis?: boolean;
  rollingWindow: number;
  chartType: ChartType;
  histogramBins: number;
  panelIndex: number; // 0-based
  groupId: string; // empty string = no group
  visible: boolean;
  color: string;
  lineWidth: number;
  lineDash: LineDash;
  opacity: number;
  markerSymbol: MarkerSymbol;
  markerSize: number;
}

export interface GroupConfig {
  groupId: string;
  label: string;
  enabled: boolean;
  mode?: 'mean_sd' | 'concat';
  concatShiftX?: boolean;
  concatSingleColor?: boolean;
  showBoundaries?: boolean;
  showReplicas: boolean;
  replicaOpacity: number;
  bandOpacity: number;
  color: string;
  lineWidth: number;
  lineDash: LineDash;
  panelIndex: number;
}

export interface AxisOverride {
  label: string;
  min: string; // empty = auto
  max: string;
  scale: 'linear' | 'log';
  dtick: string; // empty = auto
}

export interface PanelOverride {
  title: string;
  independent: boolean;
  chartType: ChartType;
  xAxis: AxisOverride;
  yAxis: AxisOverride;
}

export interface ReferenceLine {
  id: string;
  orientation: 'h' | 'v';
  value: number;
  color: string;
  dash: LineDash;
  width: number;
  label: string;
  panelIndex: number; // -1 = all panels
}

export interface TextAnnotation {
  id: string;
  x: number;
  y: number;
  text: string;
  color: string;
  fontSize: number;
  panelIndex: number;
}

export interface StyleConfig {
  title: string;
  subtitle: string;
  theme: ThemeName;
  palette: PaletteName;
  widthUnit: 'px' | 'cm';
  width: number;
  height: number;
  marginTop: number;
  marginRight: number;
  marginBottom: number;
  marginLeft: number;
  paperBg: string;
  plotBg: string;
  fontFamily: string;
  titleFontSize: number;
  axisTitleFontSize: number;
  tickFontSize: number;
  legendFontSize: number;
  xAxis: AxisOverride;
  yAxis: AxisOverride;
  /** Margem (%) somada aos limites automáticos de X/Y; 0 = curva encosta nas bordas. Indefinido = padrão do Plotly */
  autoPadX?: number;
  autoPadY?: number;
  /** % de pontos ignorados em cada ponta ao calcular o limite automático de Y (corta picos isolados) */
  autoClipY?: number;
  ticksDirection: 'inside' | 'outside' | '';
  mirrorSpines: boolean;
  spineWidth: number;
  showGridX: boolean;
  showGridY: boolean;
  showMinorGrid: boolean;
  gridColor: string;
  gridDash: LineDash;
  showLegend: boolean;
  legendPosition: 'right' | 'top' | 'bottom' | 'inside-tr' | 'inside-tl' | 'inside-br' | 'inside-bl';
  legendOrientation: 'v' | 'h';
  legendBg: string;
  legendBorder: boolean;
  layoutMode: 'overlay' | 'subplots';
  gridRows: number;
  gridCols: number;
  syncAxes: boolean;
  sharedX: boolean;
  sharedY: boolean;
  hSpacing: number;
  vSpacing: number;
}

export type TimeUnit = 'fs' | 'ps' | 'ns' | 'us';

/** Conversão frame -> tempo do eixo X (transformação de dados: vira x_scale/x_offset no backend). */
export interface TimeAxisConfig {
  /** Intervalo entre frames consecutivos, na unidade `dtUnit` */
  dt: number;
  dtUnit: TimeUnit;
  /** Unidade mostrada no eixo; 'frame' mantém o índice bruto do arquivo */
  displayUnit: 'frame' | TimeUnit;
  /** Deslocamento somado ao eixo X, na unidade exibida (ex.: tempo absoluto inicial da trajetória) */
  offset: number;
  /** Se verdadeiro, o 1º frame (índice 1 do cpptraj) fica em t = 0 */
  zeroFirst: boolean;
}

export interface PlotStudioConfig {
  timeAxis?: TimeAxisConfig;
  style: StyleConfig;
  series: SeriesConfig[];
  groups: GroupConfig[];
  panels: Record<number, PanelOverride>;
  referenceLines: ReferenceLine[];
  annotations: TextAnnotation[];
}

export interface SeriesQueryResult {
  node_name: string;
  x_col: string;
  y_col: string;
  columns: { key: string; label: string }[];
  blocks: BlockInfo[];
  metadata: Record<string, string>;
  raw_point_count: number;
  downsampled: boolean;
  x: number[];
  y: number[];
  histogram?: {
    edges: number[];
    centers: number[];
    counts: number[];
    density: number[];
  };
  summary?: {
    count: number;
    min: number | null;
    q1: number | null;
    median: number | null;
    q3: number | null;
    max: number | null;
    mean: number | null;
    std: number | null;
  };
  sample_y?: number[];
}

export interface GroupQueryResult {
  mode?: 'mean_sd' | 'concat';
  x: number[];
  y?: number[];
  mean: number[];
  sd: number[];
  upper: number[];
  lower: number[];
  boundaries?: { x: number; series_id: string; label: string }[];
  segments?: { series_id: string; x: number[]; y: number[] }[];
  interpolated: boolean;
  /** A média cobre só o trecho de X comum a todas as réplicas; há dados de fora */
  truncated?: boolean;
  replica_count: number;
  raw_point_count: number;
  downsampled: boolean;
}

export interface PlotQueryResponse {
  mode: 'preview' | 'export';
  any_downsampled: boolean;
  series: Record<string, SeriesQueryResult>;
  groups: Record<string, GroupQueryResult>;
}

export interface PlotProjectSummary {
  id: number;
  workspace_id: number;
  workspace_name: string;
  workspace_kind: 'private' | 'shared';
  my_role: 'owner' | 'editor' | 'viewer';
  name: string;
  description: string;
  series_count: number;
  created_by_name: string;
  created_at: string;
  updated_at: string;
}

export interface PlotProjectDetail extends PlotProjectSummary {
  config: PlotStudioConfig;
  missing_node_ids: number[];
}

export interface PlotPresetItem {
  id: number;
  name: string;
  owner_id: number;
  owner_name: string;
  is_shared: boolean;
  can_edit: boolean;
  config: Partial<StyleConfig>;
  created_at: string;
  updated_at: string;
}

export interface OwnedWorkspace {
  id: number;
  name: string;
  members: { user_id: number; display_name: string; role: string }[];
}
