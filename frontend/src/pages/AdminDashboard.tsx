import { pricingFromEvent, pricingPayload, pricingFields } from '../utils/pricing';
import React, { useState, useEffect, useCallback } from 'react';
import {
  categoriesApi,
  Category,
  CategoryCreatePayload,
  CategoryUpdatePayload,
  Event,
  EventCreate,
  EventUpdate,
  eventsApi,
  organizersApi,
  Organizer,
  PublicationStatus,
  AdminEventScope,
  EventStatus,
} from '../services/api';
import {
  Plus,
  Edit,
  Trash2,
  Calendar,
  Tag,
  Loader2,
  X
} from 'lucide-react';
import toast from 'react-hot-toast';
import { instantToEventInput, eventInputToInstant } from '../utils/eventTime';
import { useNavigate, useParams, useLocation } from 'react-router-dom';

type PublicationErrors = Record<string, string>;

const russianPublicationReason = (reason: string) => ({
  'A nonempty value is required': 'Заполните поле.',
  'A valid event datetime is required': 'Укажите корректные дату и время.',
  'A valid absolute http/https URL is required': 'Укажите абсолютную ссылку http/https.',
  'An existing organizer with name and designated public contact is required': 'Выберите организатора с названием и публичным контактом.',
  'Explicit editorial verification is required': 'Подтвердите редакторскую проверку.',
  'End must be strictly after the start': 'Дата окончания должна быть позже начала.',
  'Move to draft, edit, verify and republish': 'Исправьте обязательные поля и сохраните снова.',
  'Move to draft, change status, verify and republish': 'Исправьте статус события и сохраните снова.',
}[reason] || reason);

const publicationStatusLabels: Record<PublicationStatus, string> = { draft: 'Черновик', published: 'Опубликовано', archived: 'Архив' };
const eventStatusLabels: Record<EventStatus, string> = { scheduled: 'Запланировано', cancelled: 'Отменено', postponed: 'Перенесено' };
const isHttpUrl = (value: string | null | undefined) => {
  try { return ['http:', 'https:'].includes(new URL(value || '').protocol); } catch { return false; }
};

interface AdminDashboardProps { section?: 'events' | 'categories'; embedded?: boolean; }

