// Contact page: business enquiry form (listing, updates, advertising).
//
// Sending:
//   - VITE_CONTACT_ENDPOINT set in .env → the form is POSTed there as JSON
//     (works with Formspree, Web3Forms, Getform or our own API later);
//   - otherwise → the visitor's email app opens with a pre-filled message to data-email.
// ?topic=listing / ?topic=ads pre-ticks the matching interests (links from the CTA band and footer).
import { CATEGORIES } from '../categories';
import { $, byId } from '../core';
import { initSite } from '../site';

initSite();

const form = $<HTMLFormElement>('[data-contact-form]');
const submit = $<HTMLButtonElement>('[data-submit]');
const status = $('[data-status]');
const success = $('[data-success]');
const endpoint = import.meta.env.VITE_CONTACT_ENDPOINT as string | undefined;
const email = form.dataset.email || '';

// Category options from the same list the site uses.
$('[data-category-select]').insertAdjacentHTML(
  'beforeend',
  CATEGORIES.map((c) => `<option>${c.label}</option>`).join('') + '<option>Other</option>',
);

const query = new URLSearchParams(location.search);
const topic = query.get('topic');

// "Suggest a change" on a place page → contact.html?place=<id>: pre-fill the business.
const fromPlace = byId.get(query.get('place') || '');
if (fromPlace) {
  (form.elements.namedItem('business') as HTMLInputElement).value = fromPlace.name;
  (form.elements.namedItem('address') as HTMLInputElement).value = fromPlace.address || '';
  (form.elements.namedItem('message') as HTMLTextAreaElement).value = `Place: ${fromPlace.name} (${fromPlace.id})\n\n`;
}
if (topic) {
  form.querySelectorAll<HTMLInputElement>(`[data-topic="${CSS.escape(topic)}"]`).forEach((c) => (c.checked = true));
}

// Show errors only after the first submit attempt, then live while the user fixes them.
form.addEventListener('input', (e) => {
  if (form.classList.contains('was-validated')) (e.target as HTMLElement).closest('.field, .check')?.classList.remove('is-invalid');
});

function validate(): boolean {
  form.classList.add('was-validated');
  let first: HTMLElement | null = null;
  form.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>('[required]').forEach((el) => {
    const ok = el.type === 'checkbox' ? (el as HTMLInputElement).checked : el.value.trim() !== '' && el.checkValidity();
    el.closest('.field, .check')?.classList.toggle('is-invalid', !ok);
    el.setAttribute('aria-invalid', String(!ok));
    if (!ok && !first) first = el;
  });
  form.classList.toggle('consent-missing', !form.consent.checked);
  (first as HTMLElement | null)?.focus();
  return !first;
}

type Payload = Record<string, string>;

function collect(): Payload {
  const fd = new FormData(form);
  return {
    name: String(fd.get('name') || '').trim(),
    email: String(fd.get('email') || '').trim(),
    phone: String(fd.get('phone') || '').trim(),
    role: String(fd.get('role') || ''),
    business: String(fd.get('business') || '').trim(),
    category: String(fd.get('category') || ''),
    address: String(fd.get('address') || '').trim(),
    website: String(fd.get('website') || '').trim(),
    interests: fd.getAll('interest').join(', '),
    budget: String(fd.get('budget') || ''),
    start: String(fd.get('start') || ''),
    message: String(fd.get('message') || '').trim(),
  };
}

const LABELS: Payload = {
  name: 'Name',
  email: 'Email',
  phone: 'Phone',
  role: 'Role',
  business: 'Business',
  category: 'Category',
  address: 'Address',
  website: 'Website',
  interests: 'Interested in',
  budget: 'Monthly budget',
  start: 'Start',
  message: 'Message',
};

function openMail(data: Payload) {
  const body = Object.entries(data)
    .filter(([k, v]) => v && k !== 'message')
    .map(([k, v]) => `${LABELS[k]}: ${v}`)
    .concat(['', data.message])
    .join('\n');
  const subject = `Business enquiry: ${data.business}`;
  location.href = `mailto:${email}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
}

function done(text?: string) {
  form.hidden = true;
  success.hidden = false;
  if (text) $('[data-success-text]').textContent = text;
  success.focus();
}

form.addEventListener('submit', async (e) => {
  e.preventDefault();
  status.textContent = '';
  if (!validate()) return;

  // Spam trap filled → pretend it worked.
  if ((form.elements.namedItem('company_url') as HTMLInputElement).value) return done();

  const data = collect();

  if (!endpoint) {
    openMail(data);
    done(`Your email app should open with the message ready to send. If it doesn't, write to us at ${email}.`);
    return;
  }

  submit.disabled = true;
  submit.textContent = 'Sending…';
  try {
    const res = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({ ...data, _subject: `Business enquiry: ${data.business}`, _replyto: data.email }),
    });
    if (!res.ok) throw new Error(String(res.status));
    done();
  } catch {
    status.textContent = `Something went wrong. Please try again or write to us at ${email}.`;
  } finally {
    submit.disabled = false;
    submit.textContent = 'Send request';
  }
});
