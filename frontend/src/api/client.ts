import type {
  AuthUser,
  NodeItem,
  NodeListResponse,
  PlotPresetItem,
  PlotProjectDetail,
  PlotProjectSummary,
  PlotQueryResponse,
  PlotStudioConfig,
  OwnedWorkspace,
  StyleConfig,
  TableRowsResponse,
  TableStatsResponse,
  UserAdminItem,
  UserDirectoryItem,
  WorkspaceItem,
} from '../types';

export class ApiError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

export const SESSION_EXPIRED_EVENT = 'mdhub:session-expired';

function reportExpiredSession(url: string, status: number) {
  // login e /me tratam o próprio 401
  if (status === 401 && url !== '/api/auth/login' && url !== '/api/auth/me') {
    window.dispatchEvent(new Event(SESSION_EXPIRED_EVENT));
  }
}

async function request<T>(url: string, options: RequestInit = {}): Promise<T> {
  const headers: Record<string, string> = {};
  if (!(options.body instanceof FormData)) {
    headers['Content-Type'] = 'application/json';
  }
  const res = await fetch(url, {
    credentials: 'include',
    ...options,
    headers: { ...headers, ...(options.headers as Record<string, string> | undefined) },
  });
  if (!res.ok) {
    let msg = `Erro HTTP ${res.status}`;
    try {
      const data = await res.json();
      if (typeof data?.detail === 'string') msg = data.detail;
      else if (Array.isArray(data?.detail)) msg = data.detail.map((d: { msg?: string }) => d.msg).join('; ');
    } catch {
      // ignore
    }
    reportExpiredSession(url, res.status);
    throw new ApiError(res.status, msg);
  }
  const ct = res.headers.get('content-type') || '';
  if (ct.includes('application/json')) {
    return (await res.json()) as T;
  }
  return undefined as T;
}

