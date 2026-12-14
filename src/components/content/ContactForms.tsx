'use client';
/**
 * お問い合わせフォーム 3 種(広告掲載の相談 / 掲載情報の訂正・追加 / ご意見・ご要望)。
 *
 * 入力の仕様は src/lib/contactSchema.ts(サーバーと共通)、送信は src/lib/contactClient.ts。
 * - 受付番号が返ってきたときだけ「受け付けました」と出し、入力を消す。失敗したら入力はそのまま残す
 * - 送信中はボタンを止め、連打しても 1 回しか送らない。再送は同じ requestId で送る(二重に受け付けない)
 * - 失敗したときは info@yaneyuka.com を代わりの窓口として出す
 * - ラベルは入力欄に結び付け、誤りは欄の下とフォームの先頭の両方に出す(読み上げ・キーボード操作)
 */
import React, { useEffect, useId, useRef, useState } from 'react';
import {
  ADVERTISE_PLANS,
  CORRECTION_REASONS,
  RESOURCE_KINDS,
  errorText,
  fieldRule,
  validateContact,
  type ContactKind,
  type FieldError,
} from '@/lib/contactSchema';
import { FALLBACK_EMAIL, failureText, newRequestId, submitContact, type SubmitResult } from '@/lib/contactClient';
import { track } from '@/lib/track';
import { SCREEN_LABEL, screensInGroup } from '@/lib/siteScreens';
import { subFromSlug, subcategoryLabel } from '@/lib/materialCategories';
import './contactForms.css';

type Values = Record<string, string | boolean>;
type Errors = Record<string, FieldError>;

/* ───────── 共通の土台 ───────── */

function useContactForm(kind: ContactKind, initial: Values, extra?: Values) {
  const [values, setValues] = useState<Values>(initial);
  const [errors, setErrors] = useState<Errors>({});
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<{ receiptId: string } | null>(null);
  const [failure, setFailure] = useState<string>('');
  const requestId = useRef('');
  const busyRef = useRef(false);
  const started = useRef(false);
  const formRef = useRef<HTMLFormElement>(null);
  const extraRef = useRef(extra);
  extraRef.current = extra;

  const set = (name: string, value: string | boolean) => {
    if (!started.current) {
      started.current = true;
      if (kind === 'advertise') track('advertise_form_start', {}, { once: true });
    }
    setValues((v) => ({ ...v, [name]: value }));
    setErrors((e) => {
      if (!e[name]) return e;
      const next = { ...e };
      delete next[name];
      return next;
    });
  };

  const focusFirst = (errs: Errors) => {
    const first = Object.keys(errs)[0];
    if (!first) return;
    // 背面のタブでは requestAnimationFrame が止まるので setTimeout で
    setTimeout(() => (formRef.current?.querySelector(`[name="${first}"]`) as HTMLElement | null)?.focus(), 0);
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busyRef.current) return; // 連打
    if (!requestId.current) requestId.current = newRequestId();
    const payload = { ...values, ...extraRef.current, sourcePath: typeof location !== 'undefined' ? location.pathname : '' };
    // 送る前に同じ仕様で確かめる(サーバーでも同じ検査をする)
    const pre = validateContact({ ...payload, kind, requestId: requestId.current });
    if (!pre.ok && pre.error === 'validation' && pre.fields) {
      setErrors(pre.fields);
      setFailure('');
      focusFirst(pre.fields);
      return;
    }
    busyRef.current = true;
    setBusy(true);
    setFailure('');
    let res: SubmitResult;
    try {
      res = await submitContact(kind, requestId.current, payload);
    } catch {
      res = { ok: false, reason: 'network' };
    }
    busyRef.current = false;
    setBusy(false);
    if (res.ok) {
      setDone({ receiptId: res.receiptId });
      setValues(initial);
      setErrors({});
      requestId.current = ''; // 次の問い合わせは別の受付
      started.current = false;
      if (kind === 'advertise') track('advertise_form_success');
      if (kind === 'correction') track('correction_form_success');
      return;
    }
    if (kind === 'advertise') track('advertise_form_error');
    if (res.reason === 'validation' && res.fields) {
      setErrors(res.fields);
      focusFirst(res.fields);
    }
    setFailure(failureText(res.reason));
  };

  return { values, errors, busy, done, failure, set, submit, formRef, reset: () => setDone(null), setValues };
}

