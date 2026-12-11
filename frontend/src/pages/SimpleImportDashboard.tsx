import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { categoriesApi, Category } from '../services/api';

interface ImportSource {
  name: string;
  url: string;
}

interface ImportedEvent {
  source_name: string;
  source_url: string;
  title: string;
  description: string | null;
  start_at: string | null;
  end_at: string | null;
  location: string | null;
  organizer_name: string | null;
  category: string | null;
  price: number | null;
  image_url: string | null;
  image_use_allowed?: boolean;
  city_confirmed?: boolean;
  offtopic_confirmed?: boolean;
  category_id?: number | null;
  category_warning?: string | null;
  organizer_public_contact?: string | null;
  event_url: string | null;
  date_label?: string | null;
  event_date?: string | null;
  city_status?: string | null;
  possible_duplicates?: { title: string | null; source_name: string | null; event_url: string | null }[];
  offtopic_reason?: string | null;
}

interface SourceReport {
  source: string;
  url: string;
  found: number;
  new: number;
  duplicates: number;
  without_category: number;
  error: string | null;
  seconds?: number;
  excluded_geo?: number;
}

interface SkippedCard {
  index: number;
  title: string | null;
  source_url: string | null;
  event_url: string | null;
  code: string;
  reason: string;
}

export default function SimpleImportDashboard() {
  const [sources, setSources] = useState<ImportSource[]>([]);
  const [selectedSources, setSelectedSources] = useState<string[] | null>(null);
  const [events, setEvents] = useState<ImportedEvent[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [skipped, setSkipped] = useState<SkippedCard[]>([]);
  const [reports, setReports] = useState<SourceReport[]>([]);
  const [reviewedDates, setReviewedDates] = useState<Record<string, { date: string; time: string }>>({});
  const [selected, setSelected] = useState<string[]>([]);
  const [imageRights, setImageRights] = useState<string[]>([]);
  const [unavailableImages, setUnavailableImages] = useState<string[]>([]);
  const [categoryOverrides, setCategoryOverrides] = useState<Record<string, number | null>>({});
  const [contacts, setContacts] = useState<Record<string, string>>({});
  const [locations, setLocations] = useState<Record<string, string>>({});
  const [confirmedCities, setConfirmedCities] = useState<string[]>([]);
  const [confirmedTopics, setConfirmedTopics] = useState<string[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const navigate = useNavigate();

  useEffect(() => {
    fetchSources();
    categoriesApi.getAll().then(({ data }) => setCategories(data)).catch(() => setError('Не удалось загрузить категории'));
  }, []);

  const fetchSources = async () => {
    try {
      const token = localStorage.getItem('access_token');
      const response = await fetch('/api/admin/import/simple/sources', {
        headers: {
          'Authorization': `Bearer ${token}`,
        },
      });

      if (!response.ok) {
        throw new Error('Ошибка загрузки источников');
      }

      const data = await response.json();
      setSources(data);
    } catch (err: any) {
      setError(err.message);
    }
  };

  const fetchEvents = async () => {
    const sourceUrls = selectedSources ?? sources.map(source => source.url);
    if (sourceUrls.length === 0) return;
    setLoading(true);
    setError('');
    setSuccess('');
    setEvents([]);
    setSkipped([]);
    setReports([]);
    setReviewedDates({});
    setSelected([]);
    setImageRights([]);
    setUnavailableImages([]);
    setCategoryOverrides({});
    setContacts({});
    setLocations({});
    setConfirmedCities([]);
    setConfirmedTopics([]);

    try {
      const token = localStorage.getItem('access_token');
      const response = await fetch('/api/admin/import/simple/fetch', {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ source_urls: sourceUrls }),
      });

      if (!response.ok) {
        throw new Error('Ошибка при загрузке мероприятий');
      }

      const data = await response.json();
      setEvents(data.events);
      const sourceReports: SourceReport[] = Array.isArray(data.sources) ? data.sources : [];
      setReports(sourceReports);
      const failed = sourceReports.filter(r => r.error).length;
      if (sourceReports.length > 0 && failed === sourceReports.length) {
        setError('Ни один источник не ответил. Подробности ниже.');
      } else {
        const excludedGeo = sourceReports.reduce((total, r) => total + (r.excluded_geo || 0), 0);
        const geo = excludedGeo ? ` Исключено как проходящих вне Новосибирска: ${excludedGeo}.` : '';
        const partial = failed > 0 ? ` Источников с ошибкой: ${failed} из ${sourceReports.length}.` : '';
        const empty = data.count === 0 && failed === 0 ? ' Источники ответили, но новых событий нет.' : '';
        setSuccess(`Найдено ${data.count} новых мероприятий.${partial}${empty}${geo}`);
      }
    } catch (err: any) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  const toggleSource = (url: string) => {
    setSelectedSources(current => {
      if (current === null) return [url];
      return current.includes(url) ? current.filter(value => value !== url) : [...current, url];
    });
    setEvents([]);
    setSuccess('');
  };

  const removeEvent = (index: number) => {
    const key = events[index]?.event_url || events[index]?.source_url;
    setSelected(current => current.filter(value => value !== key));
    setEvents(current => current.filter((_, i) => i !== index));
  };

  const eventKey = (event: ImportedEvent) => event.event_url || event.source_url;
  const ready = (event: ImportedEvent) => !!(event.start_at || reviewedDates[event.source_url]?.date || event.event_date);
  const createEvents = async (publish = false) => {
    const readyEvents = events.filter(event => selected.includes(eventKey(event))).flatMap(event => {
      if (event.start_at) return [event];
      const reviewed = reviewedDates[event.source_url];
      const day = reviewed?.date || event.event_date;
      if (!day) return [];
      // Time is optional: without it the card is saved date-only (time_specified=false).
      if (reviewed?.time) return [{ ...event, event_date: day, start_at: `${day}T${reviewed.time}:00+07:00` }];
      return [{ ...event, event_date: day }];
    });
    if (readyEvents.length === 0) {
      setError('Нет карточек для добавления: у них не указана дата мероприятия');
      return;
    }
    if (publish && !window.confirm(`Опубликовать ${readyEvents.length} выбранных мероприятий? Проверьте даты, место, категорию, дубликаты и права на фото.`)) return;

    setLoading(true);
    setError('');
    setSuccess('');
    setSkipped([]);

    try {
      const token = localStorage.getItem('access_token');
      const response = await fetch('/api/admin/import/simple/create', {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          events: readyEvents.map(event => ({ ...event,
            category_id: Object.prototype.hasOwnProperty.call(categoryOverrides, eventKey(event))
              ? categoryOverrides[eventKey(event)] : event.category_id ?? null,
            category_selected: Object.prototype.hasOwnProperty.call(categoryOverrides, eventKey(event)),
            image_use_allowed: imageRights.includes(eventKey(event)),
            organizer_public_contact: contacts[eventKey(event)] || null,
            location: locations[eventKey(event)] ?? event.location,
            city_confirmed: confirmedCities.includes(eventKey(event)),
            offtopic_confirmed: confirmedTopics.includes(eventKey(event)),
          })),
          publish, confirm_publish: publish,
        }),
      });

      if (!response.ok) {
        throw new Error('Ошибка при создании мероприятий');
      }

      const data = await response.json();
      const createdUrls = new Set<string>(data.created_source_urls || []);
      setEvents(current => current.filter(event => !createdUrls.has(event.event_url || event.source_url)));
      setSuccess(`Создано: ${data.created_count}. Опубликовано: ${data.published_count || 0}. Пропущено: ${data.skipped_count || 0}. Ошибок публикации: ${data.publication_errors?.length || 0}.`);
      const skippedCards: SkippedCard[] = Array.isArray(data.skipped) ? data.skipped : [];
      setSkipped([...skippedCards, ...(data.publication_errors || []), ...(data.warnings || [])]);
      if (data.skipped_count || data.publication_errors?.length || data.warnings?.length) {
        setError('Часть карточек требует внимания. Подробности ниже. Неопубликованные созданные карточки сохранены как черновики.');
      }

      // Redirect to events list after a delay
      if (!data.skipped_count && !data.publication_errors?.length && readyEvents.length === events.length) {
        setTimeout(() => {
          navigate('/events');
        }, 2000);
      }
    } catch (err: any) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  const formatDate = (dateStr: string | null) => {
    if (!dateStr) return 'Дата не указана';
    try {
      const date = new Date(dateStr);
      return date.toLocaleString('ru-RU', {
        day: '2-digit',
        month: '2-digit',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      });
    } catch {
      return dateStr;
    }
  };

  const formatPrice = (price: number | null) => {
    if (price === null) return 'Цена не указана';
    if (price === 0) return 'Бесплатно';
    return `${price} ₽`;
  };

  const readyCount = events.filter(ready).length;
  const selectedReadyCount = events.filter(event => selected.includes(eventKey(event)) && ready(event)).length;

  return (
    <div className="container mx-auto px-4 py-8 max-w-7xl">
      <div className="mb-6">
        <a href="/admin/" className="text-blue-600 hover:underline mb-4 inline-block">
          ← Вернуться к мероприятиям
        </a>
        <h1 className="text-3xl font-bold text-gray-900">Импорт мероприятий</h1>
        <p className="mt-2 text-gray-600">
          Автоматический импорт мероприятий из проверенных источников
        </p>
      </div>

      {/* Sources Section */}
      <div className="bg-white rounded-lg shadow-sm border border-gray-200 p-6 mb-6">
        <h2 className="text-xl font-semibold text-gray-900 mb-4">Источники</h2>
        {sources.length > 0 ? (
          <>
          <p className="text-sm text-gray-600 mb-3">Изначально выбраны все. Нажмите на источник, чтобы оставить только его; затем можно добавить другие.</p>
          <button type="button" onClick={() => { setSelectedSources(null); setEvents([]); setSuccess(''); }}
            className="text-blue-600 hover:underline mb-4">Выбрать все</button>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mb-4">
            {sources.map((source, index) => (
              <button type="button" key={source.url || index} aria-pressed={selectedSources === null || selectedSources.includes(source.url)}
                onClick={() => toggleSource(source.url)} disabled={loading}
                className={`flex items-center p-4 rounded-lg border text-left ${selectedSources === null || selectedSources.includes(source.url) ? 'bg-blue-50 border-blue-500' : 'bg-gray-50 border-gray-200'}`}>
                <div className="flex-shrink-0 w-10 h-10 bg-blue-100 rounded-full flex items-center justify-center">
                  <svg className="w-6 h-6 text-blue-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 12a9 9 0 01-9 9m9-9a9 9 0 00-9-9m9 9H3m9 9a9 9 0 01-9-9m9 9c1.657 0 3-4.03 3-9s-1.343-9-3-9m0 18c-1.657 0-3-4.03-3-9s1.343-9 3-9m-9 9a9 9 0 019-9" />
                  </svg>
                </div>
                <div className="ml-4">
                  <p className="font-medium text-gray-900">{source.name}</p>
                  <p className="text-sm text-gray-500">{source.url}</p>
                </div>
              </button>
            ))}
          </div>
          </>
        ) : (
          <p className="text-gray-500">Источники не найдены</p>
        )}

        <button
          onClick={fetchEvents}
          disabled={loading || sources.length === 0 || selectedSources?.length === 0}
          className="w-full md:w-auto px-6 py-3 bg-blue-600 text-white font-medium rounded-lg hover:bg-blue-700 disabled:bg-gray-300 disabled:cursor-not-allowed transition-colors"
        >
          {loading ? (
            <span className="flex items-center justify-center">
              <svg className="animate-spin -ml-1 mr-3 h-5 w-5 text-white" xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24">
                <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"></circle>
                <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path>
              </svg>
              Загрузка...
            </span>
          ) : (
            'Загрузить новые мероприятия'
          )}
        </button>
      </div>

      {/* Messages */}
      {error && (
        <div className="bg-red-50 border border-red-200 text-red-700 px-4 py-3 rounded-lg mb-6" role="alert">
          <p>{error}</p>
          {skipped.length > 0 && (
            <ul className="mt-2 list-disc pl-5 text-sm">
              {skipped.map(item => (
                <li key={`${item.index}-${item.code}`}>
                  <span className="font-medium">{item.title || 'Без названия'}</span>: {item.reason}
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      {success && (
        <div className="bg-green-50 border border-green-200 text-green-700 px-4 py-3 rounded-lg mb-6" role="status">
          <p>{success}</p>
        </div>
      )}

      {reports.length > 0 && (
        <div className="mb-6 overflow-x-auto rounded-lg border border-gray-200 bg-white">
          <table className="min-w-full text-sm">
            <caption className="px-4 py-2 text-left font-medium text-gray-900">Результат по источникам</caption>
            <thead className="bg-gray-50 text-left text-gray-600">
              <tr>
                <th className="px-4 py-2">Источник</th>
                <th className="px-4 py-2">Найдено</th>
                <th className="px-4 py-2">Новых</th>
                <th className="px-4 py-2">Дубликатов</th>
                <th className="px-4 py-2">Без категории</th>
                <th className="px-4 py-2">Время, с</th>
                <th className="px-4 py-2">Статус</th>
              </tr>
            </thead>
            <tbody>
              {reports.map(r => (
                <tr key={r.url} className="border-t border-gray-100">
                  <td className="px-4 py-2 break-words">{r.source}</td>
                  <td className="px-4 py-2">{r.found}</td>
                  <td className="px-4 py-2">{r.new}</td>
                  <td className="px-4 py-2">{r.duplicates}</td>
                  <td className="px-4 py-2">{r.without_category}</td>
                  <td className="px-4 py-2">{r.seconds ?? '—'}</td>
                  <td className="px-4 py-2">
                    {r.error
                      ? <span className="text-red-700" role="alert">Ошибка: {r.error}</span>
                      : r.found === 0
                        ? <span className="text-amber-700">Пусто: событий не найдено</span>
                        : <span className="text-green-700">ОК</span>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Events Grid */}
      {events.length > 0 && (
        <>
          <div className="mb-4 flex items-center justify-between">
            <h2 className="text-xl font-semibold text-gray-900">
              Найдено мероприятий: {events.length}
            </h2>
            <label className="text-sm text-gray-700 flex items-center gap-2">
              <input type="checkbox" aria-label="Выбрать все подходящие мероприятия"
                checked={readyCount > 0 && selectedReadyCount === readyCount}
                onChange={e => setSelected(e.target.checked ? events.filter(ready).map(eventKey) : [])} />
              Выбрать все подходящие · выбрано {selectedReadyCount} из {readyCount}
            </label>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6 mb-6">
            {events.map((event, index) => (
              <div
                key={index}
                className="bg-white rounded-lg shadow-sm border border-gray-200"
              >
                {/* Event Image */}
                {event.image_url && !unavailableImages.includes(eventKey(event)) && (
                  <div className="relative h-48 bg-gray-200 rounded-t-lg overflow-hidden">
                    <img
                      src={event.image_url}
                      alt={event.title}
                      className="w-full h-full object-cover"
                      onError={() => {
                        setUnavailableImages(current => [...current, eventKey(event)]);
                      }}
                    />
                  </div>
                )}

                <div className="p-4">
                  <label className="flex items-center gap-2 text-sm text-gray-700 mb-3">
                    <input type="checkbox" aria-label={`Выбрать ${event.title}`} checked={selected.includes(eventKey(event))}
                      disabled={!ready(event) || loading}
                      onChange={e => setSelected(current => e.target.checked
                        ? [...current, eventKey(event)] : current.filter(value => value !== eventKey(event)))} />
                    Добавить это мероприятие
                  </label>
                  {/* Source Badge */}
                  <span className="inline-block px-2 py-1 text-xs font-medium text-blue-700 bg-blue-100 rounded-full mb-2">
                    {event.source_name}
                  </span>

                  {/* Title */}
                  <h3 className="text-lg font-semibold text-gray-900 mb-2 line-clamp-2">
                    {event.title}
                  </h3>

                  {/* Description */}
                  {event.description && (
                    <p className="text-sm text-gray-600 mb-3 line-clamp-3">
                      {event.description}
                    </p>
                  )}

                  {/* Meta Info */}
                  <div className="space-y-2 text-sm text-gray-700 mb-4">
                    <div className="flex items-center">
                      <svg className="w-4 h-4 mr-2 text-gray-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z" />
                      </svg>
                      {event.date_label || formatDate(event.start_at)}
                    </div>

                    {event.location && (
                      <div className="flex items-center">
                        <svg className="w-4 h-4 mr-2 text-gray-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M17.657 16.657L13.414 20.9a1.998 1.998 0 01-2.827 0l-4.244-4.243a8 8 0 1111.314 0z" />
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 11a3 3 0 11-6 0 3 3 0 016 0z" />
                        </svg>
                        {event.location}
                      </div>
                    )}

                    <div className="flex items-center">
                      <svg className="w-4 h-4 mr-2 text-gray-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 8c-1.657 0-3 .895-3 2s1.343 2 3 2 3 .895 3 2-1.343 2-3 2m0-8c1.11 0 2.08.402 2.599 1M12 8V7m0 1v8m0 0v1m0-1c-1.11 0-2.08-.402-2.599-1M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
                      </svg>
                      {formatPrice(event.price)}
                    </div>

                    {event.organizer_name && (
                      <div className="flex items-center">
                        <svg className="w-4 h-4 mr-2 text-gray-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 21V5a2 2 0 00-2-2H7a2 2 0 00-2 2v16m14 0h2m-2 0h-5m-9 0H3m2 0h5M9 7h1m-1 4h1m4-4h1m-1 4h1m-5 10v-5a1 1 0 011-1h2a1 1 0 011 1v5m-4 0h4" />
                        </svg>
                        {event.organizer_name}
                      </div>
                    )}
                  </div>

                  {event.city_status === 'unknown' && (
                    <p className="text-xs text-amber-700 mb-2">
                      Город не указан на источнике: проверьте, что мероприятие проходит в Новосибирске.
                    </p>
                  )}
                  <label className="block text-sm text-gray-700 mb-3">Место проведения
                    <input className="input-field mt-1" value={locations[eventKey(event)] ?? event.location ?? ''}
                      onChange={e => setLocations(current => ({ ...current, [eventKey(event)]: e.target.value }))}
                      placeholder="Укажите место, если оно подтверждено" />
                  </label>
                  {event.city_status === 'unknown' && <label className="flex gap-2 text-sm text-gray-700 mb-3">
                    <input type="checkbox" checked={confirmedCities.includes(eventKey(event))}
                      onChange={e => setConfirmedCities(current => e.target.checked
                        ? [...current, eventKey(event)] : current.filter(value => value !== eventKey(event)))} />
                    Подтверждаю, что место находится в Новосибирске
                  </label>}

                  {event.offtopic_reason && (
                    <p className="text-xs text-amber-700 mb-2">
                      {event.offtopic_reason}. Проверьте перед добавлением.
                    </p>
                  )}
                  {event.offtopic_reason && <label className="flex gap-2 text-sm text-gray-700 mb-3">
                    <input type="checkbox" checked={confirmedTopics.includes(eventKey(event))}
                      onChange={e => setConfirmedTopics(current => e.target.checked
                        ? [...current, eventKey(event)] : current.filter(value => value !== eventKey(event)))} />
                    Подтверждаю соответствие тематике каталога
                  </label>}

                  {!!event.possible_duplicates?.length && (
                    <div className="text-xs text-amber-700 mb-2">
                      <p>Возможный дубликат:</p>
                      <ul className="list-disc pl-4">
                        {event.possible_duplicates.map((dup, i) => (
                          <li key={i}>
                            {dup.event_url?.startsWith('https://') ? (
                              <a href={dup.event_url} target="_blank" rel="noopener noreferrer" className="underline">
                                {dup.source_name}: {dup.title}
                              </a>
                            ) : (
                              <span>{dup.source_name}: {dup.title}</span>
                            )}
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}

                  {event.category_warning && <p className="text-xs text-amber-700 mb-2">{event.category_warning}</p>}
                  <label className="block text-sm text-gray-700 mb-3">Категория
                    <select className="input-field mt-1" value={Object.prototype.hasOwnProperty.call(categoryOverrides, eventKey(event))
                      ? categoryOverrides[eventKey(event)] ?? '' : event.category_id ?? ''}
                      onChange={e => setCategoryOverrides(current => ({ ...current, [eventKey(event)]: e.target.value ? Number(e.target.value) : null }))}>
                      <option value="">Не назначена</option>
                      {categories.filter(category => category.is_active).map(category =>
                        <option key={category.id} value={category.id}>{category.name}</option>)}
                    </select>
                  </label>
                  {event.image_url && <label className="flex gap-2 text-sm text-gray-700 mb-3">
                    <input type="checkbox" checked={imageRights.includes(eventKey(event))}
                      onChange={e => setImageRights(current => e.target.checked
                        ? [...current, eventKey(event)] : current.filter(value => value !== eventKey(event)))} />
                    Подтверждаю право использовать фото. Иначе будет placeholder.
                  </label>}
                  {unavailableImages.includes(eventKey(event)) && <p className="text-xs text-amber-700 mb-3">Фото недоступно; при импорте будет использован placeholder.</p>}
                  <label className="block text-sm text-gray-700 mb-3">Публичный контакт организатора для публикации
                    <input className="input-field mt-1" type="text" value={contacts[eventKey(event)] || ''}
                      onChange={e => setContacts(current => ({ ...current, [eventKey(event)]: e.target.value }))}
                      placeholder="Укажите подтверждённый контакт, если его нет в базе" />
                  </label>
                  {!event.organizer_name && <p className="text-xs text-amber-700 mb-3">Организатор не определён: публикация потребует указать его в черновике.</p>}

                  {/* Action Button */}
                  <div>
                    <a
                      href={event.event_url?.startsWith('https://') ? event.event_url : event.source_url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="block w-full px-4 py-2 mb-2 text-center bg-blue-50 text-blue-700 rounded-lg font-medium hover:bg-blue-100"
                    >
                      {event.event_url && event.event_url !== event.source_url
                        ? 'Проверить первоисточник'
                        : 'Открыть карточку источника'}
                    </a>
                    {event.event_url && event.event_url !== event.source_url && (
                      <a href={event.source_url} target="_blank" rel="noopener noreferrer"
                        className="block text-xs text-blue-700 underline mb-2">
                        Карточка источника
                      </a>
                    )}
                    {!event.start_at && (
                      event.event_date ? (
                        <div className="mb-3 rounded bg-amber-50 p-3 text-sm text-gray-800">
                          <p className="mb-2">Время на источнике не указано: карточка будет добавлена только с датой. Если время известно, укажите его (Новосибирск).</p>
                          <div className="flex gap-2">
                            <label className="flex-1">Дата
                              <input type="date" value={reviewedDates[event.source_url]?.date || event.event_date}
                                onChange={e => setReviewedDates(current => ({ ...current,
                                  [event.source_url]: { date: e.target.value, time: current[event.source_url]?.time || '' }
                                }))}
                                className="block w-full rounded border border-gray-300 p-2" />
                            </label>
                            <label className="w-28">Время
                              <input type="time" value={reviewedDates[event.source_url]?.time || ''}
                                onChange={e => setReviewedDates(current => ({ ...current,
                                  [event.source_url]: { date: current[event.source_url]?.date || event.event_date || '', time: e.target.value }
                                }))}
                                className="block w-full rounded border border-gray-300 p-2" />
                            </label>
                          </div>
                        </div>
                      ) : (
                        <p className="text-xs text-amber-700 mb-2">
                          Заблокировано: на источнике не найдена дата мероприятия. Добавьте событие вручную.
                        </p>
                      )
                    )}
                    <button
                      onClick={() => removeEvent(index)}
                      disabled={loading}
                      className="w-full px-4 py-2 bg-red-50 text-red-600 rounded-lg font-medium hover:bg-red-100 disabled:opacity-50 transition-colors"
                    >
                      Удалить
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>

          {/* Create Button */}
          <div className="bg-white rounded-lg shadow-sm border border-gray-200 p-6">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-lg font-semibold text-gray-900">
                  Выбрано: {selectedReadyCount} из {readyCount} подходящих
                </p>
                <p className="text-sm text-gray-600 mt-1">
                  Публикация требует подтверждения и проверяется сервером для каждой карточки.
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                <button onClick={() => createEvents(false)} disabled={loading || selectedReadyCount === 0} className="btn-secondary disabled:opacity-50">Сохранить выбранные как черновики</button>
                <button onClick={() => createEvents(true)} disabled={loading || selectedReadyCount === 0} className="btn-primary disabled:opacity-50">Опубликовать выбранные</button>
              </div>
            </div>
          </div>
        </>
      )}

      {!loading && events.length === 0 && !error && !success && (
        <div className="bg-gray-50 rounded-lg border-2 border-dashed border-gray-300 p-12 text-center">
          <svg className="mx-auto h-12 w-12 text-gray-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M7 16a4 4 0 01-.88-7.903A5 5 0 1115.9 6L16 6a5 5 0 011 9.9M15 13l-3-3m0 0l-3 3m3-3v12" />
          </svg>
          <h3 className="mt-2 text-sm font-medium text-gray-900">Нет мероприятий</h3>
          <p className="mt-1 text-sm text-gray-500">
            Нажмите кнопку "Загрузить новые мероприятия" для начала импорта
          </p>
        </div>
      )}
    </div>
  );
}