const AdminDashboard: React.FC<AdminDashboardProps> = ({ section = 'events', embedded = false }) => {
  const navigate = useNavigate();
  const location = useLocation();
  const { id: routeEventId } = useParams();
  const [events, setEvents] = useState<Event[]>([]);
  const [selectedEventIds, setSelectedEventIds] = useState<number[]>([]);
  const [scope, setScope] = useState<AdminEventScope>('current');
  const [scopeCounts, setScopeCounts] = useState<Partial<Record<AdminEventScope, number>>>({});
  const [bulkCategoryId, setBulkCategoryId] = useState<number | null>(null);
  const [bulkMessage, setBulkMessage] = useState('');
  const [categories, setCategories] = useState<Category[]>([]);
  const [organizers, setOrganizers] = useState<Organizer[]>([]);
  const [organizersError, setOrganizersError] = useState(false);
  const [organizerQuery, setOrganizerQuery] = useState('');
  const [organizerOpen, setOrganizerOpen] = useState(false);
  const [showOrganizerCreate, setShowOrganizerCreate] = useState(false);
  const [organizerDraft, setOrganizerDraft] = useState({ name: '', public_contact: '' });
  const [organizerSaving, setOrganizerSaving] = useState(false);
  const [organizerCreateError, setOrganizerCreateError] = useState('');
  const [saving, setSaving] = useState(false);
  const [editorialBusy, setEditorialBusy] = useState(false);
  const [editorialError, setEditorialError] = useState<string | null>(null);
  const [publicationErrors, setPublicationErrors] = useState<PublicationErrors>({});
  const [loading, setLoading] = useState(true);
  const [page, setPage] = useState(1);
  const [totalItems, setTotalItems] = useState(0);
  const [totalPages, setTotalPages] = useState(0);
  const [eventsError, setEventsError] = useState<string | null>(null);
  const [eventsVersion, setEventsVersion] = useState(0);
  const [categoriesLoading, setCategoriesLoading] = useState(true);
  const [showModal, setShowModal] = useState(false);
  const [showCategoryModal, setShowCategoryModal] = useState(false);
  const [editingEvent, setEditingEvent] = useState<Event | null>(null);
  const [editingCategory, setEditingCategory] = useState<Category | null>(null);

  const createEmptyEventForm = (): EventCreate => ({
    title: '',
    description: '',
    datetime: '',
    time_specified: true,
    end_at: '',
    location: '',
    image_url: '',
    category_id: null,
    category_ids: [],
    audience: null, benefit: null, participants_expected: null, participants_qualifier: null,
    experts: null, price_terms: null, venue_name: null,
    price_kind: 'unknown',
    price_amount: null,
    price_max: null,
    currency: null,
    rating: null,
    discount: null,
    payment_url: null,
    organizer_id: null,
    event_url: null,
    source: null,
  });

  const [formData, setFormData] = useState<EventCreate>(createEmptyEventForm());
  const [originalFormData, setOriginalFormData] = useState<EventCreate | null>(null);
  const [uploadingImage, setUploadingImage] = useState(false);
  const [categoryFormData, setCategoryFormData] = useState<CategoryCreatePayload>({
    name: '',
    slug: '',
    is_active: true
  });
  const [categorySaving, setCategorySaving] = useState(false);

  const slugify = (value: string) =>
    value
      .toLowerCase()
      .trim()
      .replace(/[^a-z0-9\s-]/g, '')
      .replace(/\s+/g, '-')
      .replace(/-+/g, '-');

  const fetchEvents = () => setEventsVersion(version => version + 1);

  const fetchCategories = useCallback(async () => {
    setCategoriesLoading(true);
    try {
      const response = await categoriesApi.getAll(true);
      setCategories(response.data ?? []);
    } catch (error) {
      toast.error('Ошибка при загрузке категорий');
    } finally {
      setCategoriesLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchCategories();
  }, [fetchCategories]);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setEventsError(null);
    setEvents([]);
    const load = async () => {
      try {
        const { data } = await eventsApi.getAdminAll(page, 50, undefined, scope);
        eventsApi.getAdminCounts?.()?.then(res => { if (active) setScopeCounts(res.data); }).catch(() => undefined);
        if (!active) return;
        setTotalItems(data.total_items);
        setTotalPages(data.total_pages);
        const lastPage = Math.max(1, data.total_pages);
        if (page > lastPage) {
          setPage(lastPage);
          return;
        }
        setEvents(data.items ?? []);
        setSelectedEventIds([]);
      } catch (error) {
        if (!active) return;
        setEventsError('Ошибка при загрузке мероприятий');
        setTotalItems(0);
        setTotalPages(0);
      } finally {
        if (active) setLoading(false);
      }
    };
    load();
    return () => { active = false; };
  }, [page, eventsVersion, scope]);

  const bulkAction = async (action: 'publish' | 'unpublish' | 'category' | 'delete') => {
    if (!selectedEventIds.length) return;
    if (action === 'category' && bulkCategoryId === null) {
      setBulkMessage('Сначала выберите категорию');
      return;
    }
    const label = { publish: 'опубликовать', unpublish: 'снять с публикации', category: 'назначить категорию', delete: 'удалить' }[action];
    if ((action === 'publish' || action === 'delete') && !window.confirm(`Вы уверены, что хотите ${label} ${selectedEventIds.length} мероприятий?`)) return;
    setEditorialBusy(true);
    setBulkMessage('');
    try {
      const { data } = await eventsApi.bulk(selectedEventIds, action, bulkCategoryId ?? undefined, true);
      setBulkMessage(`Обработано: ${data.processed_count}. Пропущено: ${data.skipped_count}. Ошибок: ${data.error_count}. ${data.results.filter(result => result.outcome !== 'processed').map(result => `№${result.id}: ${result.reason}`).join(' ')}`);
      fetchEvents();
    } catch {
      setBulkMessage('Массовое действие не выполнено. Повторите запрос.');
    } finally {
      setEditorialBusy(false);
    }
  };

  useEffect(() => {
    let active = true;
    organizersApi.getAll().then(({ data }) => {
      if (active) setOrganizers(data);
    }).catch(() => { if (active) setOrganizersError(true); });
    return () => { active = false; };
  }, []);

  const handleCreateEvent = () => {
    setEditorialError(null);
    setPublicationErrors({});
    setEditingEvent(null);
    const emptyForm = createEmptyEventForm();
    setOriginalFormData(emptyForm);
    setFormData(emptyForm);
    setOrganizerQuery('');
    setShowModal(true);
    navigate('/events/new');
  };

  const handleEditEvent = (event: Event) => {
    setEditorialError(null);
    setPublicationErrors({});
    setEditingEvent(event);
    const initialForm: EventCreate = {
      title: event.title,
      description: event.description || '',
      datetime: instantToEventInput(event.datetime),
      time_specified: event.time_specified !== false,
      end_at: event.end_at ? instantToEventInput(event.end_at) : '',
      location: event.location,
      image_url: event.image_url || '',
      category_id: event.category_id ?? event.category?.id ?? null,
      category_ids: event.category_ids ?? event.categories?.map(item => item.id) ?? (event.category_id ? [event.category_id] : []),
      audience: event.audience ?? null, benefit: event.benefit ?? null,
      participants_expected: event.participants_expected ?? null,
      participants_qualifier: event.participants_qualifier ?? null,
      experts: event.experts ?? null, price_terms: event.price_terms ?? null,
      venue_name: event.venue_name ?? null,
      ...pricingFromEvent(event),
      rating: event.rating ?? null,
      discount: event.discount ?? null,
      payment_url: event.payment_url ?? null,
      organizer_id: event.organizer_id ?? null,
      event_url: event.event_url ?? null,
      source: event.source ?? null,
    };
    setFormData(initialForm);
    setOriginalFormData(initialForm);
    setOrganizerQuery(event.organizer?.name || organizers.find(item => item.id === event.organizer_id)?.name || '');
    setShowModal(true);
    navigate(`/events/${event.id}/edit`);
  };

  useEffect(() => {
    if (location.pathname === '/events/new') {
      setEditingEvent(null);
      const emptyForm = createEmptyEventForm();
      setOriginalFormData(emptyForm);
      setFormData(emptyForm);
      setShowModal(true);
    }
    if (!routeEventId) return;
    const numericId = Number(routeEventId);
    if (!Number.isInteger(numericId)) return;
    eventsApi.getAdminById(numericId).then(({ data }) => handleEditEvent(data)).catch(() => {
      toast.error('Не удалось загрузить мероприятие');
      navigate('/events', { replace: true });
    });
    // Loading by URL is intentionally tied only to the route id.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [routeEventId, location.pathname]);

  useEffect(() => {
    const warn = (event: BeforeUnloadEvent) => {
      if (hasUnsavedChanges) { event.preventDefault(); event.returnValue = ''; }
    };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  });

  const handleDeleteEvent = async (id: number) => {
    if (window.confirm('Вы уверены, что хотите удалить это мероприятие?')) {
      try {
        await eventsApi.delete(id);
        toast.success('Мероприятие удалено');
        fetchEvents();
      } catch (error) {
        toast.error('Ошибка при удалении мероприятия');
      }
    }
  };

  const handleImageUpload = async (file: File) => {
    setUploadingImage(true);
    try {
      const response = await eventsApi.uploadImage(file);
      setFormData(prev => ({ ...prev, image_url: response.data.image_url }));
      toast.success('Изображение загружено');
    } catch (error) {
      toast.error('Ошибка при загрузке изображения');
    } finally {
      setUploadingImage(false);
    }
  };

  const apiError = (error: unknown): { message: string; fields: PublicationErrors } => {
    const detail = (error as { response?: { data?: { detail?: unknown } } })?.response?.data?.detail;
    if (detail && typeof detail === 'object' && 'fields' in detail) {
      const fields = (detail as { fields: Record<string, string> }).fields;
      const localized = Object.fromEntries(Object.entries(fields).map(([field, reason]) => [field, russianPublicationReason(reason)]));
      return { message: 'Не выполнены требования публикации.', fields: localized };
    }
    return { message: typeof detail === 'string' ? detail : error instanceof Error ? error.message : 'Ошибка сохранения', fields: {} };
  };

  const hasUnsavedChanges = originalFormData !== null && JSON.stringify(formData) !== JSON.stringify(originalFormData);

  const clearPublicationError = (field: string) => setPublicationErrors(current => {
    if (!current[field]) return current;
    const next = { ...current };
    delete next[field];
    return next;
  });

  const frontendPublicationErrors = () => {
    const fields: PublicationErrors = {};
    if (!formData.title.trim()) fields.title = 'Заполните поле.';
    if (!formData.location.trim()) fields.location = 'Заполните поле.';
    if (!formData.datetime) fields.datetime = 'Укажите дату и время.';
    if (!formData.organizer_id) fields.organizer_id = 'Выберите организатора.';
    if (!isHttpUrl(formData.event_url)) fields.event_url = 'Укажите ссылку http/https.';
    if (!isHttpUrl(formData.source)) fields.source = 'Укажите ссылку http/https.';
    return fields;
  };

  const showValidationErrors = (fields: PublicationErrors) => {
    setPublicationErrors(fields);
    requestAnimationFrame(() => {
      const first = document.querySelector<HTMLElement>('[data-publication-error]');
      first?.closest('div')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    });
  };

  const handleEditorial = async (action: () => Promise<{ data: Event }>, validatePublication = true) => {
    if (!editingEvent || editorialBusy || saving || hasUnsavedChanges) return;
    const localErrors = validatePublication ? frontendPublicationErrors() : {};
    if (validatePublication && Object.keys(localErrors).length) {
      showValidationErrors(localErrors);
      setEditorialError('Исправьте поля перед редакторским действием.');
      return;
    }
    setEditorialBusy(true);
    setEditorialError(null);
    setPublicationErrors({});
    try {
      const { data } = await action();
      setEditingEvent(data);
      setPublicationErrors({});
      fetchEvents();
      toast.success('Редакционное действие выполнено');
    } catch (error) {
      const failure = apiError(error);
      setEditorialError(failure.message);
      setPublicationErrors(failure.fields);
    } finally {
      setEditorialBusy(false);
    }
  };

  const createOrganizer = async () => {
    if (organizerSaving) return;
    setOrganizerSaving(true);
    setOrganizerCreateError('');
    try {
      const { data } = await organizersApi.create({
        name: organizerDraft.name.trim(), public_contact: organizerDraft.public_contact.trim(),
      });
      setOrganizers(current => [...current.filter(item => item.id !== data.id), data]
        .sort((a, b) => a.name.localeCompare(b.name, 'ru')));
      setFormData(current => ({ ...current, organizer_id: data.id }));
      setOrganizerQuery(data.name);
      setOrganizerOpen(false);
      setShowOrganizerCreate(false);
      setOrganizerDraft({ name: '', public_contact: '' });
      clearPublicationError('organizer_id');
    } catch (error) {
      const detail = (error as any)?.response?.data?.detail;
      setOrganizerCreateError(detail?.fields?.name || detail?.message || 'Не удалось создать организатора.');
    } finally { setOrganizerSaving(false); }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saving || editorialBusy) return;
    setSaving(true);
    setEditorialError(null);
    setPublicationErrors({});
    try {
      const normalizeNumber = (value: number | null | undefined) =>
        value !== null && value !== undefined && !Number.isNaN(value) ? value : null;

      const normalizeFields = (data: EventCreate): Omit<EventCreate, 'datetime' | 'end_at'> => {
        const normalizedRating = normalizeNumber(data.rating);
        const normalizedDiscount = normalizeNumber(data.discount);

        return {
          title: data.title,
          description: data.description || '',
          location: data.location,
          time_specified: data.time_specified !== false,
          image_url: data.image_url || null,
          category_id: data.category_id ?? null,
          category_ids: data.category_ids ?? (data.category_id ? [data.category_id] : []),
          audience: data.audience?.trim() || null,
          benefit: data.benefit?.trim() || null,
          participants_expected: normalizeNumber(data.participants_expected),
          participants_qualifier: data.participants_qualifier?.trim() || null,
          experts: data.experts?.trim() || null,
          price_terms: data.price_terms?.trim() || null,
          venue_name: data.location === 'Онлайн' ? null : data.venue_name?.trim() || null,
          ...pricingPayload(data),
          rating:
            normalizedRating !== null
              ? Math.round(Math.min(10, Math.max(0, normalizedRating)) * 10) / 10
              : null,
          discount:
            normalizedDiscount !== null
              ? Math.round(Math.min(100, Math.max(0, normalizedDiscount)))
              : null,
          payment_url: data.payment_url ? data.payment_url.trim() || null : null,
          organizer_id: data.organizer_id ?? null,
          event_url: data.event_url?.trim() || null,
          source: data.source?.trim() || null,
        };
      };

      const start = editingEvent && formData.datetime === originalFormData?.datetime
        ? editingEvent.datetime : eventInputToInstant(formData.datetime, editingEvent?.datetime);
      const end = !formData.end_at ? null
        : editingEvent?.end_at && formData.end_at === originalFormData?.end_at ? editingEvent.end_at
        : eventInputToInstant(formData.end_at, editingEvent?.end_at || undefined);
      const comparable = (instant: string) => instant.replace(/(?:\.(\d+))?Z$/, (_, fraction = '') => `.${fraction.padEnd(6, '0')}Z`);
      if (end !== null && comparable(end) <= comparable(start)) {
        throw new Error('Дата окончания должна быть позже начала');
      }
      const fields = normalizeFields(formData);
      if (editingEvent && originalFormData) {
        const original = normalizeFields(originalFormData);
        const payload: EventUpdate = Object.fromEntries(
          Object.entries(fields).filter(([key, value]) =>
            value !== original[key as keyof typeof original])
        );
        if (pricingFields.some(key => fields[key] !== original[key])) {
          Object.assign(payload, pricingPayload(formData));
        }
        if (formData.datetime !== originalFormData.datetime) {
          const instant = eventInputToInstant(formData.datetime, editingEvent.datetime);
          if (instantToEventInput(instant) !== instantToEventInput(editingEvent.datetime)) {
            payload.datetime = instant;
          }
        }
        if ((formData.end_at || '') !== (originalFormData.end_at || '')) {
          if (end === null || !editingEvent.end_at ||
              instantToEventInput(end) !== instantToEventInput(editingEvent.end_at)) {
            payload.end_at = end;
          }
        }
        if (Object.keys(payload).length === 0) {
          setShowModal(false);
          navigate('/events');
          return;
        }
        await eventsApi.update(editingEvent.id, payload);
        toast.success('Мероприятие обновлено');
      } else {
        const payload: EventCreate = {
          ...fields,
          datetime: start,
          end_at: end,
        };
        await eventsApi.create(payload);
        toast.success('Мероприятие создано');
      }
      setShowModal(false);
      navigate('/events');
      if (!editingEvent && page !== 1) {
        setPage(1);
      } else {
        fetchEvents();
      }
    } catch (error) {
      const failure = apiError(error);
      setEditorialError(failure.message);
      setPublicationErrors(failure.fields);
    } finally {
      setSaving(false);
    }
  };

  const resetCategoryForm = () => {
    setCategoryFormData({ name: '', slug: '', is_active: true });
    setEditingCategory(null);
  };

  const handleCreateCategory = () => {
    resetCategoryForm();
    setShowCategoryModal(true);
  };

  const handleEditCategory = (category: Category) => {
    setEditingCategory(category);
    setCategoryFormData({
      name: category.name,
      slug: category.slug,
      is_active: category.is_active,
    });
    setShowCategoryModal(true);
  };

  const handleDeleteCategory = async (id: number) => {
    if (!window.confirm('Вы уверены, что хотите удалить эту категорию?')) {
      return;
    }
    try {
      await categoriesApi.delete(id);
      toast.success('Категория удалена');
      fetchCategories();
      fetchEvents();
    } catch (error) {
      toast.error('Ошибка при удалении категории');
    }
  };

  const handleCategoryNameChange = (value: string) => {
    setCategoryFormData(prev => {
      const next = { ...prev, name: value } as CategoryCreatePayload;
      const shouldUpdateSlug =
        !editingCategory ||
        !prev.slug ||
        slugify(prev.slug || '') === slugify(prev.name || '');
      if (shouldUpdateSlug) {
        next.slug = slugify(value);
      }
      return next;
    });
  };

  const handleCategorySlugChange = (value: string) => {
    setCategoryFormData(prev => ({ ...prev, slug: slugify(value) }));
  };

  const handleCategorySubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedName = categoryFormData.name?.trim() ?? '';
    if (!trimmedName) {
      toast.error('Введите название категории');
      return;
    }

    const payloadBase = {
      name: trimmedName,
      slug: categoryFormData.slug ? slugify(categoryFormData.slug) : undefined,
      is_active: categoryFormData.is_active,
    } satisfies CategoryCreatePayload & CategoryUpdatePayload;

    setCategorySaving(true);
    try {
      if (editingCategory) {
        await categoriesApi.update(editingCategory.id, payloadBase);
        toast.success('Категория обновлена');
      } else {
        await categoriesApi.create(payloadBase);
        toast.success('Категория создана');
      }
      setShowCategoryModal(false);
      resetCategoryForm();
      fetchCategories();
      fetchEvents();
    } catch (error) {
      toast.error('Ошибка при сохранении категории');
    } finally {
      setCategorySaving(false);
    }
  };

  const publicationReadiness = editingEvent ? [
    ['Название заполнено', Boolean(formData.title.trim()), 'title'],
    ['Место заполнено', Boolean(formData.location.trim()), 'location'],
    ['Дата и время указаны', Boolean(formData.datetime), 'datetime'],
    ['Ссылка на событие указана', isHttpUrl(formData.event_url), 'event_url'],
    ['Первоисточник указан', isHttpUrl(formData.source), 'source'],
    ['Организатор выбран (контакт проверит сервер)', Boolean(formData.organizer_id), 'organizer_id'],
    ['Редакторская проверка подтверждена', Boolean(editingEvent.verified_at), 'verified_at'],
  ] as const : [];
  const missingPublicationFields = publicationReadiness.filter(([, ready, field]) => !ready || Boolean(publicationErrors[field])).length;

  return (
    <>
      <main className="space-y-12">
        {/* Categories management */}
        {section === 'categories' && <section>
          <div className="flex justify-between items-center mb-6">
            <h2 className="text-2xl font-bold text-gray-900">Категории</h2>
            <button
              onClick={handleCreateCategory}
              className="btn-primary inline-flex items-center space-x-2"
            >
              <Tag className="h-5 w-5" />
              <span>Добавить категорию</span>
            </button>
          </div>

          <div className="bg-white shadow-sm rounded-lg overflow-hidden">
            {categoriesLoading ? (
              <div className="flex items-center justify-center py-12 space-x-3">
                <Loader2 className="h-5 w-5 animate-spin text-primary-600" />
                <span className="text-sm text-gray-600">Загрузка категорий...</span>
              </div>
            ) : categories.length === 0 ? (
              <div className="text-center py-12">
                <Tag className="h-12 w-12 text-gray-300 mx-auto mb-4" />
                <h3 className="text-lg font-medium text-gray-900 mb-2">Категории не созданы</h3>
                <p className="text-gray-500 mb-4">Добавьте первую категорию, чтобы организовать мероприятия</p>
                <button onClick={handleCreateCategory} className="btn-primary">
                  Добавить категорию
                </button>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="min-w-full divide-y divide-gray-200">
                  <thead className="bg-gray-50">
                    <tr>
                      <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                        Название
                      </th>
                      <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                        Слаг
                      </th>
                      <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                        Статус
                      </th>
                      <th className="px-6 py-3 text-right text-xs font-medium text-gray-500 uppercase tracking-wider">
                        Действия
                      </th>
                    </tr>
                  </thead>
                  <tbody className="bg-white divide-y divide-gray-200">
                    {categories.map(category => (
                      <tr key={category.id} className="hover:bg-gray-50">
                        <td className="px-6 py-4 whitespace-nowrap text-sm font-medium text-gray-900">
                          {category.name}
                        </td>
                        <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-500">
                          {category.slug}
                        </td>
                        <td className="px-6 py-4 whitespace-nowrap">
                          <span
                            className={`px-2 py-1 rounded-full text-xs font-medium ${
                              category.is_active
                                ? 'bg-green-100 text-green-800'
                                : 'bg-gray-100 text-gray-600'
                            }`}
                          >
                            {category.is_active ? 'Активна' : 'Скрыта'}
                          </span>
                        </td>
                        <td className="px-6 py-4 whitespace-nowrap text-right text-sm font-medium">
                          <div className="flex justify-end space-x-2">
                            <button
                              onClick={() => handleEditCategory(category)}
                              className="text-primary-600 hover:text-primary-900 inline-flex items-center space-x-1"
                            >
                              <Edit className="h-4 w-4" />
                              <span>Редактировать</span>
                            </button>
                            <button
                              onClick={() => handleDeleteCategory(category.id)}
                              className="text-red-600 hover:text-red-900 inline-flex items-center space-x-1"
                            >
                              <Trash2 className="h-4 w-4" />
                              <span>Удалить</span>
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </section>}

        {/* Events */}
        {section === 'events' && !showModal && <section>
          <div className="flex justify-between items-center mb-8">
            <h2 className="text-2xl font-bold text-gray-900">Мероприятия</h2>
            <button
              onClick={handleCreateEvent}
              className="btn-primary flex items-center space-x-2"
            >
              <Plus className="h-5 w-5" />
              <span>Добавить мероприятие</span>
            </button>
          </div>

          <div className="mb-4 flex flex-wrap items-center gap-3 rounded-lg bg-white p-4 shadow-sm">
            <div role="tablist" aria-label="Мероприятия" className="flex flex-wrap gap-2">
              {([['current', 'Актуальные'], ['past', 'Прошедшие'], ['drafts', 'Черновики'], ['all', 'Все']] as [AdminEventScope, string][]).map(([key, label]) => (
                <button key={key} type="button" role="tab" aria-selected={scope === key}
                  className={scope === key ? 'btn-primary' : 'btn-secondary'}
                  onClick={() => { setScope(key); setPage(1); }}>
                  {label}{scopeCounts[key] !== undefined ? ` (${scopeCounts[key]})` : ''}
                </button>
              ))}
            </div>
            <span className="text-sm text-gray-600">Выбрано: {selectedEventIds.length}</span>
            <button type="button" className="btn-secondary" disabled={editorialBusy || !selectedEventIds.length} onClick={() => bulkAction('publish')}>Опубликовать</button>
            <button type="button" className="btn-secondary" disabled={editorialBusy || !selectedEventIds.length} onClick={() => bulkAction('unpublish')}>Снять с публикации</button>
            <select className="input-field" aria-label="Категория для выбранных" value={bulkCategoryId ?? ''} onChange={e => setBulkCategoryId(e.target.value ? Number(e.target.value) : null)}>
              <option value="">Категория</option>{categories.filter(category => category.is_active).map(category => <option key={category.id} value={category.id}>{category.name}</option>)}
            </select>
            <button type="button" className="btn-secondary" disabled={editorialBusy || !selectedEventIds.length} onClick={() => bulkAction('category')}>Назначить</button>
            <button type="button" className="btn-secondary text-red-600" disabled={editorialBusy || !selectedEventIds.length} onClick={() => bulkAction('delete')}>Удалить</button>
          </div>
          {bulkMessage && <p role="status" className="mb-4 rounded-lg bg-blue-50 p-3 text-sm text-gray-800">{bulkMessage}</p>}

          <div className="bg-white shadow-sm rounded-lg overflow-hidden">
            {loading ? (
              <div role="status" className="flex items-center justify-center py-12 space-x-3">
                <Loader2 className="h-5 w-5 animate-spin text-primary-600" />
                <span>Загрузка мероприятий...</span>
              </div>
            ) : eventsError ? (
              <div role="alert" className="text-center py-12">
                <p className="text-red-600 mb-4">{eventsError}</p>
                <button onClick={fetchEvents} className="btn-secondary">Повторить загрузку</button>
              </div>
            ) : events.length === 0 ? (
              <div className="text-center py-12">
                <Calendar className="h-12 w-12 text-gray-300 mx-auto mb-4" />
                <h3 className="text-lg font-medium text-gray-900 mb-2">Нет мероприятий</h3>
                <p className="text-gray-500 mb-4">Создайте первое мероприятие</p>
                <button onClick={handleCreateEvent} className="btn-primary">
                  Добавить мероприятие
                </button>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full table-fixed divide-y divide-gray-200">
                  <thead className="bg-gray-50">
                    <tr>
                      <th className="w-12 px-3 py-3"><input type="checkbox" aria-label="Выбрать все мероприятия на странице" checked={events.length > 0 && selectedEventIds.length === events.length}
                        onChange={e => setSelectedEventIds(e.target.checked ? events.map(event => event.id) : [])} /></th>
                      <th className="px-6 py-3 w-[35%] text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                        Мероприятие
                      </th>
                      <th className="px-6 py-3 w-[23%] text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                        Место
                      </th>
                      <th className="px-6 py-3 w-1/5 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                        Категория
                      </th>
                      <th className="px-6 py-3 w-[17%] text-right text-xs font-medium text-gray-500 uppercase tracking-wider">
                        Действия
                      </th>
                    </tr>
                  </thead>
                  <tbody className="bg-white divide-y divide-gray-200">
                    {events.map((event) => (
                      <tr key={event.id} className="hover:bg-gray-50">
                        <td className="px-3 py-4"><input type="checkbox" aria-label={`Выбрать ${event.title}`} checked={selectedEventIds.includes(event.id)}
                          onChange={e => setSelectedEventIds(current => e.target.checked ? [...current, event.id] : current.filter(id => id !== event.id))} /></td>
                        <td className="px-6 py-4 whitespace-nowrap">
                          <div className="flex min-w-0 items-center">
                            {event.image_url && (
                              <img
                                className="h-12 w-12 shrink-0 rounded-lg object-cover mr-4"
                                src={event.image_url}
                                alt={event.title}
                              />
                            )}
                            <div className="min-w-0">
                              <div className="text-sm font-medium text-gray-900">
                                <span className="block truncate" title={event.title}>{event.title}</span>
                                <div className="text-xs text-gray-500">
                                  {event.time_specified === false
                                    ? `${instantToEventInput(event.datetime).slice(0, 10)} · Время уточняется`
                                    : `${instantToEventInput(event.datetime).replace('T', ' ')} · Asia/Novosibirsk`}
                                </div>
                                <div className="text-xs text-gray-500">
                                  {publicationStatusLabels[event.publication_status]} · {eventStatusLabels[event.event_status]}
                                </div>
                              </div>
                              {event.description && (
                                <div className="text-sm text-gray-500 truncate max-w-xs">
                                  {event.description}
                                </div>
                              )}
                            </div>
                          </div>
                        </td>
                        <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-900 truncate">
                          {event.location}
                        </td>
                        <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-900 truncate">
                          {event.category?.name ?? '—'}
                        </td>
                        <td className="px-6 py-4 whitespace-nowrap text-right text-sm font-medium">
                          <div className="flex justify-end space-x-2">
                            <button
                              aria-label={`Редактировать ${event.title}`}
                              onClick={() => handleEditEvent(event)}
                              className="text-primary-600 hover:text-primary-900"
                            >
                              <Edit className="h-4 w-4" />
                            </button>
                            <button
                              aria-label={`Удалить ${event.title}`}
                              onClick={() => handleDeleteEvent(event.id)}
                              className="text-red-600 hover:text-red-900"
                            >
                              <Trash2 className="h-4 w-4" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
          {!eventsError && (
            <nav aria-label="Страницы мероприятий" className="flex items-center justify-between mt-4 gap-4">
              <p className="text-sm text-gray-600">
                Страница {page} из {Math.max(1, totalPages)} · Всего мероприятий: {totalItems}
              </p>
              <div className="flex space-x-2">
                <button className="btn-secondary disabled:opacity-50" disabled={loading || page <= 1}
                  onClick={() => setPage(current => current - 1)}>Предыдущая</button>
                <button className="btn-secondary disabled:opacity-50" disabled={loading || page >= totalPages}
                  onClick={() => setPage(current => current + 1)}>Следующая</button>
              </div>
            </nav>
          )}
        </section>}
      </main>

      {section === 'events' && showModal && (
        <div className="bg-gray-50 py-4">
          <div className="bg-white rounded-xl max-w-3xl mx-auto shadow-sm">
            <div className="p-6">
              <div className="flex justify-between items-center mb-6">
                <h3 className="text-xl font-semibold text-gray-900">
                  {editingEvent ? 'Редактировать мероприятие' : 'Создать мероприятие'}
                </h3>
                <button
                  onClick={() => { if (!hasUnsavedChanges || window.confirm('Оставить несохранённые изменения?')) { setShowModal(false); navigate('/events'); } }}
                  className="text-gray-400 hover:text-gray-600"
                >
                  <X className="h-6 w-6" />
                </button>
              </div>

              <form onSubmit={handleSubmit} className="space-y-6">
                {editorialError && <p role="alert" className="text-red-600">{editorialError}</p>}
                <fieldset disabled={saving || editorialBusy} className="space-y-6">
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-2">
                    Название *
                  </label>
                  <input
                    type="text"
                    required
                    value={formData.title}
                    onChange={(e) => { setFormData(prev => ({ ...prev, title: e.target.value })); clearPublicationError('title'); }}
                    className={`input-field ${publicationErrors.title ? 'border-red-500 ring-1 ring-red-500' : ''}`}
                    placeholder="Введите название мероприятия"
                  />
                  {publicationErrors.title && <p role="alert" data-publication-error="title" className="text-xs text-red-600 mt-1">{publicationErrors.title}</p>}
                </div>

                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-2">
                    Описание
                  </label>
                  <textarea
                    value={formData.description}
                    onChange={(e) => setFormData(prev => ({ ...prev, description: e.target.value }))}
                    className="input-field"
                    rows={4}
                    placeholder="Введите описание мероприятия"
                  />
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                  <div>
                    <label className="block text-sm font-medium text-gray-700 mb-2">
                      {formData.time_specified === false ? 'Дата мероприятия *' : 'Дата и время (Asia/Novosibirsk) *'}
                    </label>
                    <input
                      type={formData.time_specified === false ? 'date' : 'datetime-local'}
                      aria-label="Дата и время Новосибирска"
                      step="any"
                      required
                      value={formData.time_specified === false ? formData.datetime.slice(0, 10) : formData.datetime}
                      onChange={(e) => { setFormData(prev => ({ ...prev, datetime: prev.time_specified === false ? `${e.target.value}T00:00` : e.target.value })); clearPublicationError('datetime'); }}
                      className={`input-field ${publicationErrors.datetime ? 'border-red-500 ring-1 ring-red-500' : ''}`}
                    />
                    <label className="mt-2 flex items-center gap-2 text-sm text-gray-600">
                      <input type="checkbox" checked={formData.time_specified === false}
                        onChange={e => setFormData(prev => ({ ...prev, time_specified: !e.target.checked,
                          datetime: e.target.checked && prev.datetime ? `${prev.datetime.slice(0, 10)}T00:00` : prev.datetime }))} />
                      Время уточняется
                    </label>
                    {publicationErrors.datetime && <p role="alert" data-publication-error="datetime" className="text-xs text-red-600 mt-1">{publicationErrors.datetime}</p>}
                  </div>

                  <div>
                    <label htmlFor="event-end-at" className="block text-sm font-medium text-gray-700 mb-2">
                      Дата и время окончания (Asia/Novosibirsk)
                    </label>
                    <input id="event-end-at" type="datetime-local" step="any"
                      aria-label="Дата и время окончания Новосибирска"
                      value={formData.end_at || ''}
                      onChange={(e) => setFormData(prev => ({ ...prev, end_at: e.target.value }))}
                      className={`input-field ${publicationErrors.end_at ? 'border-red-500 ring-1 ring-red-500' : ''}`} />
                    {publicationErrors.end_at && <p role="alert" data-publication-error="end_at" className="text-xs text-red-600 mt-1">{publicationErrors.end_at}</p>}
                  </div>

                  <div>
                    <label htmlFor="event-attendance" className="block text-sm font-medium text-gray-700 mb-2">Формат проведения *</label>
                    <select id="event-attendance" className="input-field"
                      value={formData.location === 'Онлайн' ? 'online' : 'offline'}
                      onChange={(e) => {
                        setFormData(prev => ({ ...prev, location: e.target.value === 'online' ? 'Онлайн' : '', venue_name: e.target.value === 'online' ? null : prev.venue_name }));
                        clearPublicationError('location');
                      }}>
                      <option value="offline">Очно</option>
                      <option value="online">Онлайн</option>
                    </select>
                    {formData.location !== 'Онлайн' && <>
                      <label htmlFor="event-location" className="block text-sm font-medium text-gray-700 mb-2 mt-3">Адрес *</label>
                      <input id="event-location" type="text" required value={formData.location}
                        onChange={(e) => { setFormData(prev => ({ ...prev, location: e.target.value })); clearPublicationError('location'); }}
                        className={`input-field ${publicationErrors.location ? 'border-red-500 ring-1 ring-red-500' : ''}`}
                        placeholder="Введите адрес проведения" />
                      {publicationErrors.location && <p role="alert" data-publication-error="location" className="text-xs text-red-600 mt-1">{publicationErrors.location}</p>}
                    </>}
                  </div>
                </div>

                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-2">
                    Категория
                  </label>
                  <select
                    value={formData.category_id ?? ''}
                    onChange={(e) =>
                      setFormData(prev => ({
                        ...prev,
                        category_id: e.target.value ? Number(e.target.value) : null,
                        category_ids: e.target.value ? [Number(e.target.value), ...(prev.category_ids || []).filter(id => id !== Number(e.target.value))] : [],
                      }))
                    }
                    className="input-field"
                    disabled={categoriesLoading}
                  >
                    <option value="">Не указано</option>
                    {categories
                      .filter(category => category.is_active)
                      .map(category => (
                        <option key={category.id} value={category.id}>
                          {category.name}
                        </option>
                      ))}
                  </select>
                  <label className="block text-sm font-medium text-gray-700 mt-3 mb-2">Дополнительные категории</label>
                  <div className="grid grid-cols-2 gap-2">{categories.filter(category => category.is_active).map(category =>
                    <label key={category.id} className="flex items-center gap-2 text-sm"><input type="checkbox" checked={(formData.category_ids || []).includes(category.id)}
                      onChange={e => setFormData(prev => { const ids = e.target.checked ? [...(prev.category_ids || []), category.id] : (prev.category_ids || []).filter(id => id !== category.id); return { ...prev, category_ids: ids, category_id: ids[0] ?? null }; })} />{category.name}</label>)}</div>
                  {!categoriesLoading && categories.filter(category => category.is_active).length === 0 && (
                    <p className="text-xs text-gray-500 mt-1">
                      Активных категорий пока нет. Добавьте их в разделе «Категории» ниже.
                    </p>
                  )}
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  {([['audience', 'Для кого'], ['benefit', 'Цель и польза'], ['experts', 'Эксперты'], ['participants_qualifier', 'Точность прогноза участников'], ['price_terms', 'Условия стоимости']] as const).map(([field, label]) =>
                    <label key={field} className="block text-sm">{label}<input className="input-field" value={formData[field] || ''} onChange={e => setFormData(prev => ({ ...prev, [field]: e.target.value }))} /></label>)}
                  {formData.location !== 'Онлайн' && <label className="block text-sm">Площадка<input className="input-field" value={formData.venue_name || ''} onChange={e => setFormData(prev => ({ ...prev, venue_name: e.target.value }))} /></label>}
                  <label className="block text-sm">Ожидаемые участники<input className="input-field" type="number" min="0" value={formData.participants_expected ?? ''} onChange={e => setFormData(prev => ({ ...prev, participants_expected: e.target.value ? Number(e.target.value) : null }))} /></label>
                </div>
                <div>
                  <label htmlFor="event-organizer" className="block text-sm font-medium text-gray-700 mb-2">Организатор <span className="text-red-600">*</span></label>
                  <input id="event-organizer" className={`input-field ${publicationErrors.organizer_id ? 'border-red-500 ring-1 ring-red-500' : ''}`}
                    placeholder="Найти по названию" value={organizerQuery}
                    onFocus={() => setOrganizerOpen(true)}
                    onBlur={() => setOrganizerOpen(false)}
                    onKeyDown={e => { if (e.key === 'Escape') setOrganizerOpen(false); }}
                    onChange={e => {
                      const value = e.target.value;
                      const numericMatch = organizers.find(item => String(item.id) === value);
                      setOrganizerQuery(numericMatch?.name || value);
                      setOrganizerOpen(true);
                      setFormData(prev => ({ ...prev, organizer_id: numericMatch?.id ?? null }));
                      if (numericMatch) clearPublicationError('organizer_id');
                    }} />
                  {organizerOpen && organizerQuery && <div role="listbox" className="mt-1 rounded border bg-white">
                    {organizers.filter(item => item.name.toLocaleLowerCase('ru').includes(organizerQuery.toLocaleLowerCase('ru'))).map(item =>
                      <button key={item.id} type="button" role="option" aria-selected={formData.organizer_id === item.id} className="block w-full px-3 py-2 text-left hover:bg-gray-50"
                        onMouseDown={e => e.preventDefault()}
                        onClick={() => { setFormData(prev => ({ ...prev, organizer_id: item.id })); setOrganizerQuery(item.name); setOrganizerOpen(false); clearPublicationError('organizer_id'); }}>{item.name}</button>)}
                  </div>}
                  {organizerQuery.trim() && !organizers.some(item => item.name.toLocaleLowerCase('ru') === organizerQuery.trim().toLocaleLowerCase('ru')) &&
                    <button type="button" className="btn-secondary mt-2" onClick={() => { setOrganizerDraft(current => ({ ...current, name: organizerQuery.trim() })); setShowOrganizerCreate(true); }}>Создать организатора</button>}
                  {showOrganizerCreate && <div className="mt-3 space-y-2 rounded border p-3">
                    <label className="block">Название <span className="text-red-600">*</span><input aria-label="Название нового организатора" className="input-field" value={organizerDraft.name} onChange={e => setOrganizerDraft(v => ({ ...v, name: e.target.value }))} /></label>
                    <label className="block">Публичный контакт <span className="text-red-600">*</span><input aria-label="Публичный контакт" className="input-field" value={organizerDraft.public_contact} onChange={e => setOrganizerDraft(v => ({ ...v, public_contact: e.target.value }))} /></label>
                    {organizerCreateError && <p role="alert" className="text-red-600">{organizerCreateError}</p>}
                    <button type="button" className="btn-primary" disabled={organizerSaving || !organizerDraft.name.trim() || !organizerDraft.public_contact.trim()} onClick={createOrganizer}>{organizerSaving ? 'Создание…' : 'Подтвердить создание'}</button>
                  </div>}
                  {organizersError && <p role="alert">Не удалось загрузить организаторов. Текущее значение сохранено.</p>}
                  {!organizersError && organizers.length === 0 && <p>Организаторы пока не заведены. Управление справочником отдельно.</p>}
                  {publicationErrors.organizer_id && <p role="alert" data-publication-error="organizer_id" className="text-xs text-red-600 mt-1">{publicationErrors.organizer_id}</p>}
                </div>
                <div>
                  <label htmlFor="event-url" className="block text-sm font-medium text-gray-700 mb-2">Событие / регистрация <span className="text-red-600">*</span></label>
                  <input id="event-url" type="url" className={`input-field ${publicationErrors.event_url ? 'border-red-500 ring-1 ring-red-500' : ''}`} value={formData.event_url ?? ''}
                    onChange={e => { setFormData(prev => ({ ...prev, event_url: e.target.value || null })); clearPublicationError('event_url'); }} />
                  {publicationErrors.event_url && <p role="alert" data-publication-error="event_url" className="text-xs text-red-600 mt-1">{publicationErrors.event_url}</p>}
                </div>
                <div>
                  <label htmlFor="event-source" className="block text-sm font-medium text-gray-700 mb-2">Первоисточник <span className="text-red-600">*</span></label>
                  <input id="event-source" type="url" className={`input-field ${publicationErrors.source ? 'border-red-500 ring-1 ring-red-500' : ''}`} value={formData.source ?? ''}
                    onChange={e => { setFormData(prev => ({ ...prev, source: e.target.value || null })); clearPublicationError('source'); }} />
                  {publicationErrors.source && <p role="alert" data-publication-error="source" className="text-xs text-red-600 mt-1">{publicationErrors.source}</p>}
                </div>

                <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                  <div>
                    <label htmlFor="price-kind" className="block text-sm font-medium text-gray-700 mb-2">Тип стоимости</label>
                    <select id="price-kind" className="input-field" value={formData.price_kind || 'unknown'}
                      onChange={e => setFormData(prev => ({ ...prev, price_kind: e.target.value as EventCreate['price_kind'],
                        price_amount: null, price_max: null, currency: ['fixed','from','range'].includes(e.target.value) ? 'RUB' : null }))}>
                      <option value="unknown">Стоимость неизвестна</option><option value="free">Бесплатно</option>
                      <option value="fixed">Фиксированная</option><option value="from">От</option>
                      <option value="range">Диапазон</option><option value="by_request">По запросу</option>
                    </select>
                    {['fixed','from','range'].includes(formData.price_kind || '') && <>
                      <label htmlFor="price-amount">{formData.price_kind === 'fixed' ? 'Сумма' : 'Минимальная сумма'}</label>
                      <input id="price-amount" className="input-field" inputMode="decimal" value={formData.price_amount ?? ''}
                        onChange={e => setFormData(prev => ({ ...prev, price_amount: e.target.value }))} />
                      {formData.price_kind === 'range' && <><label htmlFor="price-max">Максимальная сумма</label>
                        <input id="price-max" className="input-field" inputMode="decimal" value={formData.price_max ?? ''}
                          onChange={e => setFormData(prev => ({ ...prev, price_max: e.target.value }))} /></>}
                      <label htmlFor="price-currency">Валюта ISO 4217</label>
                      <input id="price-currency" className="input-field" value={formData.currency ?? ''}
                        onChange={e => setFormData(prev => ({ ...prev, currency: e.target.value.toUpperCase() }))} />
                    </>}
                  </div>

                  <div>
                    <label className="block text-sm font-medium text-gray-700 mb-2">
                      Рейтинг
                    </label>
                    <input
                      type="number"
                      min={0}
                      max={10}
                      step="0.1"
                      value={formData.rating ?? ''}
                      onChange={(e) =>
                        setFormData(prev => ({
                          ...prev,
                          rating: e.target.value === '' ? null : Math.min(10, Math.max(0, Number(e.target.value))),
                        }))
                      }
                      className="input-field"
                      placeholder="Например, 8.5"
                    />
                  </div>

                  <div>
                    <label className="block text-sm font-medium text-gray-700 mb-2">
                      Скидка (%)
                    </label>
                    <input
                      type="number"
                      min={0}
                      max={100}
                      step="1"
                      value={formData.discount ?? ''}
                      onChange={(e) =>
                        setFormData(prev => ({
                          ...prev,
                          discount: e.target.value === '' ? null : Math.min(100, Math.max(0, Number(e.target.value))),
                        }))
                      }
                      className="input-field"
                      placeholder="Например, 15"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-2">
                    Ссылка на оплату
                  </label>
                  <input
                    type="url"
                    aria-label="Ссылка на оплату"
                    value={formData.payment_url ?? ''}
                    onChange={(e) =>
                      setFormData(prev => ({
                        ...prev,
                        payment_url: e.target.value ? e.target.value : null,
                      }))
                    }
                    className="input-field"
                    placeholder="https://..."
                  />
                  <p className="text-xs text-gray-500 mt-1">
                    Укажите ссылку, по которой можно оплатить участие в мероприятии.
                  </p>
                </div>

                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-2">
                    Изображение (афиша)
                  </label>
                  <div className="space-y-4">
                    <input
                      type="file"
                      accept="image/*"
                      onChange={(e) => {
                        const file = e.target.files?.[0];
                        if (file) {
                          handleImageUpload(file);
                        }
                      }}
                      className="input-field"
                      disabled={uploadingImage}
                    />
                    {uploadingImage && (
                      <p className="text-sm text-gray-500">Загрузка изображения...</p>
                    )}
                    {formData.image_url && (
                      <div className="relative">
                        <img
                          src={formData.image_url}
                          alt="Предварительный просмотр"
                          className="w-full h-48 object-cover rounded-lg"
                        />
                        <button
                          type="button"
                          aria-label="Удалить изображение"
                          onClick={() => setFormData(prev => ({ ...prev, image_url: '' }))}
                          className="absolute top-2 right-2 bg-red-600 text-white rounded-full p-1"
                        >
                          <X className="h-4 w-4" />
                        </button>
                      </div>
                    )}
                  </div>
                </div>

                <div className="flex space-x-4">
                  <button
                    type="button"
                    onClick={() => { setShowModal(false); navigate('/events'); }}
                    className="flex-1 btn-secondary"
                  >
                    Отмена
                  </button>
                  <button
                    type="submit"
                    className="flex-1 btn-primary"
                  >
                    {editingEvent ? 'Обновить' : 'Создать'}
                  </button>
                </div>
                </fieldset>
              </form>
              {editingEvent && (
                <fieldset disabled={saving || editorialBusy || hasUnsavedChanges} className="mt-6 space-y-4 rounded-lg border border-gray-200 bg-gray-50 p-4">
                  <legend className="px-2 font-semibold text-gray-900">Редакторские действия</legend>
                  <div aria-label="Готовность к публикации" className="rounded-md bg-white p-3 shadow-sm">
                    <h4 className="text-sm font-semibold text-gray-900">Готовность к публикации</h4>
                    <p className={`mt-1 text-sm ${missingPublicationFields ? 'text-amber-700' : 'text-green-700'}`}>
                      {missingPublicationFields ? `Осталось пунктов: ${missingPublicationFields}` : 'Готово к публикации'}
                    </p>
                  </div>
                  {publicationErrors.verified_at && <p role="alert" data-publication-error="verified_at" className="text-sm text-red-600">{publicationErrors.verified_at}</p>}
                  {publicationErrors.event_status && <p role="alert" data-publication-error="event_status" className="text-sm text-red-600">{publicationErrors.event_status}</p>}
                  <p>Публикация: <strong>{publicationStatusLabels[editingEvent.publication_status]}</strong> · Событие: <strong>{eventStatusLabels[editingEvent.event_status]}</strong></p>
                  <p>Проверено: <strong>{editingEvent.verified_at || 'Нет'}</strong></p>
                  <p className="text-sm text-gray-600">Сначала сохраните изменения. Затем подтвердите проверку и выберите «Опубликовано». Правки опубликованного события сохраняются напрямую с повторной проверкой обязательных полей.</p>
                  <button type="button" className="btn-secondary" onClick={() => handleEditorial(() => eventsApi.verify(editingEvent.id))}>Подтвердить проверку</button>
                  <label className="block">Статус публикации
                    <select className="input-field mt-1" aria-label="Статус публикации" value={editingEvent.publication_status}
                      onChange={e => {
                        const status = e.target.value as PublicationStatus;
                        handleEditorial(() => eventsApi.changePublication(editingEvent.id, status), status === 'published');
                      }}>
                      <option value="draft">Черновик</option><option value="published">Опубликовано</option><option value="archived">Архив</option>
                    </select>
                  </label>
                  <label className="block">Статус мероприятия
                    <select className="input-field mt-1" aria-label="Статус мероприятия" value={editingEvent.event_status}
                      onChange={e => {
                        const status = e.target.value as EventStatus;
                        handleEditorial(() => eventsApi.changeStatus(editingEvent.id, status), false);
                      }}>
                      <option value="scheduled">Запланировано</option><option value="cancelled">Отменено</option><option value="postponed">Перенесено</option>
                    </select>
                  </label>
                </fieldset>
              )}
            </div>
          </div>
        </div>
      )}

      {showCategoryModal && (
        <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center p-4 z-50">
          <div className="bg-white rounded-xl max-w-md w-full">
            <div className="p-6">
              <div className="flex justify-between items-center mb-6">
                <h3 className="text-xl font-semibold text-gray-900">
                  {editingCategory ? 'Редактировать категорию' : 'Создать категорию'}
                </h3>
                <button
                  onClick={() => {
                    setShowCategoryModal(false);
                    resetCategoryForm();
                  }}
                  className="text-gray-400 hover:text-gray-600"
                >
                  <X className="h-6 w-6" />
                </button>
              </div>

              <form onSubmit={handleCategorySubmit} className="space-y-6">
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-2">
                    Название *
                  </label>
                  <input
                    type="text"
                    required
                    value={categoryFormData.name}
                    onChange={(e) => handleCategoryNameChange(e.target.value)}
                    className="input-field w-full"
                    placeholder="Например, Концерты"
                  />
                </div>

                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-2">
                    Слаг
                  </label>
                  <input
                    type="text"
                    value={categoryFormData.slug || ''}
                    onChange={(e) => handleCategorySlugChange(e.target.value)}
                    className="input-field w-full"
                    placeholder="koncer-ty"
                  />
                </div>

                <label className="flex items-center space-x-3">
                  <input
                    type="checkbox"
                    checked={categoryFormData.is_active}
                    onChange={(e) => setCategoryFormData({ ...categoryFormData, is_active: e.target.checked })}
                    className="w-4 h-4 rounded border-gray-300"
                  />
                  <span className="text-sm text-gray-700">Активна</span>
                </label>

                <div className="flex space-x-4 pt-6 border-t border-gray-200">
                  <button
                    type="button"
                    onClick={() => {
                      setShowCategoryModal(false);
                      resetCategoryForm();
                    }}
                    className="flex-1 btn-secondary"
                  >
                    Отмена
                  </button>
                  <button
                    type="submit"
                    className="flex-1 btn-primary"
                    disabled={categorySaving}
                  >
                    {categorySaving ? 'Сохранение...' : 'Сохранить'}
                  </button>
                </div>
              </form>
            </div>
          </div>
        </div>
      )}
    </>
  );
};

export default AdminDashboard;
