import axios from 'axios';

import { API_BASE_URL } from '../config/api';

const api = axios.create({
  baseURL: API_BASE_URL,
});

// Интерцептор для добавления токена авторизации
api.interceptors.request.use((config) => {
  const token = localStorage.getItem('access_token');
  if (token) {
    const header = process.env.REACT_APP_STAGING_BASIC_GATE === 'true'
      ? 'X-Afisha-Admin-Authorization'
      : 'Authorization';
    config.headers[header] = `Bearer ${token}`;
  }
  return config;
});

// Интерцептор для обработки ошибок авторизации
api.interceptors.response.use(
  (response) => response,
  (error) => {
    if (error.response?.status === 401) {
      const url: string | undefined = error.config?.url;
      const onLoginRequest = url?.includes('/auth/login');
      const isOnLoginPage = typeof window !== 'undefined' && window.location.pathname === '/admin/login';
      // Do NOT redirect for invalid login attempt; let the page show the error
      if (onLoginRequest || isOnLoginPage) {
        return Promise.reject(error);
      }
      localStorage.removeItem('access_token');
      if (typeof window !== 'undefined') {
        window.location.href = '/admin/login';
      }
    }
    return Promise.reject(error);
  }
);

export interface Category {
  id: number;
  name: string;
  slug: string;
  is_active: boolean;
}

export const normalizeCategoryList = (data: unknown): Category[] => {
  if (Array.isArray(data)) {
    return data as Category[];
  }
  if (data && typeof data === 'object') {
    const items = (data as { items?: unknown }).items;
    if (Array.isArray(items)) {
      return items as Category[];
    }
  }
  return [];
};

export type PublicationStatus = 'draft' | 'published' | 'archived';
export type EventStatus = 'scheduled' | 'cancelled' | 'postponed';
export interface Organizer { id: number; name: string; public_contact?: string | null; }
export interface OrganizerPayload { name: string; public_contact: string; }

export interface Event {
  organizer?: { name: string } | null;
  id: number;
  title: string;
  description?: string;
  datetime: string;
  time_specified?: boolean;
  end_at?: string | null;
  location: string;
  image_url?: string | null;
  category_id?: number | null;
  category_ids?: number[];
  categories?: Category[];
  audience?: string | null;
  benefit?: string | null;
  participants_expected?: number | null;
  participants_qualifier?: string | null;
  experts?: string | null;
  price_terms?: string | null;
  venue_name?: string | null;
  category?: Category | null;
  creator_id?: number;
  verified_at?: string | null;
  publication_status: PublicationStatus;
  event_status: EventStatus;
  price?: number | null;
  price_kind?: 'unknown' | 'free' | 'fixed' | 'from' | 'range' | 'by_request';
  price_amount?: string | null;
  price_max?: string | null;
  currency?: string | null;

  rating?: number | null;
  discount?: number | null;
  payment_url?: string | null;
  organizer_id?: number | null;
  event_url?: string | null;
  source?: string | null;
}

export type AdminEventScope = 'current' | 'past' | 'drafts' | 'all';

export interface PaginatedEventsResponse {
  items: Event[];
  page: number;
  limit: number;
  total_items: number;
  total_pages: number;
}

export interface EventListParams {
  date?: string;
  date_from?: string;
  date_to?: string;
  category?: string;
  sort?: 'asc' | 'desc';
}

export interface EventCreate {
  title: string;
  description?: string;
  datetime: string;
  time_specified?: boolean;
  end_at?: string | null;
  location: string;
  image_url?: string | null;
  category_id?: number | null;
  category_ids?: number[];
  categories?: Category[];
  audience?: string | null;
  benefit?: string | null;
  participants_expected?: number | null;
  participants_qualifier?: string | null;
  experts?: string | null;
  price_terms?: string | null;
  venue_name?: string | null;
  price?: number | null;
  price_kind?: 'unknown' | 'free' | 'fixed' | 'from' | 'range' | 'by_request';
  price_amount?: string | null;
  price_max?: string | null;
  currency?: string | null;