type Form = ReturnType<typeof useContactForm>;

function Field({
  form,
  kind,
  name,
  as = 'input',
  type = 'text',
  options,
  placeholder,
  hint,
  rows = 5,
  autoComplete,
  inputMode,
}: {
  form: Form;
  kind: ContactKind;
  name: string;
  as?: 'input' | 'textarea' | 'select';
  type?: string;
  options?: readonly string[];
  placeholder?: string;
  hint?: string;
  rows?: number;
  autoComplete?: string;
  inputMode?: 'tel' | 'email' | 'url' | 'text';
}) {
  const id = useId();
  const rule = fieldRule(kind, name);
  const err = form.errors[name];
  const describedBy = [hint ? `${id}-hint` : '', err ? `${id}-err` : ''].filter(Boolean).join(' ') || undefined;
  const common = {
    id,
    name,
    value: String(form.values[name] ?? ''),
    'aria-invalid': err ? true : undefined,
    'aria-describedby': describedBy,
    'aria-required': rule.required || undefined,
    maxLength: rule.max,
    onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => form.set(name, e.target.value),
  };
  return (
    <div className={`yy-cf__field${err ? ' is-error' : ''}`}>
      <label htmlFor={id}>
        {rule.label}
        {rule.required ? <span className="yy-cf__req">必須</span> : <span className="yy-cf__opt">任意</span>}
      </label>
      {as === 'textarea' ? (
        <textarea {...common} rows={rows} placeholder={placeholder} />
      ) : as === 'select' ? (
        <select {...common}>
          <option value="">選択してください</option>
          {(options || []).map((o) => (
            <option key={o} value={o}>
              {o}
            </option>
          ))}
        </select>
      ) : (
        <input {...common} type={type} placeholder={placeholder} autoComplete={autoComplete} inputMode={inputMode} />
      )}
      {hint && (
        <p id={`${id}-hint`} className="yy-cf__hint">
          {hint}
        </p>
      )}
      {err && (
        <p id={`${id}-err`} className="yy-cf__err">
          {errorText(kind, name, err)}
        </p>
      )}
    </div>
  );
}

function Consent({ form, kind }: { form: Form; kind: ContactKind }) {
  const id = useId();
  const err = form.errors.privacy;
  return (
    <div className={`yy-cf__consent${err ? ' is-error' : ''}`}>
      <input
        id={id}
        type="checkbox"
        name="privacy"
        checked={form.values.privacy === true}
        aria-invalid={err ? true : undefined}
        aria-describedby={err ? `${id}-err` : undefined}
        onChange={(e) => form.set('privacy', e.target.checked)}
      />
      <label htmlFor={id}>
        <a href="/privacy/" target="_blank" rel="noopener">
          プライバシーポリシー
        </a>
        に同意します。<span className="yy-cf__req">必須</span>
      </label>
      {err && (
        <p id={`${id}-err`} className="yy-cf__err">
          {errorText(kind, 'privacy', err)}
        </p>
      )}
    </div>
  );
}

/** 人には見えない欄。自動投稿はここも埋めるので、サーバーが入力ありを捨てる */
function Honeypot({ form }: { form: Form }) {
  return (
    <div className="yy-cf__hp" aria-hidden="true">
      <label>
        このらんは空のままにしてください
        <input type="text" name="website" tabIndex={-1} autoComplete="off" value={String(form.values.website ?? '')} onChange={(e) => form.set('website', e.target.value)} />
      </label>
    </div>
  );
}