export const api = {
  // Auth
  login: (username: string, password: string) =>
    request<AuthUser>('/api/auth/login', { method: 'POST', body: JSON.stringify({ username, password }) }),
  logout: () => request<{ ok: boolean }>('/api/auth/logout', { method: 'POST' }),
  me: () => request<AuthUser>('/api/auth/me'),
  changePassword: (current_password: string, new_password: string) =>
    request<{ ok: boolean }>('/api/auth/change-password', {
      method: 'POST',
      body: JSON.stringify({ current_password, new_password }),
    }),

  // Users
  userDirectory: () => request<UserDirectoryItem[]>('/api/users/directory'),
  listUsers: () => request<UserAdminItem[]>('/api/users'),
  createUser: (payload: { username: string; display_name: string; password: string; role: 'admin' | 'user' }) =>
    request<UserAdminItem>('/api/users', { method: 'POST', body: JSON.stringify(payload) }),
  updateUser: (
    userId: number,
    payload: { display_name?: string; role?: 'admin' | 'user'; is_active?: boolean; password?: string }
  ) => request<UserAdminItem>(`/api/users/${userId}`, { method: 'PATCH', body: JSON.stringify(payload) }),
  deleteUser: (userId: number) => request<{ ok: boolean }>(`/api/users/${userId}`, { method: 'DELETE' }),

  ownedWorkspaces: (userId: number) => request<OwnedWorkspace[]>(`/api/users/${userId}/owned-workspaces`),
  transferWorkspace: (workspaceId: number, userId: number) =>
    request<{ ok: boolean }>(`/api/workspaces/${workspaceId}/owner`, {
      method: 'POST',
      body: JSON.stringify({ user_id: userId }),
    }),

  // Workspaces
  listWorkspaces: () => request<WorkspaceItem[]>('/api/workspaces'),
  createWorkspace: (name: string, members: { user_id: number; role: 'viewer' | 'editor' }[]) =>
    request<WorkspaceItem>('/api/workspaces', { method: 'POST', body: JSON.stringify({ name, members }) }),
  renameWorkspace: (workspaceId: number, name: string) =>
    request<WorkspaceItem>(`/api/workspaces/${workspaceId}`, { method: 'PATCH', body: JSON.stringify({ name }) }),
  replaceWorkspaceMembers: (workspaceId: number, members: { user_id: number; role: 'viewer' | 'editor' }[]) =>
    request<WorkspaceItem>(`/api/workspaces/${workspaceId}/members`, {
      method: 'PUT',
      body: JSON.stringify({ members }),
    }),
  deleteWorkspace: (workspaceId: number) =>
    request<{ ok: boolean }>(`/api/workspaces/${workspaceId}`, { method: 'DELETE' }),

  // Files & Folders
  listNodes: (workspaceId: number, params?: { parent_id?: number | null; q?: string; tabular_only?: boolean }) => {
    const sp = new URLSearchParams();
    if (params?.parent_id !== undefined && params.parent_id !== null) sp.set('parent_id', String(params.parent_id));
    if (params?.q) sp.set('q', params.q);
    if (params?.tabular_only) sp.set('tabular_only', 'true');
    const qs = sp.toString();
    return request<NodeListResponse>(`/api/workspaces/${workspaceId}/nodes${qs ? `?${qs}` : ''}`);
  },
  createFolder: (workspaceId: number, name: string, parent_id: number | null) =>
    request<NodeItem>(`/api/workspaces/${workspaceId}/folders`, {
      method: 'POST',
      body: JSON.stringify({ name, parent_id }),
    }),
  uploadFiles: (workspaceId: number, files: File[], parent_id: number | null, relativePaths?: string[], replace = false) => {
    const fd = new FormData();
    files.forEach((f) => fd.append('files', f, f.name));
    if (replace) fd.append('on_conflict', 'replace');
    if (parent_id !== null) fd.append('parent_id', String(parent_id));
    if (relativePaths && relativePaths.length === files.length) {
      fd.append('relative_paths', JSON.stringify(relativePaths));
    }
    return request<NodeItem[]>(`/api/workspaces/${workspaceId}/upload`, { method: 'POST', body: fd });
  },
  updateNode: (nodeId: number, payload: { name?: string; parent_id?: number | null; move?: boolean }) =>
    request<NodeItem>(`/api/nodes/${nodeId}`, { method: 'PATCH', body: JSON.stringify(payload) }),
  copyNode: (nodeId: number, target_workspace_id: number, target_parent_id: number | null) =>
    request<NodeItem>(`/api/nodes/${nodeId}/copy`, {
      method: 'POST',
      body: JSON.stringify({ target_workspace_id, target_parent_id }),
    }),
  deleteNode: (nodeId: number) => request<{ ok: boolean }>(`/api/nodes/${nodeId}`, { method: 'DELETE' }),
  downloadNodeUrl: (nodeId: number) => `/api/nodes/${nodeId}/download`,
  downloadZip: async (nodeIds: number[]) => {
    const res = await fetch('/api/nodes/download-zip', {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ node_ids: nodeIds }),
    });
    if (!res.ok) {
      reportExpiredSession('/api/nodes/download-zip', res.status);
      throw new ApiError(res.status, 'Falha ao gerar arquivo ZIP');
    }
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'arquivos_mdhub.zip';
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  },

  // Tables
  getTableStats: (
    nodeId: number,
    params?: { block_index?: number; delimiter?: string; skip_rows?: number; has_header?: string }
  ) => {
    const sp = new URLSearchParams();
    if (params?.block_index !== undefined) sp.set('block_index', String(params.block_index));
    if (params?.delimiter) sp.set('delimiter', params.delimiter);
    if (params?.skip_rows !== undefined) sp.set('skip_rows', String(params.skip_rows));
    if (params?.has_header) sp.set('has_header', params.has_header);
    const qs = sp.toString();
    return request<TableStatsResponse>(`/api/nodes/${nodeId}/table/stats${qs ? `?${qs}` : ''}`);
  },
  getTableRows: (
    nodeId: number,
    params: {
      page: number;
      page_size: number;
      block_index?: number;
      sort_col?: string;
      sort_dir?: 'asc' | 'desc';
      filter_col?: string;
      filter_val?: string;
      delimiter?: string;
      skip_rows?: number;
      has_header?: string;
    }
  ) => {
    const sp = new URLSearchParams();
    sp.set('page', String(params.page));
    sp.set('page_size', String(params.page_size));
    if (params.block_index !== undefined) sp.set('block_index', String(params.block_index));
    if (params.sort_col) sp.set('sort_col', params.sort_col);
    if (params.sort_dir) sp.set('sort_dir', params.sort_dir);
    if (params.filter_col) sp.set('filter_col', params.filter_col);
    if (params.filter_val) sp.set('filter_val', params.filter_val);
    if (params.delimiter) sp.set('delimiter', params.delimiter);
    if (params.skip_rows !== undefined) sp.set('skip_rows', String(params.skip_rows));
    if (params.has_header) sp.set('has_header', params.has_header);
    return request<TableRowsResponse>(`/api/nodes/${nodeId}/table?${sp.toString()}`);
  },
  updateTableConfig: (
    nodeId: number,
    payload: {
      delimiter?: string;
      skip_rows?: number;
      has_header?: string;
      column_labels?: Record<string, string>;
    }
  ) =>
    request<{ ok: boolean }>(`/api/nodes/${nodeId}/table/config`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),
  saveTableCopy: (
    nodeId: number,
    payload: {
      filename: string;
      format: 'csv' | 'tsv' | 'dat';
      columns: string[];
      rows: unknown[][];
    }
  ) =>
    request<NodeItem>(`/api/nodes/${nodeId}/table/save-copy`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  exportTableUrl: (nodeId: number, fmt: 'csv' | 'tsv', blockIndex = 0) =>
    `/api/nodes/${nodeId}/table/export?fmt=${fmt}&block_index=${blockIndex}`,

  // Plots
  queryPlot: (payload: {
    mode: 'preview' | 'export';
    series: {
      series_id: string;
      node_id: number;
      block_index: number;
      x_col?: string;
      y_col?: string;
      x_scale: number;
      x_offset: number;
      y_scale: number;
      y_offset: number;
      rolling_window: number;
      chart_type: string;
      histogram_bins: number;
      group_id?: string | null;
    }[];
    groups: { group_id: string; enabled: boolean; mode?: 'mean_sd' | 'concat'; concat_shift_x?: boolean }[];
  }) => request<PlotQueryResponse>('/api/plots/query', { method: 'POST', body: JSON.stringify(payload) }),

  listProjects: () => request<PlotProjectSummary[]>('/api/plots/projects'),
  getProject: (projectId: number) => request<PlotProjectDetail>(`/api/plots/projects/${projectId}`),
  createProject: (payload: {
    workspace_id: number;
    name: string;
    description: string;
    config: PlotStudioConfig;
  }) => request<PlotProjectDetail>('/api/plots/projects', { method: 'POST', body: JSON.stringify(payload) }),
  updateProject: (
    projectId: number,
    payload: { name?: string; description?: string; config?: PlotStudioConfig }
  ) => request<PlotProjectDetail>(`/api/plots/projects/${projectId}`, { method: 'PUT', body: JSON.stringify(payload) }),
  deleteProject: (projectId: number) =>
    request<{ ok: boolean }>(`/api/plots/projects/${projectId}`, { method: 'DELETE' }),

  listPresets: () => request<PlotPresetItem[]>('/api/plots/presets'),
  createPreset: (payload: { name: string; is_shared: boolean; config: Partial<StyleConfig> }) =>
    request<PlotPresetItem>('/api/plots/presets', { method: 'POST', body: JSON.stringify(payload) }),
  deletePreset: (presetId: number) =>
    request<{ ok: boolean }>(`/api/plots/presets/${presetId}`, { method: 'DELETE' }),
};