  rating?: number | null;
  discount?: number | null;
  payment_url?: string | null;
  organizer_id?: number | null;
  event_url?: string | null;
  source?: string | null;
}

export interface EventUpdate {
  title?: string;
  description?: string;
  datetime?: string;
  time_specified?: boolean;
  end_at?: string | null;
  location?: string;
  image_url?: string | null;
  category_id?: number | null;
  category_ids?: number[];
  categories?: Category[];
  audience?: string | null;
  benefit?: string | null;
  participants_expected?: number | null;
  participants_qualifier?: string | null;
  experts?: string | null;
  price_terms?: string | null;
  venue_name?: string | null;
  price?: number | null;
  price_kind?: 'unknown' | 'free' | 'fixed' | 'from' | 'range' | 'by_request';
  price_amount?: string | null;
  price_max?: string | null;
  currency?: string | null;

  rating?: number | null;
  discount?: number | null;
  payment_url?: string | null;
  organizer_id?: number | null;
  event_url?: string | null;
  source?: string | null;
}

export interface User {
  id: number;
  username: string;
  is_admin: boolean;
}

export interface LoginData {
  username: string;
  password: string;
}

export interface TokenResponse {
  access_token: string;
  token_type: string;
}

export const eventsApi = {
  getAdminAll: (page = 1, limit = 50, publication_status?: PublicationStatus | '', scope?: AdminEventScope) =>
    api.get<PaginatedEventsResponse>('/admin/events/', { params: { page, limit, ...(publication_status ? { publication_status } : {}), ...(scope ? { scope } : {}) } }),
  getAdminCounts: () => api.get<Record<AdminEventScope, number>>('/admin/events/counts'),
  bulk: (ids: number[], action: 'publish' | 'unpublish' | 'category' | 'delete', category_id?: number, confirmed = false) =>
    api.post<{ processed_count: number; skipped_count: number; error_count: number; results: { id: number; outcome: string; reason: string }[] }>(
      '/admin/events/bulk', { ids, action, category_id, confirmed }),
  getAdminById: (id: number) => api.get<Event>(`/admin/events/${id}`),
  verify: (id: number) => api.post<Event>(`/admin/events/${id}/verify`),
  changePublication: (id: number, publication_status: 'draft' | 'published' | 'archived') =>
    api.patch<Event>(`/admin/events/${id}/publication`, { publication_status }),
  changeStatus: (id: number, event_status: 'scheduled' | 'cancelled' | 'postponed') =>
    api.patch<Event>(`/admin/events/${id}/status`, { event_status }),
  getAll: (
    page = 1,
    limit = 10,
    params?: EventListParams
  ) => {
    const queryParams: Record<string, string | number> = Object.fromEntries(
      Object.entries({ page, limit, ...params }).filter(([, value]) => value !== undefined && value !== '')
    ) as Record<string, string | number>;

    return api.get<PaginatedEventsResponse>(`/events/`, { params: queryParams });
  },
  getById: (id: number) => api.get<Event>(`/events/${id}`),
  create: (data: EventCreate) => api.post<Event>('/events/', data),
  update: (id: number, data: EventUpdate) => api.put<Event>(`/events/${id}`, data),
  delete: (id: number) => api.delete(`/events/${id}`),
  uploadImage: (file: File) => {
    const formData = new FormData();
    formData.append('file', file);
    return api.post<{ image_url: string }>('/events/upload-image', formData, {
      headers: {
        'Content-Type': 'multipart/form-data',
      },
    });
  },
};

export const organizersApi = {
  getAll: () => api.get<Organizer[]>('/admin/organizers/'),
  create: (data: OrganizerPayload) => api.post<Organizer>('/admin/organizers/', data),
  update: (id: number, data: Partial<OrganizerPayload>) => api.patch<Organizer>(`/admin/organizers/${id}`, data),
};

export interface CategoryCreatePayload {
  name: string;
  slug?: string;
  is_active?: boolean;
}

export interface CategoryUpdatePayload {
  name?: string;
  slug?: string;
  is_active?: boolean;
}