function Shell({
  form,
  kind,
  title,
  submitLabel,
  doneText,
  children,
}: {
  form: Form;
  kind: ContactKind;
  title: string;
  submitLabel: string;
  doneText: string;
  children: React.ReactNode;
}) {
  const doneRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (form.done) doneRef.current?.focus();
  }, [form.done]);
  const errorList = Object.entries(form.errors);

  if (form.done) {
    return (
      <div className="yy-cf yy-cf--done" ref={doneRef} tabIndex={-1} role="status" data-testid="contact-done">
        <p className="yy-cf__doneTitle">受け付けました</p>
        <p className="yy-cf__receipt">
          受付番号 <b>{form.done.receiptId}</b>
        </p>
        <p>{doneText}</p>
        <p className="yy-cf__note">
          お問い合わせの際は受付番号をお知らせください。数日たっても連絡が無い場合は <a href={`mailto:${FALLBACK_EMAIL}`}>{FALLBACK_EMAIL}</a> へご連絡ください。
        </p>
        <button type="button" className="yy-cf__ghost" onClick={form.reset}>
          続けて別の内容を送る
        </button>
      </div>
    );
  }

  return (
    <form className="yy-cf" ref={form.formRef} onSubmit={form.submit} noValidate aria-label={title} data-kind={kind}>
      {errorList.length > 0 && (
        <div className="yy-cf__summary" role="alert">
          <p>入力内容を確認してください({errorList.length} 件)</p>
          <ul>
            {errorList.map(([name, err]) => (
              <li key={name}>{errorText(kind, name, err)}</li>
            ))}
          </ul>
        </div>
      )}
      {children}
      <Honeypot form={form} />
      {form.failure && (
        <div className="yy-cf__fail" role="alert" data-testid="contact-fail">
          <p>{form.failure}</p>
          <p>
            フォームで送れないときは <a href={`mailto:${FALLBACK_EMAIL}`}>{FALLBACK_EMAIL}</a> へメールでご連絡ください。
          </p>
        </div>
      )}
      <div className="yy-cf__actions">
        <button type="submit" className="yy-cf__submit" disabled={form.busy} aria-busy={form.busy}>
          {form.busy ? '送信中…' : form.failure ? 'もう一度送信する' : submitLabel}
        </button>
        <span className="yy-cf__alt">
          メールでのご連絡: <a href={`mailto:${FALLBACK_EMAIL}`}>{FALLBACK_EMAIL}</a>
        </span>
      </div>
    </form>
  );
}

/* ───────── 広告掲載の相談 ───────── */

const MATERIAL_LABELS = screensInGroup('material').map((s) => s.label);
const ADVERTISE_CATEGORIES = [...MATERIAL_LABELS, '設計ツール・計算', '建築の調べもの', '新製品', 'その他・未定'];

/** 掲載位置(広告枠)の ID → 画面に出す名前 */
export const PLACEMENT_LABEL: Record<string, string> = {
  sidebar: '建材ページの協賛枠',
  related: '小分類ページの関連製品',
  product: '製品紹介ページ',
  tool: '設計ツールの関連資料',
  article: '解説記事の関連製品',
  'new-products': '新製品紹介',
  empty: 'メーカー未掲載の分類',
};

/**
 * URL の ?category=exterior-wall&subcategory=alc&placement=sidebar を、フォームの初期値(表示名)にする。
 * 知らない値は捨てる(URL に書かれた文字をそのまま画面やメールに出さない)。
 */
export function advertiseContext(search: string): { category: string; subcategory: string; placement: string } {
  const q = new URLSearchParams(search);
  const cat = q.get('category') || '';
  const label = SCREEN_LABEL[cat];
  const category = label && MATERIAL_LABELS.includes(label) ? label : cat === 'calc' ? '設計ツール・計算' : cat === 'lookup' ? '建築の調べもの' : cat === 'new-products' ? '新製品' : '';
  const subSlug = q.get('subcategory') || '';
  const subId = label && subSlug ? subFromSlug(cat, subSlug) : null;
  const placement = PLACEMENT_LABEL[q.get('placement') || ''] || '';
  return { category, subcategory: subId ? subcategoryLabel(subId) : '', placement };
}

const ADVERTISE_INITIAL: Values = {
  company: '',
  department: '',
  name: '',
  email: '',
  phone: '',
  plan: '',
  category: '',
  subcategory: '',
  placement: '',
  message: '',
  privacy: false,
  website: '',
};

