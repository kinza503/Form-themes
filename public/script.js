(function () {
  const params = new URLSearchParams(window.location.search);
  const theme = params.get('theme') || 'business';
  const isPrint = params.get('print') === 'true';

  // Inject theme stylesheet via URL param (no inline styles)
  const themeLink = document.getElementById('theme-link');
  themeLink.setAttribute('href', `/themes/${theme}.css`);

  // Conditionally load print stylesheet and auto-print
  const printLink = document.getElementById('print-link');
  if (isPrint) {
    printLink.setAttribute('href', '/print.css');
    window.addEventListener('load', () => {
      setTimeout(() => window.print(), 250);
    });
  }

  // Form logic
  const form = document.getElementById('signupForm');
  const modalSuccess = document.getElementById('modal-success');
  const modalError = document.getElementById('modal-error');
  const errorList = document.getElementById('error-list');

  document.querySelectorAll('[data-close-modal]').forEach(btn => {
    btn.addEventListener('click', () => {
      modalSuccess.setAttribute('aria-hidden', 'true');
      modalError.setAttribute('aria-hidden', 'true');
    });
  });

  // Country & City dropdowns using local JSON (array form)
  const countryEl = document.getElementById('country');
  const cityEl = document.getElementById('city');
  let countriesData = [];

  async function loadCountries() {
    try {
      const res = await fetch('/data/countries-cities.json');
      countriesData = await res.json(); // JSON is an array

      // Populate country dropdown
      const options = countriesData
        .map(c => `<option value="${c.name}">${c.name}</option>`)
        .join('');
      countryEl.innerHTML = '<option value="" disabled selected>Select country</option>' + options;

      // Reset city dropdown
      cityEl.innerHTML = '<option value="" disabled selected>Select city</option>';
      cityEl.disabled = true;
    } catch (err) {
      console.error('Failed to load countries JSON:', err);
    }
  }

  countryEl.addEventListener('change', (e) => {
    const selectedCountry = e.target.value;
    const countryObj = countriesData.find(c => c.name === selectedCountry);

    if (countryObj) {
      const cityOptions = countryObj.cities
        .map(city => `<option value="${city}">${city}</option>`)
        .join('');
      cityEl.innerHTML = '<option value="" disabled selected>Select city</option>' + cityOptions;
      cityEl.disabled = false;
    } else {
      cityEl.innerHTML = '<option value="" disabled selected>Select city</option>';
      cityEl.disabled = true;
    }
  });

  // Initialize dropdowns
  loadCountries();

  // Password live requirements
  const pw = document.getElementById('password');
  const reqs = {
    length: document.getElementById('req-length'),
    upper: document.getElementById('req-upper'),
    lower: document.getElementById('req-lower'),
    number: document.getElementById('req-number'),
    symbol: document.getElementById('req-symbol')
  };

  function updateReq(el, valid) {
    el.classList.remove('valid', 'invalid');
    el.classList.add(valid ? 'valid' : 'invalid');
  }

  function checkPassword(p) {
    updateReq(reqs.length, /.{8,}/.test(p));
    updateReq(reqs.upper, /[A-Z]/.test(p));
    updateReq(reqs.lower, /[a-z]/.test(p));
    updateReq(reqs.number, /\d/.test(p));
    updateReq(reqs.symbol, /[^A-Za-z0-9]/.test(p));
  }

  pw.addEventListener('input', () => {
    checkPassword(pw.value);
  });

  // Frontend validation helpers
  function collectFormData() {
    const fd = new FormData(form);
    return Object.fromEntries(fd.entries());
  }

  function clientValidate(data) {
    const errors = [];

    ['firstName','lastName','email','phone','country','city','username','password','confirmPassword','bio']
      .forEach(k => {
        if (!data[k] || String(data[k]).trim() === '') {
          errors.push(`${k} is required`);
        }
      });

    if (data.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(data.email)) {
      errors.push('email is invalid');
    }

    if (data.phone && !/^[+]?[\d\s-]{7,20}$/.test(data.phone)) {
      errors.push('phone is invalid');
    }

    if (data.username && data.username.length < 3) {
      errors.push('username must be at least 3 characters');
    }

    const p = data.password || '';
    if (!/.{8,}/.test(p)) errors.push('password must be at least 8 characters');
    if (!/[A-Z]/.test(p)) errors.push('password must include an uppercase letter');
    if (!/[a-z]/.test(p)) errors.push('password must include a lowercase letter');
    if (!/\d/.test(p)) errors.push('password must include a number');
    if (!/[^A-Za-z0-9]/.test(p)) errors.push('password must include a symbol');

    if (data.password !== data.confirmPassword) {
      errors.push('password and confirmPassword must match');
    }

    return errors;
  }

  function showSuccess() {
    modalSuccess.setAttribute('aria-hidden', 'false');
  }

  function showError(errors) {
    errorList.innerHTML = errors.map(e => `<li>${e}</li>`).join('');
    modalError.setAttribute('aria-hidden', 'false');
  }

  form.addEventListener('submit', async (e) => {
    e.preventDefault();

    const data = collectFormData();
    const errors = clientValidate(data);

    if (errors.length > 0) {
      showError(errors);
      return;
    }

    try {
      const res = await fetch('/signup', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(data)
      });

      const payload = await res.json();

      if (!res.ok || !payload.ok) {
        showError(payload.errors || ['Submission failed']);
      } else {
        showSuccess();
        form.reset();
        checkPassword('');
        cityEl.disabled = true;
        cityEl.innerHTML = '<option value="" disabled selected>Select city</option>';
        loadCountries(); // repopulate countries
      }
    } catch (err) {
      showError(['Network error. Please try again.']);
    }
  });

  // ✅ Download functionality
  const downloadBtn = document.getElementById('download-btn');
  if (downloadBtn) {
    downloadBtn.addEventListener('click', async () => {
      try {
        // Fetch the selected theme CSS
        const res = await fetch(`/themes/${theme}.css`);
        const css = await res.text();

        // Grab the form container HTML
        const formHTML = document.querySelector('.container').outerHTML;

        // Build full HTML with inline CSS
        const fullHTML = `
          <!DOCTYPE html>
          <html>
          <head>
            <meta charset="UTF-8">
            <title>${theme} Form</title>
            <style>${css}</style>
          </head>
          <body>
            ${formHTML}
          </body>
          </html>
        `;

        // Create downloadable file
        const blob = new Blob([fullHTML], { type: 'text/html' });
        const link = document.createElement('a');
        link.href = URL.createObjectURL(blob);
        link.download = `${theme}-form.html`;
        link.click();
      } catch (err) {
        console.error('Download failed:', err);
      }
    });
  }
})();