export const categoriesApi = {
  getAll: async (includeInactive = false) => {
    const response = await api.get<unknown>(`/categories/`, {
      params: { include_inactive: includeInactive },
    });
    return {
      ...response,
      data: normalizeCategoryList(response.data),
    } as typeof response & { data: Category[] };
  },
  create: (data: CategoryCreatePayload) => api.post<Category>('/categories/', data),
  update: (id: number, data: CategoryUpdatePayload) => api.put<Category>(`/categories/${id}`, data),
  delete: (id: number) => api.delete(`/categories/${id}`),
};

export const authApi = {
  login: (data: LoginData) => {
    const body = `grant_type=password&username=${encodeURIComponent(data.username)}&password=${encodeURIComponent(data.password)}`;
    return api.post<TokenResponse>('/auth/login', body, {
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    });
  },
  me: () => api.get<User>('/auth/me'),
};

export default api;

export interface ImportSource {
  id: number; name: string; base_url: string; state: string; access_method: string;
  permission_basis: string | null; permission_reference: string | null;
  terms_url: string | null; terms_checked_at: string | null; review_due_at: string | null;
  robots_state: string; policy_version: number;
}
export interface ImportRun {
  id: string; source_id: number; status: string; requested_url: string;
  error_code: string | null; record_errors: {code: string; attempt: number}[];
  records_seen: number; candidates_created: number; candidates_unchanged: number;
}
export interface ImportCandidate {
  id: number; source_id: number; revision: number; title: string | null;
  review_status: string; start_at: string | null; reviewed_revision: number | null;
  source_url: string; original_start: string | null; time_resolution: string;
  city: string | null; venue_name: string | null; address: string | null;
  warnings: string[]; field_provenance: Record<string, unknown>;
  proposed_organizer_id: number | null; linked_event_id: number | null;
  organizer_name: string | null; organizer_url: string | null; official_event_url: string | null;
  price_kind: string; price_amount: string | null; currency: string | null; proposed_event_status: string | null;
  matches: {id: number; event_id: number | null; reason_codes: string[]; score: string}[];
}
export const importApi = {
  sources: () => api.get<ImportSource[]>('/admin/import/sources'),
  runs: () => api.get<ImportRun[]>('/admin/import/runs'),
  start: (source_id: number, url: string, key: string) => api.post<ImportRun>('/admin/import/runs', {source_id,url}, {headers:{'Idempotency-Key':key}}),
  candidates: (page = 1) => api.get<{items: ImportCandidate[]; total_pages: number}>('/admin/import/candidates', {params:{page,limit:20}}),
  candidate: (id: number) => api.get<ImportCandidate>(`/admin/import/candidates/${id}`),
  approve: (c: ImportCandidate, dismissed: boolean) => api.post<ImportCandidate>(`/admin/import/candidates/${c.id}/approve`, {
    expected_revision:c.revision, time_decision:'accept', organizer_decision:'unresolved',
    match_decisions:c.matches.map(m => ({match_id:m.id,decision:dismissed ? 'not_a_duplicate' : 'defer'})),
  }),
  reject: (c: ImportCandidate, review_note: string) => api.post<ImportCandidate>(`/admin/import/candidates/${c.id}/reject`, {expected_revision:c.revision,review_note}),
  promote: (c: ImportCandidate) => api.post<ImportCandidate>(`/admin/import/candidates/${c.id}/promote`, {expected_revision:c.revision}),
  link: (c: ImportCandidate, event_id: number) => api.post<ImportCandidate>(`/admin/import/candidates/${c.id}/link`, {expected_revision:c.revision,event_id}),
  edit: (c: ImportCandidate, data: {start_at: string; city: string; venue_name: string; review_note: string}) => api.patch<ImportCandidate>(`/admin/import/candidates/${c.id}`, {expected_revision:c.revision,...data}),
  recheck: (c: ImportCandidate, key: string) => api.post<ImportRun>(`/admin/import/candidates/${c.id}/recheck`, {}, {headers:{'Idempotency-Key':key}}),
};