export function AdvertiseForm() {
  const form = useContactForm('advertise', ADVERTISE_INITIAL);
  const [context, setContext] = useState({ category: '', subcategory: '', placement: '' });
  const { setValues } = form;
  // 元のページの分類・小分類・枠を引き継ぐ。useSearchParams はサーバーで呼ぶと本文ごとブラウザ描画に落ちるので、マウント後に URL を読む
  useEffect(() => {
    const ctx = advertiseContext(location.search);
    setContext(ctx);
    if (ctx.category || ctx.subcategory || ctx.placement) setValues((v) => ({ ...v, ...ctx }));
  }, [setValues]);

  return (
    <Shell
      form={form}
      kind="advertise"
      title="広告掲載のご相談"
      submitLabel="この内容で相談する"
      doneText="広告掲載のご相談を受け付けました。内容を確認のうえ、担当者からメールでご連絡します。"
    >
      {(context.category || context.placement) && (
        <p className="yy-cf__ctx" data-testid="advertise-context">
          <span>引き継いだ内容</span>
          {[context.category, context.subcategory, context.placement].filter(Boolean).join(' / ')}
          <em>(下の欄で変更できます)</em>
        </p>
      )}
      <fieldset>
        <legend>ご相談の内容</legend>
        <Field form={form} kind="advertise" name="plan" as="select" options={ADVERTISE_PLANS} />
        <div className="yy-cf__row">
          <Field form={form} kind="advertise" name="category" as="select" options={ADVERTISE_CATEGORIES} />
          <Field form={form} kind="advertise" name="subcategory" placeholder="例：ALC、金属屋根" />
        </div>
        <Field form={form} kind="advertise" name="placement" placeholder="例：建材ページの協賛枠" hint="未定の場合は空欄のままで構いません。" />
        <Field form={form} kind="advertise" name="message" as="textarea" placeholder="掲載したい製品、時期、ご質問など。" />
      </fieldset>
      <fieldset>
        <legend>ご連絡先</legend>
        <div className="yy-cf__row">
          <Field form={form} kind="advertise" name="company" placeholder="例：株式会社〇〇" autoComplete="organization" />
          <Field form={form} kind="advertise" name="department" placeholder="例：販売促進部" autoComplete="organization-title" />
        </div>
        <div className="yy-cf__row">
          <Field form={form} kind="advertise" name="name" placeholder="例：山田 太郎" autoComplete="name" />
          <Field form={form} kind="advertise" name="email" type="email" inputMode="email" placeholder="例：name@example.co.jp" autoComplete="email" />
        </div>
        <Field form={form} kind="advertise" name="phone" type="tel" inputMode="tel" placeholder="例：03-1234-5678" autoComplete="tel" hint="空欄でも送信できます。全角の数字でも入力できます。" />
      </fieldset>
      <Consent form={form} kind="advertise" />
    </Shell>
  );
}

/* ───────── 掲載情報の訂正・追加 ───────── */

const CORRECTION_INITIAL: Values = {
  reason: '',
  maker: '',
  category: '',
  subcategory: '',
  resource: '',
  targetUrl: '',
  correctUrl: '',
  name: '',
  email: '',
  message: '',
  privacy: false,
  website: '',
};

const RESOURCE_BY_KEY: Record<string, string> = { products: '商品ページ', catalog: 'カタログ', cad: 'CAD', sample: 'サンプル', office: '営業所', contact: 'お問い合わせ' };

/**
 * メーカー表の「掲載情報の訂正・追加」から来たときの初期値。
 * ?maker=…&category=exterior-wall&subcategory=alc&resource=catalog&url=https://…
 * メーカー名と URL は公開している掲載内容そのもの(個人情報ではない)。長さだけ絞る。
 */
