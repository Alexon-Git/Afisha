'use client';

import { FormEvent, useState } from 'react';

type State = 'idle' | 'sending' | 'sent' | 'error';

export function PlacementForm() {
  const [state, setState] = useState<State>('idle');
  const [message, setMessage] = useState('');
  const [agreed, setAgreed] = useState(false);
  const [attempt, setAttempt] = useState(0);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!agreed) {
      setState('error');
      setMessage('Подтвердите согласие с политикой конфиденциальности.');
      return;
    }
    const form = new FormData(event.currentTarget);
    setState('sending');
    setMessage('');
    try {
      const payload: Record<string, FormDataEntryValue | boolean> = Object.fromEntries(form.entries());
      delete payload.consent_checkbox;
      payload.consent = true;
      const response = await fetch('/api/placement-requests/', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload),
      });
      if (!response.ok) throw new Error(response.status === 429 ? 'Слишком много заявок. Попробуйте позже.' : 'Проверьте заполнение формы.');
      setState('sent');
    } catch (error) {
      setState('error');
      setMessage(error instanceof Error ? error.message : 'Не удалось отправить заявку.');
    }
  }

  function closePopup() {
    setAgreed(false);
    setMessage('');
    setAttempt(value => value + 1);
    setState('idle');
  }

  return <>
    {state !== 'sent' && <form className="lead-form" key={attempt} onSubmit={submit}>
      <label>Тип заявки<select name="request_type" defaultValue="event" required><option value="event">Добавить мероприятие</option><option value="advertising">Рекламное размещение</option><option value="partnership">Партнёрство</option></select></label>
      <label>Имя<input name="contact_name" minLength={2} maxLength={120} required /></label>
      <label>Email<input name="contact_email" type="email" maxLength={254} required /></label>
      <label>Организация<input name="organization" maxLength={160} /></label>
      <label>Телефон, Telegram или MAX<input name="contact_phone" maxLength={120} /></label>
      <label>Сообщение<textarea name="message" maxLength={2000} rows={6} required /></label>
      <label className="honeypot" aria-hidden="true">Сайт<input name="website" tabIndex={-1} autoComplete="off" /></label>
      <label className="consent"><input name="consent_checkbox" type="checkbox" checked={agreed} onChange={event => setAgreed(event.target.checked)} /> <span>Я согласен с <a href="/privacy" target="_blank" rel="noopener noreferrer">политикой конфиденциальности</a></span></label>
      <button className="button" disabled={state === 'sending'}>{state === 'sending' ? 'Отправляем…' : 'Отправить заявку'}</button>
      {message && state === 'error' && <p role="alert" className="form-error">{message}</p>}
    </form>}
    {state === 'sent' && <div className="placement-popup-backdrop">
      <div role="dialog" aria-modal="true" aria-labelledby="placement-success-title" className="placement-popup">
        <h2 id="placement-success-title">Спасибо!</h2>
        <p>Скоро с вами свяжется наш менеджер.</p>
        <button type="button" className="button" onClick={closePopup}>Закрыть</button>
      </div>
    </div>}
  </>;
}
