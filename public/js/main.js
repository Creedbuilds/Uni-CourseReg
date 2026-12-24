
// Confirm actions before submitting forms
document.querySelectorAll('form[data-confirm]').forEach((form) => {
  form.addEventListener('submit', (event) => {
    if (!window.confirm(form.dataset.confirm)) {
      event.preventDefault();
    }
  });
});

// Print page
document.querySelectorAll('[data-print]').forEach((button) => {
  button.addEventListener('click', () => window.print());
});

// Show or hide password
document.querySelectorAll('[data-password-toggle]').forEach((button) => {
  button.addEventListener('click', () => {
    const field = button.closest('.password-field');
    const input = field?.querySelector('[data-password-input]');

    if (!input) return;

    const isPasswordHidden = input.type === 'password';

    input.type = isPasswordHidden ? 'text' : 'password';

    button.setAttribute('aria-label',
      isPasswordHidden ? 'Hide password' : 'Show password'
    );

    button.setAttribute('aria-pressed', String(isPasswordHidden));

    button.innerHTML = isPasswordHidden
      ? `<svg viewBox="0 0 24 24" width="20" height="20" fill="none"
          stroke="currentColor" stroke-width="1.8"
          stroke-linecap="round" stroke-linejoin="round"
          aria-hidden="true">
          <path d="M3 3l18 18"/>
          <path d="M10.6 10.6a2 2 0 002.8 2.8"/>
          <path d="M9.9 5.2A11 11 0 0112 5c6.5 0 10 7 10 7a14 14 0 01-3.2 4.1"/>
          <path d="M6.2 6.2C3.5 8 2 12 2 12s3.5 7 10 7c1.1 0 2.1-.2 3-.5"/>
        </svg>`
      : `<svg viewBox="0 0 24 24" width="20" height="20" fill="none"
          stroke="currentColor" stroke-width="1.8"
          stroke-linecap="round" stroke-linejoin="round"
          aria-hidden="true">
          <path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12Z"/>
          <circle cx="12" cy="12" r="3"/>
        </svg>`;
  });
});
