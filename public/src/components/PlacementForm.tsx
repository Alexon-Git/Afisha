'use client';

import { FormEvent, useState } from 'react';

type State = 'idle' | 'sending' | 'sent' | 'error';

export function PlacementForm() {
  const [state, setState] = useState<State>('idle');
  const [message, setMessage] = useState('');

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setState('sending');
    setMessage('');
    const form = new FormData(event.currentTarget);
    const payload: Record<string, FormDataEntryValue | boolean> = Object.fromEntries(form.entries());
    delete payload.consent_checkbox;
    payload.consent = true;
    try {
      const response = await fetch('/api/placement-requests/', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload),
      });
      if (!response.ok) throw new Error(response.status === 429 ? 'Слишком много заявок. Попробуйте позже.' : 'Проверьте заполнение формы.');
      setState('sent');
      setMessage('Тестовая заявка сохранена. Реальных платежей и рекламных размещений демо не создаёт.');
      event.currentTarget.reset();
    } catch (error) {
      setState('error');
      setMessage(error instanceof Error ? error.message : 'Не удалось отправить заявку.');
    }
  }

  return <form className="lead-form" onSubmit={submit}>
    <label>Тип заявки<select name="request_type" defaultValue="event" required><option value="event">Добавить мероприятие</option><option value="advertising">Рекламное размещение</option><option value="partnership">Партнёрство</option></select></label>
    <label>Имя<input name="contact_name" minLength={2} maxLength={120} required /></label>
    <label>Email<input name="contact_email" type="email" maxLength={254} required /></label>
    <label>Организация<input name="organization" maxLength={160} /></label>
    <label>Сообщение<textarea name="message" minLength={20} maxLength={2000} rows={6} required /></label>
    <label className="honeypot" aria-hidden="true">Сайт<input name="website" tabIndex={-1} autoComplete="off" /></label>
    <label className="consent"><input name="consent_checkbox" type="checkbox" required /> Использую только тестовые данные и согласен на их сохранение в демонстрационной базе.</label>
    <button className="button" disabled={state === 'sending'}>{state === 'sending' ? 'Отправляем…' : 'Отправить тестовую заявку'}</button>
    {message && <p role="status" className={state === 'error' ? 'form-error' : 'form-success'}>{message}</p>}
  </form>;
}