export type ArticleStatus = 'draft' | 'published' | 'archived';
export interface Article {
  id: number; title: string; slug: string; excerpt: string | null; content: string | null;
  cover_image_url: string | null; category: string | null; seo_title: string | null;
  seo_description: string | null; author_name: string | null; publication_status: ArticleStatus;
  published_at: string | null; created_at: string; updated_at: string;
}
export type ArticleInput = Partial<Omit<Article, 'id' | 'publication_status' | 'published_at' | 'created_at' | 'updated_at'>>;
export const articlesApi = {
  list: (page = 1) => api.get<{items: Article[]; total_pages: number}>('/admin/articles/', {params: {page, limit: 20}}),
  get: (id: number) => api.get<Article>(`/admin/articles/${id}`),
  create: (data: ArticleInput) => api.post<Article>('/admin/articles/', data),
  update: (id: number, data: ArticleInput) => api.put<Article>(`/admin/articles/${id}`, data),
  publish: (id: number) => api.post<Article>(`/admin/articles/${id}/publish`),
  unpublish: (id: number) => api.post<Article>(`/admin/articles/${id}/unpublish`),
  archive: (id: number) => api.post<Article>(`/admin/articles/${id}/archive`),
  uploadCover: (file: File) => {
    const form = new FormData(); form.append('file', file);
    return api.post<{image_url: string}>('/admin/articles/upload-cover', form);
  },
};

export interface PlacementRequest {
  id: number;
  request_type: 'event' | 'advertising' | 'partnership';
  contact_name: string;
  contact_email: string;
  organization: string | null;
  contact_phone: string | null;
  message: string;
  status: 'new' | 'reviewed' | 'rejected';
  created_at: string;
}

export type PlacementRequestStatus = PlacementRequest['status'];

export const PLACEMENT_REQUESTS_UPDATED_EVENT = 'afisha:placement-requests-updated';

export interface PlacementRequestList {
  items: PlacementRequest[];
  total_items: number;
  new_count: number;
}

export const placementRequestsApi = {
  list: () => api.get<PlacementRequestList>('/admin/placement-requests/'),
  updateStatus: (id: number, status: PlacementRequestStatus) =>
    api.patch<PlacementRequest>(`/admin/placement-requests/${id}`, { status }),
};

/** Readable text of a FastAPI error: field messages from 422, plain detail otherwise. */
export const articleErrorMessage = (error: any): string => {
  const detail = error?.response?.data?.detail;
  if (detail?.fields) return Object.entries(detail.fields).map(([k, v]) => `${k}: ${v}`).join('; ');
  if (Array.isArray(detail)) return detail.map((d: any) => `${(d.loc || []).slice(1).join('.')}: ${d.msg}`).join('; ');
  return typeof detail === 'string' ? detail : 'Ошибка запроса';
};

export interface Promotion {
  id: number; event_id: number | null; external_url: string | null; image_url: string | null;
  title: string; cta: string; starts_at: string | null; ends_at: string | null;
  sort_order: number; is_active: boolean; is_ad: boolean; label: string | null; erid: string | null;
}
export type PromotionPayload = Omit<Promotion, 'id'>;
export interface SiteConfig { telegram_url: string | null; utm_source: string; }
export interface EngagementRow { target_type: 'event' | 'promotion'; target_id: number; kind: 'view' | 'click'; count: number; }
export const promotionsApi = {
  list: () => api.get<Promotion[]>('/admin/promotions'),
  create: (data: PromotionPayload) => api.post<Promotion>('/admin/promotions', data),
  update: (id: number, data: PromotionPayload) => api.put<Promotion>(`/admin/promotions/${id}`, data),
  delete: (id: number) => api.delete(`/admin/promotions/${id}`),
  upload: (file: File) => { const form = new FormData(); form.append('file', file); return api.post<{ image_url: string }>('/admin/promotions/upload-image', form); },
  settings: () => api.get<SiteConfig>('/admin/site-config'),
  saveSettings: (data: SiteConfig) => api.put<SiteConfig>('/admin/site-config', data),
  engagement: () => api.get<EngagementRow[]>('/admin/engagement'),
};
