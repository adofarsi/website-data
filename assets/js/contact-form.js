(function () {
  var form = document.querySelector('[data-contact-form]');
  var status = document.querySelector('[data-contact-status]');
  var email = document.querySelector('#contact-email');

  if (!form || !status || !email || !window.fetch) return;

  var emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

  function validateEmail() {
    var value = email.value.trim();
    email.setCustomValidity('');

    if (value !== '' && (!emailPattern.test(value) || email.validity.typeMismatch)) {
      email.setCustomValidity('Incorrect email address');
    }
  }

  email.addEventListener('input', validateEmail);
  email.addEventListener('invalid', function () {
    if (email.value.trim() !== '') {
      email.setCustomValidity('Incorrect email address');
    }
  });

  var button = form.querySelector('button[type="submit"]');
  var verificationError = 'The spam check could not finish. Your message is still here. Please retry or use the profile links above.';

  // No third-party requests until a visitor tries to send a valid message.
  function loadTurnstile() {
    if (window.turnstile) return Promise.resolve(window.turnstile);
    return new Promise(function (resolve, reject) {
      var script = document.createElement('script');
      var timer = setTimeout(failed, 15000);
      function failed() {
        clearTimeout(timer);
        script.remove();
        reject(new Error(verificationError));
      }
      script.onload = function () {
        clearTimeout(timer);
        if (window.turnstile) resolve(window.turnstile);
        else failed();
      };
      script.onerror = failed;
      script.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
      document.head.appendChild(script);
    });
  }

  async function verify() {
    var key = form.dataset.turnstileKey;
    if (!key) throw new Error(verificationError);
    var api = await loadTurnstile();
    var box = document.createElement('div');
    form.insertBefore(box, button);
    var widget, timer;
    try {
      return await new Promise(function (resolve, reject) {
        function failed() {
          reject(new Error(verificationError));
          return true;
        }
        timer = setTimeout(failed, 120000);
        widget = api.render(box, {
          sitekey: key,
          action: 'contact',
          appearance: 'interaction-only',
          size: 'flexible',
          retry: 'never',
          'response-field': false,
          callback: function (token) {
            if (token) resolve(token);
            else failed();
          },
          'error-callback': failed,
          'expired-callback': failed,
          'timeout-callback': failed,
          'unsupported-callback': failed
        });
      });
    } catch (error) {
      throw new Error(verificationError);
    } finally {
      clearTimeout(timer);
      if (widget != null) api.remove(widget);
      box.remove();
    }
  }

  form.addEventListener('submit', async function (event) {
    event.preventDefault();
    if (button.disabled || form.classList.contains('is-sent')) return;
    validateEmail();
    if (!form.reportValidity()) return;

    button.disabled = true;
    button.textContent = 'Checking…';
    status.hidden = true;
    status.removeAttribute('data-state');
    try {
      var token = await verify();
      validateEmail();
      if (!form.reportValidity()) return;
      var fields = new FormData(form);
      fields.set('cf-turnstile-response', token);
      button.textContent = 'Sending…';
      var response = await fetch(form.action, {
        method: 'POST',
        body: fields,
        headers: { Accept: 'application/json' }
      });
      var data = await response.json().catch(function () { return {}; });
      if (!response.ok || !data || data.ok !== true) {
        throw new Error((data && data.error) || 'The message could not be sent. Please try again shortly.');
      }

      form.reset();
      var heading = document.createElement('span');
      var message = document.createElement('span');
      heading.className = 'contact-success-heading';
      heading.textContent = 'Thank you for getting in touch.';
      message.className = 'contact-success-message';
      message.textContent = 'Your message has been sent.';
      status.textContent = '';
      status.appendChild(heading);
      status.appendChild(message);
      status.setAttribute('data-state', 'success');
      status.hidden = false;
      form.classList.add('is-sent');
      status.focus();
    } catch (error) {
      status.textContent = error instanceof TypeError
        ? 'We could not confirm delivery. Please check your connection before trying again.'
        : error.message;
      status.setAttribute('data-state', 'error');
      status.hidden = false;
      status.focus();
    } finally {
      button.disabled = false;
      button.textContent = 'Send message';
    }
  });
}());