export function correctionContext(search: string): Values {
  const q = new URLSearchParams(search);
  const cat = q.get('category') || '';
  const label = SCREEN_LABEL[cat] || '';
  const subId = label ? subFromSlug(cat, q.get('subcategory') || '') : null;
  const url = (q.get('url') || '').slice(0, 500);
  const reason = q.get('reason') || '';
  return {
    maker: (q.get('maker') || '').slice(0, 120),
    category: label,
    subcategory: subId ? subcategoryLabel(subId) : '',
    resource: RESOURCE_BY_KEY[q.get('resource') || ''] || '',
    targetUrl: /^https?:\/\//.test(url) ? url : '',
    reason: reason === 'broken' ? CORRECTION_REASONS[0] : '',
  };
}

export function CorrectionForm() {
  const form = useContactForm('correction', CORRECTION_INITIAL);
  const { setValues } = form;
  const [prefilled, setPrefilled] = useState(false);
  useEffect(() => {
    const ctx = correctionContext(location.search);
    if (ctx.maker) {
      setValues((v) => ({ ...v, ...ctx }));
      setPrefilled(true);
    }
  }, [setValues]);

  return (
    <Shell
      form={form}
      kind="correction"
      title="掲載情報の訂正・追加"
      submitLabel="この内容で連絡する"
      doneText="ご連絡ありがとうございます。内容を確認したうえで掲載に反映します(送られた内容がそのまま公開されることはありません)。"
    >
      {prefilled && (
        <p className="yy-cf__ctx" data-testid="correction-context">
          <span>対象</span>
          {[form.values.maker, form.values.category, form.values.subcategory, form.values.resource].filter(Boolean).join(' / ')}
        </p>
      )}
      <fieldset>
        <legend>ご連絡の内容</legend>
        <Field form={form} kind="correction" name="reason" as="select" options={CORRECTION_REASONS} />
        <Field form={form} kind="correction" name="maker" placeholder="例：〇〇建材" />
        <div className="yy-cf__row">
          <Field form={form} kind="correction" name="category" as="select" options={MATERIAL_LABELS} />
          <Field form={form} kind="correction" name="subcategory" placeholder="例：ALC" />
        </div>
        <Field form={form} kind="correction" name="resource" as="select" options={RESOURCE_KINDS} />
        <Field form={form} kind="correction" name="targetUrl" type="url" inputMode="url" placeholder="https://" hint="いま掲載されているリンク先。" />
        <Field form={form} kind="correction" name="correctUrl" type="url" inputMode="url" placeholder="https://" hint="分かる場合だけで構いません。" />
        <Field form={form} kind="correction" name="message" as="textarea" rows={4} placeholder="どこが、どう違うか。" />
      </fieldset>
      <fieldset>
        <legend>ご連絡先(任意)</legend>
        <div className="yy-cf__row">
          <Field form={form} kind="correction" name="name" autoComplete="name" />
          <Field form={form} kind="correction" name="email" type="email" inputMode="email" autoComplete="email" hint="確認のご連絡が必要な場合に使います。" />
        </div>
      </fieldset>
      <Consent form={form} kind="correction" />
    </Shell>
  );
}

/* ───────── ご意見・ご要望 ───────── */

const FEEDBACK_INITIAL: Values = { nickname: '', email: '', message: '', website: '' };

export function FeedbackFormBody({ user }: { user?: string }) {
  const form = useContactForm('feedback', FEEDBACK_INITIAL, { user: user || '' });
  return (
    <Shell form={form} kind="feedback" title="ご意見・ご要望" submitLabel="送信する" doneText="貴重なご意見をありがとうございました。今後の改善に活かします。">
      <fieldset>
        <legend>ご意見・ご要望</legend>
        <Field
          form={form}
          kind="feedback"
          name="message"
          as="textarea"
          rows={7}
          placeholder={'yaneyuka に関するお気づきの点をお書きください。\n例：追加してほしい機能 / 使いづらかった操作 / 不具合のご報告'}
        />
        <div className="yy-cf__row">
          <Field form={form} kind="feedback" name="nickname" placeholder="お名前やニックネーム" autoComplete="nickname" />
          <Field form={form} kind="feedback" name="email" type="email" inputMode="email" autoComplete="email" hint="返信が必要な場合だけご記入ください。" />
        </div>
      </fieldset>
    </Shell>
  );
}
